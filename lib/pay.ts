import { config } from "./config";
import { toUsd } from "./fx";
import type { Market, RoleBucket, Seniority } from "./classify";

export type Pay = {
  min: number | null; // annual, in `currency` units
  max: number | null;
  currency: "INR" | "AED" | "USD" | "SAR" | null;
  basis: "posted" | "estimated" | "none";
  meetsBar: boolean | null;
  text: string | null;
};

/**
 * Estimation table (annual, native units). Rough market medians for Series A+ startups; tune freely.
 * IN in ₹ lakh, AE in AED thousand. Applied when pay isn't posted → pay_basis='estimated'.
 */
export const ESTIMATE_BASE: Record<"IN" | "AE", Record<Seniority, number>> = {
  IN: { manager: 25, senior_manager: 38, lead: 45, head_director: 70, vp: 110 },
  AE: { manager: 180, senior_manager: 260, lead: 300, head_director: 420, vp: 600 },
};
const STAGE_MULT: Record<string, number> = { seed: 0.9, series_a: 1.0, series_b: 1.1, series_c_plus: 1.2, public: 1.2, unknown: 1.0 };
const BUCKET_MULT: Record<RoleBucket, number> = { P0_revenue: 1.1, P0_partnerships: 1.0, P1_founders_office: 0.95, P1_growth: 1.0 };

type Cur = NonNullable<Pay["currency"]>;

const toAnnual = (n: number, interval: "year" | "month" | "hour") => (interval === "month" ? n * 12 : interval === "hour" ? n * 2080 : n);

/** Does an annual amount meet the bar for the job's market? (Non-IN/AE markets compare via USD.) */
export function meetsBar(minAnnual: number | null, maxAnnual: number | null, cur: Cur, market: Market): boolean | null {
  const top = maxAnnual ?? minAnnual;
  if (top == null) return null;
  const usd = toUsd(top, cur === "USD" ? "USD" : (cur as "INR" | "AED" | "SAR"));
  if (market === "IN") return usd * config.fx.inrPerUsd >= config.payBar.inrLpa * 1e5;
  if (market === "AE") return usd * config.fx.aedPerUsd >= config.payBar.aed;
  // GCC/REMOTE/OTHER: accept if it clears either bar in USD terms
  return usd >= Math.min((config.payBar.inrLpa * 1e5) / config.fx.inrPerUsd, config.payBar.aed / config.fx.aedPerUsd);
}

export function postedPay(min: number | null, max: number | null, cur: Cur, interval: "year" | "month" | "hour", market: Market, text: string | null): Pay {
  const a = min != null ? toAnnual(min, interval) : null;
  const b = max != null ? toAnnual(max, interval) : null;
  return { min: a, max: b, currency: cur, basis: "posted", meetsBar: meetsBar(a, b, cur, market), text };
}

/** Parse free-text salary from a snippet: "AED 30,000 per month", "₹40-60 LPA", "$150k–$180k". */
export function parseSalaryText(text: string | null | undefined, market: Market): Pay | null {
  if (!text) return null;
  const t = text.replace(/,/g, "");
  let cur: Cur | null = /₹|\binr\b|\brs\.?\b|\blpa\b|\blakh/i.test(t) ? "INR" : /\baed\b|dirham/i.test(t) ? "AED" : /\bsar\b/i.test(t) ? "SAR" : /\$|\busd\b/i.test(t) ? "USD" : null;
  const m = t.match(/(\d+(?:\.\d+)?)\s*(k|lpa|lakh|lac|cr|crore|m|million)?\s*(?:-|–|—|to)\s*(?:[₹$]|aed|inr|rs\.?|usd)?\s*(\d+(?:\.\d+)?)\s*(k|lpa|lakh|lac|cr|crore|m|million)?/i);
  const single = t.match(/(\d+(?:\.\d+)?)\s*(k|lpa|lakh|lac|cr|crore|m|million)\b/i);
  const unitMult = (u?: string) => {
    const x = (u ?? "").toLowerCase();
    return x === "k" ? 1e3 : x === "lpa" || x === "lakh" || x === "lac" ? 1e5 : x === "cr" || x === "crore" ? 1e7 : x === "m" || x === "million" ? 1e6 : 1;
  };
  let lo: number, hi: number;
  if (m) {
    const u2 = m[4] ?? m[2];
    lo = Number(m[1]) * unitMult(m[2] ?? m[4]);
    hi = Number(m[3]) * unitMult(u2);
  } else if (single) {
    lo = hi = Number(single[1]) * unitMult(single[2]);
  } else return null;
  if (!cur) cur = market === "IN" ? "INR" : market === "AE" ? "AED" : null;
  if (!cur || hi <= 0) return null;
  const interval = /per month|\/month|monthly|a month|pm\b/i.test(t) ? "month" : /per hour|\/hr|hourly/i.test(t) ? "hour" : "year";
  if (interval === "year" && cur === "INR" && hi < 1000) { lo *= 1e5; hi *= 1e5; } // bare "40-60" next to ₹ → lakh
  return postedPay(lo, hi, cur, interval, market, text.slice(0, 200));
}

export function estimatePay(market: Market, seniority: Seniority, bucket: RoleBucket, stage: string | null): Pay {
  if (market !== "IN" && market !== "AE") return { min: null, max: null, currency: null, basis: "none", meetsBar: null, text: null };
  const base = ESTIMATE_BASE[market][seniority] * (STAGE_MULT[stage ?? "unknown"] ?? 1) * BUCKET_MULT[bucket];
  const unit = market === "IN" ? 1e5 : 1e3;
  const cur: Cur = market === "IN" ? "INR" : "AED";
  const min = Math.round(base * 0.85 * unit);
  const max = Math.round(base * 1.2 * unit);
  // Meets bar if the estimate midpoint clears it (documented; always labelled 'estimated' in the UI).
  return { min, max, currency: cur, basis: "estimated", meetsBar: meetsBar(Math.round((min + max) / 2), null, cur, market), text: null };
}
