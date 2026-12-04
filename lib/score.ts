import { query } from "./db";
import type { RunStats } from "./runs";

/**
 * Scoring itself lives in SQL (view `company_scores`, db/migrations/001_additions.sql) so that every consumer —
 * dashboard, brief, evals — reads the same number plus `score_breakdown` (JSON explaining each component).
 * Weights (max 110): funding recency 30 · round size 15 · stage 10 · India→UAE corridor 15 ·
 * matched open roles 20 · pay bar met 10 · experience fit 10.
 *
 * This job refreshes the derived inputs the view reads.
 */
const ROUND_TO_STAGE: [RegExp, string][] = [
  [/series [c-z]|pre-ipo|ipo|public/i, "series_c_plus"],
  [/series b/i, "series_b"],
  [/series a|pre-series a/i, "series_a"],
  [/seed|angel|pre-seed/i, "seed"],
];

export async function runScore(stats: RunStats) {
  // 1. infer stage from the most recent funding round where unknown
  const rows = await query<{ id: string; last_round: string }>(
    `select c.id, (array_agg(e.round order by e.announced_on desc nulls last))[1] as last_round
     from companies c join funding_events e on e.company_id = c.id and e.event_type = 'funding' and e.round is not null
     where c.stage is null or c.stage = 'unknown' group by c.id`,
  );
  for (const r of rows) {
    const stage = ROUND_TO_STAGE.find(([re]) => re.test(r.last_round))?.[1];
    if (stage) { await query("update companies set stage = $2 where id = $1", [r.id, stage]); stats.new++; }
  }
  // 2. UAE presence from live UAE roles
  await query(`update companies set uae_presence = true where id in (select company_id from job_posts where active and market = 'AE')`);
  // 3. total raised from deduped funding events
  await query(
    `update companies c set total_raised_usd = s.total from
       (select company_id, sum(amount_usd) total from funding_events where event_type = 'funding' and amount_usd is not null group by company_id) s
     where s.company_id = c.id`,
  );
  const [{ n }] = await query<{ n: string }>("select count(*) n from company_scores where score > 0");
  stats.fetched = Number(n);
}
