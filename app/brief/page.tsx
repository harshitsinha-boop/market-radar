import Link from "next/link";
import { revalidatePath } from "next/cache";
import { getBriefs } from "@/lib/queries";
import { query } from "@/lib/db";
import { config } from "@/lib/config";
import { day } from "@/lib/format";
import type { BriefCompany } from "@/lib/brief";

async function mark(formData: FormData) {
  "use server";
  if (config.demoMode) return;
  await query(
    `insert into brief_feedback (week_start, company_id, verdict) select $1, id, $3 from companies where slug = $2
     on conflict (week_start, company_id) do update set verdict = excluded.verdict, created_at = now()`,
    [String(formData.get("week")), String(formData.get("slug")), String(formData.get("verdict"))],
  );
  revalidatePath("/brief");
}

export default async function BriefPage({ searchParams }: { searchParams: Promise<{ week?: string }> }) {
  const { week } = await searchParams;
  const briefs = await getBriefs();
  const current = briefs.find((b) => day(b.week_start) === week) ?? briefs[0];
  if (!current) return <><h4>Weekly brief</h4><p className="text-body-secondary">No brief yet. It is generated Mondays 08:00 IST, or run it from Admin.</p></>;

  const weekStart = day(current.week_start);
  const all = ((current.payload as { companies?: BriefCompany[] })?.companies ?? []);
  // Demo snapshot: drop anything derived from confidential sources and never show outreach drafts.
  const companies = config.demoMode ? all.filter((c) => !c.confidential_used) : all;
  const verdicts = new Map((await query<{ slug: string; verdict: string }>(
    "select c.slug, f.verdict from brief_feedback f join companies c on c.id = f.company_id where f.week_start = $1", [weekStart],
  )).map((r) => [r.slug, r.verdict]));

  return (
    <div className="row g-3">
      <div className="col-lg-9">
        <h4>Weekly brief <span className="text-body-secondary fs-6">week of {weekStart}</span></h4>
        {(["IN", "GCC"] as const).map((view) => (
          <section key={view} className="mb-4">
            <h5>{view === "IN" ? "India view" : "UAE / GCC view"}</h5>
            {companies.filter((c) => c.view === view).map((c, i) => (
              <div className="card mb-3" key={c.slug}>
                <div className="card-header d-flex justify-content-between align-items-center">
                  <span><strong>{i + 1}. <Link href={`/company/${c.slug}`}>{c.name}</Link></strong> <span className="badge text-bg-secondary">{c.score}</span> {view === "GCC" && <span className="badge text-bg-warning">IN→UAE</span>}</span>
                  {!config.demoMode && (
                    <form action={mark} className="btn-group btn-group-sm">
                      <input type="hidden" name="week" value={weekStart} /><input type="hidden" name="slug" value={c.slug} />
                      {[["useful", "Useful"], ["already_known", "Known"], ["irrelevant", "Irrelevant"]].map(([v, l]) => (
                        <button key={v} name="verdict" value={v} className={`btn btn-outline-secondary${verdicts.get(c.slug) === v ? " active" : ""}`}>{l}</button>
                      ))}
                    </form>
                  )}
                </div>
                <div className="card-body small">
                  <p><strong>Why now:</strong> {c.why_now}</p>
                  <p><strong>Role:</strong> {c.role_to_target}</p>
                  <p><strong>Build to show:</strong> {c.build_to_show}</p>
                  {!config.demoMode && (<>
                    <p className="mb-1"><strong>LinkedIn note</strong></p><blockquote className="border-start ps-2">{c.outreach_linkedin}</blockquote>
                    <p className="mb-1"><strong>Email</strong></p><blockquote className="border-start ps-2 mb-0" style={{ whiteSpace: "pre-wrap" }}>{c.outreach_email}</blockquote>
                  </>)}
                </div>
              </div>
            ))}
          </section>
        ))}
        {!config.demoMode && (
          <details><summary>Raw markdown</summary><pre className="small bg-body p-3 mt-2" style={{ whiteSpace: "pre-wrap" }}>{current.markdown}</pre></details>
        )}
      </div>
      <div className="col-lg-3">
        <div className="card"><div className="card-header">Archive</div>
          <div className="list-group list-group-flush">
            {briefs.map((b) => {
              const w = day(b.week_start);
              return <Link key={b.id} href={`/brief?week=${w}`} className={`list-group-item list-group-item-action${w === weekStart ? " active" : ""}`}>{w}</Link>;
            })}
          </div></div>
      </div>
    </div>
  );
}
