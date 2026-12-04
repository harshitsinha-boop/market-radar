import { z } from "zod";
import { query } from "../db";
import { llm, extractModel } from "../llm";
import { searchProvider } from "../search";
import { politeFetch } from "../http";
import { fetchInstagram } from "../adapters/instagram";
import type { RunStats } from "../runs";

export type StoryCandidate = { platform: string; url: string; author: string | null; title: string; text: string; publishedOn: string | null };

export const STORY_QUERIES = [
  "built with Claude got hired",
  "AI agent portfolio landed job",
  "vibe coded tool got job offer",
  "founder's office project got hired",
  "built a tool for the company I applied to",
  "proof of work application interview",
];
const SUBREDDITS = ["cscareerquestions", "ProductManagement", "sales", "startups", "india", "developersIndia", "dubai", "ClaudeAI"];
const INSTAGRAM_TAGS = ["builtwithclaude", "proofofwork", "gothired"];

export const PATTERN_TAGS = [
  "built-for-target-company", "public-demo", "automation-of-role", "data-teardown", "cold-outreach-with-artifact",
  "open-source", "viral-post", "portfolio-site", "tool-for-hiring-manager", "other",
] as const;

const StoryClass = z.object({
  relevant: z.boolean().describe("true only if the person built something (tool/agent/project) and credits it with getting an interview, offer or job"),
  tool_built: z.string().nullable(),
  role_landed: z.string().nullable(),
  company_landed: z.string().nullable(),
  seniority: z.enum(["intern", "junior", "mid", "senior", "lead_plus", "unknown"]),
  why_it_worked: z.string().nullable().describe("One sentence"),
  pattern_tags: z.array(z.enum(PATTERN_TAGS)),
  relevance: z.number().min(0).max(1).describe("How useful is this as proof-of-work inspiration for a growth/partnerships/revenue/founder's-office candidate"),
});

const GATE = /(hired|got (the|a) (job|offer)|landed|job offer|offer from|interview|proof of work|portfolio)/i;

async function youtube(q: string, days: number): Promise<StoryCandidate[]> {
  const key = process.env.YOUTUBE_API_KEY;
  if (!key) return [];
  const u = new URL("https://www.googleapis.com/youtube/v3/search");
  u.search = new URLSearchParams({
    part: "snippet", q, type: "video", order: "relevance", maxResults: "20", key,
    publishedAfter: new Date(Date.now() - days * 86400_000).toISOString(),
  }).toString();
  const res = await fetch(u);
  if (!res.ok) throw new Error(`YouTube ${res.status}`);
  const j = (await res.json()) as { items?: { id: { videoId: string }; snippet: { title: string; description: string; channelTitle: string; publishedAt: string } }[] };
  return (j.items ?? []).map((i) => ({
    platform: "youtube", url: `https://www.youtube.com/watch?v=${i.id.videoId}`, author: i.snippet.channelTitle,
    title: i.snippet.title, text: i.snippet.description, publishedOn: i.snippet.publishedAt.slice(0, 10),
  }));
}

let redditToken: { t: string; exp: number } | null = null;
async function reddit(q: string): Promise<StoryCandidate[]> {
  const id = process.env.REDDIT_CLIENT_ID, secret = process.env.REDDIT_CLIENT_SECRET;
  if (!id || !secret) return [];
  if (!redditToken || redditToken.exp < Date.now()) {
    const r = await fetch("https://www.reddit.com/api/v1/access_token", {
      method: "POST",
      headers: { authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}`, "content-type": "application/x-www-form-urlencoded", "user-agent": "MarketRadarBot/1.0" },
      body: "grant_type=client_credentials",
    });
    if (!r.ok) throw new Error(`Reddit token ${r.status}`);
    const j = (await r.json()) as { access_token: string; expires_in: number };
    redditToken = { t: j.access_token, exp: Date.now() + (j.expires_in - 60) * 1000 };
  }
  const out: StoryCandidate[] = [];
  for (const sub of SUBREDDITS) {
    const r = await politeFetch(`https://oauth.reddit.com/r/${sub}/search?q=${encodeURIComponent(q)}&restrict_sr=1&sort=relevance&t=year&limit=10`, {
      headers: { authorization: `Bearer ${redditToken.t}`, "user-agent": "MarketRadarBot/1.0" },
    });
    if (!r.ok) continue;
    const j = (await r.json()) as { data?: { children: { data: { permalink: string; title: string; selftext: string; author: string; created_utc: number } }[] } };
    for (const c of j.data?.children ?? []) {
      out.push({ platform: "reddit", url: `https://www.reddit.com${c.data.permalink}`, author: c.data.author, title: c.data.title, text: c.data.selftext.slice(0, 1500), publishedOn: new Date(c.data.created_utc * 1000).toISOString().slice(0, 10) });
    }
  }
  return out;
}

async function social(q: string, days: number): Promise<StoryCandidate[]> {
  if (!process.env.SEARCH_API_KEY) return [];
  const hits = await searchProvider().search({ query: q, days, domains: ["x.com", "twitter.com", "linkedin.com"], limit: 10 });
  return hits.map((h) => ({
    platform: h.url.includes("linkedin.com") ? "linkedin" : "x", url: h.url, author: null, title: h.title, text: h.snippet, publishedOn: h.publishedAt?.toISOString().slice(0, 10) ?? null,
  }));
}

/** Mine "built it → got hired" stories. LinkedIn only via search snippets; Instagram only if enabled. */
export async function runStories(stats: RunStats, opts: { days?: number; batch?: number } = {}) {
  const days = opts.days ?? 30;
  const candidates: StoryCandidate[] = [];
  for (const q of STORY_QUERIES) {
    for (const src of [() => youtube(q, days), () => reddit(q), () => social(q, days)]) {
      try { candidates.push(...(await src())); } catch (e) { stats.errors.push(`stories "${q}": ${(e as Error).message}`); }
    }
  }
  candidates.push(...(await fetchInstagram(INSTAGRAM_TAGS)));

  const unique = [...new Map(candidates.map((c) => [c.url, c])).values()];
  stats.fetched += unique.length;
  const known = new Set((await query<{ url: string }>("select url from stories where url = any($1::text[])", [unique.map((c) => c.url)])).map((r) => r.url));
  stats.deduped += known.size;
  const todo = unique.filter((c) => !known.has(c.url) && GATE.test(`${c.title} ${c.text}`)).slice(0, opts.batch ?? 40);

  for (const c of todo) {
    try {
      const { data } = await llm().json({
        model: extractModel(),
        system: "You classify posts/videos about people who built a project (tool, agent, automation, teardown) as proof-of-work and credit it with getting hired or interviewed. Be strict: generic career advice is not relevant.",
        prompt: `Platform: ${c.platform}\nTitle: ${c.title}\nText: ${c.text}`,
        schema: StoryClass,
        stats,
      });
      await query(
        `insert into stories (platform, url, author, title, summary, tool_built, role_landed, company_landed, why_it_worked, tags, pattern_tags, relevance, published_on)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$10,$11,$12) on conflict (url) do nothing`,
        [c.platform, c.url, c.author, c.title.slice(0, 300), data.relevant ? c.text.slice(0, 280) : null, data.tool_built, data.role_landed, data.company_landed, data.why_it_worked, data.pattern_tags, data.relevant ? data.relevance : 0, c.publishedOn],
      );
      stats.new++;
    } catch (e) {
      stats.errors.push(`story ${c.url}: ${(e as Error).message}`);
    }
  }
}

/** Weekly roll-up for the brief: top patterns + best examples. */
export async function storyRollup(days = 90) {
  const patterns = await query<{ tag: string; n: string }>(
    "select unnest(pattern_tags) tag, count(*) n from stories where relevance >= 0.5 and created_at > now() - ($1 || ' days')::interval group by 1 order by 2 desc limit 5",
    [String(days)],
  );
  const best = await query<{ title: string; url: string; platform: string; tool_built: string | null; role_landed: string | null; company_landed: string | null; why_it_worked: string | null }>(
    "select title, url, platform, tool_built, role_landed, company_landed, why_it_worked from stories where relevance >= 0.5 order by relevance desc, created_at desc limit 3",
  );
  return { patterns, best };
}
