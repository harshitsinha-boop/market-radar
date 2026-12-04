import Link from "next/link";
import { revalidatePath } from "next/cache";
import { query } from "@/lib/db";

async function labelArticle(formData: FormData) {
  "use server";
  const ref = String(formData.get("ref"));
  const fields = ["company", "round", "amount_usd", "investors", "gcc_expansion"];
  for (const f of fields) {
    const v = String(formData.get(f) ?? "").trim();
    // empty field = "not labelled", so the eval ignores it
    if (v !== "") await query(
      "insert into eval_labels (item_type, item_ref, field, expected) values ('article',$1,$2,$3) on conflict (item_type, item_ref, field) do update set expected = excluded.expected",
      [ref, f, v],
    );
  }
  await query("insert into eval_labels (item_type, item_ref, field, expected) values ('article',$1,'_done','1') on conflict do nothing", [ref]);
  revalidatePath("/admin/label");
}

async function labelTitle(formData: FormData) {
  "use server";
  await query(
    "insert into eval_labels (item_type, item_ref, field, expected) values ('title',$1,'bucket',$2) on conflict (item_type, item_ref, field) do update set expected = excluded.expected",
    [String(formData.get("ref")), String(formData.get("bucket"))],
  );
  revalidatePath("/admin/label");
}

export default async function LabelPage() {
  const articles = await query<{ item_ref: string; expected: string }>(
    `select item_ref, expected from eval_labels c where item_type = 'article' and field = '_candidate'
     and not exists (select 1 from eval_labels d where d.item_type = 'article' and d.item_ref = c.item_ref and d.field = '_done') order by id limit 5`);
  const titles = await query<{ item_ref: string }>(
    `select item_ref from eval_labels c where item_type = 'title' and field = '_candidate'
     and not exists (select 1 from eval_labels d where d.item_type = 'title' and d.item_ref = c.item_ref and d.field = 'bucket') order by id limit 15`);
  const [counts] = await query<{ a: string; t: string }>(
    "select count(*) filter (where item_type='article' and field='_done') a, count(*) filter (where item_type='title' and field='bucket') t from eval_labels");

  return (
    <>
      <Link href="/admin" className="small">← Admin</Link>
      <h4 className="mt-1">Label data for evals <span className="text-body-secondary fs-6">{counts.a}/50 articles · {counts.t}/100 titles labelled</span></h4>
      <p className="small text-body-secondary">Generate candidates with <code>npm run eval:export</code>. Leave a field blank to skip it (it won&apos;t be scored). Investors are separated by <code>|</code>.</p>

      <h5 className="mt-4">Funding extraction</h5>
      {articles.map((a) => {
        const c = JSON.parse(a.expected) as { title: string; summary: string; source: string };
        return (
          <form action={labelArticle} key={a.item_ref} className="card mb-3"><div className="card-body">
            <input type="hidden" name="ref" value={a.item_ref} />
            <div><a href={a.item_ref} target="_blank" rel="noreferrer" className="fw-semibold">{c.title}</a> <span className="badge text-bg-light border">{c.source}</span></div>
            <p className="small text-body-secondary mt-1">{c.summary}</p>
            <div className="row g-2">
              <div className="col-md-3"><input name="company" placeholder="company" className="form-control form-control-sm" /></div>
              <div className="col-md-2"><input name="round" placeholder="round (Series A)" className="form-control form-control-sm" /></div>
              <div className="col-md-2"><input name="amount_usd" placeholder="amount USD (0=none)" className="form-control form-control-sm" /></div>
              <div className="col-md-3"><input name="investors" placeholder="investor1|investor2" className="form-control form-control-sm" /></div>
              <div className="col-md-1"><select name="gcc_expansion" className="form-select form-select-sm"><option value="">gcc?</option><option value="true">yes</option><option value="false">no</option></select></div>
              <div className="col-md-1"><button className="btn btn-sm btn-primary w-100">Save</button></div>
            </div>
          </div></form>
        );
      })}
      {!articles.length && <p className="text-body-secondary">No article candidates left.</p>}

      <h5 className="mt-4">Role classifier</h5>
      <div className="card"><table className="table table-sm table-dense mb-0"><tbody>
        {titles.map((t) => (
          <tr key={t.item_ref}><td>{t.item_ref}</td><td>
            <form action={labelTitle} className="d-flex gap-1">
              <input type="hidden" name="ref" value={t.item_ref} />
              {["P0_partnerships", "P0_revenue", "P1_founders_office", "P1_growth", "none"].map((b) => <button key={b} name="bucket" value={b} className="btn btn-sm btn-outline-secondary">{b}</button>)}
            </form></td></tr>
        ))}
        {!titles.length && <tr><td className="text-body-secondary">No title candidates left.</td></tr>}
      </tbody></table></div>
    </>
  );
}
