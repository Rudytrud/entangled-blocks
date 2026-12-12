import { createHash } from "node:crypto";
import { config } from "./config";
import { q1 } from "./db";

export function clientIp(req: Request): string {
  const h = req.headers;
  return (h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "unknown").trim();
}

export function ipHash(req: Request): string {
  return createHash("sha256").update(config.ipHashSalt + clientIp(req)).digest("hex").slice(0, 32);
}

/** Fixed-window limiter stored in Postgres. Returns true when the request is allowed. */
export async function allow(req: Request, name: string, limit: number, windowSec: number): Promise<boolean> {
  if (config.demoMode) return true;
  const bucket = `${name}:${ipHash(req)}`;
  const row = await q1<{ hits: number }>(
    `insert into entangled.rate_limits (bucket, window_start, hits)
     values ($1, to_timestamp(floor(extract(epoch from now()) / $2) * $2), 1)
     on conflict (bucket, window_start) do update set hits = entangled.rate_limits.hits + 1
     returning hits`,
    [bucket, windowSec],
  );
  // Opportunistic cleanup of old windows.
  if (Math.random() < 0.02) {
    await q1("delete from entangled.rate_limits where window_start < now() - interval '1 day'");
  }
  return (row?.hits ?? 0) <= limit;
}
