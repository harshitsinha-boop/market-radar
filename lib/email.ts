/** Brief delivery via Resend. No-op (returns false) when not configured. */
export async function sendEmail(subject: string, markdown: string): Promise<boolean> {
  const key = process.env.RESEND_API_KEY, to = process.env.BRIEF_TO_EMAIL;
  if (!key || !to) return false;
  const html = `<pre style="font:14px/1.5 -apple-system,Segoe UI,sans-serif;white-space:pre-wrap">${markdown.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</pre>`;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({ from: process.env.BRIEF_FROM_EMAIL ?? "onboarding@resend.dev", to: [to], subject, html, text: markdown }),
  });
  if (!res.ok) throw new Error(`Resend ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return true;
}
