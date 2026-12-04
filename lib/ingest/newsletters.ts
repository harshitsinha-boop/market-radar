import { z } from "zod";
import { config, SECTORS } from "../config";
import { query } from "../db";
import { listMessageIds, getMessage, htmlToText } from "../gmail";
import { llm, extractModel } from "../llm";
import { upsertCompany } from "../companies";
import { parseAmountUsd } from "../fx";
import type { RunStats } from "../runs";

/**
 * Newsletter (e.g. The Ken) signal extraction — PERSONAL RADAR ONLY.
 * We persist signals + a ≤2-sentence paraphrase + a link. Full email text is processed in memory and never stored.
 */

const twoSentences = (s: string) => (s.match(/[.!?](\s|$)/g) ?? []).length <= 2 && s.length <= 400;

const NewsletterSignal = z.object({
  relevant: z.boolean().describe("true if the email reports business news about specific companies"),
  companies: z.array(z.string()).describe("Companies discussed (not investors unless they are the subject)"),
  primary_company: z.string().nullable(),
  event_type: z.enum(["funding", "expansion", "leadership_hire", "layoffs", "new_business_line", "regulatory", "other"]),
  sector: z.enum(SECTORS),
  market: z.enum(["IN", "AE", "GCC", "GLOBAL"]),
  hq_country: z.string().nullable().describe("ISO-2 of the primary company HQ"),
  round: z.string().nullable(),
  amount_raw: z.string().nullable(),
  gcc_expansion: z.boolean(),
  summary: z.string().refine(twoSentences, "Summary must be ≤2 sentences, ≤400 chars, in your own words — do NOT quote the article"),
  why_it_matters: z.string().describe("One sentence: why this matters for someone targeting revenue, partnerships, founder's-office or growth roles at this company"),
});

const SYSTEM = `You turn a paid newsletter email into structured business signals for a private job-search radar. Paraphrase in your own words; never copy sentences from the email. Keep summary to at most two short sentences. If the email is not about specific companies (e.g. promo, survey), set relevant=false.`;

export async function runNewsletters(stats: RunStats, opts: { days?: number; batch?: number } = {}) {
  const days = opts.days ?? 14;
  const batch = opts.batch ?? 15;
  let processed = 0;

  for (const sender of config.newsletterSenders) {
    const ids = await listMessageIds(`from:${sender} newer_than:${days}d`, 400);
    stats.fetched += ids.length;
    const known = new Set(
      (await query<{ gmail_message_id: string }>("select gmail_message_id from newsletter_items where gmail_message_id = any($1::text[])", [ids])).map((r) => r.gmail_message_id),
    );
    stats.deduped += known.size;

    for (const id of ids.filter((i) => !known.has(i))) {
      if (processed >= batch) return; // resumable: next call continues with the rest
      processed++;
      try {
        const msg = await getMessage(id);
        const text = htmlToText(msg.html).slice(0, 12_000); // in memory only
        const { data } = await llm().json({
          model: extractModel(),
          system: SYSTEM,
          prompt: `Subject: ${msg.subject}\nFrom: ${msg.from}\n\n${text}`,
          schema: NewsletterSignal,
          stats,
        });
        const storyLink =
          msg.links.find((l) => /the-ken\.com\/(story|the-nutgraf|stories)/i.test(l)) ??
          msg.links.find((l) => new RegExp(sender.split("@")[1].replace(".", "\\."), "i").test(l)) ??
          `https://mail.google.com/mail/#all/${id}`;

        await query(
          `insert into newsletter_items (gmail_message_id, sender, subject, received_at, companies, event_type, sector, market, summary, why_it_matters, url, confidential)
           values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,true) on conflict (gmail_message_id) do nothing`,
          [id, sender, msg.subject, msg.receivedAt, data.relevant ? data.companies : [], data.event_type, data.sector, data.market, data.relevant ? data.summary : null, data.relevant ? data.why_it_matters : null, storyLink],
        );
        stats.new++;

        if (data.relevant && data.primary_company && ["funding", "expansion", "new_business_line"].includes(data.event_type)) {
          const hq = (data.hq_country ?? (data.market === "IN" ? "IN" : "")).toUpperCase() || null;
          const markets = [hq, data.market === "AE" || data.gcc_expansion ? "AE" : null].filter(Boolean) as string[];
          const companyId = await upsertCompany(data.primary_company, { hq_country: hq, sector: data.sector, markets });
          if (data.gcc_expansion && hq === "IN") await query("update companies set corridor_flag = true where id = $1", [companyId]);
          await query(
            `insert into funding_events (company_id, company_name, round, amount_usd, amount_raw, sector, hq_country, markets, gcc_expansion, announced_on,
                headline, summary, source_name, source_url, extraction_confidence, event_type, other_sources, confidential)
             values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'The Ken',$13,0.7,$14,'{}',true) on conflict (source_url) do nothing`,
            [companyId, data.primary_company, data.round, parseAmountUsd(data.amount_raw), data.amount_raw, data.sector, hq, markets, data.gcc_expansion,
              msg.receivedAt.toISOString().slice(0, 10), msg.subject, data.summary, storyLink, data.event_type === "funding" ? "funding" : "expansion"],
          );
        }
      } catch (e) {
        stats.errors.push(`newsletter ${id}: ${(e as Error).message}`);
      }
    }
  }
}
