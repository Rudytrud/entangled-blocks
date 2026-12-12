"use client";

import { useEffect, useState } from "react";

type S = { tip: { height: number } | null; monitorLastSeen: string | null; demo?: boolean } | null;

// Honest network status: what our monitor last reported, fetched once on load.
export function FooterStatus({ devnet }: { devnet: boolean }) {
  const [s, setS] = useState<S | "off" | "loading">("loading");
  useEffect(() => {
    let alive = true;
    fetch("/api/status", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((j) => alive && setS(j))
      .catch(() => alive && setS("off"));
    return () => {
      alive = false;
    };
  }, []);
  const fresh = typeof s === "object" && s?.monitorLastSeen && Date.now() - new Date(s.monitorLastSeen).getTime() < 15 * 60_000;
  return (
    <div className="footer-status" aria-live="polite">
      <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
        <span className={`dot ${s === "loading" || (typeof s === "object" && s?.demo) ? "" : fresh ? "dot-ok" : "dot-warn"}`} aria-hidden="true" />
        {typeof s === "object" && s?.demo
          ? "Demo mode · sample generations and coins"
          : s === "loading"
          ? "Checking network status…"
          : s === "off"
            ? "Live data unavailable on this deployment"
            : fresh
              ? `Bitcoin monitor online · block ${s?.tip?.height.toLocaleString("en-US") ?? "—"}`
              : "Bitcoin monitor delayed · data may be stale"}
      </span>
      <span>Solana {devnet ? "devnet (testing)" : "mainnet"} · coins launch through Pump.fun</span>
      <span>© {new Date().getFullYear()} QBLOCKS</span>
    </div>
  );
}
