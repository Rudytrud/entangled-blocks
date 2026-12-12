"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { CoinsTable } from "./CoinsTable";
import { SearchIcon } from "./Logo";
import { useLive } from "./live";
import type { DiscoverCoin, Sort } from "@/lib/discover";

const TABS: Array<{ key: Sort; label: string }> = [
  { key: "latest", label: "Latest" },
  { key: "trending", label: "Trending" },
  { key: "gainers", label: "Top gainers" },
  { key: "losers", label: "Top losers" },
];

export function Discover({
  initial,
  limit = 8,
  full = false,
  headingLevel = 2,
}: {
  initial: DiscoverCoin[];
  limit?: number;
  full?: boolean;
  headingLevel?: 1 | 2;
}) {
  const { newestHeight } = useLive();
  const [sort, setSort] = useState<Sort>("latest");
  const [scope, setScope] = useState<"all" | "current">("all");
  const [q, setQ] = useState("");
  const [coins, setCoins] = useState(initial);
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const first = useRef(true);

  useEffect(() => {
    if (first.current && !q && sort === "latest" && scope === "all") {
      first.current = false;
      return;
    }
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      setState("loading");
      try {
        const u = new URLSearchParams({ sort, scope, limit: String(limit) });
        if (q.trim()) u.set("q", q.trim());
        const r = await fetch(`/api/coins?${u}`, { signal: ctrl.signal, cache: "no-store" });
        if (!r.ok) throw new Error(String(r.status));
        const j = await r.json();
        setCoins(j.coins);
        setState("idle");
      } catch (e) {
        if ((e as Error).name !== "AbortError") setState("error");
      }
    }, q ? 300 : 0);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
    // A new Bitcoin block refreshes the list (the current generation changes).
  }, [sort, scope, q, limit, newestHeight]);

  const H = headingLevel === 1 ? "h1" : "h2";
  return (
    <section className={full ? "" : "section"} id="discover" aria-labelledby="discover-title">
      <div className={full ? "" : "wrap"}>
        <div className={full ? "page-head" : "section-head"}>
          <div>
            <H id="discover-title" className="h2">{full ? "Discover coins" : "Discover coins."}</H>
            <p className={full ? "page-sub" : "lead"}>Every coin launched through QBLOCKS, with market data from DEX Screener.</p>
          </div>
          {!full && <Link href="/explore" className="btn btn-ghost">View all coins</Link>}
        </div>

        <div className="filters">
          <div className="tabs" role="group" aria-label="Sort coins">
            {TABS.map((t) => (
              <button key={t.key} className="tab" aria-pressed={sort === t.key} onClick={() => setSort(t.key)}>
                {t.label}
              </button>
            ))}
            <span style={{ width: 1, background: "var(--line)", margin: "8px 6px" }} aria-hidden="true" />
            <button className="tab" aria-pressed={scope === "current"} onClick={() => setScope("current")}>Current generation</button>
            <button className="tab" aria-pressed={scope === "all"} onClick={() => setScope("all")}>All generations</button>
          </div>
          <label className="search">
            <SearchIcon />
            <span className="sr-only">Search coins</span>
            <input type="search" placeholder="Name, ticker, address or generation" value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
        </div>

        <div aria-busy={state === "loading"} style={{ opacity: state === "loading" ? 0.6 : 1, transition: "opacity 0.2s" }}>
          {state === "error" ? (
            <div className="empty" style={{ marginTop: "1.25rem" }}>
              <p>Coin data is unavailable right now. Try again in a moment.</p>
            </div>
          ) : coins.length === 0 ? (
            <div className="empty" style={{ marginTop: "1.25rem" }}>
              <p>
                {q
                  ? "No coins match that search."
                  : scope === "current"
                    ? "No coins in the current generation yet. Launch the first one."
                    : sort === "gainers" || sort === "losers"
                      ? "No coins with a 1-hour price change in that direction right now."
                      : "No coins have launched yet."}
              </p>
              {!q && (
                <p style={{ marginTop: "1rem" }}>
                  <Link className="btn btn-primary btn-sm" href="/launch">Launch a Coin</Link>
                </p>
              )}
            </div>
          ) : (
            <CoinsTable coins={coins} caption="QBLOCKS coins" />
          )}
        </div>
        <p className="table-note">
          {process.env.NEXT_PUBLIC_DEMO_MODE === "1" && <strong>Demo mode: these are sample coins and every market figure is illustrative. </strong>}
          Prices, market caps and volume from DEX Screener, refreshed about once a minute. Coins younger than an hour show as New instead of a
          1-hour change. Trend lines are drawn from DEX Screener&apos;s reported 24h, 6h, 1h and 5m changes.
        </p>
      </div>
    </section>
  );
}
