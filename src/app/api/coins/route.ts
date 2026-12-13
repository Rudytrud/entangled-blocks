import { fail, intParam, json, noDb } from "@/lib/api";
import { discover, SORTS, type Sort } from "@/lib/discover";
import { allow } from "@/lib/ratelimit";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const nd = noDb();
  if (nd) return nd;
  if (!(await allow(req, "coins", 120, 60))) return fail(429, "Too many requests. Try again in a minute.");
  const u = new URL(req.url);
  const limit = Math.min(100, intParam(u.searchParams.get("limit")) ?? 20);
  const sortRaw = u.searchParams.get("sort") ?? "latest";
  const sort = (SORTS as string[]).includes(sortRaw) ? (sortRaw as Sort) : "latest";
  const scope = u.searchParams.get("scope") === "current" ? "current" : "all";
  const q = (u.searchParams.get("q") ?? "").slice(0, 64);
  const generation = intParam(u.searchParams.get("generation"));
  try {
    const r = await discover({ q, scope, sort, limit, generation });
    return json(r, { cache: "public, s-maxage=15, stale-while-revalidate=60" });
  } catch (e) {
    console.error("coins", e);
    return fail(500, "Coins unavailable");
  }
}
