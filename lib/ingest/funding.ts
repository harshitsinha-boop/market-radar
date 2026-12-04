import { query, queryOne } from "../db";
import { SOURCES, SEARCH_QUERIES, FUNDING_KEYWORDS } from "../sources";
import { fetchFeed } from "../rss";
import { searchProvider } from "../search";
import { llm, extractModel } from "../llm";
import { FundingExtraction } from "../schemas";
import { parseAmountUsd } from "../fx";
import { upsertCompany } from "../companies";
import type { RunStats } from "../runs";

const DEDUPE_WINDOW_DAYS = 21;

type NewArticle = { url: string; source: string; title: string; summary: string; publishedAt: Date | null; region: string };

async function saveArticles(items: NewArticle[], stats: RunStats) {
  for (const a of items) {
    if (!a.url || !a.title) continue;
    stats.fetched++;
    const gate = FUNDING_KEYWORDS.test(`${a.title} ${a.summary}`);
    const rows = await query(
      `insert into articles (url, source, title, published_at, summary, region, is_funding, processed)
       values ($1,$2,$3,$4,$5,$6,$7,$8) on conflict (url) do nothing returning id`,
      [a.url, a.source, a.title, a.publishedAt, a.summary, a.region, gate, !gate],
    );
    if (rows.length) stats.new++;
    else stats.deduped++;
  }
}

/** Stage 1a: pull RSS feeds into `articles`. Dead feeds are logged to stats.errors, not fatal. */
export async function fetchRssArticles(stats: RunStats, maxAgeDays = 120) {
  const cutoff = Date.now() - maxAgeDays * 86400_000;
  for (const s of SOURCES.filter((s) => s.type === "rss")) {
    try {
      const items = await fetchFeed(s.url);
      await saveArticles(
        items.filter((i) => !i.publishedAt || i.publishedAt.getTime() >= cutoff).map((i) => ({ ...i, source: s.name, region: s.region })),
        stats,
      );
    } catch (e) {
      stats.errors.push(`feed ${s.name}: ${(e as Error).message}`);
    }
  }
}

/** Stage 1b: weekly discovery queries through the search provider. */
export async function fetchSearchArticles(stats: RunStats, days = 14) {
  const provider = searchProvider();
  for (const q of SEARCH_QUERIES) {
    try {
      const hits = await provider.search({ query: q.q, days, domains: q.domains });
      await saveArticles(
        hits.map((h) => ({ url: h.url, source: `search:${new URL(h.url).hostname}`, title: h.title, summary: h.snippet.slice(0, 600), publishedAt: h.publishedAt, region: q.region })),
        stats,
      );
    } catch (e) {
      stats.errors.push(`search "${q.q}": ${(e as Error).message}`);
    }
  }
}

const SYSTEM = `You extract structured facts about startup funding and expansion news. Be strict: if the article is not about a specific company's funding round, market expansion, product launch, acquisition or partnership, set is_relevant=false. Never invent amounts, investors or dates. Prefer the company that receives the money / expands, not the investor. Today is ${new Date().toISOString().slice(0, 10)}.`;

/** Stage 2: LLM-extract a batch of unprocessed, keyword-gated articles into funding_events + companies. */
export async function processArticles(stats: RunStats, batch = 25) {
  const articles = await query<{ id: string; url: string; source: string; title: string; summary: string; published_at: string | null }>(
    "select id, url, source, title, summary, published_at from articles where is_funding and not processed order by published_at desc nulls last limit $1",
    [batch],
  );
  for (const a of articles) {
    try {
      const data = await extractFromArticle(a, stats);
      if (data.is_relevant && data.confidence >= 0.4) await saveEvent(a, data, stats);
      await query("update articles set processed = true where id = $1", [a.id]);
    } catch (e) {
      stats.errors.push(`extract ${a.url}: ${(e as Error).message}`);
      // leave unprocessed so the next batch retries it
    }
  }
}

/** Single-article extraction (shared by ingestion and the eval harness). */
export async function extractFromArticle(a: { source: string; title: string; summary: string; published_at: string | null }, stats?: RunStats): Promise<FundingExtraction> {
  const { data } = await llm().json({
    model: extractModel(),
    system: SYSTEM,
    prompt: `Source: ${a.source}\nPublished: ${a.published_at ?? "unknown"}\nTitle: ${a.title}\nText: ${a.summary}`,
    schema: FundingExtraction,
    stats,
  });
  return data;
}

async function saveEvent(a: { url: string; source: string; title: string; published_at: string | null }, d: FundingExtraction, stats: RunStats) {
  const announced = d.announced_on && /^\d{4}-\d{2}-\d{2}$/.test(d.announced_on) ? d.announced_on : a.published_at?.slice(0, 10) ?? null;
  // Deterministic FX beats the model's own conversion.
  const amountUsd = parseAmountUsd(d.amount_raw) ?? d.amount_usd ?? null;
  const markets = [...new Set([d.hq_country, ...d.markets].filter(Boolean).map((m) => m.toUpperCase()))];

  const companyId = await upsertCompany(d.company_name, {
    website: d.company_website,
    hq_country: d.hq_country.toUpperCase(),
    sector: d.sector,
    business_model: d.business_model,
    stage: d.stage,
    markets,
  });
  const gccExpansion = d.gcc_expansion || (d.hq_country.toUpperCase() === "IN" && d.markets.some((m) => ["AE", "SA", "QA", "KW", "BH", "OM"].includes(m.toUpperCase())) && d.event_type === "expansion");
  if (gccExpansion && d.hq_country.toUpperCase() === "IN") await query("update companies set corridor_flag = true, uae_presence = uae_presence or $2 where id = $1", [companyId, d.markets.map((m) => m.toUpperCase()).includes("AE")]);

  // Dedupe: same company + same round/event type within 21 days → keep earliest, append URL.
  const dupe = announced
    ? await queryOne<{ id: string; announced_on: string; source_url: string }>(
        `select id, announced_on, source_url from funding_events
         where company_id = $1 and event_type = $2 and coalesce(lower(round),'') = coalesce(lower($3),'')
           and announced_on between ($4::date - $5::int) and ($4::date + $5::int)
         order by announced_on asc limit 1`,
        [companyId, d.event_type, d.round, announced, DEDUPE_WINDOW_DAYS],
      )
    : null;
  if (dupe) {
    if (dupe.source_url !== a.url) {
      await query("update funding_events set other_sources = (select array(select distinct unnest(coalesce(other_sources,'{}') || $2::text[]))) where id = $1", [dupe.id, [a.url]]);
    }
    stats.deduped++;
    return;
  }

  const inserted = await query(
    `insert into funding_events (company_id, company_name, round, amount_usd, amount_raw, investors, sector, hq_country, markets, gcc_expansion,
        announced_on, headline, summary, source_name, source_url, extraction_confidence, event_type, expansion_cities, other_sources, confidential)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,'{}',false)
     on conflict (source_url) do nothing returning id`,
    [companyId, d.company_name, d.round, amountUsd, d.amount_raw, d.investors, d.sector, d.hq_country.toUpperCase(), markets, gccExpansion,
      announced, a.title, d.one_line_summary, a.source, a.url, d.confidence, d.event_type, d.expansion_cities],
  );
  if (inserted.length && amountUsd && d.event_type === "funding") {
    await query("update companies set total_raised_usd = coalesce(total_raised_usd,0) + $2, updated_at = now() where id = $1", [companyId, amountUsd]);
  }
}

/** Entry point used by /api/cron/funding. */
export async function runFunding(stats: RunStats, opts: { backfillDays?: number; batch?: number; useSearch?: boolean } = {}) {
  await fetchRssArticles(stats, opts.backfillDays ?? 120);
  if (opts.useSearch !== false && process.env.SEARCH_API_KEY) await fetchSearchArticles(stats, Math.min(opts.backfillDays ?? 14, 120));
  if (process.env.GEMINI_API_KEY) await processArticles(stats, opts.batch ?? 25);
  else stats.note = "articles fetched; extraction skipped (GEMINI_API_KEY not set)";
}
