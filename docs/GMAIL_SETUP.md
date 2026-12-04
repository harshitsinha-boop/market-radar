# Gmail OAuth setup (read-only, ~5 minutes)

Used only to read newsletters listed in `NEWSLETTER_SENDERS` (default: The Ken). Scope: `gmail.readonly`.

1. Open <https://console.cloud.google.com/> → create a project (e.g. `market-radar`).
2. **APIs & Services → Library** → enable **Gmail API**.
3. **APIs & Services → OAuth consent screen** → User type **External** → fill app name + your email → add yourself under **Test users**. (Leave in *Testing*; refresh tokens for test users last 7 days — see note below.)
4. **Credentials → Create credentials → OAuth client ID** → application type **Desktop app** → copy the client ID and secret into `.env.local`:
   ```
   GOOGLE_CLIENT_ID=...
   GOOGLE_CLIENT_SECRET=...
   GMAIL_ACCOUNT=you@gmail.com
   ```
5. Run `npx tsx scripts/gmail-auth.ts`, open the printed URL, approve **read-only** access, and copy the printed `GOOGLE_REFRESH_TOKEN` into `.env.local` and Vercel env vars.
6. Backfill The Ken: `npm run job -- newsletters --days=120`.

> **Token lifetime:** while the consent screen is in *Testing*, Google expires refresh tokens after 7 days. For a durable token, click **Publish app** on the consent screen (you can stay unverified for personal use — you'll see a warning screen once) and re-run step 5.

Privacy: email bodies are converted to text in memory, summarised by the LLM, and discarded. Only extracted signals, a ≤2-sentence paraphrase and a link are stored, flagged `confidential=true`, and excluded from `DEMO_MODE`.
