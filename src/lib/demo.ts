// DEMO MODE ONLY. A fixed, clearly labelled sample dataset used when DEMO_MODE=1 (preview
// deployments). Nothing here is read from or written to the database, and every value is marked
// as sample data in the interface. Production deployments never set DEMO_MODE.
import { createHash } from "node:crypto";
import type { GenerationRow, Status, TokenRow } from "./queries";
import type { Candle, Market } from "./market";

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const b58 = (seed: string, n: number) => {
  const h = createHash("sha512").update(seed).digest();
  let out = "";
  for (let i = 0; i < n; i++) out += B58[h[i % h.length] % 58];
  return out;
};
const rand = (seed: string, i = 0) => parseInt(sha(`${seed}:${i}`).slice(0, 8), 16) / 2 ** 32;

export const DEMO_BASE = 900_001;
// Minutes each sample generation stayed open. Long enough that most sample coins are over an hour
// old, so their 1-hour change and trend can be shown.
const GAPS_MIN = [64, 38, 71, 52, 46, 4];

const COINS: Array<{ name: string; symbol: string; gen: number; desc: string }> = [
  { name: "Orphan Block", symbol: "ORPHAN", gen: 0, desc: "Named for the blocks that lose the race: valid, mined, and left behind when the longer chain wins." },
  { name: "Fee Storm", symbol: "STORM", gen: 1, desc: "A coin for the hours when the mempool floods and every satoshi of fee counts." },
  { name: "Schrödinger's Sat", symbol: "SCHRO", gen: 1, desc: "Both spent and unspent until someone looks. A small joke about quantum uncertainty." },
  { name: "Halving Clock", symbol: "HALV", gen: 3, desc: "Counts down to nothing in particular, every 210,000 blocks." },
  { name: "Nonce Hunter", symbol: "NONCE", gen: 3, desc: "For the miners trying four billion numbers a second to find the one that fits." },
  { name: "Merkle Garden", symbol: "MERKLE", gen: 4, desc: "Every transaction a leaf, every pair a branch, one root at the top." },
  { name: "Superposition", symbol: "SUPER", gen: 5, desc: "Two states at once until the next block decides." },
  { name: "Genesis Pebble", symbol: "PEBL", gen: 5, desc: "A small smooth stone from block zero." },
];

function times() {
  // Anchor to the current 5-minute window so pages are stable between requests.
  const now = Math.floor(Date.now() / 300_000) * 300_000;
  const opened: number[] = [];
  let t = now - 4 * 60_000; // the open sample generation opened ~4 minutes ago
  for (let i = GAPS_MIN.length - 1; i >= 0; i--) {
    opened[i] = t;
    if (i > 0) t -= GAPS_MIN[i - 1] * 60_000;
  }
  return opened;
}

function generationRows(): GenerationRow[] {
  const opened = times();
  return GAPS_MIN.map((_, i) => {
    const height = DEMO_BASE + i;
    const hash = "0000000000000000000" + sha(`demo-block-${height}`).slice(0, 45);
    const value = sha(`demo-quantum-${height}`);
    const fingerprint = sha(`demo-fingerprint-${height}`);
    const open = new Date(opened[i]).toISOString();
    const sealed = i < GAPS_MIN.length - 1 ? new Date(opened[i + 1]).toISOString() : null;
    return {
      height,
      block_hash: hash,
      block_time: new Date(opened[i] - 15_000).toISOString(),
      opened_at: open,
      sealed_at: sealed,
      quantum_status: "ready" as const,
      quantum_attempts: 1,
      quantum_last_error: null,
      fingerprint,
      fingerprint_version: "eb-fp/1",
      reorg_count: 0,
      coin_count: COINS.filter((c) => c.gen === i).length,
      provider: "demo",
      value_hex: value,
      provider_ref: null,
      provider_time: open,
      quantum_fetched_at: open,
      merkle_root: sha(`demo-merkle-${height}`),
      tx_count: 2800 + Math.round(rand(String(height)) * 1400),
      ts_status: null,
      ts_bitcoin_height: null,
      ts_commitment: null,
    };
  }).reverse();
}

function tokenRows(): TokenRow[] {
  const opened = times();
  return COINS.map((c, i) => {
    const height = DEMO_BASE + c.gen;
    const at = opened[c.gen] + (40 + i * 37) * 1000;
    return {
      mint: `Demo${b58(c.symbol, 40)}`,
      generation_height: height,
      name: c.name,
      symbol: c.symbol,
      description: c.desc,
      image_url: `/demo/${c.symbol.toLowerCase()}.png`,
      metadata_uri: "",
      website: null,
      twitter: null,
      telegram: null,
      creator: `Demo${b58(`creator-${c.symbol}`, 40)}`,
      signature: `Demo${b58(`sig-${c.symbol}`, 84)}`,
      solana_slot: String(300_000_000 + i * 913),
      solana_block_time: new Date(Math.min(at, Date.now() - 30_000)).toISOString(),
      network: "demo",
      fingerprint: sha(`demo-fingerprint-${height}`),
    };
  }).sort((a, b) => b.solana_block_time.localeCompare(a.solana_block_time));
}

export const demo = {
  status(): Status {
    const g = generationRows();
    return { tip: g[0], totalCoins: COINS.length, monitorLastSeen: null, monitorSource: "demo", demo: true };
  },
  listGenerations(limit: number, before?: number) {
    return generationRows()
      .filter((g) => before == null || g.height < before)
      .slice(0, limit);
  },
  getGeneration(height: number) {
    return generationRows().find((g) => g.height === height) ?? null;
  },
  neighbours(height: number) {
    const hs = generationRows().map((g) => g.height);
    return { prev: hs.includes(height - 1) ? height - 1 : null, next: hs.includes(height + 1) ? height + 1 : null };
  },
  recentTokens(limit: number) {
    return tokenRows().slice(0, limit);
  },
  tokensForGeneration(height: number) {
    return tokenRows()
      .filter((t) => t.generation_height === height)
      .reverse();
  },
  getToken(mint: string) {
    return tokenRows().find((t) => t.mint === mint) ?? null;
  },
  searchTokens(opts: { q?: string; generation?: number | null; limit?: number }) {
    const term = (opts.q ?? "").trim().replace(/^[$#]/, "").replace(/,/g, "").toLowerCase();
    return tokenRows()
      .filter((t) => opts.generation == null || t.generation_height === opts.generation)
      .filter(
        (t) =>
          !term ||
          t.name.toLowerCase().includes(term) ||
          t.symbol.toLowerCase().startsWith(term) ||
          t.mint.toLowerCase() === term ||
          String(t.generation_height) === term,
      )
      .slice(0, opts.limit ?? 50);
  },
  searchGenerations(query: string) {
    const s = query.trim().replace(/^#/, "").replace(/,/g, "").toLowerCase();
    return generationRows().filter((g) => String(g.height) === s || (s.length >= 6 && (g.block_hash.startsWith(s) || g.fingerprint?.startsWith(s))));
  },
  isDemoMint(mint: string) {
    return mint.startsWith("Demo");
  },
  /** Illustrative market data. Labelled as such wherever it is shown. */
  market(mint: string): Market | null {
    const t = tokenRows().find((x) => x.mint === mint);
    if (!t) return null;
    const r = (i: number) => rand(mint, i);
    const price = 0.000006 + r(1) * 0.0014;
    const h1 = (r(2) - 0.42) * 70;
    return {
      mint,
      priceUsd: price,
      marketCapUsd: price * 1e9,
      isFdv: false,
      volume24hUsd: 4000 + r(3) * 220_000,
      volume6hUsd: 2000 + r(4) * 90_000,
      volume1hUsd: 300 + r(5) * 30_000,
      liquidityUsd: 3000 + r(6) * 40_000,
      change: { m5: (r(7) - 0.45) * 14, h1, h6: (r(8) - 0.4) * 160, h24: (r(9) - 0.35) * 320 },
      txns1h: { buys: Math.round(r(10) * 300), sells: Math.round(r(11) * 220) },
      txns24h: { buys: 900 + Math.round(r(12) * 3000), sells: 700 + Math.round(r(13) * 2400) },
      pairAddress: `Demo${b58(`pool-${mint}`, 40)}`,
      pairCreatedAt: t.solana_block_time,
      dexId: "demo",
      url: null,
      updatedAt: new Date().toISOString(),
    };
  },
  candles(mint: string, tf: string): Candle[] {
    const m = demo.market(mint);
    const t = tokenRows().find((x) => x.mint === mint);
    if (!m?.priceUsd || !t) return [];
    const step = ({ "1m": 60, "5m": 300, "15m": 900, "1h": 3600, "4h": 14_400, "1d": 86_400 } as Record<string, number>)[tf] ?? 300;
    const start = Math.floor(new Date(t.solana_block_time).getTime() / 1000);
    const end = Math.floor(Date.now() / 1000 / step) * step;
    const n = Math.max(2, Math.min(240, Math.floor((end - start) / step) + 1));
    // A random walk that ends exactly at the illustrative price.
    const walk: number[] = [1];
    for (let i = 1; i < n; i++) walk.push(walk[i - 1] * (1 + (rand(`${mint}:${tf}`, i) - 0.47) * 0.1));
    const k = m.priceUsd / walk[n - 1];
    const out: Candle[] = [];
    for (let i = 0; i < n; i++) {
      const close = walk[i] * k;
      const open = i ? walk[i - 1] * k : close * 0.97;
      const hi = Math.max(open, close) * (1 + rand(`${mint}h`, i) * 0.035);
      const lo = Math.min(open, close) * (1 - rand(`${mint}l`, i) * 0.035);
      out.push({ time: end - (n - 1 - i) * step, open, high: hi, low: lo, close, volume: 200 + rand(`${mint}v`, i) * 6000 });
    }
    return out;
  },
};
