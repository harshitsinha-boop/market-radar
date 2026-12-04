import { z } from "zod";
import { query } from "./db";
import { getRadar, type RadarRow } from "./queries";
import { llm, briefModel } from "./llm";
import { PROFILE, BUILDS } from "./profile";
import { storyRollup } from "./ingest/stories";
import { sendEmail } from "./email";
import { usd, day } from "./format";
import type { RunStats } from "./runs";

const words = (s: string) => s.trim().split(/\s+/).length;

const Pitch = z.object({
  slug: z.string(),
  why_now: z.string().describe("1–2 sentences citing the triggering event(s)"),
  role_to_target: z.string().describe("The open role (title + URL) or 'No open role — pitch the role: <role>'"),
  build_number: z.number().int().min(1).max(6),
  build_to_show: z.string().describe("One-line angle tying the chosen build to THIS company"),
  outreach_linkedin: z.string().refine((s) => words(s) <= 90, "LinkedIn note must be ≤90 words"),
  outreach_email: z.string().refine((s) => words(s) <= 90, "Email body must be ≤90 words (subject on first line, not counted)"),
});
const PitchBatch = z.object({ pitches: z.array(Pitch) });

export type BriefCompany = {
  slug: string; name: string; view: "IN" | "GCC"; score: number; links: string[];
  why_now: string; role_to_target: string; build_to_show: string; build_number: number;
  outreach_linkedin: string; outreach_email: string; confidential_used: boolean;
};

const SYSTEM = `You write weekly job-search briefs for an operator targeting revenue/partnerships/founder's-office/growth roles. Be specific, never generic. Use ONLY the facts provided; never invent funding amounts, people, or roles. Outreach: no flattery, no "I hope this finds you well", lead with the concrete trigger (funding/expansion/role), then one sentence of relevant proof from the profile, then a clear low-friction ask. Each outreach piece ≤90 words.

Operator profile:
${PROFILE}

Builds the operator can show (pick the single best fit per company):
${BUILDS.map((b) => `${b.n}. ${b.name} — ${b.angle}`).join("\n")}`;

export const mondayIST = (d = new Date()) => {
  const ist = new Date(d.getTime() + 5.5 * 3600_000);
  const dow = (ist.getUTCDay() + 6) % 7; // Mon=0
  ist.setUTCDate(ist.getUTCDate() - dow);
  return ist.toISOString().slice(0, 10);
};

async function context(r: RadarRow) {
  const events = await query<{ headline: string; announced_on: string; source_url: string; amount_usd: string | null; round: string | null; event_type: string; confidential: boolean; summary: string }>(
    "select headline, announced_on, source_url, amount_usd, round, event_type, confidential, summary from funding_events where company_id = $1 order by announced_on desc nulls last limit 3", [r.id],
  );
  const jobs = await query<{ title: string; url: string; market: string; pay_basis: string }>(
    "select title, url, market, pay_basis from job_posts where company_id = $1 and active order by (role_bucket like 'P0%') desc limit 3", [r.id],
  );
  return { events, jobs };
}

async function pitchesFor(rows: RadarRow[], view: "IN" | "GCC", stats: RunStats): Promise<BriefCompany[]> {
  if (!rows.length) return [];
  const ctxs = await Promise.all(rows.map(context));
  const prompt = `View: ${view === "IN" ? "India (Series A+ startups)" : "UAE/GCC corridor (Indian startups expanding to UAE/GCC)"}\n\nCompanies:\n` +
    rows.map((r, i) => {
      const c = ctxs[i];
      return `## ${r.name} (slug: ${r.slug}) — score ${r.score}; ${[r.sector, r.stage, r.hq_country].filter(Boolean).join(", ")}${r.corridor_flag ? "; India→UAE corridor" : ""}
Events: ${c.events.map((e) => `[${day(e.announced_on)}] ${e.event_type}${e.round ? ` ${e.round}` : ""}${e.amount_usd ? ` ${usd(e.amount_usd)}` : ""}: ${e.headline} — ${e.summary} (${e.source_url})`).join(" | ") || "none"}
Open roles: ${c.jobs.map((j) => `${j.title} [${j.market}, pay ${j.pay_basis}] ${j.url}`).join(" | ") || "none"}`;
    }).join("\n\n") + `\n\nReturn one pitch per company, using each company's slug.`;

  const { data } = await llm().json({ model: briefModel(), system: SYSTEM, prompt, schema: PitchBatch, stats });
  return rows.flatMap((r, i) => {
    const p = data.pitches.find((x) => x.slug === r.slug);
    if (!p) return [];
    const c = ctxs[i];
    return [{
      slug: r.slug, name: r.name, view, score: r.score,
      links: [...c.events.map((e) => e.source_url), ...c.jobs.map((j) => j.url)],
      why_now: p.why_now, role_to_target: p.role_to_target, build_number: p.build_number,
      build_to_show: `Build ${p.build_number} · ${BUILDS[p.build_number - 1].name}: ${p.build_to_show}`,
      outreach_linkedin: p.outreach_linkedin, outreach_email: p.outreach_email,
      confidential_used: c.events.some((e) => e.confidential),
    }];
  });
}

export function toMarkdown(weekStart: string, companies: BriefCompany[], roll: Awaited<ReturnType<typeof storyRollup>>) {
  const section = (title: string, list: BriefCompany[]) =>
    `## ${title}\n\n` + list.map((c, i) => `### ${i + 1}. ${c.name} · score ${c.score}${c.view === "GCC" ? " · IN→UAE" : ""}
**Why now:** ${c.why_now}
**Role:** ${c.role_to_target}
**Build to show:** ${c.build_to_show}
**LinkedIn note:** ${c.outreach_linkedin}
**Email:**
${c.outreach_email.split("\n").map((l) => "> " + l).join("\n")}
Sources: ${c.links.slice(0, 4).join(" · ")}`).join("\n\n");
  return `# Market & Hiring Radar — week of ${weekStart}\n\n${section("India view", companies.filter((c) => c.view === "IN"))}\n\n${section("UAE / GCC view", companies.filter((c) => c.view === "GCC"))}\n\n## Story patterns of the week\n${roll.patterns.map((p) => `- ${p.tag} (${p.n})`).join("\n") || "- none yet"}\n\nBest examples:\n${roll.best.map((b) => `- [${b.title}](${b.url}) — built: ${b.tool_built ?? "?"}; landed: ${[b.role_landed, b.company_landed].filter(Boolean).join(" @ ") || "?"}. ${b.why_it_worked ?? ""}`).join("\n") || "- none yet"}\n`;
}

/** Generate and save the weekly brief (idempotent per week; re-running replaces it). */
export async function runBrief(stats: RunStats, opts: { send?: boolean } = {}) {
  const weekStart = mondayIST();
  const inRows = await getRadar({ market: "IN", limit: 8 });
  const gccRows = await getRadar({ market: "GCC", limit: 12 });
  const seen = new Set(inRows.map((r) => r.slug));
  const gcc = gccRows.filter((r) => !seen.has(r.slug)).slice(0, 7);
  // top up India so the total is 15 when GCC is thin
  const inTop = inRows.length + gcc.length < 15 ? await getRadar({ market: "IN", limit: 15 - gcc.length }) : inRows;

  const companies = [...(await pitchesFor(inTop, "IN", stats)), ...(await pitchesFor(gcc, "GCC", stats))];
  const roll = await storyRollup(30);
  const markdown = toMarkdown(weekStart, companies, roll);
  await query(
    `insert into briefs (week_start, markdown, payload) values ($1,$2,$3)
     on conflict (week_start) do update set markdown = excluded.markdown, payload = excluded.payload, created_at = now()`,
    [weekStart, markdown, JSON.stringify({ companies, stories: roll })],
  );
  stats.new = companies.length;
  if (opts.send !== false) {
    try { if (await sendEmail(`Market Radar — week of ${weekStart}`, markdown)) stats.emailed = true; }
    catch (e) { stats.errors.push(`email: ${(e as Error).message}`); }
  }
}
