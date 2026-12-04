/** Central, typed configuration. Everything tunable lives here or in env. */

const num = (v: string | undefined, d: number) => {
  const n = v ? Number(v) : NaN;
  return Number.isFinite(n) ? n : d;
};

export const config = {
  demoMode: process.env.DEMO_MODE === "true",
  userAgent: "MarketRadarBot/1.0 (personal research; respects robots.txt)",

  payBar: {
    inrLpa: num(process.env.PAY_BAR_INR_LPA, 50),
    aed: num(process.env.PAY_BAR_AED, 300_000),
  },

  fx: {
    inrPerUsd: num(process.env.FX_INR_PER_USD, 85),
    aedPerUsd: num(process.env.FX_AED_PER_USD, 3.6725),
    sarPerUsd: 3.75,
  },

  newsletterSenders: (process.env.NEWSLETTER_SENDERS ?? "info@the-ken.com")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),

  /** Documentation-only mirror of the weights in db/migrations/001_additions.sql (company_scores view). */
  scoreWeights: {
    funding_recency: 30,
    round_size: 15,
    stage: 10,
    corridor: 15,
    matched_roles: 20,
    pay_bar: 10,
    experience_fit: 10,
  },
} as const;

export const SECTORS = [
  "fintech", "edtech", "creator_economy", "consumer", "d2c", "ai_saas", "b2b_saas",
  "marketplace", "proptech", "healthtech", "logistics", "mobility", "saas_other", "other",
] as const;
export type Sector = (typeof SECTORS)[number];

export const STAGES = ["seed", "series_a", "series_b", "series_c_plus", "public", "unknown"] as const;
export type Stage = (typeof STAGES)[number];

export function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing required env var ${name}`);
  return v;
}
