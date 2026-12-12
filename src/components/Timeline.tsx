"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useLive } from "./live";
import { MiniCoin } from "./MiniCoin";
import { int, shortUtc } from "@/lib/format";

export function Timeline() {
  const { generations, newestHeight, error, status } = useLive();
  const track = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: true, end: true });
  // Oldest on the left, the open generation on the right.
  const list = [...generations].slice(0, 12).reverse();
  const tip = generations[0];

  const sync = () => {
    const t = track.current;
    if (!t) return;
    setEdges({ start: t.scrollLeft < 8, end: t.scrollLeft + t.clientWidth > t.scrollWidth - 8 });
  };
  useEffect(() => {
    const t = track.current;
    if (!t) return;
    t.scrollLeft = t.scrollWidth;
    sync();
  }, [generations.length]);

  const go = (dir: number) => track.current?.scrollBy({ left: dir * track.current.clientWidth * 0.8, behavior: "smooth" });

  return (
    <section className="section-tight" aria-labelledby="gens-title">
      <div className="wrap">
        <div className="section-head">
          <div>
            <h2 id="gens-title" className="h2">Explore generations.</h2>
            <p className="lead">
              One generation per Bitcoin block. Open a generation to see its coins and how it was formed.
              {status?.demo && <span className="pill pill-warn" style={{ marginLeft: 8, verticalAlign: "middle" }}>Sample generations</span>}
            </p>
          </div>
          <div className="timeline-nav">
            <button className="icon-btn" onClick={() => go(-1)} disabled={edges.start} aria-label="Earlier generations">
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M13 8H3m4-4L3 8l4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </button>
            <button className="icon-btn" onClick={() => go(1)} disabled={edges.end} aria-label="Later generations">
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M3 8h10M9 4l4 4-4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </button>
            <Link href="/generations" className="btn btn-ghost btn-sm">All generations</Link>
          </div>
        </div>
        <div className="timeline">
          {list.length === 0 ? (
            <div className="empty">
              <p>{error ? "Generations are unavailable right now. They appear here as soon as live data is back." : "The first generation appears when the monitor records its first Bitcoin block."}</p>
            </div>
          ) : (
            <div className="timeline-track" ref={track} onScroll={sync} data-end={edges.end} role="list">
              {list.map((g) => {
                const active = !g.sealed_at && g.height === tip?.height;
                return (
                  <article key={g.height} className="gen-card" data-active={active} data-enter={g.height === newestHeight} role="listitem">
                    <MiniCoin active={active} size={88} />
                    <Link className="h tnum" href={`/generation/${g.height}`}>
                      #{int(g.height)}
                      <span className="sr-only">, open generation details</span>
                    </Link>
                    <p className="c">{g.coin_count === 1 ? "1 coin" : `${int(g.coin_count)} coins`}</p>
                    <p className="t">{shortUtc(g.opened_at)}</p>
                    <span className={`pill ${active ? "pill-active" : ""}`}>
                      {active && <span className="dot dot-live" aria-hidden="true" />}
                      {active ? "Active" : "Completed"}
                    </span>
                  </article>
                );
              })}
              {tip && (
                <article className="gen-card" role="listitem" style={{ background: "transparent", borderStyle: "dashed" }}>
                  <div className="gen-coin" style={{ display: "grid", placeItems: "center", borderRadius: "50%", border: "1.5px dashed var(--line)", width: 88, height: 88 }} aria-hidden="true" />
                  <p className="h tnum" style={{ color: "var(--ink-3)" }}>#{int(tip.height + 1)}</p>
                  <p className="c">Opens with the next block</p>
                  <p className="t">Time unknown</p>
                  <span className="pill pill-outline">Upcoming</span>
                </article>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
