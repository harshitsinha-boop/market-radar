import { query, queryOne } from "./db";
import { config } from "./config";

/** All read queries for the dashboard. In DEMO_MODE, confidential (The Ken–derived) rows are excluded everywhere. */
const demo = config.demoMode;
const evFilter = demo ? "and not coalesce(e.confidential,false)" : "";
// Hide companies known only through confidential sources in the demo snapshot.
const companyDemoFilter = demo
  ? `and (not exists (select 1 from funding_events x where x.company_id = s.id and x.confidential)
          or exists (select 1 from funding_events x where x.company_id = s.id and not coalesce(x.confidential,false)))`
  : "";

export type RadarFilters = { market?: string; sector?: string; stage?: string; newThisWeek?: boolean; limit?: number };

export type RadarRow = {
  id: string; name: string; slug: string; sector: string | null; stage: string | null; hq_country: string | null; corridor_flag: boolean;
  score: number; score_breakdown: Record<string, { points: number; max: number; why: string }>;
  open_roles: string; p0_roles: string; roles_meeting_bar: string; last_funding_on: string | null; max_round_usd: string | null;
  last_event: string | null; last_event_type: string | null; last_event_url: string | null; last_event_on: string | null; new_this_week: boolean;
  matched_roles: { title: string; url: string; market: string; pay_basis: string; pay_meets_bar: boolean }[] | null;
};

export async function getRadar(f: RadarFilters = {}): Promise<RadarRow[]> {
  const where: string[] = ["true"];
  const p: unknown[] = [];
  const add = (v: unknown) => (p.push(v), `$${p.length}`);
  if (f.market === "IN") where.push(`(s.hq_country = 'IN' or 'IN' = any(coalesce(s.markets,'{}')))`);
  if (f.market === "AE") where.push(`(s.uae_presence or 'AE' = any(coalesce(s.markets,'{}')) or s.corridor_flag)`);
  if (f.market === "GCC") where.push(`(s.corridor_flag or s.uae_presence or coalesce(s.markets,'{}') && array['AE','SA','QA','KW','BH','OM'])`);
  if (f.sector) where.push(`s.sector = ${add(f.sector)}`);
  if (f.stage) where.push(`s.stage = ${add(f.stage)}`);
  if (f.newThisWeek) where.push(`exists (select 1 from funding_events e where e.company_id = s.id and e.created_at > now() - interval '7 days' ${evFilter})`);
  return query<RadarRow>(
    `select s.id, s.name, s.slug, s.sector, s.stage, s.hq_country, s.corridor_flag, s.score, s.score_breakdown,
            s.open_roles, s.p0_roles, s.roles_meeting_bar, s.last_funding_on, s.max_round_usd,
            le.headline last_event, le.event_type last_event_type, le.source_url last_event_url, le.announced_on last_event_on,
            exists (select 1 from funding_events e where e.company_id = s.id and e.created_at > now() - interval '7 days' ${evFilter}) new_this_week,
            (select json_agg(r) from (select title, url, market, pay_basis, pay_meets_bar from job_posts j where j.company_id = s.id and j.active
                                      order by (role_bucket like 'P0%') desc, pay_meets_bar desc nulls last limit 3) r) matched_roles
     from company_scores s
     left join lateral (select headline, event_type, source_url, announced_on from funding_events e where e.company_id = s.id ${evFilter}
                        order by announced_on desc nulls last limit 1) le on true
     where ${where.join(" and ")} ${companyDemoFilter} and s.score > 0
     order by s.score desc, s.last_funding_on desc nulls last limit ${f.limit ?? 100}`,
    p,
  );
}

export async function getCompany(slug: string) {
  const company = await queryOne<RadarRow & { website: string | null; fit_notes: string | null; careers_url: string | null; markets: string[] | null; total_raised_usd: string | null; business_model: string | null; ats_type: string | null }>(
    "select * from company_scores s where s.slug = $1 " + companyDemoFilter, [slug],
  );
  if (!company) return null;
  const events = await query(
    `select e.* from funding_events e where e.company_id = $1 ${evFilter} order by announced_on desc nulls last`, [company.id],
  );
  const jobs = await query("select * from job_posts where company_id = $1 and active order by role_bucket, seniority", [company.id]);
  return { company, events, jobs };
}

export async function getFunding(f: { region?: string; type?: string; q?: string } = {}) {
  const where = ["true"]; const p: unknown[] = [];
  if (f.type) { p.push(f.type); where.push(`e.event_type = $${p.length}`); }
  if (f.region === "GCC") where.push(`(e.gcc_expansion or e.markets && array['AE','SA','QA','KW','BH','OM'])`);
  if (f.region === "IN") where.push(`e.hq_country = 'IN'`);
  if (f.q) { p.push(`%${f.q}%`); where.push(`(e.company_name ilike $${p.length} or e.headline ilike $${p.length})`); }
  return query(
    `select e.*, c.slug from funding_events e left join companies c on c.id = e.company_id
     where ${where.join(" and ")} ${evFilter} order by announced_on desc nulls last, e.id desc limit 200`, p,
  );
}

export async function getJobs(f: { bucket?: string; market?: string; barOnly?: boolean } = {}) {
  const where = ["j.active"]; const p: unknown[] = [];
  if (f.bucket) { p.push(f.bucket + "%"); where.push(`j.role_bucket like $${p.length}`); }
  if (f.market) { p.push(f.market); where.push(`j.market = $${p.length}`); }
  if (f.barOnly) where.push("j.pay_meets_bar");
  return query(
    `select j.*, c.slug from job_posts j left join companies c on c.id = j.company_id where ${where.join(" and ")}
     order by j.pay_meets_bar desc nulls last, (j.role_bucket like 'P0%') desc, j.posted_on desc nulls last limit 300`, p,
  );
}

export async function getStories() {
  return query("select * from stories where relevance >= 0.5 order by relevance desc, published_on desc nulls last limit 100");
}

export async function getBriefs() {
  return query<{ id: string; week_start: string; markdown: string; payload: unknown }>(
    "select id, week_start, markdown, payload from briefs order by week_start desc limit 20",
  );
}
