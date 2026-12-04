import { z } from "zod";

export type RoleBucket = "P0_partnerships" | "P0_revenue" | "P1_founders_office" | "P1_growth";
export type Seniority = "vp" | "head_director" | "lead" | "senior_manager" | "manager";
export type Market = "IN" | "AE" | "GCC" | "REMOTE" | "OTHER";

const EXCLUDE = /\b(intern(ship)?|engineer(ing)?|developer|designer|data scientist|junior|jr\.?|trainee|entry[- ]level|graduate|apprentice|sdr|bdr|representative|software|devops|qa|analyst i)\b/i;

// Order matters: partnerships before revenue before founder's office before growth.
const RULES: [RoleBucket, RegExp][] = [
  ["P0_partnerships", /\b(partner(s|ship|ships)?|alliances?|channel|business development|bd|ecosystem)\b/i],
  ["P0_revenue", /\b(sales|revenue|account (executive|manager|director)|key accounts?|enterprise|commercial|customer success|gtm|go[- ]to[- ]market|country manager|general manager|regional (lead|head|manager))\b/i],
  ["P1_founders_office", /(founder'?s? office|chief of staff|ceo'?s? office|strategy|business operations|bizops|special projects)/i],
  ["P1_growth", /\b(growth|monetis(ation|ing)|monetiz(ation|ing)|lifecycle|retention|performance marketing|(marketing (lead|head|manager|director)|(head|lead|manager|director|vp) (of )?marketing))\b/i],
];

export function seniorityOf(title: string): Seniority | null {
  const t = title.toLowerCase();
  if (/\b(vp|svp|evp|vice president|chief (revenue|business|growth|operating|commercial) officer|cro|coo|cbo)\b/.test(t)) return "vp";
  if (/\bhead\b|director|country manager|general manager|regional (lead|head)/.test(t)) return "head_director";
  if (/\blead\b|principal|chief of staff/.test(t)) return "lead";
  if (/(senior|sr\.?) manager/.test(t)) return "senior_manager";
  if (/\bmanager\b/.test(t)) return "manager";
  return null;
}

export type Classified = { bucket: RoleBucket | null; seniority: Seniority | null; excluded: boolean; ambiguous: boolean };

/** Rules-first title classifier. `ambiguous` = manager+ title that no rule matched but looks business-y → LLM fallback. */
export function classifyTitle(title: string): Classified {
  if (EXCLUDE.test(title)) return { bucket: null, seniority: null, excluded: true, ambiguous: false };
  const seniority = seniorityOf(title);
  if (!seniority) return { bucket: null, seniority: null, excluded: false, ambiguous: false }; // keep manager+ only
  const hit = RULES.find(([, re]) => re.test(title));
  if (hit) return { bucket: hit[0], seniority, excluded: false, ambiguous: false };
  const looksBusiness = /\b(business|market|marketing|operations|programs?|commercial|client|customer|expansion|launch|market)\b/i.test(title);
  return { bucket: null, seniority, excluded: false, ambiguous: looksBusiness };
}

export const LlmTitleClass = z.object({
  bucket: z.enum(["P0_partnerships", "P0_revenue", "P1_founders_office", "P1_growth", "none"]),
  confidence: z.number().min(0).max(1),
});

const IN_CITIES = /\b(india|bengaluru|bangalore|mumbai|delhi|new delhi|ncr|gurgaon|gurugram|noida|hyderabad|pune|chennai|kolkata|ahmedabad|jaipur|kochi|indore|chandigarh)\b/i;
const AE_CITIES = /\b(uae|united arab emirates|dubai|abu dhabi|sharjah|ajman|ras al[- ]khaimah|rak|fujairah|umm al[- ]quwain|al ain)\b/i;
const GCC_CITIES = /\b(riyadh|jeddah|dammam|khobar|ksa|saudi|doha|qatar|kuwait|bahrain|manama|oman|muscat|gcc|mena)\b/i;

export function marketOf(location: string | null | undefined): Market {
  const l = location ?? "";
  if (AE_CITIES.test(l)) return "AE";
  if (GCC_CITIES.test(l)) return "GCC";
  if (IN_CITIES.test(l)) return "IN";
  if (/\bremote|anywhere|work from home|wfh\b/i.test(l)) return "REMOTE";
  return "OTHER";
}
