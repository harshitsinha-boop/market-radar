import Link from "next/link";
import { revalidatePath } from "next/cache";
import { query } from "@/lib/db";
import { runJob } from "@/lib/jobs";
import { SOURCES } from "@/lib/sources";

export const maxDuration = 300;

async function runNow(formData: FormData) {
  "use server";
  await runJob(String(formData.get("job")));
  revalidatePath("/admin");
}

const JOB_LIST = ["funding", "newsletters", "ats-discovery", "jobs", "stories", "score", "brief", "all"];

export default async function AdminPage() {
  const [runs, health, ats, evals] = await Promise.all([
    query<{ id: string; job: string; started_at: string; finished_at: string | null; stats: Record<string, unknown> | null; error: string | null }>(
      "select id, job, started_at, finished_at, stats, error from runs order by started_at desc limit 30"),
    query<{ source: string; n: string; newest: string | null }>(
      "select source, count(*) n, max(published_at) newest from articles group by source order by newest desc nulls last"),
    query<{ total: string; with_ats: string }>("select count(*) total, count(ats_type) with_ats from companies"),
    query<{ metric: string; value: string; run_at: string }>(
      "select distinct on (metric) metric, value, run_at from eval_results order by metric, run_at desc"),
  ]);
  const healthBySource = new Map(health.map((h) => [h.source, h]));

  return (
    <>
      <h4 className="mb-3">Admin</h4>
      <div className="card mb-3"><div className="card-header">Run now</div><div className="card-body">
        <form action={runNow} className="d-flex gap-2 flex-wrap">
          {JOB_LIST.map((j) => <button key={j} name="job" value={j} className="btn btn-sm btn-outline-primary">{j}</button>)}
        </form>
        <div className="small text-body-secondary mt-2">Each job is batched: run again to continue. Jobs with missing env vars record a “skipped” reason instead of failing.</div>
      </div></div>

      <div className="row g-3 mb-3">
        <div className="col-lg-7"><div className="card"><div className="card-header">Source health</div>
          <table className="table table-sm table-dense mb-0"><thead><tr><th>Source</th><th>Articles</th><th>Newest</th></tr></thead><tbody>
            {SOURCES.filter((s) => s.type === "rss").map((s) => {
              const h = healthBySource.get(s.name);
              const stale = !h?.newest || Date.now() - new Date(h.newest).getTime() > 30 * 86400_000;
              return <tr key={s.name}><td>{s.name} <span className="badge text-bg-light border">{s.region}</span></td><td>{h?.n ?? 0}</td><td>{h?.newest ? new Date(h.newest).toISOString().slice(0, 10) : "—"} {stale && <span className="badge text-bg-warning">stale</span>}</td></tr>;
            })}
            {health.filter((h) => h.source.startsWith("search:")).map((h) => <tr key={h.source}><td>{h.source}</td><td>{h.n}</td><td>{h.newest ? new Date(h.newest).toISOString().slice(0, 10) : "—"}</td></tr>)}
          </tbody></table>
          <div className="card-footer small text-body-secondary">ATS coverage: {ats[0]?.with_ats}/{ats[0]?.total} companies have a discovered job board. Dead-feed notes live in <code>lib/sources.ts</code>.</div>
        </div></div>
        <div className="col-lg-5"><div className="card"><div className="card-header d-flex justify-content-between">Evals <Link href="/admin/label" className="small">Label data →</Link></div>
          <table className="table table-sm table-dense mb-0"><tbody>
            {evals.map((e) => <tr key={e.metric}><td>{e.metric}</td><td className="text-end fw-semibold">{Number(e.value).toFixed(3)}</td></tr>)}
            {!evals.length && <tr><td className="text-body-secondary">No eval run yet — <code>npm run eval</code>.</td></tr>}
          </tbody></table></div></div>
      </div>

      <div className="card"><div className="card-header">Run history</div><div className="table-responsive">
        <table className="table table-sm table-dense mb-0"><thead><tr><th>#</th><th>Job</th><th>Started</th><th>Fetched</th><th>New</th><th>Deduped</th><th>LLM calls</th><th>Tokens in/out</th><th>Notes</th></tr></thead><tbody>
          {runs.map((r) => {
            const s = (r.stats ?? {}) as Record<string, unknown>;
            const errs = (s.errors as string[] | undefined) ?? [];
            return (
              <tr key={r.id} className={r.error ? "table-danger" : ""}>
                <td>{r.id}</td><td>{r.job}</td><td className="text-nowrap">{new Date(r.started_at).toISOString().replace("T", " ").slice(0, 16)}</td>
                <td>{String(s.fetched ?? "")}</td><td>{String(s.new ?? "")}</td><td>{String(s.deduped ?? "")}</td><td>{String(s.llm_calls ?? "")}</td>
                <td>{String(s.tokens_in ?? 0)} / {String(s.tokens_out ?? 0)}</td>
                <td className="small">{r.error ?? (s.skipped ? `skipped: ${s.skipped}` : null) ?? ""}{errs.length > 0 && <details><summary>{errs.length} error(s)</summary>{errs.slice(0, 10).map((e, i) => <div key={i}>{e}</div>)}</details>}</td>
              </tr>
            );
          })}
          {!runs.length && <tr><td colSpan={9} className="text-center text-body-secondary py-3">No runs yet.</td></tr>}
        </tbody></table>
      </div></div>
    </>
  );
}
