import { config as loadEnv } from "dotenv";
loadEnv({ path: [".env.local", ".env"] });
import { SOURCES } from "../lib/sources";
import { fetchFeed } from "../lib/rss";

/** Probes every RSS source; prints health and flags dead feeds. */
async function main() {
  let dead = 0;
  for (const s of SOURCES.filter((s) => s.type === "rss")) {
    try {
      const items = await fetchFeed(s.url);
      const dates = items.map((i) => i.publishedAt?.getTime() ?? 0).filter(Boolean);
      const newest = dates.length ? new Date(Math.max(...dates)).toISOString().slice(0, 10) : "n/a";
      const stale = dates.length && Date.now() - Math.max(...dates) > 30 * 86400_000;
      console.log(`${stale ? "STALE" : "OK   "} ${s.name.padEnd(24)} ${String(items.length).padStart(3)} items, newest ${newest}`);
    } catch (e) {
      dead++;
      console.log(`DEAD  ${s.name.padEnd(24)} ${s.url} → ${(e as Error).message}`);
    }
  }
  console.log(dead ? `\n${dead} dead feed(s): fix URL in lib/sources.ts or replace via search queries.` : "\nAll feeds healthy.");
}
main();
