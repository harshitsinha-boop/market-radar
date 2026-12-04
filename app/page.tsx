import Link from "next/link";
import { getRadar } from "@/lib/queries";
import { usd, day } from "@/lib/format";
import { ScoreCell, PayBadge, Select } from "@/components/ui";
import { SECTORS, STAGES } from "@/lib/config";

export default async function RadarPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const rows = await getRadar({ market: sp.market, sector: sp.sector, stage: sp.stage, newThisWeek: sp.new === "1" });

  return (
    <>
      <div className="d-flex align-items-center justify-content-between mb-3 flex-wrap gap-2">
        <h4 className="mb-0">Radar <span className="text-body-secondary fs-6">{rows.length} companies · click a score to see why</span></h4>
        <form className="d-flex gap-2 align-items-center flex-wrap">
          <Select name="market" value={sp.market} label="All markets" options={[["IN", "India"], ["AE", "UAE"], ["GCC", "UAE + GCC corridor"]]} />
          <Select name="sector" value={sp.sector} label="All sectors" options={SECTORS.map((s) => [s, s])} />
          <Select name="stage" value={sp.stage} label="All stages" options={STAGES.map((s) => [s, s])} />
          <label className="form-check-label small"><input type="checkbox" name="new" value="1" defaultChecked={sp.new === "1"} className="form-check-input me-1" />New this week</label>
          <button className="btn btn-sm btn-primary">Filter</button>
        </form>
      </div>
      <div className="card">
        <div className="table-responsive">
          <table className="table table-hover table-dense mb-0">
            <thead><tr><th>Score</th><th>Company</th><th>Why now</th><th>Matched roles</th><th></th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td style={{ width: 90 }}><ScoreCell score={r.score} breakdown={r.score_breakdown} /></td>
                  <td>
                    <Link href={`/company/${r.slug}`} className="fw-semibold">{r.name}</Link>
                    <div className="small text-body-secondary">{[r.sector, r.stage, r.hq_country].filter(Boolean).join(" · ")}</div>
                  </td>
                  <td style={{ maxWidth: 360 }}>
                    {r.last_event ? (
                      <>
                        <a href={r.last_event_url ?? "#"} target="_blank" rel="noreferrer">{r.last_event}</a>
                        <div className="small text-body-secondary">{r.last_event_type} · {day(r.last_event_on)}{r.max_round_usd ? ` · ${usd(r.max_round_usd)}` : ""}</div>
                      </>
                    ) : <span className="text-body-secondary">No event yet — pitch-led</span>}
                  </td>
                  <td>
                    {r.matched_roles?.length ? r.matched_roles.map((j) => (
                      <div key={j.url} className="d-flex gap-1 align-items-center">
                        <a href={j.url} target="_blank" rel="noreferrer" className="text-truncate" style={{ maxWidth: 240 }}>{j.title}</a>
                        <PayBadge basis={j.pay_basis} meets={j.pay_meets_bar} />
                      </div>
                    )) : <span className="text-body-secondary small">no open role</span>}
                  </td>
                  <td className="text-nowrap">
                    {r.corridor_flag && <span className="badge text-bg-warning me-1">IN→UAE</span>}
                    {r.new_this_week && <span className="badge text-bg-danger">new</span>}
                  </td>
                </tr>
              ))}
              {!rows.length && <tr><td colSpan={5} className="text-center text-body-secondary py-4">No companies yet. Run the ingestion jobs from <Link href="/admin">Admin</Link>.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
