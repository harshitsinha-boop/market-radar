import { config as loadEnv } from "dotenv";
loadEnv({ path: [".env.local", ".env"] });
import { readFileSync } from "node:fs";
import { parse } from "csv-parse/sync";
import { upsertCompany } from "../lib/companies";

/** Seeds/updates companies from data/seed_companies.csv (edit the CSV, re-run any time; idempotent). */
(async () => {
  const rows = parse(readFileSync("data/seed_companies.csv", "utf8"), { columns: true, skip_empty_lines: true }) as Record<string, string>[];
  for (const r of rows) {
    await upsertCompany(r.name, {
      website: r.website || null,
      hq_country: r.hq_country || null,
      sector: r.sector || null,
      business_model: r.business_model || null,
      stage: r.stage || null,
      markets: r.markets ? r.markets.split("|") : [],
      corridor_flag: r.corridor_flag === "true",
      fit_notes: r.notes || null,
    });
  }
  console.log(`Seeded ${rows.length} companies.`);
  process.exit(0);
})();
