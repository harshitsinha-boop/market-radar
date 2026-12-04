import { withRun, type RunStats } from "./runs";
import { runFunding } from "./ingest/funding";
import { runNewsletters } from "./ingest/newsletters";
import { runAtsDiscovery, runJobs, runJobBoardSignals } from "./ingest/jobs";
import { runStories } from "./ingest/stories";
import { runScore } from "./score";
import { runBrief } from "./brief";

export type JobParams = { days?: number; batch?: number };
type JobFn = (stats: RunStats, p: JobParams) => Promise<void>;

const need = (...vars: string[]) => {
  const missing = vars.filter((v) => !process.env[v]);
  if (missing.length) throw new SkipError(`missing env: ${missing.join(", ")}`);
};
class SkipError extends Error {}

/** Every job is batched + idempotent: it processes N items per call and the next call continues. */
export const JOBS: Record<string, JobFn> = {
  funding: async (s, p) => { need("DATABASE_URL"); await runFunding(s, { backfillDays: p.days, batch: p.batch }); },
  newsletters: async (s, p) => { need("GOOGLE_REFRESH_TOKEN", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GEMINI_API_KEY"); await runNewsletters(s, { days: p.days, batch: p.batch }); },
  "ats-discovery": async (s, p) => { await runAtsDiscovery(s, p.batch ?? 15); },
  jobs: async (s, p) => {
    await runJobs(s, p.batch ?? 25);
    if (process.env.SEARCH_API_KEY && process.env.GEMINI_API_KEY) await runJobBoardSignals(s);
  },
  stories: async (s, p) => { need("GEMINI_API_KEY"); await runStories(s, { days: p.days, batch: p.batch }); },
  score: async (s) => { await runScore(s); },
  brief: async (s) => { need("GEMINI_API_KEY"); await runBrief(s); },
};

const ALL_ORDER = ["funding", "newsletters", "ats-discovery", "jobs", "stories", "score"];

export async function runJob(job: string, params: JobParams = {}) {
  if (job === "all") {
    const results = [];
    for (const j of ALL_ORDER) results.push({ job: j, ...(await runOne(j, params)) });
    return { job: "all", results };
  }
  if (!JOBS[job]) throw new Error(`Unknown job "${job}". Valid: ${[...Object.keys(JOBS), "all"].join(", ")}`);
  return { job, ...(await runOne(job, params)) };
}

async function runOne(job: string, params: JobParams) {
  const r = await withRun(job, async (stats) => {
    try { await JOBS[job](stats, params); }
    catch (e) { if (e instanceof SkipError) stats.skipped = e.message; else throw e; }
  });
  return { runId: r.runId, stats: r.stats, error: r.error };
}
