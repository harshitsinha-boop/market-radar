import { config } from "./config";

const lastHit = new Map<string, number>();
const robotsCache = new Map<string, { rules: string[]; at: number }>();
const MIN_HOST_GAP_MS = 1000;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Polite fetch: identifies itself, spaces requests per host, backs off on 429/403/5xx. */
export async function politeFetch(url: string, init: RequestInit = {}, retries = 2): Promise<Response> {
  const host = new URL(url).host;
  for (let attempt = 0; ; attempt++) {
    const wait = (lastHit.get(host) ?? 0) + MIN_HOST_GAP_MS - Date.now();
    if (wait > 0) await sleep(wait);
    lastHit.set(host, Date.now());

    const res = await fetch(url, {
      ...init,
      headers: { "User-Agent": config.userAgent, Accept: "*/*", ...(init.headers ?? {}) },
      signal: init.signal ?? AbortSignal.timeout(20_000),
    });
    const retryable = res.status === 429 || res.status === 403 || res.status >= 500;
    if (!retryable || attempt >= retries) return res;
    const ra = Number(res.headers.get("retry-after"));
    await sleep(Number.isFinite(ra) && ra > 0 ? Math.min(ra, 30) * 1000 : 2000 * 2 ** attempt);
  }
}

/** Minimal robots.txt check (User-agent: * Disallow rules). Fails open if robots.txt is unreachable. */
export async function robotsAllowed(url: string): Promise<boolean> {
  const u = new URL(url);
  const key = u.origin;
  let entry = robotsCache.get(key);
  if (!entry || Date.now() - entry.at > 6 * 3600_000) {
    let rules: string[] = [];
    try {
      const res = await politeFetch(`${key}/robots.txt`, {}, 0);
      if (res.ok) {
        let applies = false;
        for (const raw of (await res.text()).split("\n")) {
          const line = raw.split("#")[0].trim();
          const [k, ...rest] = line.split(":");
          const v = rest.join(":").trim();
          if (/^user-agent$/i.test(k)) applies = v === "*" || /marketradar/i.test(v);
          else if (applies && /^disallow$/i.test(k) && v) rules.push(v);
        }
      }
    } catch {
      rules = [];
    }
    entry = { rules, at: Date.now() };
    robotsCache.set(key, entry);
  }
  return !entry.rules.some((r) => u.pathname.startsWith(r));
}
