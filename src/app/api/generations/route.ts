import { fail, intParam, json, noDb } from "@/lib/api";
import { listGenerations } from "@/lib/queries";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const nd = noDb();
  if (nd) return nd;
  const u = new URL(req.url);
  const before = intParam(u.searchParams.get("before"));
  const limit = Math.min(48, intParam(u.searchParams.get("limit")) ?? 12);
  try {
    return json({ generations: await listGenerations(limit, before ?? undefined) });
  } catch (e) {
    console.error("generations", e);
    return fail(500, "Generations unavailable");
  }
}
