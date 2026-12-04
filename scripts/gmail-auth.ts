import { config as loadEnv } from "dotenv";
loadEnv({ path: [".env.local", ".env"] });
import http from "node:http";
import { appendFileSync } from "node:fs";

/**
 * One-time helper: obtains a Gmail refresh token via a local loopback OAuth flow.
 * Requires GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET (a "Desktop app" OAuth client) in .env.local.
 * See docs/GMAIL_SETUP.md. Scope: gmail.readonly only.
 */
const PORT = 8765;
const redirect = `http://127.0.0.1:${PORT}/callback`;
const id = process.env.GOOGLE_CLIENT_ID;
const secret = process.env.GOOGLE_CLIENT_SECRET;
if (!id || !secret) {
  console.error("Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env.local first.");
  process.exit(1);
}

const authUrl =
  "https://accounts.google.com/o/oauth2/v2/auth?" +
  new URLSearchParams({
    client_id: id, redirect_uri: redirect, response_type: "code", access_type: "offline", prompt: "consent",
    scope: "https://www.googleapis.com/auth/gmail.readonly",
    ...(process.env.GMAIL_ACCOUNT ? { login_hint: process.env.GMAIL_ACCOUNT } : {}),
  });

console.log("Open this URL in your browser and approve read-only access:\n\n" + authUrl + "\n");

http
  .createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", redirect);
    if (url.pathname !== "/callback") return void res.end();
    const code = url.searchParams.get("code");
    if (!code) return void res.end("No code returned.");
    const tok = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ code, client_id: id, client_secret: secret, redirect_uri: redirect, grant_type: "authorization_code" }),
    });
    const j = (await tok.json()) as { refresh_token?: string; error_description?: string };
    res.end(j.refresh_token ? "Done — check your terminal. You can close this tab." : `Failed: ${j.error_description}`);
    if (j.refresh_token) {
      appendFileSync(".env.local", `\nGOOGLE_REFRESH_TOKEN=${j.refresh_token}\n`); // never printed to the terminal
      console.log("\n✓ GOOGLE_REFRESH_TOKEN saved to .env.local");
    }
    else console.error("No refresh token returned:", j);
    process.exit(0);
  })
  .listen(PORT);
