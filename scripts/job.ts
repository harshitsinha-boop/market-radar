import { config as loadEnv } from "dotenv";
loadEnv({ path: [".env.local", ".env"] });
import { runJob } from "../lib/jobs";

/** Usage: npm run job -- <funding|newsletters|jobs|ats-discovery|stories|score|brief|all> [--days=N] [--batch=N] [--repeat=K] */
(async () => {
  const [job, ...flags] = process.argv.slice(2);
  if (!job) { console.error("usage: npm run job -- <job> [--days=N] [--batch=N] [--repeat=K]"); process.exit(1); }
  const f = Object.fromEntries(flags.map((x) => x.replace(/^--/, "").split("=")));
  const repeat = Number(f.repeat ?? 1);
  for (let i = 0; i < repeat; i++) {
    const out = await runJob(job, { days: f.days ? Number(f.days) : undefined, batch: f.batch ? Number(f.batch) : undefined });
    console.log(JSON.stringify(out, null, 2));
  }
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
