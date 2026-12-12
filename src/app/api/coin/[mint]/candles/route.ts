import { fail, isBase58Address, json, noDb } from "@/lib/api";
import { candlesFor, marketFor, TIMEFRAMES } from "@/lib/market";
import { getToken } from "@/lib/queries";
import { allow } from "@/lib/ratelimit";
import { config } from "@/lib/config";
import { demo } from "@/lib/demo";

export const dynamic = "force-dynamic";

// Price candles for a coin's main pool (GeckoTerminal). Empty when no pool or no history exists.
export async function GET(req: Request, ctx: { params: Promise<{ mint: string }> }) {
  const nd = noDb();
  if (nd) return nd;
  if (!(await allow(req, "candles", 60, 60))) return fail(429, "Too many requests. Try again in a minute.");
  const { mint } = await ctx.params;
  if (!isBase58Address(mint)) return fail(400, "Invalid mint");
  const tf = new URL(req.url).searchParams.get("tf") ?? "5m";
  if (!TIMEFRAMES.includes(tf)) return fail(400, "Unknown timeframe");
  if (!(await getToken(mint))) return fail(404, "Not a QBLOCKS coin");
  if (config.demoMode) return json({ pool: "demo", candles: demo.candles(mint, tf), source: "Illustrative demo data", demo: true });
  const pool = (await marketFor([mint])).get(mint)?.pairAddress ?? null;
  if (!pool) return json({ pool: null, candles: [], source: null });
  const candles = await candlesFor(pool, tf);
  return json({ pool, candles: candles ?? [], source: candles ? "GeckoTerminal" : null, unavailable: candles === null });
}
