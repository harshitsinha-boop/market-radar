import { XMLParser } from "fast-xml-parser";
import { politeFetch } from "./http";

export type FeedItem = { url: string; title: string; summary: string; publishedAt: Date | null };

const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@_", textNodeName: "#text" });

const text = (v: unknown): string => {
  if (v == null) return "";
  if (typeof v === "string") return v;
  if (typeof v === "object" && "#text" in (v as object)) return String((v as Record<string, unknown>)["#text"]);
  return String(v);
};
const stripHtml = (s: string) => s.replace(/<[^>]+>/g, " ").replace(/&[a-z#0-9]+;/gi, " ").replace(/\s+/g, " ").trim();
const TZ: Record<string, string> = { EET: "+0200", EEST: "+0300", GST: "+0400", IST: "+0530", AST: "+0300", ET: "-0500" };
/** Date.parse chokes on abbreviations like EET/GST; map the common ones to numeric offsets. */
function parseDate(raw: string): Date | null {
  const fixed = raw.trim().replace(/\s([A-Z]{2,4})$/, (m, z) => (TZ[z] ? ` ${TZ[z]}` : m));
  const d = new Date(fixed);
  return Number.isNaN(d.getTime()) ? null : d;
}
const arr = <T,>(v: T | T[] | undefined): T[] => (v == null ? [] : Array.isArray(v) ? v : [v]);

/** Fetch and parse an RSS 2.0 or Atom feed. Throws on HTTP/parse failure. */
export async function fetchFeed(url: string): Promise<FeedItem[]> {
  const res = await politeFetch(url, { headers: { Accept: "application/rss+xml, application/atom+xml, text/xml, */*" } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const xml = parser.parse(await res.text());

  if (xml.rss?.channel) {
    return arr(xml.rss.channel.item).map((i: Record<string, unknown>) => ({
      url: text(i.link).trim(),
      title: stripHtml(text(i.title)),
      summary: stripHtml(text(i.description ?? i["content:encoded"])).slice(0, 600),
      publishedAt: parseDate(text(i.pubDate ?? i["dc:date"] ?? "")),
    }));
  }
  if (xml.feed) {
    return arr(xml.feed.entry).map((e: Record<string, unknown>) => {
      const links = arr(e.link as Record<string, string> | Record<string, string>[]);
      const href = (links.find((l) => l["@_rel"] === "alternate") ?? links[0])?.["@_href"] ?? "";
      return {
        url: href,
        title: stripHtml(text(e.title)),
        summary: stripHtml(text(e.summary ?? e.content)).slice(0, 600),
        publishedAt: parseDate(text(e.published ?? e.updated ?? "")),
      };
    });
  }
  throw new Error("Not an RSS/Atom document");
}
