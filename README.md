# 📡 Market & Hiring Radar

**A GTM-intelligence agent that, every Monday, answers: _which 15 companies should I go after this week — why now, which role, which portfolio build impresses them, and what do I send?_**

Tracks India Series A+ funding, India→UAE/GCC expansion, live P0/P1 roles (revenue, partnerships, founder's office, growth) and "built it → got hired" stories; scores every company with an explainable 0–110 score; and writes a weekly brief with outreach drafts. It is the kind of work Founder's Office / partnerships teams do by hand — automated, evaluated and deployed.

> 🎬 _30-sec demo GIF: `docs/demo.gif` (record with the script in [docs/DEMO.md](docs/DEMO.md))_ · 🔗 Demo deploy (sanitized): https://market-radar-demo.vercel.app (sanitized: no Ken-derived rows, no drafts, no admin)

## Eval snapshot

Run `npm run eval` → writes `eval_results` + [`evals/REPORT.md`](evals/REPORT.md). Current numbers (starter fixtures are author-labelled; **replace with your own labels in `/admin/label`** for the real figures):

| Eval | Result | n | Basis |
|---|---|---|---|
| Role classifier — P0/P1 precision / recall (rules-first) | 100% / 100% (all four buckets) | 30 labelled + 20 negatives | author-labelled fixture titles |
| Dedupe (same company + round ≤ 21 days) precision / recall | 100% / 100% | 12 pairs | author-labelled fixture pairs |
| Funding extraction (company · round · amount ±10% · investors F1 · GCC flag) | _pending_ — needs your 40–50 labels + `GEMINI_API_KEY` | – | `/admin/label` |
| Pay-estimate sanity (within ±30% of posted) | 0% — **not meaningful**: only 1 live role has posted pay, so the estimator can't be validated yet | 1 | live data |
| Freshness — median hours publish → in DB | 23.2 h (includes backfilled articles; steady state is lower) | 436 | live data |
| Brief usefulness — % “useful” | _pending_ — mark companies in `/brief` | – | your feedback |

Fixture scores are intentionally labelled as such: the rules and the fixtures were written together, so treat 100% as a smoke test, not a benchmark.

## Architecture

```mermaid
flowchart LR
  subgraph Sources
    RSS[RSS: Inc42, Entrackr, YourStory, ET, Wamda, …]
    SRCH[Exa search: funding, expansion, boards, X/LinkedIn snippets]
    ATS[ATS APIs: Greenhouse · Lever · Ashby · Workable]
    GM[Gmail API: The Ken, read-only]
    YT[YouTube · Reddit · Instagram adapter OFF]
  end
  RSS & SRCH --> ART[(articles)] --> GATE{keyword gate} --> EXT[Gemini Flash<br/>structured extraction + zod]
  EXT --> FE[(funding_events)] & CO[(companies)]
  GM --> NI[(newsletter_items<br/>signals only)] --> FE
  ATS --> JP[(job_posts)] --> CLS[rules-first classifier + pay check]
  YT --> ST[(stories)]
  FE & CO & JP --> SC[[company_scores view<br/>+ score_breakdown]]
  SC --> BR[Gemini Pro weekly brief] --> BRF[(briefs)] --> UI
  SC & ST --> UI[Next.js + CoreUI dashboard<br/>Vercel login or basic-auth / DEMO_MODE]
  CRON[Vercel Cron / GitHub Actions] -->|Bearer CRON_SECRET| API[/api/cron/job/] --> Sources
```

Every job is **batched, resumable and idempotent** and writes a `runs` row (fetched / new / deduped / llm_calls / tokens / errors).

## How scoring works

`company_scores` (a SQL view, so the dashboard, brief and evals all read the same number) sums seven components — **max 110** — and exposes `score_breakdown` JSON that the UI expands for every score:

| Component | Max | Rule |
|---|---|---|
| Funding recency | 30 | ≤30d 30 · ≤90d 22 · ≤180d 12 · older 5 |
| Round size | 15 | ≥$50M 15 · ≥$20M 11 · ≥$8M 7 · any 3 |
| Stage | 10 | Series C+/public 10 · B 9 · A 6 |
| India→UAE corridor | 15 | corridor flag or GCC expansion 15 · UAE presence 8 |
| Matched open roles | 20 | 8 per P0 role, 5 per P1 (capped) |
| Pay bar met | 10 | any role ≥ ₹50 LPA / AED 300K (posted or **labelled** estimate) |
| Experience fit | 10 | edtech / creator economy / consumer / fintech / AI & B2B SaaS / marketplace / proptech |

Weights live in one place: `db/migrations/001_additions.sql` (mirrored read-only in `lib/config.ts`).

## Compliance & data handling

| Source | Method | Notes |
|---|---|---|
| News sites | Public RSS + polite fetch (identifying UA, per-host spacing, back-off on 429/403, robots.txt check on HTML) | Feeds that returned 403/404 are **not** circumvented — covered via search instead (see `lib/sources.ts`) |
| Job boards | ATS public JSON APIs; recruiter boards via **search results only** | No scraping of LinkedIn / iimjobs / Instahyre / Wellfound |
| LinkedIn / X | Search-result titles, snippets, URLs only | No logged-in access |
| Instagram | **Off** (`ENABLE_INSTAGRAM=false`); Apify adapter on public hashtags only | Never a personal login; fails gracefully |
| The Ken (paid) | Your own Gmail, `gmail.readonly` | Stores signals + ≤2-sentence paraphrase + link only; never full text; `confidential=true`; excluded from `DEMO_MODE` |
| People | Public business info only | Hiring contacts = role/title + public URL from search results |

The dashboard is private: either Vercel Authentication (`DASHBOARD_AUTH=vercel`, no password prompt) or HTTP basic auth (`DASHBOARD_PASSWORD`). `DEMO_MODE=true` serves a sanitized snapshot: no Ken-derived rows, no outreach drafts, no notes, no admin.

## Weekly cost (estimate — verify against `runs.stats`)

Roughly 900 Flash extractions/week (~1k tokens each) + 2 Pro calls for the brief ≈ **~1M Flash tokens + ~30k Pro tokens/week** → low single-digit USD on paid Gemini tiers, or $0 inside the free tier (the LLM queue spaces calls 4 s apart). Exa and Resend free tiers cover the volume. Real token usage is logged per run in `runs.stats` and shown at `/admin`.

## Setup (< 10 commands)

```bash
git clone https://github.com/<you>/market-radar && cd market-radar
npm install
cp .env.example .env.local            # fill DATABASE_URL, DASHBOARD_PASSWORD, CRON_SECRET, GEMINI_API_KEY, SEARCH_API_KEY …
npm run db:migrate                    # verifies base schema, applies db/migrations/*.sql
npm run models                        # lists Gemini models → set EXTRACT_MODEL (Flash) / BRIEF_MODEL (Pro)
npm run feeds:check                   # verify RSS sources
npm run seed                          # 91 target companies from data/seed_companies.csv
npm run job -- all --days=120         # backfill (re-run until “new” hits 0); then: npm run job -- brief
npm run dev                           # http://localhost:3000
```

Gmail/The Ken: [docs/GMAIL_SETUP.md](docs/GMAIL_SETUP.md). Scheduling: `vercel.json` (daily `all` 06:30 IST, Monday `brief` 08:00 IST) or the GitHub Actions fallback in `.github/workflows/cron.yml`.

## Stack

Next.js 15 (App Router, TS) · Neon Postgres (`@neondatabase/serverless`, `pg_trgm`) · Gemini via `@google/genai` behind a small `LLM` interface (`lib/llm.ts`) with zod-validated structured output, one retry, token logging · Exa search · Gmail API · CoreUI (MIT) for the UI.

## Roadmap — Builds 1–6 (chosen using what this radar finds)

1. Signals → pipeline agent · 2. Partner-program engine · 3. Deal desk + forecast · 4. Account health + auto-QBR · 5. Market-entry analyser · 6. Growth engine. Later adapters designed for: Tracxn CSV upload, Granola meeting notes, Google Calendar outreach blocks.

## Known gaps

- Hub71's Indian cohort isn't hand-listed in the seed (couldn't be verified); the `Hub71 Indian startup Abu Dhabi` search query surfaces them.
- Seed `stage` is blank for companies whose latest round couldn't be verified; `npm run job -- score` infers it from funding events.
- Pay for roles without posted comp is an estimate (labelled `est.`), from a tunable table in `lib/pay.ts`.

## Credits & licence

Code: MIT (see `LICENSE`). UI built with [CoreUI](https://coreui.io) (MIT) — see `THIRD_PARTY_LICENSES.md`.
