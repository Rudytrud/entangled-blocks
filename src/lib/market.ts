// Market data from DEX Screener (public API, no key, ~300 req/min on pair endpoints).
// Anything DEX Screener does not return is reported as unavailable — never estimated.

export type Market = {
  mint: string;
  priceUsd: number | null;
  marketCapUsd: number | null;
  volume24hUsd: number | null;
  liquidityUsd: number | null;
  pairAddress: string | null;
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
  volume?: { h24?: number };
  liquidity?: { usd?: number };
  baseToken?: { address?: string };
};

function num(v: unknown): number | null {
  const n = typeof v === "string" ? Number(v) : typeof v === "number" ? v : NaN;
  return Number.isFinite(n) ? n : null;
}

export async function marketFor(mints: string[]): Promise<Map<string, Market>> {
  const out = new Map<string, Market>();
  const unique = [...new Set(mints)].filter((m) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(m));
  for (let i = 0; i < unique.length; i += 30) {
    const chunk = unique.slice(i, i + 30);
    try {
      const res = await fetch(`https://api.dexscreener.com/tokens/v1/solana/${chunk.join(",")}`, {
        next: { revalidate: 60 },
        signal: AbortSignal.timeout(8_000),
      } as RequestInit);
      if (!res.ok) continue;
      const pairs = (await res.json()) as Pair[];
      if (!Array.isArray(pairs)) continue;
      // Several pairs per token are possible (bonding curve, then PumpSwap). Sum volume, take the
      // deepest pair for price and market cap.
      const byMint = new Map<string, Pair[]>();
      for (const p of pairs) {
        const m = p.baseToken?.address;
        if (!m || !chunk.includes(m)) continue;
        byMint.set(m, [...(byMint.get(m) ?? []), p]);
      }
      for (const [m, ps] of byMint) {
        const best = [...ps].sort((a, b) => (num(b.liquidity?.usd) ?? 0) - (num(a.liquidity?.usd) ?? 0))[0];
        const vols = ps.map((p) => num(p.volume?.h24)).filter((v): v is number => v !== null);
        out.set(m, {
          mint: m,
          priceUsd: num(best.priceUsd),
          marketCapUsd: num(best.marketCap) ?? num(best.fdv),
          volume24hUsd: vols.length ? vols.reduce((a, b) => a + b, 0) : null,
          liquidityUsd: num(best.liquidity?.usd),
          pairAddress: best.pairAddress ?? null,
          dexId: best.dexId ?? null,
          url: best.url ?? null,
          updatedAt: new Date().toISOString(),
        });
      }
    } catch {
      // Unavailable for this chunk; callers show "Unavailable".
    }
  }
  return out;
}
