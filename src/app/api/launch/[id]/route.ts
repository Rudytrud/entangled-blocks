import { fail, json, noDb } from "@/lib/api";
import { advanceLaunch } from "@/lib/launches";
import { allow } from "@/lib/ratelimit";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

// Poll a launch. Each call advances it: confirmation → on-chain verification → generation → record.
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const nd = noDb();
  if (nd) return nd;
  if (!(await allow(req, "launch-status", 90, 60))) return fail(429, "Too many requests. Try again in a minute.");
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return fail(400, "Invalid id");
  try {
    const s = await advanceLaunch(id);
    if (!s) return fail(404, "Launch not found");
    return json(s);
  } catch (e) {
    console.error("launch status", e);
    return json({ id, status: "submitted", error: e instanceof Error ? e.message : "Verification pending" });
  }
}
