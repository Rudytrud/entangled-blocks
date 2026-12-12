"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { GenerationRow, Status } from "@/lib/queries";
import type { DiscoverCoin } from "@/lib/discover";

// Live state for the homepage: our own status API (authoritative for generations and coins) plus
// a direct subscription to mempool.space's public block stream, so a new Bitcoin block shows up
// within seconds without us running a WebSocket server.

export type Coin = DiscoverCoin;

export type ChainTip = { height: number; time: number; seenAt: number } | null;

type LiveCtx = {
  status: Status | null;
  generations: GenerationRow[];
  coins: Coin[];
  error: string | null;
  newestHeight: number | null;
  /** Latest block reported directly by mempool.space's stream (may be ahead of our monitor). */
  chainTip: ChainTip;
  stream: "connecting" | "open" | "closed";
  refresh: () => Promise<void>;
};

const Ctx = createContext<LiveCtx | null>(null);

export function useLive() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useLive outside LiveProvider");
  return v;
}

export function LiveProvider({
  children,
  initial,
}: {
  children: ReactNode;
  initial: { status: Status | null; generations: GenerationRow[]; coins: Coin[]; error: string | null };
}) {
  const [status, setStatus] = useState(initial.status);
  const [generations, setGenerations] = useState(initial.generations);
  const [coins, setCoins] = useState(initial.coins);
  const [error, setError] = useState(initial.error);
  const [newestHeight, setNewest] = useState<number | null>(null);
  const [chainTip, setChainTip] = useState<ChainTip>(null);
  const [stream, setStream] = useState<"connecting" | "open" | "closed">("connecting");
  const known = useRef(initial.generations[0]?.height ?? null);

  const refresh = useCallback(async () => {
    try {
      const [s, g, c] = await Promise.all([
        fetch("/api/status", { cache: "no-store" }).then((r) => (r.ok ? r.json() : Promise.reject(r.status))),
        fetch("/api/generations?limit=16", { cache: "no-store" }).then((r) => (r.ok ? r.json() : Promise.reject(r.status))),
        fetch("/api/coins?limit=12&scope=all", { cache: "no-store" }).then((r) => (r.ok ? r.json() : Promise.reject(r.status))),
      ]);
      setStatus(s);
      setGenerations(g.generations);
      setCoins(c.coins);
      setError(null);
      const top = g.generations[0]?.height ?? null;
      if (top != null && known.current != null && top > known.current) setNewest(top);
      known.current = top;
    } catch {
      setError("Live data is temporarily unavailable. Showing the last known state.");
    }
  }, []);

  useEffect(() => {
    if (!initial.status) void refresh();
    const id = setInterval(() => document.visibilityState === "visible" && void refresh(), 30_000);
    return () => clearInterval(id);
  }, [refresh, initial.status]);

  // mempool.space block stream → refresh shortly after a block lands (the monitor needs a moment).
  useEffect(() => {
    let ws: WebSocket | null = null;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let closed = false;
    let attempt = 0;
    const open = () => {
      try {
        ws = new WebSocket("wss://mempool.space/api/v1/ws");
      } catch {
        return;
      }
      ws.onopen = () => {
        attempt = 0;
        setStream("open");
        ws?.send(JSON.stringify({ action: "want", data: ["blocks"] }));
      };
      ws.onmessage = (ev) => {
        try {
          const m = JSON.parse(String(ev.data));
          const take = (b: { height?: number; timestamp?: number } | undefined) => {
            if (!b || typeof b.height !== "number" || typeof b.timestamp !== "number") return;
            setChainTip((t) => (t && t.height >= b.height! ? t : { height: b.height!, time: b.timestamp! * 1000, seenAt: Date.now() }));
          };
          if (Array.isArray(m.blocks)) m.blocks.forEach(take);
          if (m.block) {
            take(m.block);
            setTimeout(() => void refresh(), 4_000);
            setTimeout(() => void refresh(), 15_000);
            setTimeout(() => void refresh(), 40_000);
          }
        } catch {
          /* ignore */
        }
      };
      ws.onclose = () => {
        setStream("closed");
        if (!closed) retry = setTimeout(() => {
          attempt += 1;
          open();
        }, Math.min(60_000, 3_000 * 2 ** attempt));
      };
    };
    open();
    return () => {
      closed = true;
      clearTimeout(retry);
      ws?.close();
    };
  }, [refresh]);

  return <Ctx.Provider value={{ status, generations, coins, error, newestHeight, chainTip, stream, refresh }}>{children}</Ctx.Provider>;
}

export function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}
