import { NextResponse, type NextRequest } from "next/server";

/**
 * Private dashboard: HTTP basic auth on every page.
 * - /api/cron/* is excluded here; it is protected by `Authorization: Bearer CRON_SECRET` in the route.
 * - DEMO_MODE=true: no auth (public recruiter snapshot), but /admin and write endpoints are hidden.
 */
export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (pathname.startsWith("/api/cron/")) return NextResponse.next();

  if (process.env.DEMO_MODE === "true") {
    if (pathname.startsWith("/admin") || pathname.startsWith("/api/")) {
      return new NextResponse("Not available in demo mode", { status: 404 });
    }
    return NextResponse.next();
  }

  // DASHBOARD_AUTH=vercel: the platform (Vercel Authentication on all deployments) is the gate, no basic-auth prompt.
  if (process.env.DASHBOARD_AUTH === "vercel") return NextResponse.next();

  const expected = process.env.DASHBOARD_PASSWORD;
  if (!expected) return new NextResponse("DASHBOARD_PASSWORD not configured", { status: 503 });

  const header = req.headers.get("authorization") ?? "";
  if (header.startsWith("Basic ")) {
    try {
      const decoded = atob(header.slice(6));
      const pass = decoded.slice(decoded.indexOf(":") + 1);
      if (pass === expected) return NextResponse.next();
    } catch {
      /* fall through */
    }
  }
  return new NextResponse("Authentication required", {
    status: 401,
    headers: { "WWW-Authenticate": 'Basic realm="Market Radar", charset="UTF-8"' },
  });
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
