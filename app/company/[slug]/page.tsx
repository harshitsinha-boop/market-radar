import Link from "next/link";
import { notFound } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getCompany, getBriefs } from "@/lib/queries";
import { query } from "@/lib/db";
import { config } from "@/lib/config";
import { usd, day, money, SENIORITY_LABEL } from "@/lib/format";
import { ScoreCell, PayBadge, BucketBadge, MarketBadge } from "@/components/ui";
import type { BriefCompany } from "@/lib/brief";

async function saveNotes(formData: FormData) {
  "use server";
  if (config.demoMode) return;
  const slug = String(formData.get("slug"));
  await query("update companies set fit_notes = $2, updated_at = now() where slug = $1", [slug, String(formData.get("notes") ?? "")]);
  revalidatePath(`/company/${slug}`);
}

export default async function CompanyPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const data = await getCompany(slug);
  if (!data) notFound();
  const { company: c, events, jobs } = data;

  let pitch: BriefCompany | undefined;
  if (!config.demoMode) {
    const briefs = await getBriefs();
    pitch = (briefs[0]?.payload as { companies?: BriefCompany[] } | undefined)?.companies?.find((x) => x.slug === slug);
  }

  return (
    <>
      <div className="mb-3">
        <Link href="/" className="small">← Radar</Link>
        <h4 className="mt-1 mb-1">{c.name} {c.corridor_flag && <span className="badge text-bg-warning fs-6">IN→UAE</span>}</h4>
        <div className="text-body-secondary small">
          {[c.sector, c.stage, c.hq_country, c.business_model, c.total_raised_usd ? `raised ${usd(c.total_raised_usd)}` : null].filter(Boolean).join(" · ")}
          {c.website && <> · <a href={c.website} target="_blank" rel="noreferrer">website</a></>}
          {c.careers_url && <> · <a href={c.careers_url} target="_blank" rel="noreferrer">careers</a></>}
        </div>
      </div>

      <div className="row g-3">
        <div className="col-lg-4">
          <div className="card mb-3"><div className="card-header">Score <ScoreCell score={c.score} breakdown={c.score_breakdown} /></div>
            <table className="table table-sm mb-0 small"><tbody>
              {Object.entries(c.score_breakdown).map(([k, v]) => (
                <tr key={k}><td className="text-body-secondary">{k.replace(/_/g, " ")}</td><td className="fw-semibold text-end">{v.points}/{v.max}</td><td className="text-body-secondary">{v.why}</td></tr>
              ))}
            </tbody></table>
          </div>

          {!config.demoMode && (
            <div className="card"><div className="card-header">Notes</div><div className="card-body">
              <form action={saveNotes}>
                <input type="hidden" name="slug" value={slug} />
                <textarea name="notes" defaultValue={c.fit_notes ?? ""} className="form-control form-control-sm mb-2" rows={4} />
                <button className="btn btn-sm btn-outline-primary">Save</button>
              </form>
            </div></div>
          )}
        </div>

        <div className="col-lg-8">
          {pitch && (
            <div className="card mb-3 border-primary"><div className="card-header">This week&apos;s pitch</div><div className="card-body small">
              <p><strong>Why now:</strong> {pitch.why_now}</p>
              <p><strong>Role:</strong> {pitch.role_to_target}</p>
              <p><strong>Build to show:</strong> {pitch.build_to_show}</p>
              <p className="mb-1"><strong>LinkedIn note:</strong></p><blockquote className="border-start ps-2">{pitch.outreach_linkedin}</blockquote>
              <p className="mb-1"><strong>Email:</strong></p><blockquote className="border-start ps-2" style={{ whiteSpace: "pre-wrap" }}>{pitch.outreach_email}</blockquote>
            </div></div>
          )}

          <div className="card mb-3"><div className="card-header">Open roles ({jobs.length})</div>
            <table className="table table-sm table-dense mb-0"><tbody>
              {jobs.map((j) => (
                <tr key={String(j.id)}>
                  <td><a href={String(j.url)} target="_blank" rel="noreferrer">{String(j.title)}</a></td>
                  <td><BucketBadge bucket={j.role_bucket as string} /></td>
                  <td>{SENIORITY_LABEL[j.seniority as string] ?? String(j.seniority)}</td>
                  <td><MarketBadge market={j.market as string} /></td>
                  <td className="text-nowrap">{money(j.salary_min as number, j.salary_max as number, j.currency as string)} <PayBadge basis={j.pay_basis as string} meets={j.pay_meets_bar as boolean} /></td>
                </tr>
              ))}
              {!jobs.length && <tr><td className="text-body-secondary">No open P0/P1 role — pitch the role.</td></tr>}
            </tbody></table>
          </div>

          <div className="card"><div className="card-header">Event timeline</div>
            <ul className="list-group list-group-flush small">
              {events.map((e) => (
                <li className="list-group-item" key={String(e.id)}>
                  <span className="badge text-bg-light border me-2">{String(e.event_type)}</span>
                  <strong>{day(e.announced_on as string)}</strong> · <a href={String(e.source_url)} target="_blank" rel="noreferrer">{String(e.headline)}</a>
                  {e.amount_usd ? <> · {usd(e.amount_usd as number)} {e.round ? `(${e.round})` : ""}</> : null}
                  <div className="text-body-secondary">{String(e.summary ?? "")}</div>
                </li>
              ))}
              {!events.length && <li className="list-group-item text-body-secondary">No events tracked.</li>}
            </ul>
          </div>
        </div>
      </div>
    </>
  );
}
