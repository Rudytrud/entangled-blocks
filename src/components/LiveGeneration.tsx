"use client";

import Link from "next/link";
import { useLive, useNow } from "./live";
import { BtcBadge, QuantumIcon } from "./Logo";
import { clock, int } from "@/lib/format";
import { PROVIDER_LABEL } from "./Ledger";

const AVG = 10 * 60_000;

export function LiveGeneration() {
  const { status, chainTip, stream, error } = useLive();
  const now = useNow(1000);
  const tip = status?.tip ?? null;
  const demo = Boolean(status?.demo);
  // In demo mode the generation is sample data; the Bitcoin block (from mempool.space) stays real.
  const height = demo ? chainTip?.height ?? null : Math.max(tip?.height ?? 0, chainTip?.height ?? 0) || null;
  // mempool.space can report a block a few seconds before our monitor records the generation.
  const opening = !demo && (Boolean(chainTip && tip && chainTip.height > tip.height) || Boolean(chainTip && !tip && !error));
  const blockTime = chainTip && height === chainTip.height ? chainTip.time : tip && !demo ? new Date(tip.block_time).getTime() : null;
  const elapsed = blockTime != null ? now - blockTime : null;
  const ratio = elapsed != null ? elapsed / AVG : 0;
  const fresh = status?.monitorLastSeen ? now - new Date(status.monitorLastSeen).getTime() < 15 * 60_000 : false;
  const provider = tip?.provider ? PROVIDER_LABEL[tip.provider]?.name.split(" · ")[0] : null;

  return (
    <section id="live" className="section live" aria-labelledby="live-title">
      <div className="wrap">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="live-art" src="/hero/coin-closeup.webp" alt="" width={900} height={900} loading="lazy" />
        <div className="section-head" style={{ position: "relative" }}>
          <div>
            <h2 id="live-title" className="h2">The current Bitcoin generation.</h2>
            <p className="lead">Each block mined on Bitcoin opens a new QBLOCKS generation. This one is open now.</p>
          </div>
          <Link href="/launch" className="btn btn-primary">Launch into it</Link>
        </div>

        <div className="live-panel">
          <div className="live-top">
            <div className="who">
              <BtcBadge />
              Bitcoin network
              <span className={`pill ${stream === "open" ? "pill-live" : "pill-warn"}`}>
                <span className={`dot ${stream === "open" ? "dot-live" : "dot-warn"}`} aria-hidden="true" />
                {stream === "open" ? "Live" : stream === "connecting" ? "Connecting" : "Reconnecting"}
              </span>
            </div>
            <div className="states">
              {demo && <span className="pill pill-warn">Sample generation data</span>}
              {!demo && (
              <>
              <span className={`pill ${tip?.quantum_status === "ready" ? "pill-live" : tip ? "pill-warn" : ""}`} title={provider ?? undefined}>
                <QuantumIcon size={14} />
                {tip?.quantum_status === "ready" ? `Quantum value received${provider ? ` · ${provider}` : ""}` : tip ? "Quantum value pending" : "Quantum status unavailable"}
              </span>
              <span className={`pill ${fresh ? "pill-live" : "pill-warn"}`}>
                <span className={`dot ${fresh ? "dot-ok" : "dot-warn"}`} aria-hidden="true" />
                {status ? (fresh ? "Monitor online" : "Monitor delayed") : "Monitor unavailable"}
              </span>
              </>
              )}
            </div>
          </div>

          <div className="live-grid">
            <div className="live-cell">
              <div className="live-k">Current Bitcoin block</div>
              <div className="live-v big" key={height ?? "none"} data-flash={height != null}>
                {height != null ? `#${int(height)}` : <span className="unavail" style={{ fontSize: "0.4em", letterSpacing: "-0.01em" }}>Connecting to mempool.space…</span>}
              </div>
            </div>
            <div className="live-cell">
              <div className="live-k">Time since block</div>
              <div className="live-v" aria-live="off" suppressHydrationWarning>{elapsed != null ? clock(elapsed) : <span className="unavail">—</span>}</div>
            </div>
            <div className="live-cell">
              <div className="live-k">{demo ? "Sample generation" : "Generation"}</div>
              <div className="live-v">
                {opening && height ? (
                  <span style={{ fontSize: "0.7em" }}>Opening…</span>
                ) : tip ? (
                  `#${int(tip.height)}`
                ) : (
                  <span className="unavail">—</span>
                )}
              </div>
              {opening && <div className="live-sub">Being recorded by our monitor</div>}
            </div>
            <div className="live-cell">
              <div className="live-k">{demo ? "Sample coins" : "Coins launched"}</div>
              <div className="live-v">{tip && !opening ? int(tip.coin_count) : opening ? "0" : <span className="unavail">—</span>}</div>
            </div>
          </div>

          <div className="interval">
            <div className="interval-bar" data-over={ratio > 1} role="presentation">
              <i style={{ width: `${Math.min(1, ratio) * 100}%` }} suppressHydrationWarning />
            </div>
            <div className="interval-meta">
              <span className="tnum" suppressHydrationWarning>
                {elapsed == null
                  ? "Waiting for block data"
                  : ratio <= 1
                    ? `${Math.round(ratio * 100)}% of the ~10 minute average`
                    : `${clock(elapsed)}, longer than the ~10 minute average`}
              </span>
              <span>Blocks arrive at random. This is not a countdown.</span>
            </div>
          </div>

          {demo && (
            <p className="live-foot">The block height and time come live from mempool.space. The generation and its coins are demo data.</p>
          )}
          {error && (
            <p className="live-foot" role="status">
              {chainTip ? "Showing the Bitcoin block from mempool.space. QBLOCKS generation data is unavailable right now." : error}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
