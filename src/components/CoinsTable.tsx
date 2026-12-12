"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { CoinImage } from "./CoinImage";
import { External } from "./Logo";
import { useNow } from "./live";
import { age, int, pct, price, usd } from "@/lib/format";
import type { DiscoverCoin } from "@/lib/discover";

const mainnet = process.env.NEXT_PUBLIC_SOLANA_NETWORK === "mainnet";
const demoMode = process.env.NEXT_PUBLIC_DEMO_MODE === "1";

export function Spark({ points }: { points: number[] | null }) {
  if (!points || points.length < 2) return <span className="unavail small" title="Not enough price history yet">—</span>;
  const w = 96;
  const h = 28;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min || 1;
  const xy = points.map((p, i) => [(i / (points.length - 1)) * (w - 4) + 2, h - 3 - ((p - min) / span) * (h - 6)]);
  const up = points[points.length - 1] >= points[0];
  return (
    <svg className="spark" viewBox={`0 0 ${w} ${h}`} role="img" aria-label={up ? "Price trend up" : "Price trend down"}>
      <polyline points={xy.map((p) => p.join(",")).join(" ")} fill="none" stroke={up ? "var(--up)" : "var(--down)"} strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

export function Change({ c }: { c: DiscoverCoin }) {
  const young = Date.now() - new Date(c.solana_block_time).getTime() < 3_600_000;
  const v = c.market?.change.h1 ?? null;
  if (young) return <span className="pill" title="Younger than one hour, so there is no 1-hour change yet">New</span>;
  if (v == null) return <span className="unavail">—</span>;
  return <span className={`change ${v > 0 ? "up" : v < 0 ? "down" : ""}`}>{pct(v)}</span>;
}

export function TradeLink({ mint, compact = false }: { mint: string; compact?: boolean }) {
  if (!mainnet || demoMode) {
    return (
      <Link href={`/coin/${mint}`} className="trade-link btn btn-ghost btn-sm" title={demoMode ? "Sample coin: not tradeable" : "Trading opens on mainnet"}>
        View
      </Link>
    );
  }
  return (
    <a className="trade-link btn btn-ghost btn-sm" href={`https://pump.fun/coin/${mint}`} target="_blank" rel="noopener noreferrer" aria-label={compact ? "Trade on Pump.fun" : undefined}>
      Trade <External size={12} />
    </a>
  );
}

type Key = "mcap" | "price" | "change" | "vol" | "age";

export function CoinsTable({ coins, caption }: { coins: DiscoverCoin[]; caption: string }) {
  const now = useNow(30_000);
  const [sort, setSort] = useState<{ key: Key; dir: 1 | -1 } | null>(null);
  const rows = useMemo(() => {
    if (!sort) return coins;
    const v = (c: DiscoverCoin): number | null =>
      sort.key === "mcap"
        ? c.market?.marketCapUsd ?? null
        : sort.key === "price"
          ? c.market?.priceUsd ?? null
          : sort.key === "change"
            ? c.market?.change.h1 ?? null
            : sort.key === "vol"
              ? c.market?.volume24hUsd ?? null
              : -new Date(c.solana_block_time).getTime();
    return [...coins].sort((a, b) => {
      const va = v(a);
      const vb = v(b);
      if (va == null) return 1;
      if (vb == null) return -1;
      return (va - vb) * sort.dir;
    });
  }, [coins, sort]);

  const th = (key: Key, label: string, className = "r") => {
    const on = sort?.key === key;
    return (
      <th className={className} aria-sort={on ? (sort!.dir === 1 ? "ascending" : "descending") : "none"} scope="col">
        <button
          aria-pressed={on}
          onClick={() => setSort((s) => (s?.key === key ? (s.dir === -1 ? { key, dir: 1 } : null) : { key, dir: -1 }))}
        >
          {label}
          <svg width="8" height="10" viewBox="0 0 8 10" aria-hidden="true" style={{ opacity: on ? 1 : 0.35 }}>
            <path d="M4 0 8 4H0z" fill={on && sort!.dir === 1 ? "currentColor" : "#bbb"} />
            <path d="M4 10 0 6h8z" fill={on && sort!.dir === -1 ? "currentColor" : "#bbb"} />
          </svg>
        </button>
      </th>
    );
  };

  return (
    <>
      <table className="market-table">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            <th scope="col">Token</th>
            <th scope="col" className="hide-md">Generation</th>
            {th("mcap", "Market cap")}
            {th("price", "Price")}
            {th("change", "1h change")}
            {th("vol", "24h volume", "r hide-md")}
            {th("age", "Age")}
            <th scope="col" className="r hide-md">Trend</th>
            <th scope="col" className="r"><span className="sr-only">Trade</span></th>
          </tr>
        </thead>
        <tbody>
          {rows.map((c) => (
            <tr key={c.mint}>
              <td>
                <div className="token-cell">
                  <CoinImage src={c.image_url} symbol={c.symbol} className="coin-img" size={36} />
                  <span style={{ minWidth: 0 }}>
                    <Link href={`/coin/${c.mint}`}>{c.name}</Link>
                    <span className="sym">${c.symbol}</span>
                  </span>
                </div>
              </td>
              <td className="hide-md">
                <Link className="gen-link tnum" href={`/generation/${c.generation_height}`}>#{int(c.generation_height)}</Link>
              </td>
              <td className="r">
                {c.market?.marketCapUsd != null ? (
                  <>
                    {usd(c.market.marketCapUsd)}
                    {c.market.isFdv && <span className="faint small"> FDV</span>}
                  </>
                ) : (
                  <span className="unavail">—</span>
                )}
              </td>
              <td className="r">{c.market?.priceUsd != null ? price(c.market.priceUsd) : <span className="unavail">—</span>}</td>
              <td className="r" suppressHydrationWarning><Change c={c} /></td>
              <td className="r hide-md">{c.market?.volume24hUsd != null ? usd(c.market.volume24hUsd) : <span className="unavail">—</span>}</td>
              <td className="r faint" suppressHydrationWarning>{age(c.solana_block_time, now)}</td>
              <td className="r hide-md"><Spark points={c.trend} /></td>
              <td className="r"><TradeLink mint={c.mint} /></td>
            </tr>
          ))}
        </tbody>
      </table>

      <ul className="list-mobile" aria-label={caption}>
        {rows.map((c) => (
          <li key={c.mint} className="m-row">
            <CoinImage src={c.image_url} symbol={c.symbol} className="coin-img" size={36} />
            <div style={{ minWidth: 0 }}>
              <div className="name"><Link href={`/coin/${c.mint}`}>{c.name}</Link> <span className="faint small">${c.symbol}</span></div>
              <div className="meta" suppressHydrationWarning>{age(c.solana_block_time, now)} old · #{int(c.generation_height)}</div>
            </div>
            <div className="val" suppressHydrationWarning>
              <div>{c.market?.marketCapUsd != null ? usd(c.market.marketCapUsd) : "—"}</div>
              <Change c={c} />
            </div>
            <details>
              <summary>Details</summary>
              <dl className="side-list">
                <div><dt>Price</dt><dd>{price(c.market?.priceUsd)}</dd></div>
                <div><dt>24h volume</dt><dd>{usd(c.market?.volume24hUsd)}</dd></div>
                <div><dt>Generation</dt><dd><Link className="link" href={`/generation/${c.generation_height}`}>#{int(c.generation_height)}</Link></dd></div>
                <div><dt>Trade</dt><dd><TradeLink mint={c.mint} compact /></dd></div>
              </dl>
            </details>
          </li>
        ))}
      </ul>
    </>
  );
}
