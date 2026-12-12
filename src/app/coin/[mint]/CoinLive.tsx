"use client";

import { useEffect, useState } from "react";
import { pct, price, usd } from "@/lib/format";
import type { Market } from "@/lib/market";

type Curve = { progress: number; complete: boolean } | null;

const WINDOWS: Array<[keyof Market["change"], string, number]> = [
  ["m5", "5m", 300_000],
  ["h1", "1h", 3_600_000],
  ["h6", "6h", 6 * 3_600_000],
  ["h24", "24h", 24 * 3_600_000],
];

// Price, changes, market cap, volume, liquidity and bonding curve, refreshed every 30 seconds.
export function CoinLive({ mint, initial, initialCurve, launchedAt }: { mint: string; initial: Market | null; initialCurve: Curve; launchedAt: string }) {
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

  const ageMs = Date.now() - new Date(launchedAt).getTime();
  const changes = WINDOWS.filter(([, , span]) => span <= ageMs || span === 300_000).map(([k, label]) => [label, m?.change[k] ?? null] as const);

  return (
    <>
      <div className="coin-price">
        <span className="p">{m?.priceUsd != null ? price(m.priceUsd) : <span className="unavail" style={{ fontSize: "0.6em" }}>Price unavailable</span>}</span>
        <span style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap" }}>
          {changes.map(([label, v]) => (
            <span key={label} className={`pill ${v == null ? "" : v >= 0 ? "pill-live" : "pill-bad"}`} title={`${label} price change`}>
              {label} {v == null ? "—" : pct(v)}
            </span>
          ))}
        </span>
      </div>
      <dl className="kv" style={{ marginTop: "1.5rem" }}>
        <div>
          <dt>{m?.isFdv ? "FDV" : "Market cap"}</dt>
          <dd>{usd(m?.marketCapUsd)}</dd>
        </div>
        <div>
          <dt>24h volume</dt>
          <dd>{usd(m?.volume24hUsd)}</dd>
        </div>
        <div>
          <dt>Liquidity</dt>
          <dd>{usd(m?.liquidityUsd)}</dd>
        </div>
        <div>
          <dt>Bonding curve</dt>
          <dd>{curve ? (curve.complete ? "Complete" : `${(curve.progress * 100).toFixed(1)}%`) : "Unavailable"}</dd>
        </div>
      </dl>
    </>
  );
}
