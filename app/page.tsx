import { query } from "@/lib/db";

export default async function RadarPage() {
  const [counts] = await query<{ companies: string; events: string; jobs: string }>(
    `select (select count(*) from companies) companies,
            (select count(*) from funding_events) events,
            (select count(*) from job_posts where active) jobs`,
  );
  return (
    <>
      <h4 className="mb-3">Radar</h4>
      <div className="row g-3">
        {Object.entries(counts).map(([k, v]) => (
          <div className="col-sm-4" key={k}>
            <div className="card"><div className="card-body">
              <div className="text-body-secondary text-uppercase small">{k}</div>
              <div className="fs-3 fw-semibold">{v}</div>
            </div></div>
          </div>
        ))}
      </div>
    </>
  );
}
