"use client";

import { useEffect, useState } from "react";
import { price, usd } from "@/lib/format";
import type { Market } from "@/lib/market";

type Curve = { progress: number; complete: boolean } | null;

// Price, market cap, volume, curve progress and chart — refreshed every 30 seconds.
export function CoinLive({ mint, initial, initialCurve }: { mint: string; initial: Market | null; initialCurve: Curve }) {
  const [m, setM] = useState(initial);
  const [curve, setCurve] = useState(initialCurve);
  useEffect(() => {
    const id = setInterval(async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const r = await fetch(`/api/coin/${mint}`, { cache: "no-store" }).then((x) => x.json());
        if (r.market) setM(r.market);
        if (r.curve) setCurve(r.curve);
      } catch {
        /* keep last values */
      }
    }, 30_000);
    return () => clearInterval(id);
  }, [mint]);

  const devnet = process.env.NEXT_PUBLIC_SOLANA_NETWORK !== "mainnet";
  return (
    <>
      <dl className="kv">
        <div>
          <dt>Price</dt>
          <dd>{price(m?.priceUsd)}</dd>
        </div>
        <div>
          <dt>Market cap</dt>
          <dd>{usd(m?.marketCapUsd)}</dd>
        </div>
        <div>
          <dt>24h volume</dt>
          <dd>{usd(m?.volume24hUsd)}</dd>
        </div>
        <div>
          <dt>Bonding curve</dt>
          <dd>
            {curve ? (curve.complete ? "Complete · migrated" : `${(curve.progress * 100).toFixed(1)}%`) : "Unavailable"}
          </dd>
        </div>
      </dl>
      {curve && !curve.complete && (
        <div className="bar" style={{ marginTop: "0.5rem" }} role="progressbar" aria-valuenow={Math.round(curve.progress * 100)} aria-valuemin={0} aria-valuemax={100} aria-label="Bonding curve progress">
          <i style={{ width: `${Math.max(1, curve.progress * 100)}%` }} />
        </div>
      )}
      <div className="chart-frame" data-empty={!m?.pairAddress}>
        {m?.pairAddress ? (
          <iframe
            title="Price chart from DEX Screener"
            src={`https://dexscreener.com/solana/${m.pairAddress}?embed=1&theme=dark&trades=0&info=0`}
            loading="lazy"
            referrerPolicy="no-referrer"
          />
        ) : (
          <div className="chart-empty">
            <p>
              {devnet
                ? "Price charts are only available for mainnet coins. This coin lives on Solana devnet."
                : "The chart appears once DEX Screener lists this coin, usually within a few minutes of its first trades."}
            </p>
          </div>
        )}
      </div>
      <p className="muted" style={{ fontSize: "var(--fs-micro)", marginTop: "0.5rem" }}>
        Market data: DEX Screener. Bonding curve: read from Pump.fun&apos;s on-chain account.
      </p>
    </>
  );
}
