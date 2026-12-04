import { getStories } from "@/lib/queries";
import { storyRollup } from "@/lib/ingest/stories";
import { day } from "@/lib/format";

export default async function StoriesPage() {
  const [stories, roll] = await Promise.all([getStories(), storyRollup(365)]);
  return (
    <>
      <h4 className="mb-3">Built it → got hired <span className="text-body-secondary fs-6">{stories.length} stories</span></h4>
      <div className="row g-3 mb-3">
        <div className="col-lg-4"><div className="card"><div className="card-header">Top patterns</div>
          <ul className="list-group list-group-flush">
            {roll.patterns.map((p) => <li key={p.tag} className="list-group-item d-flex justify-content-between">{p.tag}<span className="badge text-bg-secondary">{p.n}</span></li>)}
            {!roll.patterns.length && <li className="list-group-item text-body-secondary">No stories yet.</li>}
          </ul></div></div>
        <div className="col-lg-8"><div className="card"><div className="table-responsive">
          <table className="table table-hover table-dense mb-0">
            <thead><tr><th>Story</th><th>Built</th><th>Landed</th><th>Why it worked</th><th>Patterns</th></tr></thead>
            <tbody>
              {stories.map((s) => (
                <tr key={String(s.id)}>
                  <td style={{ maxWidth: 260 }}><a href={String(s.url)} target="_blank" rel="noreferrer">{String(s.title)}</a><div className="small text-body-secondary">{String(s.platform)} · {day(s.published_on as string)}</div></td>
                  <td>{String(s.tool_built ?? "—")}</td>
                  <td>{[s.role_landed, s.company_landed].filter(Boolean).join(" @ ") || "—"}</td>
                  <td className="small">{String(s.why_it_worked ?? "")}</td>
                  <td>{((s.pattern_tags as string[]) ?? []).map((t) => <span key={t} className="badge text-bg-light border me-1">{t}</span>)}</td>
                </tr>
              ))}
              {!stories.length && <tr><td colSpan={5} className="text-center text-body-secondary py-4">No stories mined yet.</td></tr>}
            </tbody>
          </table></div></div></div>
      </div>
    </>
  );
}
