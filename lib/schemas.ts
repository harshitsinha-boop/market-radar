import { z } from "zod";
import { SECTORS, STAGES } from "./config";

export const FundingExtraction = z.object({
  is_relevant: z.boolean().describe("true only if the article reports a funding round, expansion, launch, acquisition or partnership by a specific company"),
  event_type: z.enum(["funding", "expansion", "launch", "acquisition", "partnership"]),
  company_name: z.string().describe("The company the event is about (not the investor)"),
  company_website: z.string().nullable(),
  round: z.string().nullable().describe("e.g. Seed, Series A, Series B, Pre-Series A, Debt"),
  amount_usd: z.number().nullable().describe("Amount converted to USD if stated, else null"),
  amount_raw: z.string().nullable().describe("The amount exactly as written, e.g. 'Rs 100 crore'"),
  investors: z.array(z.string()),
  sector: z.enum(SECTORS),
  business_model: z.enum(["B2B", "B2C", "B2B2C"]),
  stage: z.enum(STAGES),
  hq_country: z.string().describe("ISO-2 country code of HQ, e.g. IN, AE, SA, US"),
  markets: z.array(z.string()).describe("ISO-2 codes of countries the company operates in or is entering"),
  gcc_expansion: z.boolean().describe("true if an Indian/non-GCC company is expanding into UAE/KSA/Qatar/Kuwait/Bahrain/Oman"),
  expansion_cities: z.array(z.string()),
  announced_on: z.string().nullable().describe("YYYY-MM-DD"),
  one_line_summary: z.string(),
  confidence: z.number().min(0).max(1),
});
export type FundingExtraction = z.infer<typeof FundingExtraction>;
