import { after } from "next/server";
import { fail, json, noDb } from "@/lib/api";
import { maybeCatchUp } from "@/lib/generations";
import { getStatus } from "@/lib/queries";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET() {
  const nd = noDb();
  if (nd) return nd;
  try {
    after(() => maybeCatchUp().catch((e) => console.error("catch-up failed", e)));
    const s = await getStatus();
    return json({ ...s, serverTime: new Date().toISOString() }, { cache: "public, s-maxage=10, stale-while-revalidate=30" });
  } catch (e) {
    console.error("status", e);
    return fail(500, "Status unavailable");
  }
}
