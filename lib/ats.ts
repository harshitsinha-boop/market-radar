import { politeFetch, robotsAllowed } from "./http";
import { companySlug } from "./slug";
import type { Pay } from "./pay";
import { postedPay } from "./pay";
import { marketOf } from "./classify";

export type AtsType = "greenhouse" | "lever" | "ashby" | "workable";
export type RawJob = { title: string; location: string; url: string; postedOn: string | null; pay: Pay | null };

const get = async <T,>(url: string): Promise<T | null> => {
  try {
    const res = await politeFetch(url, { headers: { Accept: "application/json" } }, 1);
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
};
const day = (v: string | number | null | undefined) => {
  if (v == null) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
};

type Fetcher = (slug: string) => Promise<RawJob[] | null>;

const greenhouse: Fetcher = async (slug) => {
  type J = { title: string; absolute_url: string; location?: { name?: string }; first_published?: string; updated_at?: string; pay_input_ranges?: { min_cents: number; max_cents: number; currency_type: string }[] };
  const j = await get<{ jobs: J[] }>(`https://boards-api.greenhouse.io/v1/boards/${slug}/jobs?content=true`);
  if (!j?.jobs) return null;
  return j.jobs.map((x) => {
    const loc = x.location?.name ?? "";
    const r = x.pay_input_ranges?.[0];
    const cur = r?.currency_type as Pay["currency"];
    return {
      title: x.title, location: loc, url: x.absolute_url, postedOn: day(x.first_published ?? x.updated_at),
      pay: r && cur ? postedPay(r.min_cents / 100, r.max_cents / 100, cur, "year", marketOf(loc), null) : null,
    };
  });
};

const lever: Fetcher = async (slug) => {
  type J = { text: string; hostedUrl: string; createdAt?: number; categories?: { location?: string }; salaryRange?: { currency: string; interval: string; min: number; max: number } };
  const j = await get<J[]>(`https://api.lever.co/v0/postings/${slug}?mode=json`);
  if (!Array.isArray(j)) return null;
  return j.map((x) => {
    const loc = x.categories?.location ?? "";
    const s = x.salaryRange;
    const interval = s?.interval?.includes("month") ? "month" : s?.interval?.includes("hour") ? "hour" : "year";
    return {
      title: x.text, location: loc, url: x.hostedUrl, postedOn: day(x.createdAt),
      pay: s ? postedPay(s.min, s.max, s.currency as Pay["currency"] & string, interval, marketOf(loc), null) : null,
    };
  });
};

const ashby: Fetcher = async (slug) => {
  type J = { title: string; location?: string; jobUrl: string; publishedAt?: string; isListed?: boolean; compensation?: { summaryComponents?: { compensationType: string; interval: string; currencyCode: string; minValue: number; maxValue: number }[]; compensationTierSummary?: string } };
  const j = await get<{ jobs: J[] }>(`https://api.ashbyhq.com/posting-api/job-board/${slug}?includeCompensation=true`);
  if (!j?.jobs) return null;
  return j.jobs.filter((x) => x.isListed !== false).map((x) => {
    const loc = x.location ?? "";
    const c = x.compensation?.summaryComponents?.find((s) => s.compensationType === "Salary");
    const interval = c?.interval?.includes("MONTH") ? "month" : c?.interval?.includes("HOUR") ? "hour" : "year";
    return {
      title: x.title, location: loc, url: x.jobUrl, postedOn: day(x.publishedAt),
      pay: c ? postedPay(c.minValue, c.maxValue, c.currencyCode as Pay["currency"] & string, interval, marketOf(loc), x.compensation?.compensationTierSummary ?? null) : null,
    };
  });
};

const workable: Fetcher = async (slug) => {
  type J = { title: string; url?: string; shortlink?: string; city?: string; state?: string; country?: string; published_on?: string };
  const j = await get<{ jobs: J[] }>(`https://apply.workable.com/api/v1/widget/accounts/${slug}`);
  if (!j?.jobs) return null;
  return j.jobs.map((x) => ({
    title: x.title, location: [x.city, x.state, x.country].filter(Boolean).join(", "), url: x.url ?? x.shortlink ?? "", postedOn: day(x.published_on), pay: null,
  }));
};

export const FETCHERS: Record<AtsType, Fetcher> = { greenhouse, lever, ashby, workable };

export const slugVariants = (name: string, website?: string | null): string[] => {
  const base = companySlug(name);
  const plain = base.replace(/-/g, "");
  const host = website ? new URL(website.startsWith("http") ? website : `https://${website}`).hostname.replace(/^www\./, "").split(".")[0] : null;
  return [...new Set([base, plain, host, `${plain}hq`, `${plain}-india`, `${plain}careers`].filter(Boolean) as string[])];
};

/** Try slug variants across providers, then fall back to ATS links on the careers page. First hit wins. */
export async function discoverAts(name: string, website?: string | null): Promise<{ type: AtsType; slug: string; careersUrl: string } | null> {
  const careersUrls = {
    greenhouse: (s: string) => `https://boards.greenhouse.io/${s}`,
    lever: (s: string) => `https://jobs.lever.co/${s}`,
    ashby: (s: string) => `https://jobs.ashbyhq.com/${s}`,
    workable: (s: string) => `https://apply.workable.com/${s}`,
  } as const;

  for (const slug of slugVariants(name, website)) {
    for (const type of Object.keys(FETCHERS) as AtsType[]) {
      const jobs = await FETCHERS[type](slug);
      if (jobs && jobs.length > 0) return { type, slug, careersUrl: careersUrls[type](slug) };
    }
  }

  if (website) {
    const origin = new URL(website.startsWith("http") ? website : `https://${website}`).origin;
    for (const path of ["/careers", "/jobs", "/about/careers"]) {
      const url = origin + path;
      try {
        if (!(await robotsAllowed(url))) continue;
        const res = await politeFetch(url, {}, 0);
        if (!res.ok) continue;
        const html = await res.text();
        const m =
          html.match(/boards\.greenhouse\.io\/(?:embed\/job_board\?for=)?([a-z0-9_-]+)/i) && { type: "greenhouse" as const, slug: html.match(/boards\.greenhouse\.io\/(?:embed\/job_board\?for=)?([a-z0-9_-]+)/i)![1] } ||
          html.match(/jobs\.lever\.co\/([a-z0-9_-]+)/i) && { type: "lever" as const, slug: html.match(/jobs\.lever\.co\/([a-z0-9_-]+)/i)![1] } ||
          html.match(/jobs\.ashbyhq\.com\/([a-z0-9_.-]+)/i) && { type: "ashby" as const, slug: html.match(/jobs\.ashbyhq\.com\/([a-z0-9_.-]+)/i)![1] } ||
          html.match(/apply\.workable\.com\/([a-z0-9_-]+)/i) && { type: "workable" as const, slug: html.match(/apply\.workable\.com\/([a-z0-9_-]+)/i)![1] };
        if (m && !["embed", "api"].includes(m.slug)) {
          const jobs = await FETCHERS[m.type](m.slug);
          if (jobs) return { type: m.type, slug: m.slug, careersUrl: url };
        }
      } catch { /* try next path */ }
    }
  }
  return null;
}
