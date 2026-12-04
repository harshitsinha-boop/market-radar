import { config as loadEnv } from "dotenv";
loadEnv({ path: [".env.local", ".env"] });
import { readFileSync, writeFileSync } from "node:fs";
import { parse } from "csv-parse/sync";
import { query } from "../lib/db";
import { classifyTitle } from "../lib/classify";
import { sameEvent } from "../lib/dedupe";
import { estimatePay } from "../lib/pay";
import { companySlug } from "../lib/slug";
import { parseAmountUsd } from "../lib/fx";
import { extractFromArticle } from "../lib/ingest/funding";

type Metric = { metric: string; value: number | null; n: number; note?: string };
const out: Metric[] = [];
const add = (metric: string, value: number | null, n: number, note?: string) => out.push({ metric, value, n, note });
const csv = (p: string) => parse(readFileSync(p, "utf8"), { columns: true, skip_empty_lines: true }) as Record<string, string>[];

function prf(pairs: { pred: boolean; gold: boolean }[]) {
  const tp = pairs.filter((x) => x.pred && x.gold).length, fp = pairs.filter((x) => x.pred && !x.gold).length, fn = pairs.filter((x) => !x.pred && x.gold).length;
  return { p: tp + fp ? tp / (tp + fp) : null, r: tp + fn ? tp / (tp + fn) : null, support: tp + fn };
}

// 3. Role classifier precision/recall per bucket — fixture set + the user's own labels (eval_labels item_type='title')
async function classifier() {
  const sets: [string, { title: string; bucket: string }[]][] = [["fixture", csv("evals/fixtures/titles.csv") as never]];
  const mine = await query<{ item_ref: string; expected: string }>("select item_ref, expected from eval_labels where item_type = 'title' and field = 'bucket'");
  if (mine.length) sets.push(["user", mine.map((m) => ({ title: m.item_ref, bucket: m.expected }))]);
  for (const [name, rows] of sets) {
    for (const bucket of ["P0_partnerships", "P0_revenue", "P1_founders_office", "P1_growth"]) {
      const { p, r, support } = prf(rows.map((x) => ({ pred: classifyTitle(x.title).bucket === bucket, gold: x.bucket === bucket })));
      add(`classifier.${name}.${bucket}.precision`, p, support);
      add(`classifier.${name}.${bucket}.recall`, r, support);
    }
  }
}

// 2. Dedupe precision/recall
function dedupe() {
  const rows = csv("evals/fixtures/dedupe_pairs.csv");
  const { p, r } = prf(rows.map((x) => ({
    pred: sameEvent({ company: x.company_a, round: x.round_a, type: "funding", date: x.date_a }, { company: x.company_b, round: x.round_b, type: "funding", date: x.date_b }),
    gold: x.same === "true",
  })));
  add("dedupe.precision", p, rows.length, "fixture pairs");
  add("dedupe.recall", r, rows.length, "fixture pairs");
}

// 1. Funding extraction accuracy on hand-labelled articles (needs GEMINI_API_KEY + labels from /admin/label)
async function extraction() {
  if (!process.env.GEMINI_API_KEY) return add("extraction", null, 0, "skipped: GEMINI_API_KEY not set");
  const labels = await query<{ item_ref: string; field: string; expected: string }>("select item_ref, field, expected from eval_labels where item_type = 'article' and field <> '_candidate'");
  const byArticle = new Map<string, Record<string, string>>();
  for (const l of labels) byArticle.set(l.item_ref, { ...(byArticle.get(l.item_ref) ?? {}), [l.field]: l.expected });
  if (!byArticle.size) return add("extraction", null, 0, "skipped: no labelled articles yet (npm run eval:export, then /admin/label)");

  const acc: Record<string, { ok: number; n: number }> = {};
  const hit = (f: string, ok: boolean) => ((acc[f] ??= { ok: 0, n: 0 }), acc[f].n++, ok && acc[f].ok++);
  let f1sum = 0, f1n = 0;
  for (const [url, gold] of byArticle) {
    const [a] = await query<{ source: string; title: string; summary: string; published_at: string | null }>("select source, title, summary, published_at from articles where url = $1", [url]);
    if (!a) continue;
    const pred = await extractFromArticle(a);
    if (gold.company != null) hit("company", companySlug(pred.company_name) === companySlug(gold.company));
    if (gold.round != null) hit("round", (pred.round ?? "").toLowerCase() === gold.round.toLowerCase());
    if (gold.amount_usd != null) {
      const g = Number(gold.amount_usd), pv = parseAmountUsd(pred.amount_raw) ?? pred.amount_usd ?? 0;
      hit("amount", g === 0 ? pv === 0 : Math.abs(pv - g) / g <= 0.1);
    }
    if (gold.gcc_expansion != null) hit("gcc_expansion", pred.gcc_expansion === (gold.gcc_expansion === "true"));
    if (gold.investors != null) {
      const G = new Set(gold.investors.split("|").map((s) => s.trim().toLowerCase()).filter(Boolean)), P = new Set(pred.investors.map((s) => s.toLowerCase()));
      const tp = [...P].filter((x) => G.has(x)).length, pr = P.size ? tp / P.size : G.size ? 0 : 1, rc = G.size ? tp / G.size : 1;
      f1sum += pr + rc ? (2 * pr * rc) / (pr + rc) : 0; f1n++;
    }
  }
  for (const [f, v] of Object.entries(acc)) add(`extraction.${f}.accuracy`, v.ok / v.n, v.n);
  if (f1n) add("extraction.investors.f1", f1sum / f1n, f1n);
}

// 4. Pay estimate sanity: how often does the estimate land within ±30% of the posted midpoint?
async function pay() {
  const rows = await query<{ market: string; seniority: string; role_bucket: string; stage: string | null; mid: string }>(
    `select j.market, j.seniority, j.role_bucket, c.stage, (coalesce(j.salary_min,j.salary_max) + coalesce(j.salary_max,j.salary_min))/2 mid
     from job_posts j left join companies c on c.id = j.company_id where j.pay_basis = 'posted' and j.market in ('IN','AE') and j.seniority is not null`,
  );
  if (!rows.length) return add("pay.estimate_agreement", null, 0, "skipped: no posted-pay roles yet");
  const ok = rows.filter((r) => {
    const e = estimatePay(r.market as "IN" | "AE", r.seniority as never, r.role_bucket as never, r.stage);
    const mid = ((e.min ?? 0) + (e.max ?? 0)) / 2;
    return Math.abs(mid - Number(r.mid)) / Number(r.mid) <= 0.3;
  }).length;
  add("pay.estimate_agreement", ok / rows.length, rows.length, "within ±30% of posted midpoint");
}

// 5. Freshness
async function freshness() {
  const [r] = await query<{ h: string | null; n: string }>(
    "select percentile_cont(0.5) within group (order by extract(epoch from (created_at - published_at))/3600) h, count(*) n from articles where published_at is not null and created_at - published_at between interval '0' and interval '30 days'",
  );
  add("freshness.median_hours_publish_to_db", r.h ? Number(r.h) : null, Number(r.n), "includes backfilled articles; steady-state is lower");
}

// 6. Usefulness
async function usefulness() {
  const rows = await query<{ verdict: string; n: string }>("select verdict, count(*) n from brief_feedback group by 1");
  const total = rows.reduce((s, r) => s + Number(r.n), 0);
  add("brief.useful_share", total ? Number(rows.find((r) => r.verdict === "useful")?.n ?? 0) / total : null, total, total ? undefined : "skipped: no brief feedback yet");
}

(async () => {
  await classifier(); dedupe(); await extraction(); await pay(); await freshness(); await usefulness();
  for (const m of out) await query("insert into eval_results (metric, value, details) values ($1,$2,$3)", [m.metric, m.value, JSON.stringify({ n: m.n, note: m.note ?? null })]);
  const fmt = (v: number | null) => (v == null ? "—" : v > 1 ? v.toFixed(1) : (v * 100).toFixed(0) + "%");
  const md = `# Eval report\n\n_Generated ${new Date().toISOString().slice(0, 10)} — \`npm run eval\`. “fixture” sets are author-labelled starter data; add your own labels in /admin/label._\n\n| Metric | Value | n | Note |\n|---|---|---|---|\n${out.map((m) => `| ${m.metric} | ${fmt(m.value)} | ${m.n} | ${m.note ?? ""} |`).join("\n")}\n`;
  writeFileSync("evals/REPORT.md", md);
  console.log(md);
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
