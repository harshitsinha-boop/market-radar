import { config as loadEnv } from "dotenv";
loadEnv({ path: [".env.local", ".env"] });
import { writeFileSync, mkdirSync } from "node:fs";
import { query } from "../lib/db";
import { FETCHERS, type AtsType } from "../lib/ats";

/**
 * Creates labelling candidates (eval_labels rows with field='_candidate') for the /admin/label UI,
 * and writes the same candidates as CSVs under evals/to_label/ if you prefer a spreadsheet.
 *   - 50 keyword-gated articles (funding extraction eval)
 *   - 100 job titles pulled from discovered ATS boards, incl. non-matching ones (classifier eval)
 */
(async () => {
  mkdirSync("evals/to_label", { recursive: true });
  const arts = await query<{ url: string; title: string; summary: string; source: string }>(
    "select url, title, summary, source from articles where is_funding order by published_at desc nulls last limit 50",
  );
  for (const a of arts)
    await query("insert into eval_labels (item_type, item_ref, field, expected) values ('article',$1,'_candidate',$2) on conflict do nothing", [a.url, JSON.stringify({ title: a.title, summary: a.summary, source: a.source })]);
  writeFileSync("evals/to_label/articles.csv", "url,title,company,round,amount_usd,investors(|),gcc_expansion\n" + arts.map((a) => `"${a.url}","${a.title.replace(/"/g, "'")}",,,,,`).join("\n"));

  const cos = await query<{ ats_type: AtsType; ats_slug: string }>("select ats_type, ats_slug from companies where ats_type is not null order by random() limit 20");
  const titles = new Set<string>();
  for (const c of cos) for (const j of (await FETCHERS[c.ats_type](c.ats_slug)) ?? []) if (titles.size < 100) titles.add(j.title);
  for (const t of titles)
    await query("insert into eval_labels (item_type, item_ref, field, expected) values ('title',$1,'_candidate','{}') on conflict do nothing", [t]);
  writeFileSync("evals/to_label/titles.csv", "title,bucket(P0_partnerships|P0_revenue|P1_founders_office|P1_growth|none)\n" + [...titles].map((t) => `"${t.replace(/"/g, "'")}",`).join("\n"));
  console.log(`Candidates: ${arts.length} articles, ${titles.size} titles. Label at /admin/label.`);
  process.exit(0);
})();
