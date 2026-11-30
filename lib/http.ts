import "server-only";
import { NextResponse } from "next/server";

export function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

export function fail(message: string, status = 400) {
  return json({ error: message }, status);
}

export function originOf(req: Request) {
  const fromEnv = (process.env.APP_URL || "").replace(/\/$/, "");
  if (fromEnv) return fromEnv;
  const h = req.headers;
  const host = h.get("x-forwarded-host") || h.get("host");
  const proto = h.get("x-forwarded-proto") || "https";
  return host ? `${proto}://${host}` : new URL(req.url).origin;
}

// Best-effort, per-instance throttle for public endpoints. On Vercel each function
// instance keeps its own map, so this blunts bursts; use Vercel WAF rate limiting
// rules for a hard limit (see README).
const buckets = new Map<string, { n: number; reset: number }>();
export function throttle(req: Request, key: string, limit: number, windowMs: number) {
  const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "local";
  const k = `${key}:${ip}`;
  const now = Date.now();
  const b = buckets.get(k);
  if (!b || b.reset < now) {
    buckets.set(k, { n: 1, reset: now + windowMs });
    return true;
  }
  b.n++;
  if (buckets.size > 5000) buckets.clear();
  return b.n <= limit;
}
