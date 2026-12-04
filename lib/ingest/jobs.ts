import { z } from "zod";
import { query } from "../db";
import { FETCHERS, discoverAts, type AtsType } from "../ats";
import { classifyTitle, marketOf, LlmTitleClass, type RoleBucket, type Seniority } from "../classify";
import { estimatePay, parseSalaryText, type Pay } from "../pay";
import { llm, extractModel } from "../llm";
import { searchProvider } from "../search";
import { upsertCompany } from "../companies";
import type { RunStats } from "../runs";

/** ATS discovery: find a public job board for companies that don't have one yet (capped per run). */
export async function runAtsDiscovery(stats: RunStats, cap = 15) {
  const rows = await query<{ id: string; name: string; website: string | null }>(
    `select id, name, website from companies
     where ats_type is null and (last_checked_jobs_at is null or last_checked_jobs_at < now() - interval '14 days')
     order by last_checked_jobs_at nulls first, id limit $1`,
    [cap],
  );
  for (const c of rows) {
    stats.fetched++;
    try {
      const hit = await discoverAts(c.name, c.website);
      if (hit) {
        await query("update companies set ats_type=$2, ats_slug=$3, careers_url=$4, last_checked_jobs_at=now(), updated_at=now() where id=$1", [c.id, hit.type, hit.slug, hit.careersUrl]);
        stats.new++;
      } else {
        await query("update companies set last_checked_jobs_at = now() where id = $1", [c.id]);
      }
    } catch (e) {
      stats.errors.push(`ats-discovery ${c.name}: ${(e as Error).message}`);
    }
  }
}

async function resolveBucket(title: string, stats: RunStats): Promise<{ bucket: RoleBucket; seniority: Seniority } | null> {
  const c = classifyTitle(title);
  if (c.excluded || !c.seniority) return null;
  if (c.bucket) return { bucket: c.bucket, seniority: c.seniority };
  if (!c.ambiguous || !process.env.GEMINI_API_KEY) return null;
  try {
    const { data } = await llm().json({
      model: extractModel(),
      system: "Classify a job title into one bucket: P0_partnerships (partnerships/alliances/channel/BD), P0_revenue (sales/revenue/accounts/customer success/GM), P1_founders_office (chief of staff/strategy/bizops), P1_growth (growth/monetisation/lifecycle/performance marketing), or none.",
      prompt: `Title: ${title}`,
      schema: LlmTitleClass,
      stats,
    });
    return data.bucket !== "none" && data.confidence >= 0.6 ? { bucket: data.bucket, seniority: c.seniority } : null;
  } catch {
    return null;
  }
}

async function saveJob(
  c: { id: string; name: string; stage: string | null },
  j: { title: string; location: string; url: string; postedOn: string | null; pay: Pay | null },
  bucket: RoleBucket, seniority: Seniority, source: string,
) {
  const market = marketOf(j.location);
  const pay = j.pay ?? estimatePay(market, seniority, bucket, c.stage);
  await query(
    `insert into job_posts (company_id, company_name, title, role_bucket, seniority, location, market, salary_min, salary_max, currency, pay_basis, pay_meets_bar, url, posted_on, source, active, salary_text, last_seen_at)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,true,$16,now())
     on conflict (url) do update set active = true, last_seen_at = now(), title = excluded.title, location = excluded.location, market = excluded.market,
       role_bucket = excluded.role_bucket, seniority = excluded.seniority, salary_min = excluded.salary_min, salary_max = excluded.salary_max,
       currency = excluded.currency, pay_basis = excluded.pay_basis, pay_meets_bar = excluded.pay_meets_bar, salary_text = excluded.salary_text`,
    [c.id, c.name, j.title, bucket, seniority, j.location, market, pay.min, pay.max, pay.currency, pay.basis, pay.meetsBar, j.url, j.postedOn, source, pay.text],
  );
}

/** ATS ingestion: batched, resumable (oldest-checked companies first). Jobs missing from the latest fetch → active=false. */
export async function runJobs(stats: RunStats, batch = 25) {
  const companies = await query<{ id: string; name: string; stage: string | null; ats_type: AtsType; ats_slug: string }>(
    "select id, name, stage, ats_type, ats_slug from companies where ats_type is not null order by last_checked_jobs_at nulls first, id limit $1",
    [batch],
  );
  for (const c of companies) {
    const startedAt = new Date();
    try {
      const jobs = await FETCHERS[c.ats_type](c.ats_slug);
      if (!jobs) { stats.errors.push(`jobs ${c.name}: ${c.ats_type}/${c.ats_slug} returned nothing`); continue; }
      stats.fetched += jobs.length;
      for (const j of jobs) {
        const r = await resolveBucket(j.title, stats);
        if (!r || !j.url) continue;
        await saveJob(c, j, r.bucket, r.seniority, c.ats_type);
        stats.new++;
      }
      await query("update job_posts set active = false where company_id = $1 and source = $2 and (last_seen_at is null or last_seen_at < $3)", [c.id, c.ats_type, startedAt]);
    } catch (e) {
      stats.errors.push(`jobs ${c.name}: ${(e as Error).message}`);
    } finally {
      await query("update companies set last_checked_jobs_at = now() where id = $1", [c.id]);
    }
  }
}

const BoardHit = z.object({
  is_job: z.boolean(),
  company: z.string().nullable(),
  title: z.string(),
  location: z.string().nullable(),
  salary_text: z.string().nullable().describe("Salary as written in the snippet, else null"),
});

const BOARDS: { domain: string; q: string }[] = [
  { domain: "michaelpage.ae", q: "partnerships OR sales OR revenue head manager UAE" },
  { domain: "cooperfitch.ae", q: "commercial OR business development director UAE" },
  { domain: "hays.ae", q: "sales OR business development manager UAE" },
  { domain: "iimjobs.com", q: "partnerships OR key accounts OR chief of staff head" },
  { domain: "instahyre.com", q: "business development OR partnerships lead" },
  { domain: "wellfound.com", q: "partnerships OR revenue OR chief of staff OR growth head India UAE" },
];

/** Recruiter / job-board signals via the search API only (titles/snippets/URLs — no scraping of these sites). */
export async function runJobBoardSignals(stats: RunStats) {
  const provider = searchProvider();
  for (const b of BOARDS) {
    try {
      const hits = await provider.search({ query: b.q, days: 30, domains: [b.domain], limit: 10 });
      for (const h of hits) {
        stats.fetched++;
        const { data } = await llm().json({
          model: extractModel(),
          system: "Extract job posting facts from a search result. If it is not a single job posting, is_job=false. Never invent salary.",
          prompt: `URL: ${h.url}\nTitle: ${h.title}\nSnippet: ${h.snippet}`,
          schema: BoardHit,
          stats,
        });
        if (!data.is_job || !data.company) continue;
        const r = await resolveBucket(data.title, stats);
        if (!r) continue;
        const companyId = await upsertCompany(data.company);
        const [c] = await query<{ id: string; name: string; stage: string | null }>("select id, name, stage from companies where id = $1", [companyId]);
        const market = marketOf(data.location);
        await saveJob(c, { title: data.title, location: data.location ?? "", url: h.url, postedOn: h.publishedAt?.toISOString().slice(0, 10) ?? null, pay: parseSalaryText(data.salary_text, market) }, r.bucket, r.seniority, `board:${b.domain}`);
        stats.new++;
      }
    } catch (e) {
      stats.errors.push(`board ${b.domain}: ${(e as Error).message}`);
    }
  }
}
