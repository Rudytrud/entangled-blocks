"use client";

import { useLive, useNow } from "./live";
import { elapsed, int, shortHash } from "@/lib/format";

export function DataStrip() {
  const { status, error } = useLive();
  const now = useNow(1000);
  const tip = status?.tip ?? null;
  const unavailable = <span className="unavail">Unavailable</span>;

  // Time since the block's own header timestamp (miners set it; it can lead real time slightly).
  const since = tip ? elapsed(Math.min(new Date(tip.block_time).getTime(), now), now) : null;
  const quantum =
    tip == null ? unavailable : tip.quantum_status === "ready" ? (
      <>
        <span className="dot dot-ok" aria-hidden="true" />
        Ready · {tip.provider === "curby-q" ? "CURBy" : "ANU"}
      </>
    ) : (
      <>
        <span className="dot dot-warn" aria-hidden="true" />
        Pending
      </>
    );

  return (
    <div className="strip" role="region" aria-label="Live Bitcoin and generation data">
      <div className="wrap">
        <dl className="strip-grid">
          <div className="strip-cell">
            <dt className="strip-label">Bitcoin block</dt>
            <dd className="strip-value" style={{ margin: 0 }}>
              {tip ? (
                <>
                  <span className="dot dot-live" aria-hidden="true" />
                  {int(tip.height)}
                </>
              ) : unavailable}
            </dd>
          </div>
          <div className="strip-cell">
            <dt className="strip-label">Since last block</dt>
            <dd className="strip-value" style={{ margin: 0 }} suppressHydrationWarning>{since ?? unavailable}</dd>
          </div>
          <div className="strip-cell">
            <dt className="strip-label">Current generation</dt>
            <dd className="strip-value" style={{ margin: 0 }} title={tip?.fingerprint ?? undefined}>
              {tip ? (tip.fingerprint ? shortHash(tip.fingerprint, 4, 4) : `#${int(tip.height)}`) : unavailable}
            </dd>
          </div>
          <div className="strip-cell">
            <dt className="strip-label">Coins launched</dt>
            <dd className="strip-value" style={{ margin: 0 }}>{status ? int(status.totalCoins) : unavailable}</dd>
          </div>
          <div className="strip-cell">
            <dt className="strip-label">Quantum identity</dt>
            <dd className="strip-value" style={{ margin: 0 }}>{quantum}</dd>
          </div>
        </dl>
        {/* Announce only meaningful changes, never the ticking clock. */}
        <p className="sr-only" role="status" aria-live="polite">
          {tip ? `Current Bitcoin block ${tip.height}. Quantum identity ${tip.quantum_status}.` : ""}
          {error ?? ""}
        </p>
      </div>
    </div>
  );
}
