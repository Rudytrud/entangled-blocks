"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLive, useNow } from "./live";
import { Sigil } from "./Sigil";
import { CoinImage } from "./CoinImage";
import { ago, int, shortHash, usd } from "@/lib/format";

export function BlockRail() {
  const { generations, newestHeight } = useLive();
  if (generations.length === 0) {
    return (
      <div className="empty">
        <p>The block monitor has not recorded a Bitcoin block yet. The first generation opens with the next block it sees.</p>
      </div>
    );
  }
  const tipHeight = generations[0].height;
  return (
    <div className="rail-wrap">
      <ol className="rail" aria-label="Recent generations, newest first" style={{ listStyle: "none", margin: 0 }}>
        {generations.map((g) => {
          const live = g.height === tipHeight && !g.sealed_at;
          return (
            <li key={g.height} className={`block${g.height === newestHeight ? " block-enter" : ""}`} data-live={live}>
              <div className="block-top">
                <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                  <span className={`dot${live ? " dot-live" : ""}`} aria-hidden="true" />
                  {live ? "Open" : "Sealed"}
                </span>
                <time dateTime={g.block_time} suppressHydrationWarning>{ago(g.block_time)}</time>
              </div>
              <div className="block-height">{int(g.height)}</div>
              <Sigil className="block-sigil" fingerprint={g.fingerprint} />
              <dl className="block-meta">
                <dt>Fingerprint</dt>
                <dd>{g.fingerprint ? shortHash(g.fingerprint, 5, 4) : "Pending"}</dd>
                <dt>Coins</dt>
                <dd>{int(g.coin_count)}</dd>
              </dl>
              <Link href={`/generation/${g.height}`} className="block-link" aria-label={`Generation ${g.height}, ${live ? "open" : "sealed"}, ${g.coin_count} coins`} />
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export function CoinTable({
  coins,
  emptyAction = true,
  showBlock = true,
}: {
  coins: ReturnType<typeof useLive>["coins"];
  emptyAction?: boolean;
  showBlock?: boolean;
}) {
  const router = useRouter();
  const now = useNow(15_000);
  if (coins.length === 0) {
    return (
      <div className="empty">
        <p>No coins have launched through Entangled Blocks yet. The first one sets the tone for its generation.</p>
        {emptyAction && (
          <Link href="/launch" className="btn btn-primary btn-sm">
            Launch the first coin
          </Link>
        )}
      </div>
    );
  }
  return (
    <div style={{ overflowX: "auto" }}>
      <table className="table">
        <thead>
          <tr>
            <th scope="col">Coin</th>
            <th scope="col" className="right">Market cap</th>
            <th scope="col" className="right hide-sm">24h volume</th>
            {showBlock && <th scope="col" className="right hide-sm">Block</th>}
            <th scope="col" className="right">Launched</th>
          </tr>
        </thead>
        <tbody>
          {coins.map((c) => (
            <tr key={c.mint} className="row-link" onClick={() => router.push(`/coin/${c.mint}`)}>
              <td>
                <Link href={`/coin/${c.mint}`} className="coin-id">
                  <CoinImage className="coin-img" src={c.image_url} symbol={c.symbol} size={36} />
                  <span style={{ minWidth: 0 }}>
                    <span className="coin-name" style={{ display: "block" }}>{c.name}</span>
                    <span className="coin-sym">${c.symbol}</span>
                  </span>
                </Link>
              </td>
              <td className="right mono">{c.market?.marketCapUsd != null ? usd(c.market.marketCapUsd) : <span className="unavail">Unavailable</span>}</td>
              <td className="right mono hide-sm">{c.market?.volume24hUsd != null ? usd(c.market.volume24hUsd) : <span className="unavail">Unavailable</span>}</td>
              {showBlock && (
                <td className="right mono hide-sm">
                  <Link href={`/generation/${c.generation_height}`} className="link" onClick={(e) => e.stopPropagation()}>
                    {int(c.generation_height)}
                  </Link>
                </td>
              )}
              <td className="right mono nowrap" suppressHydrationWarning>{ago(c.solana_block_time, now)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Explorer() {
  const { coins, error } = useLive();
  return (
    <section id="explore" className="section" aria-labelledby="explore-title" style={{ paddingTop: "clamp(4rem, 10vh, 7rem)" }}>
      <div className="wrap">
        <div className="section-head">
          <h2 id="explore-title" className="h2">Explore the generations.</h2>
          <p className="body-copy">
            Each block below is a real Bitcoin block and the generation it opened. The newest is open for launches; the rest are
            sealed, and their coins keep trading.
          </p>
        </div>
        {error && (
          <p className="notice notice-warn" role="status" style={{ marginBottom: "1.5rem" }}>
            {error}
          </p>
        )}
        <BlockRail />
        <div className="coins">
          <div className="coins-head">
            <h3 className="h3">Recently launched</h3>
            <Link href="/generations" className="link link-tap" style={{ fontSize: "var(--fs-small)" }}>
              All generations
            </Link>
          </div>
          <CoinTable coins={coins} />
          <p className="muted" style={{ fontSize: "var(--fs-micro)", marginTop: "0.75rem" }}>
            Market data from DEX Screener. “Unavailable” means DEX Screener has no listing for the coin yet.
          </p>
        </div>
      </div>
    </section>
  );
}
