import { getJobs } from "@/lib/queries";
import { money, day, SENIORITY_LABEL } from "@/lib/format";
import { CompanyLink, BucketBadge, MarketBadge, PayBadge, Select } from "@/components/ui";

export default async function JobsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const rows = await getJobs({ bucket: sp.bucket, market: sp.market, barOnly: sp.bar === "1" });
  return (
    <>
      <div className="d-flex justify-content-between align-items-center mb-3 flex-wrap gap-2">
        <h4 className="mb-0">Open roles <span className="text-body-secondary fs-6">{rows.length} · manager+ only · pay is <em>posted</em> or <em>estimated</em>, always labelled</span></h4>
        <form className="d-flex gap-2 align-items-center">
          <Select name="bucket" value={sp.bucket} label="P0 + P1" options={[["P0", "P0 only"], ["P1", "P1 only"]]} />
          <Select name="market" value={sp.market} label="All markets" options={[["IN", "India"], ["AE", "UAE"], ["GCC", "GCC"], ["REMOTE", "Remote"]]} />
          <label className="form-check-label small"><input type="checkbox" name="bar" value="1" defaultChecked={sp.bar === "1"} className="form-check-input me-1" />Meets pay bar</label>
          <button className="btn btn-sm btn-primary">Filter</button>
        </form>
      </div>
      <div className="card"><div className="table-responsive">
        <table className="table table-hover table-dense mb-0">
          <thead><tr><th>Role</th><th>Company</th><th>Bucket</th><th>Level</th><th>Market</th><th>Pay</th><th>Posted</th></tr></thead>
          <tbody>
            {rows.map((j) => (
              <tr key={String(j.id)}>
                <td style={{ maxWidth: 340 }}><a href={String(j.url)} target="_blank" rel="noreferrer">{String(j.title)}</a><div className="small text-body-secondary">{String(j.location ?? "")}</div></td>
                <td><CompanyLink slug={j.slug as string} name={String(j.company_name)} /></td>
                <td><BucketBadge bucket={j.role_bucket as string} /></td>
                <td>{SENIORITY_LABEL[j.seniority as string] ?? ""}</td>
                <td><MarketBadge market={j.market as string} /></td>
                <td className="text-nowrap">{money(j.salary_min as number, j.salary_max as number, j.currency as string)} <PayBadge basis={j.pay_basis as string} meets={j.pay_meets_bar as boolean} /></td>
                <td className="text-nowrap">{day(j.posted_on as string)}</td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={7} className="text-center text-body-secondary py-4">No roles yet.</td></tr>}
          </tbody>
        </table>
      </div></div>
    </>
  );
}
