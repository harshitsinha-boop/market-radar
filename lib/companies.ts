import { query, queryOne } from "./db";
import { companySlug } from "./slug";

export type CompanyAttrs = {
  website?: string | null;
  hq_country?: string | null;
  sector?: string | null;
  business_model?: string | null;
  stage?: string | null;
  markets?: string[];
  corridor_flag?: boolean;
  uae_presence?: boolean;
  india_presence?: boolean;
  fit_notes?: string | null;
};

const GCC = new Set(["AE", "SA", "QA", "KW", "BH", "OM"]);

/** Resolve a name to an existing company (slug match, then pg_trgm similarity ≥ 0.8) or create it. Returns the id. */
export async function upsertCompany(name: string, a: CompanyAttrs = {}): Promise<number> {
  const slug = companySlug(name);
  let existing = await queryOne<{ id: string }>("select id from companies where slug = $1", [slug]);
  if (!existing) {
    existing = await queryOne<{ id: string }>(
      "select id from companies where similarity(name, $1) >= 0.8 order by similarity(name, $1) desc limit 1",
      [name],
    );
  }

  const markets = [...new Set((a.markets ?? []).map((m) => m.toUpperCase()))];
  const corridor = a.corridor_flag ?? (a.hq_country === "IN" && markets.some((m) => GCC.has(m)));
  const uae = a.uae_presence ?? markets.includes("AE");
  const india = a.india_presence ?? (a.hq_country === "IN" || markets.includes("IN"));

  if (existing) {
    await query(
      `update companies set
         website = coalesce(companies.website, $2::text),
         hq_country = coalesce(companies.hq_country, $3::text),
         sector = case when companies.sector is null or companies.sector in ('other') then coalesce($4::text, companies.sector) else companies.sector end,
         business_model = coalesce(companies.business_model, $5::text),
         stage = case when $6::text is not null and $6::text <> 'unknown' then $6::text else companies.stage end,
         markets = (select coalesce(array_agg(distinct m), '{}') from unnest(coalesce(companies.markets,'{}') || $7::text[]) m),
         corridor_flag = coalesce(companies.corridor_flag,false) or $8::boolean,
         uae_presence = coalesce(companies.uae_presence,false) or $9::boolean,
         india_presence = coalesce(companies.india_presence,false) or $10::boolean,
         fit_notes = coalesce(companies.fit_notes, $11::text),
         updated_at = now()
       where id = $1`,
      [existing.id, a.website ?? null, a.hq_country ?? null, a.sector ?? null, a.business_model ?? null, a.stage ?? null, markets, corridor, uae, india, a.fit_notes ?? null],
    );
    return Number(existing.id);
  }

  const row = await queryOne<{ id: string }>(
    `insert into companies (name, slug, website, hq_country, sector, business_model, stage, markets, india_presence, uae_presence, corridor_flag, fit_notes)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
     on conflict (slug) do update set updated_at = now()
     returning id`,
    [name, slug, a.website ?? null, a.hq_country ?? null, a.sector ?? null, a.business_model ?? null, a.stage ?? null, markets, india, uae, corridor, a.fit_notes ?? null],
  );
  return Number(row!.id);
}
