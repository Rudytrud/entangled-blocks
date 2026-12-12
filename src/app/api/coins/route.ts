import { fail, intParam, json, noDb } from "@/lib/api";
import { marketFor } from "@/lib/market";
import { recentTokens } from "@/lib/queries";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const nd = noDb();
  if (nd) return nd;
  const limit = Math.min(50, intParam(new URL(req.url).searchParams.get("limit")) ?? 20);
  try {
    const tokens = await recentTokens(limit);
    const market = await marketFor(tokens.map((t) => t.mint));
    return json({
      coins: tokens.map((t) => ({ ...t, market: market.get(t.mint) ?? null })),
    });
  } catch (e) {
    console.error("coins", e);
    return fail(500, "Coins unavailable");
  }
}
