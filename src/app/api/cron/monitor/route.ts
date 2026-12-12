import { timingSafeEqual } from "node:crypto";
import { fail, json } from "@/lib/api";
import { config } from "@/lib/config";
import { runMonitor } from "@/lib/monitor";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Called once a minute by Supabase (pg_cron + pg_net) with the shared CRON_SECRET.
function authorised(req: Request): boolean {
  const secret = process.env.CRON_SECRET ?? "";
  const given = req.headers.get("x-cron-secret") ?? (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (secret.length < 32 || given.length !== secret.length) return false;
  return timingSafeEqual(Buffer.from(given), Buffer.from(secret));
}

async function handle(req: Request) {
  if (!authorised(req)) return fail(401, "Unauthorised");
  if (config.demoMode || !config.hasDatabase) return json({ skipped: config.demoMode ? "demo mode" : "no database" });
  const started = Date.now();
  // Bitcoin timestamps every fifth minute; everything else every run.
  const report = await runMonitor({ timestamps: new Date().getUTCMinutes() % 5 === 0 });
  if (report.errors.length) console.error("monitor run", report.errors);
  return json({ ...report, ms: Date.now() - started });
}

export const POST = handle;
export const GET = handle;
