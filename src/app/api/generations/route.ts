import { fail, intParam, json, noDb } from "@/lib/api";
import { listGenerations, searchGenerations } from "@/lib/queries";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const nd = noDb();
  if (nd) return nd;
  const u = new URL(req.url);
  const before = intParam(u.searchParams.get("before"));
  const limit = Math.min(48, intParam(u.searchParams.get("limit")) ?? 12);
  const query = (u.searchParams.get("q") ?? "").slice(0, 64);
  try {
    if (query) return json({ generations: await searchGenerations(query, limit) }, { cache: "public, s-maxage=15, stale-while-revalidate=60" });
    return json({ generations: await listGenerations(limit, before ?? undefined) }, { cache: "public, s-maxage=15, stale-while-revalidate=60" });
  } catch (e) {
    console.error("generations", e);
    return fail(500, "Generations unavailable");
  }
}
