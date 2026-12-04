import { config as loadEnv } from "dotenv";
loadEnv({ path: [".env.local", ".env"] });
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { neon } from "@neondatabase/serverless";

/** Verifies the base schema exists, then applies db/migrations/*.sql in order. */
async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL missing (put it in .env.local / .env)");
  const sql = neon(url);

  const base = ["companies", "articles", "funding_events", "job_posts", "stories", "briefs", "runs"];
  const present = (await sql.query(
    "select table_name from information_schema.tables where table_schema='public'",
  )) as { table_name: string }[];
  const have = new Set(present.map((r) => r.table_name));
  const missing = base.filter((t) => !have.has(t));
  if (missing.length) throw new Error(`Base schema missing tables: ${missing.join(", ")}`);
  console.log("✓ base schema present");

  const dir = join(process.cwd(), "db", "migrations");
  for (const f of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
    const text = readFileSync(join(dir, f), "utf8");
    // Split on statement boundaries that end a line with ';' (no $$ bodies in our migrations).
    const stmts = text
      .split(/;\s*(?:\n|$)/)
      .map((s) => s.replace(/^\s*--.*$/gm, "").trim())
      .filter(Boolean);
    for (const s of stmts) await sql.query(s);
    console.log(`✓ applied ${f} (${stmts.length} statements)`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
