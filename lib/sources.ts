export type Region = "IN" | "GCC" | "GLOBAL";
export type Source = { name: string; url: string; type: "rss" | "search"; region: Region };

/**
 * Funding / expansion sources. RSS first, search second.
 * Run `npm run feeds:check` to verify every feed; dead ones are reported with suggestions.
 */
export const SOURCES: Source[] = [
  // India — RSS
  { name: "Inc42", url: "https://inc42.com/feed/", type: "rss", region: "IN" },
  { name: "Entrackr", url: "https://entrackr.com/rss", type: "rss", region: "IN" },
  { name: "YourStory", url: "https://yourstory.com/feed", type: "rss", region: "IN" },
  { name: "ET Startups", url: "https://economictimes.indiatimes.com/startups/rssfeeds/78570561.cms", type: "rss", region: "IN" },
  // GCC / MENA — RSS
  { name: "Wamda", url: "https://www.wamda.com/feed", type: "rss", region: "GCC" },
  { name: "MENAbytes", url: "https://www.menabytes.com/feed/", type: "rss", region: "GCC" },
  { name: "The Arabian Post", url: "https://thearabianpost.com/feed/", type: "rss", region: "GCC" },
  { name: "Arab News", url: "https://www.arabnews.com/rss.xml", type: "rss", region: "GCC" },
];

/**
 * Feeds checked and found unusable (Dec 2026) — covered through domain-restricted search instead:
 *  - VCCircle: no public feed (404)          - Zawya: /rss endpoints serve HTML, not XML
 *  - MAGNiTT, Gulf Business, Arabian Business: 403 to non-browser clients (we do not circumvent)
 *  - Khaleej Times: no RSS at the documented paths
 */
export const SEARCH_DOMAINS_FOR_DEAD_FEEDS = [
  "vccircle.com", "zawya.com", "magnitt.com", "gulfbusiness.com", "arabianbusiness.com", "khaleejtimes.com",
];

/** Weekly discovery queries (run through the search adapter). */
export const SEARCH_QUERIES: { q: string; region: Region; domains?: string[] }[] = [
  { q: "Indian startup raises Series A", region: "IN" },
  { q: "Indian startup raises Series B", region: "IN" },
  { q: "Indian startup raises Series C", region: "IN" },
  { q: "Indian startup UAE expansion", region: "GCC" },
  { q: "Hub71 Indian startup Abu Dhabi", region: "GCC" },
  { q: "GCC expansion Indian fintech", region: "GCC" },
  { q: "Indian brand launches Sharjah", region: "GCC" },
  { q: "Indian company enters Saudi Arabia KSA launch", region: "GCC" },
  { q: "startup raises funding", region: "IN", domains: ["vccircle.com"] },
  { q: "startup raises funding UAE", region: "GCC", domains: ["zawya.com", "magnitt.com"] },
  { q: "Indian startup expands UAE", region: "GCC", domains: ["gulfbusiness.com", "arabianbusiness.com", "khaleejtimes.com"] },
];

/** Cheap keyword gate before spending an LLM call. */
export const FUNDING_KEYWORDS =
  /\b(raise[sd]?|raising|funding|series [a-e]\b|seed round|pre-series|invest(s|ed|ment)?|expan(d|ds|sion)|launch(es|ed)?|enters?|entry into|uae|dubai|abu dhabi|sharjah|saudi|ksa|gcc|hub71|acqui(re|res|sition)|partner(s|ship)?|mou)\b/i;
