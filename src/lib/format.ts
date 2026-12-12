export function shortHash(h: string | null | undefined, head = 6, tail = 6): string {
  if (!h) return "—";
  return h.length <= head + tail + 1 ? h : `${h.slice(0, head)}…${h.slice(-tail)}`;
}

export function usd(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "Unavailable";
  if (n >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(2)}M`;
  if (n >= 1e3) return `$${(n / 1e3).toFixed(1)}K`;
  if (n >= 1) return `$${n.toFixed(2)}`;
  if (n === 0) return "$0";
  return `$${n.toPrecision(3)}`;
}

export function price(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "Unavailable";
  if (n >= 1) return `$${n.toFixed(4)}`;
  const s = n.toFixed(12).replace(/0+$/, "");
  const m = /^0\.(0+)(\d{1,4})/.exec(s);
  if (m && m[1].length >= 4) {
    const sub = String(m[1].length).replace(/\d/g, (d) => "₀₁₂₃₄₅₆₇₈₉"[Number(d)]);
    return `$0.0${sub}${m[2]}`;
  }
  return `$${n.toPrecision(4)}`;
}

export function sol(lamports: number | null | undefined): string {
  if (lamports == null) return "—";
  return `${(lamports / 1e9).toFixed(4)} SOL`;
}

export function elapsed(from: Date | string | number, now: number = Date.now()): string {
  const t = typeof from === "number" ? from : new Date(from).getTime();
  const s = Math.max(0, Math.floor((now - t) / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${String(s % 60).padStart(2, "0")}s`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h}h ${String(m % 60).padStart(2, "0")}m`;
  return `${Math.floor(h / 24)}d`;
}

export function ago(from: Date | string | number, now?: number): string {
  return `${elapsed(from, now)} ago`;
}

export function utc(d: Date | string): string {
  return new Date(d).toISOString().replace("T", " ").replace(/\.\d+Z$/, " UTC");
}

export function int(n: number): string {
  return n.toLocaleString("en-US");
}

export function shortUtc(d: Date | string): string {
  return (
    new Date(d).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "UTC" }) + " UTC"
  );
}

export function pct(n: number | null | undefined, digits = 1): string {
  if (n == null || !Number.isFinite(n)) return "—";
  const s = Math.abs(n) >= 1000 ? `${(n / 1000).toFixed(1)}K` : n.toFixed(digits);
  return `${n > 0 ? "+" : n < 0 ? "−" : ""}${s.replace("-", "")}%`;
}

/** Compact age: 42s, 7m, 3h, 5d. */
export function age(from: Date | string | number, now: number = Date.now()): string {
  const t = typeof from === "number" ? from : new Date(from).getTime();
  const s = Math.max(0, Math.floor((now - t) / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h}h`;
  return `${Math.floor(h / 24)}d`;
}

/** Clock-style elapsed time: 4:32, 12:05, 1:02:10. */
export function clock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}
