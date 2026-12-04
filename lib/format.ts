export const usd = (n: number | string | null | undefined) => {
  const v = Number(n);
  if (!n || !Number.isFinite(v)) return "—";
  return v >= 1e9 ? `$${(v / 1e9).toFixed(1)}B` : v >= 1e6 ? `$${(v / 1e6).toFixed(1)}M` : `$${Math.round(v / 1e3)}K`;
};

export const day = (d: string | Date | null | undefined) => {
  if (!d) return "—";
  const dt = new Date(d);
  return Number.isNaN(dt.getTime()) ? "—" : dt.toISOString().slice(0, 10);
};

export const money = (min: number | string | null, max: number | string | null, cur: string | null) => {
  if (!cur || (min == null && max == null)) return "—";
  const f = (n: number) => (cur === "INR" ? `₹${(n / 1e5).toFixed(0)}L` : `${cur} ${Math.round(n / 1e3)}K`);
  const a = min != null ? f(Number(min)) : null, b = max != null ? f(Number(max)) : null;
  return a && b && a !== b ? `${a}–${b}` : (b ?? a)!;
};

export const BUCKET_LABEL: Record<string, string> = {
  P0_partnerships: "P0 · Partnerships", P0_revenue: "P0 · Revenue", P1_founders_office: "P1 · Founder's Office", P1_growth: "P1 · Growth",
};
export const SENIORITY_LABEL: Record<string, string> = {
  vp: "VP+", head_director: "Head/Director", lead: "Lead", senior_manager: "Sr Manager", manager: "Manager",
};
