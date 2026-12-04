import { NextResponse, type NextRequest } from "next/server";
import { runJob } from "@/lib/jobs";

export const maxDuration = 300;
export const dynamic = "force-dynamic";

/** GET (Vercel Cron) or POST. Auth: `Authorization: Bearer ${CRON_SECRET}`. Optional ?days=&batch= */
async function handle(req: NextRequest, ctx: { params: Promise<{ job: string }> }) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const { job } = await ctx.params;
  const sp = req.nextUrl.searchParams;
  try {
    const out = await runJob(job, { days: sp.has("days") ? Number(sp.get("days")) : undefined, batch: sp.has("batch") ? Number(sp.get("batch")) : undefined });
    return NextResponse.json(out);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
export { handle as GET, handle as POST };
