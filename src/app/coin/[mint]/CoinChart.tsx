"use client";

import { useEffect, useRef, useState } from "react";
import { CandlestickSeries, ColorType, createChart, HistogramSeries, type IChartApi, type UTCTimestamp } from "lightweight-charts";

const TFS = ["1m", "5m", "15m", "1h", "4h", "1d"] as const;
type Candle = { time: number; open: number; high: number; low: number; close: number; volume: number };
type State = { kind: "loading" } | { kind: "ok"; candles: Candle[] } | { kind: "empty"; reason: string };

// Price chart from real candles (GeckoTerminal OHLCV for the coin's main pool). Nothing is drawn
// when there is no history: the empty state says why.
export function CoinChart({ mint, devnet, demo = false }: { mint: string; devnet: boolean; demo?: boolean }) {
  const [tf, setTf] = useState<(typeof TFS)[number]>("5m");
  const [state, setState] = useState<State>({ kind: "loading" });
  const box = useRef<HTMLDivElement>(null);
  const chart = useRef<IChartApi | null>(null);

  useEffect(() => {
    if (devnet && !demo) {
      setState({ kind: "empty", reason: "Charts are available for mainnet coins. This coin lives on Solana devnet, where no market data is published." });
      return;
    }
    let alive = true;
    let last = "";
    setState({ kind: "loading" });
    // New coins get their first candles a minute or two after launch, so keep checking.
    const load = () =>
      fetch(`/api/coin/${mint}/candles?tf=${tf}`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
        .then((j: { pool: string | null; candles: Candle[]; unavailable?: boolean }) => {
          if (!alive) return;
          if (!j.pool) setState({ kind: "empty", reason: "No trading pool is listed for this coin yet. The chart appears after its first trades are indexed, usually within a few minutes." });
          else if (j.unavailable) setState((s) => (s.kind === "ok" ? s : { kind: "empty", reason: "Chart data is unavailable right now. Try again shortly." }));
          else if (j.candles.length < 1) setState({ kind: "empty", reason: "No trades yet at this timeframe. The chart fills in as the coin trades." });
          else {
            const sig = JSON.stringify(j.candles.at(-1)) + j.candles.length;
            if (sig !== last) {
              last = sig;
              setState({ kind: "ok", candles: j.candles });
            }
          }
        })
        .catch(() => alive && setState((s) => (s.kind === "ok" ? s : { kind: "empty", reason: "Chart data is unavailable right now. Try again shortly." })));
    void load();
    const id = setInterval(load, 30_000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [mint, tf, devnet]);

  useEffect(() => {
    if (state.kind !== "ok" || !box.current) return;
    const c = createChart(box.current, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: "#ffffff" }, textColor: "#65615d", fontFamily: "var(--font-geist-sans), system-ui, sans-serif", fontSize: 12, attributionLogo: true },
      grid: { vertLines: { color: "#f1ece6" }, horzLines: { color: "#f1ece6" } },
      rightPriceScale: { borderColor: "#e7e0d7" },
      timeScale: { borderColor: "#e7e0d7", timeVisible: true, secondsVisible: false },
      crosshair: { vertLine: { color: "#b9b9b7" }, horzLine: { color: "#b9b9b7" } },
      localization: { priceFormatter: (p: number) => (p >= 1 ? p.toFixed(4) : p.toPrecision(4)) },
    });
    const candles = c.addSeries(CandlestickSeries, {
      upColor: "#2c7a4b",
      downColor: "#b23a2a",
      borderVisible: false,
      wickUpColor: "#2c7a4b",
      wickDownColor: "#b23a2a",
    });
    candles.setData(state.candles.map((k) => ({ time: k.time as UTCTimestamp, open: k.open, high: k.high, low: k.low, close: k.close })));
    const vol = c.addSeries(HistogramSeries, { priceScaleId: "", priceFormat: { type: "volume" } });
    vol.priceScale().applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
    vol.setData(state.candles.map((k) => ({ time: k.time as UTCTimestamp, value: k.volume, color: k.close >= k.open ? "rgba(44,122,75,0.25)" : "rgba(178,58,42,0.25)" })));
    // With little history, keep candles a normal width instead of stretching them across the chart.
    if (state.candles.length >= 40) c.timeScale().fitContent();
    else c.timeScale().applyOptions({ barSpacing: 9, rightOffset: 6 });
    chart.current = c;
    return () => {
      c.remove();
      chart.current = null;
    };
  }, [state]);

  return (
    <div className="chart-box">
      <div className="chart-bar">
        <div className="tabs" role="group" aria-label="Chart timeframe">
          {TFS.map((t) => (
            <button key={t} className="tab" aria-pressed={tf === t} onClick={() => setTf(t)} disabled={devnet && !demo}>
              {t}
            </button>
          ))}
        </div>
        <span className="hint">{demo ? "Illustrative demo chart, not real trading" : "Price in USD · candles from GeckoTerminal"}</span>
      </div>
      <div className="chart-area">
        {state.kind === "ok" ? (
          <div ref={box} style={{ position: "absolute", inset: 0 }} role="img" aria-label={`Price chart, ${tf} candles`} />
        ) : (
          <div className="chart-empty" role="status">
            {state.kind === "loading" ? <span className="spinner" aria-label="Loading chart" /> : <p>{state.reason}</p>}
          </div>
        )}
      </div>
    </div>
  );
}
