import { getFunding } from "@/lib/queries";
import { usd, day } from "@/lib/format";
import { CompanyLink, Select } from "@/components/ui";

export default async function FundingPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const rows = await getFunding({ region: sp.region, type: sp.type, q: sp.q });
  return (
    <>
      <div className="d-flex justify-content-between align-items-center mb-3 flex-wrap gap-2">
        <h4 className="mb-0">Funding &amp; expansion <span className="text-body-secondary fs-6">{rows.length} events</span></h4>
        <form className="d-flex gap-2">
          <input name="q" defaultValue={sp.q} placeholder="Search company / headline" className="form-control form-control-sm" />
          <Select name="region" value={sp.region} label="All regions" options={[["IN", "India HQ"], ["GCC", "GCC touch"]]} />
          <Select name="type" value={sp.type} label="All types" options={["funding", "expansion", "launch", "acquisition", "partnership"].map((t) => [t, t])} />
          <button className="btn btn-sm btn-primary">Filter</button>
        </form>
      </div>
      <div className="card"><div className="table-responsive">
        <table className="table table-hover table-dense mb-0">
          <thead><tr><th>Date</th><th>Company</th><th>Event</th><th>Amount</th><th>Investors / cities</th><th>Sources</th></tr></thead>
          <tbody>
            {rows.map((e) => (
              <tr key={String(e.id)}>
                <td className="text-nowrap">{day(e.announced_on as string)}</td>
                <td><CompanyLink slug={e.slug as string} name={String(e.company_name)} /></td>
                <td><span className="badge text-bg-light border me-1">{String(e.event_type)}</span>{e.round ? String(e.round) : ""}{e.gcc_expansion ? <span className="badge text-bg-warning ms-1">GCC</span> : null}
                  <div className="small text-body-secondary">{String(e.summary ?? "")}</div></td>
                <td className="text-nowrap">{e.amount_usd ? usd(e.amount_usd as number) : (e.amount_raw as string) ?? "—"}</td>
                <td className="small">{((e.investors as string[]) ?? []).slice(0, 3).join(", ")}{((e.expansion_cities as string[]) ?? []).length ? ` → ${(e.expansion_cities as string[]).join(", ")}` : ""}</td>
                <td className="small text-nowrap">
                  <a href={String(e.source_url)} target="_blank" rel="noreferrer">{String(e.source_name)}</a>
                  {((e.other_sources as string[]) ?? []).map((u, i) => <a key={u} className="ms-1" href={u} target="_blank" rel="noreferrer">+{i + 1}</a>)}
                </td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={6} className="text-center text-body-secondary py-4">No events yet.</td></tr>}
          </tbody>
        </table>
      </div></div>
    </>
  );
}
