// Market data from DEX Screener (public API, no key, ~300 req/min on token endpoints).
// Anything DEX Screener does not return is reported as unavailable — never estimated.

const DEXSCREENER = process.env.DEXSCREENER_API_BASE || "https://api.dexscreener.com";
const GECKOTERMINAL = process.env.GECKOTERMINAL_API_BASE || "https://api.geckoterminal.com";

export type Market = {
  mint: string;
  priceUsd: number | null;
  marketCapUsd: number | null;
  /** True when DEX Screener only reported fully diluted value, not market cap. */
  isFdv: boolean;
  volume24hUsd: number | null;
  volume1hUsd: number | null;
  volume6hUsd: number | null;
  liquidityUsd: number | null;
  change: { m5: number | null; h1: number | null; h6: number | null; h24: number | null };
  txns1h: { buys: number; sells: number } | null;
  txns24h: { buys: number; sells: number } | null;
  pairAddress: string | null;
  pairCreatedAt: string | null;
  dexId: string | null;
  url: string | null;
  updatedAt: string;
};

type Pair = {
  dexId?: string;
  pairAddress?: string;
  url?: string;
  priceUsd?: string;
  marketCap?: number;
  fdv?: number;
  pairCreatedAt?: number;
  volume?: { m5?: number; h1?: number; h6?: number; h24?: number };
  priceChange?: { m5?: number; h1?: number; h6?: number; h24?: number };
  txns?: { h1?: { buys?: number; sells?: number }; h24?: { buys?: number; sells?: number } };
  liquidity?: { usd?: number };
  baseToken?: { address?: string };
};

function num(v: unknown): number | null {
  const n = typeof v === "string" ? Number(v) : typeof v === "number" ? v : NaN;
  return Number.isFinite(n) ? n : null;
}

function sum(ps: Pair[], f: (p: Pair) => unknown): number | null {
  const vals = ps.map((p) => num(f(p))).filter((v): v is number => v !== null);
  return vals.length ? vals.reduce((a, b) => a + b, 0) : null;
}

export async function marketFor(mints: string[]): Promise<Map<string, Market>> {
  const out = new Map<string, Market>();
  if (process.env.DEMO_MODE === "1") {
    const { demo } = await import("./demo");
    for (const m of mints) {
      const v = demo.market(m);
      if (v) out.set(m, v);
    }
    return out;
  }
  const unique = [...new Set(mints)].filter((m) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(m));
  const chunks: string[][] = [];
  for (let i = 0; i < unique.length; i += 30) chunks.push(unique.slice(i, i + 30));
  await Promise.all(
    chunks.map(async (chunk) => {
      try {
        const res = await fetch(`${DEXSCREENER}/tokens/v1/solana/${chunk.join(",")}`, {
          next: { revalidate: 60 },
          signal: AbortSignal.timeout(8_000),
        } as RequestInit);
        if (!res.ok) return;
        const pairs = (await res.json()) as Pair[];
        if (!Array.isArray(pairs)) return;
        // Several pairs per token are possible (bonding curve, then PumpSwap). Sum volume and
        // transactions; take the deepest pair for price, market cap and price change.
        const byMint = new Map<string, Pair[]>();
        for (const p of pairs) {
          const m = p.baseToken?.address;
          if (!m || !chunk.includes(m)) continue;
          byMint.set(m, [...(byMint.get(m) ?? []), p]);
        }
        for (const [m, ps] of byMint) {
          const best = [...ps].sort((a, b) => (num(b.liquidity?.usd) ?? 0) - (num(a.liquidity?.usd) ?? 0))[0];
          const created = ps.map((p) => num(p.pairCreatedAt)).filter((v): v is number => v !== null);
          const mc = num(best.marketCap);
          const t1b = sum(ps, (p) => p.txns?.h1?.buys);
          const t1s = sum(ps, (p) => p.txns?.h1?.sells);
          const t24b = sum(ps, (p) => p.txns?.h24?.buys);
          const t24s = sum(ps, (p) => p.txns?.h24?.sells);
          out.set(m, {
            mint: m,
            priceUsd: num(best.priceUsd),
            marketCapUsd: mc ?? num(best.fdv),
            isFdv: mc == null && num(best.fdv) != null,
            volume24hUsd: sum(ps, (p) => p.volume?.h24),
            volume6hUsd: sum(ps, (p) => p.volume?.h6),
            volume1hUsd: sum(ps, (p) => p.volume?.h1),
            liquidityUsd: num(best.liquidity?.usd),
            change: {
              m5: num(best.priceChange?.m5),
              h1: num(best.priceChange?.h1),
              h6: num(best.priceChange?.h6),
              h24: num(best.priceChange?.h24),
            },
            txns1h: t1b != null || t1s != null ? { buys: t1b ?? 0, sells: t1s ?? 0 } : null,
            txns24h: t24b != null || t24s != null ? { buys: t24b ?? 0, sells: t24s ?? 0 } : null,
            pairAddress: best.pairAddress ?? null,
            pairCreatedAt: created.length ? new Date(Math.min(...created)).toISOString() : null,
            dexId: best.dexId ?? null,
            url: best.url ?? null,
            updatedAt: new Date().toISOString(),
          });
        }
      } catch {
        // Unavailable for this chunk; callers show "Unavailable".
      }
    }),
  );
  return out;
}

/**
 * Price points derived exactly from DEX Screener's reported changes: the price N ago is
 * price / (1 + change). Only windows the token has existed for are used.
 */
export function trendPoints(m: Market | null, ageMs: number): number[] | null {
  if (!m?.priceUsd) return null;
  const now = m.priceUsd;
  const windows: Array<[number | null, number]> = [
    [m.change.h24, 24 * 3_600_000],
    [m.change.h6, 6 * 3_600_000],
    [m.change.h1, 3_600_000],
    [m.change.m5, 300_000],
  ];
  const pts: number[] = [];
  for (const [c, span] of windows) {
    if (c == null || span > ageMs) continue;
    const p = now / (1 + c / 100);
    if (Number.isFinite(p) && p > 0) pts.push(p);
  }
  if (pts.length < 2) return null;
  pts.push(now);
  return pts;
}

export type Candle = { time: number; open: number; high: number; low: number; close: number; volume: number };

const TF: Record<string, { unit: "minute" | "hour" | "day"; agg: number }> = {
  "1m": { unit: "minute", agg: 1 },
  "5m": { unit: "minute", agg: 5 },
  "15m": { unit: "minute", agg: 15 },
  "1h": { unit: "hour", agg: 1 },
  "4h": { unit: "hour", agg: 4 },
  "1d": { unit: "day", agg: 1 },
};
export const TIMEFRAMES = Object.keys(TF);

/** OHLCV from GeckoTerminal's public API for a pool (≈30 req/min, cached 60 s here). */
export async function candlesFor(pool: string, tf: string): Promise<Candle[] | null> {
  const t = TF[tf];
  if (!t || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(pool)) return null;
  try {
    const res = await fetch(
      `${GECKOTERMINAL}/api/v2/networks/solana/pools/${pool}/ohlcv/${t.unit}?aggregate=${t.agg}&limit=300&currency=usd&token=base`,
      { next: { revalidate: 60 }, signal: AbortSignal.timeout(8_000), headers: { accept: "application/json" } } as RequestInit,
    );
    if (!res.ok) return null;
    const j = (await res.json()) as { data?: { attributes?: { ohlcv_list?: number[][] } } };
    const list = j.data?.attributes?.ohlcv_list;
    if (!Array.isArray(list)) return null;
    return list
      .map(([time, open, high, low, close, volume]) => ({ time, open, high, low, close, volume }))
      .filter((c) => [c.time, c.open, c.high, c.low, c.close].every(Number.isFinite))
      .sort((a, b) => a.time - b.time);
  } catch {
    return null;
  }
}
