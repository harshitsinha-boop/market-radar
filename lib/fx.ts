import { config } from "./config";

type Currency = "INR" | "AED" | "SAR" | "USD";

const MULT: [RegExp, number][] = [
  [/\b(crore|cr)\b/i, 1e7],
  [/\b(lakh|lac|lacs|lakhs)\b/i, 1e5],
  [/\b(billion|bn|b)\b/i, 1e9],
  [/\b(million|mn|m)\b/i, 1e6],
  [/\b(thousand|k)\b/i, 1e3],
];

export function detectCurrency(raw: string): Currency | null {
  if (/₹|\brs\.?\b|\binr\b|\brupees?\b/i.test(raw)) return "INR";
  if (/\baed\b|dirhams?/i.test(raw)) return "AED";
  if (/\bsar\b|riyals?/i.test(raw)) return "SAR";
  if (/\$|\busd\b|\bus\$/i.test(raw)) return "USD";
  return null;
}

export function toUsd(amount: number, cur: Currency): number {
  switch (cur) {
    case "INR": return amount / config.fx.inrPerUsd;
    case "AED": return amount / config.fx.aedPerUsd;
    case "SAR": return amount / config.fx.sarPerUsd;
    default: return amount;
  }
}

/**
 * Parse a human amount like "Rs 100 crore", "₹5 Cr", "AED 10 million", "$12.5M", "US$ 3 mn" into USD.
 * Deterministic and preferred over the LLM's own conversion; returns null when it cannot tell.
 */
export function parseAmountUsd(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const cur = detectCurrency(raw);
  const m = raw.replace(/,/g, "").match(/(\d+(?:\.\d+)?)\s*(crore|cr|lakh|lac|lacs|lakhs|billion|bn|million|mn|thousand|k|b|m)?\b/i);
  if (!cur || !m) return null;
  let n = Number(m[1]);
  const unit = m[2] ?? "";
  for (const [re, mult] of MULT) if (unit && re.test(unit)) { n *= mult; break; }
  return Math.round(toUsd(n, cur));
}
