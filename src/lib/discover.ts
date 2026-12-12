import { marketFor, trendPoints, type Market } from "./market";
import { getStatus, searchTokens, type TokenRow } from "./queries";

export type Sort = "latest" | "trending" | "gainers" | "losers" | "mcap";
export const SORTS: Sort[] = ["latest", "trending", "gainers", "losers", "mcap"];

export type DiscoverCoin = TokenRow & { market: Market | null; trend: number[] | null };

/**
 * Coins for the discovery views. Market-based sorts look at the newest 200 matching coins (the
 * market API is queried 30 at a time and cached for a minute). Coins without market data sort last
 * and are never given invented numbers.
 */
export async function discover(opts: { q?: string; scope?: "current" | "all"; generation?: number | null; sort?: Sort; limit?: number }) {
  const sort = opts.sort ?? "latest";
  let generation = opts.generation ?? null;
  if (opts.scope === "current" && generation == null) generation = (await getStatus()).tip?.height ?? null;
  const pool = await searchTokens({ q: opts.q, generation, limit: sort === "latest" ? (opts.limit ?? 50) : 200 });
  const market = await marketFor(pool.map((t) => t.mint));
  const now = Date.now();
  let coins: DiscoverCoin[] = pool.map((t) => {
    const m = market.get(t.mint) ?? null;
    return { ...t, market: m, trend: trendPoints(m, now - new Date(t.solana_block_time).getTime()) };
  });
  const val = (c: DiscoverCoin): number | null => {
    const m = c.market;
    if (!m) return null;
    if (sort === "trending") return m.volume1hUsd ?? (m.txns1h ? m.txns1h.buys + m.txns1h.sells : null);
    if (sort === "gainers" || sort === "losers") return m.change.h1;
    if (sort === "mcap") return m.marketCapUsd;
    return null;
  };
  if (sort !== "latest") {
    const dir = sort === "losers" ? 1 : -1;
    // A 1-hour change is only meaningful for coins at least an hour old.
    const oldEnough = (c: DiscoverCoin) => now - new Date(c.solana_block_time).getTime() >= 3_600_000;
    coins = coins
      .filter((c) =>
        sort === "gainers" ? oldEnough(c) && (val(c) ?? -Infinity) > 0 : sort === "losers" ? oldEnough(c) && (val(c) ?? Infinity) < 0 : true,
      )
      .sort((a, b) => {
        const va = val(a);
        const vb = val(b);
        if (va == null && vb == null) return 0;
        if (va == null) return 1;
        if (vb == null) return -1;
        return (va - vb) * dir;
      });
  }
  return { coins: coins.slice(0, opts.limit ?? 50), generation, sort };
}
