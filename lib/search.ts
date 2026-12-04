import { requireEnv } from "./config";

export type SearchHit = { url: string; title: string; snippet: string; publishedAt: Date | null };
export type SearchOpts = { query: string; days?: number; domains?: string[]; limit?: number };

export interface SearchProvider {
  search(opts: SearchOpts): Promise<SearchHit[]>;
}

class Exa implements SearchProvider {
  async search({ query, days = 14, domains, limit = 10 }: SearchOpts): Promise<SearchHit[]> {
    const res = await fetch("https://api.exa.ai/search", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": requireEnv("SEARCH_API_KEY") },
      body: JSON.stringify({
        query,
        numResults: limit,
        type: "auto",
        startPublishedDate: new Date(Date.now() - days * 86400_000).toISOString(),
        ...(domains?.length ? { includeDomains: domains } : {}),
        contents: { text: { maxCharacters: 600 } },
      }),
    });
    if (!res.ok) throw new Error(`Exa ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const json = (await res.json()) as { results?: { url: string; title?: string; text?: string; publishedDate?: string }[] };
    return (json.results ?? []).map((r) => ({
      url: r.url,
      title: r.title ?? "",
      snippet: (r.text ?? "").replace(/\s+/g, " ").trim(),
      publishedAt: r.publishedDate ? new Date(r.publishedDate) : null,
    }));
  }
}

class Tavily implements SearchProvider {
  async search({ query, days = 14, domains, limit = 10 }: SearchOpts): Promise<SearchHit[]> {
    const res = await fetch("https://api.tavily.com/search", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${requireEnv("SEARCH_API_KEY")}` },
      body: JSON.stringify({ query, topic: "news", days, max_results: limit, ...(domains?.length ? { include_domains: domains } : {}) }),
    });
    if (!res.ok) throw new Error(`Tavily ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const json = (await res.json()) as { results?: { url: string; title?: string; content?: string; published_date?: string }[] };
    return (json.results ?? []).map((r) => ({
      url: r.url,
      title: r.title ?? "",
      snippet: (r.content ?? "").replace(/\s+/g, " ").trim(),
      publishedAt: r.published_date ? new Date(r.published_date) : null,
    }));
  }
}

export function searchProvider(): SearchProvider {
  const p = process.env.SEARCH_PROVIDER ?? "exa";
  if (p === "exa") return new Exa();
  if (p === "tavily") return new Tavily();
  throw new Error(`Unknown SEARCH_PROVIDER "${p}"`);
}
