import { companySlug } from "./slug";

/** Trigram similarity mirroring Postgres pg_trgm (lowercased, word-padded, 3-grams). */
export function trigramSimilarity(a: string, b: string): number {
  const grams = (s: string) => {
    const set = new Set<string>();
    for (const w of s.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter(Boolean)) {
      const p = `  ${w} `;
      for (let i = 0; i < p.length - 2; i++) set.add(p.slice(i, i + 3));
    }
    return set;
  };
  const A = grams(a), B = grams(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const g of A) if (B.has(g)) inter++;
  return inter / (A.size + B.size - inter);
}

export type EventKey = { company: string; round: string | null; type: string; date: string };

/** Same company (slug equal or trigram ≥ 0.8) + same event type + same round within 21 days → one event. */
export function sameEvent(a: EventKey, b: EventKey, windowDays = 21): boolean {
  const sameCompany = companySlug(a.company) === companySlug(b.company) || trigramSimilarity(a.company, b.company) >= 0.8;
  if (!sameCompany || a.type !== b.type) return false;
  if ((a.round ?? "").toLowerCase() !== (b.round ?? "").toLowerCase()) return false;
  return Math.abs(new Date(a.date).getTime() - new Date(b.date).getTime()) <= windowDays * 86400_000;
}
