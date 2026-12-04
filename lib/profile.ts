/** Operator profile used to ground outreach drafts. Edit freely — this is the only personal context sent to the LLM. */
export const PROFILE = `Growth & monetisation operator, ~7 years in creator-economy SaaS and B2C edtech.
- Classplus: owned a ₹75Cr+ GMV creator portfolio; take-rate, pricing and upsell levers; AI product GTM; WhatsApp commerce.
- PlanetSpark: Middle East B2C sales. WhiteHat Jr / Byju's: high-ticket consultative sales.
- Currently doing a PGP at Mesa School of Business (Cohort IV, 2027).
Targets: Revenue (B2B/B2C sales, key accounts, CS leadership) and Partnerships (alliances, channel, BD) first; Founder's Office / Chief of Staff and Growth second.
Markets: India (Series A+) and UAE/GCC, especially Indian startups expanding beyond Dubai (Abu Dhabi, Sharjah, Northern Emirates, then KSA).`;

/** The portfolio builds the radar recommends showing to each company. */
export const BUILDS = [
  { n: 1, name: "Signals → pipeline agent", angle: "turns public buying signals into a ranked, ready-to-work outbound pipeline" },
  { n: 2, name: "Partner-program engine", angle: "designs, scores and tracks channel/alliance partners and their payouts" },
  { n: 3, name: "Deal desk + forecast", angle: "pricing/discount guardrails and a pipeline forecast for revenue leadership" },
  { n: 4, name: "Account health + auto-QBR", angle: "scores account health and auto-generates QBR decks for CS teams" },
  { n: 5, name: "Market-entry analyser", angle: "sizes and sequences a new-market launch (e.g. India → UAE emirate by emirate)" },
  { n: 6, name: "Growth engine", angle: "monetisation and lifecycle experiments: pricing, upsell, retention loops" },
] as const;
