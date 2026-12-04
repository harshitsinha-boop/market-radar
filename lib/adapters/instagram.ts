import type { StoryCandidate } from "../ingest/stories";

/**
 * Instagram adapter — OFF by default (ENABLE_INSTAGRAM=false).
 * Scraping Instagram violates Meta's ToS, so this only runs when explicitly enabled and only via a
 * third-party scraper API (Apify) over PUBLIC hashtags. Never uses a personal login. Fails gracefully.
 */
export async function fetchInstagram(hashtags: string[], limit = 20): Promise<StoryCandidate[]> {
  if (process.env.ENABLE_INSTAGRAM !== "true") return [];
  const token = process.env.APIFY_TOKEN;
  if (!token) return [];
  try {
    const res = await fetch(
      `https://api.apify.com/v2/acts/apify~instagram-hashtag-scraper/run-sync-get-dataset-items?token=${token}`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ hashtags, resultsType: "posts", resultsLimit: limit }),
        signal: AbortSignal.timeout(120_000),
      },
    );
    if (!res.ok) return [];
    const items = (await res.json()) as { url?: string; caption?: string; ownerUsername?: string; timestamp?: string }[];
    return items
      .filter((i) => i.url && i.caption)
      .map((i) => ({ platform: "instagram", url: i.url!, author: i.ownerUsername ?? null, title: (i.caption ?? "").slice(0, 100), text: (i.caption ?? "").slice(0, 1500), publishedOn: i.timestamp?.slice(0, 10) ?? null }));
  } catch {
    return []; // never break the pipeline
  }
}
