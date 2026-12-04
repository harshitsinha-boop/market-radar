import { query } from "./db";

export type RunStats = {
  fetched: number;
  new: number;
  deduped: number;
  llm_calls: number;
  tokens_in: number;
  tokens_out: number;
  errors: string[];
  [k: string]: unknown;
};

export const emptyStats = (): RunStats => ({
  fetched: 0, new: 0, deduped: 0, llm_calls: 0, tokens_in: 0, tokens_out: 0, errors: [],
});

/** Wraps a job: inserts a `runs` row, runs fn(stats), writes stats/error on completion. */
export async function withRun<T>(job: string, fn: (stats: RunStats) => Promise<T>): Promise<{ runId: number; stats: RunStats; result?: T; error?: string }> {
  const [row] = await query<{ id: string }>("insert into runs (job, started_at) values ($1, now()) returning id", [job]);
  const runId = Number(row.id);
  const stats = emptyStats();
  let result: T | undefined;
  let error: string | undefined;
  try {
    result = await fn(stats);
  } catch (e) {
    error = (e as Error).message;
    stats.errors.push(error);
  }
  await query("update runs set finished_at = now(), stats = $2, error = $3 where id = $1", [runId, JSON.stringify(stats), error ?? null]);
  return { runId, stats, result, error };
}
