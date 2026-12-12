import { fail, isBase58Address, json, noDb } from "@/lib/api";
import { marketFor } from "@/lib/market";
import { curveProgress } from "@/lib/pump";
import { getToken } from "@/lib/queries";
import { allow } from "@/lib/ratelimit";

export const dynamic = "force-dynamic";

// Live market data for one coin (polled by its page).
export async function GET(req: Request, ctx: { params: Promise<{ mint: string }> }) {
  const nd = noDb();
  if (nd) return nd;
  if (!(await allow(req, "coin", 120, 60))) return fail(429, "Too many requests. Try again in a minute.");
  const { mint } = await ctx.params;
  if (!isBase58Address(mint)) return fail(400, "Invalid mint");
  const token = await getToken(mint);
  if (!token) return fail(404, "Not an Entangled Blocks coin");
  const [market, curve] = await Promise.all([marketFor([mint]), curveProgress(mint)]);
  return json({ market: market.get(mint) ?? null, curve });
}
