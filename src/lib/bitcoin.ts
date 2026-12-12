import { config } from "./config";

export type BtcBlock = {
  hash: string;
  height: number;
  prevHash: string | null;
  merkleRoot: string | null;
  timestamp: number; // unix seconds, miner-set
  txCount: number | null;
};

const HEX64 = /^[0-9a-f]{64}$/;

async function get(path: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(`${config.mempoolBase}${path}`, {
    ...init,
    headers: { accept: "application/json, text/plain", ...(init?.headers ?? {}) },
    signal: AbortSignal.timeout(10_000),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`mempool ${path} → HTTP ${res.status}`);
  return res;
}

/** Validates the shape of a block object from mempool.space (Esplora format). */
export function parseBlock(raw: unknown): BtcBlock {
  const b = raw as Record<string, unknown>;
  const hash = String(b.id ?? "");
  const height = Number(b.height);
  const prev = b.previousblockhash == null ? null : String(b.previousblockhash);
  const ts = Number(b.timestamp);
  if (!HEX64.test(hash)) throw new Error("invalid block hash");
  if (!Number.isInteger(height) || height < 0) throw new Error("invalid block height");
  if (prev !== null && !HEX64.test(prev)) throw new Error("invalid previous hash");
  if (!Number.isFinite(ts) || ts < 1231006505) throw new Error("invalid block timestamp");
  // Bitcoin proof of work: a valid mainnet hash today has many leading zero hex digits.
  if (height > 100_000 && !hash.startsWith("00000000")) throw new Error("hash fails work sanity check");
  return {
    hash,
    height,
    prevHash: prev,
    merkleRoot: typeof b.merkle_root === "string" ? b.merkle_root : null,
    timestamp: ts,
    txCount: typeof b.tx_count === "number" ? b.tx_count : null,
  };
}

export async function tipHeight(): Promise<number> {
  const t = await (await get("/blocks/tip/height")).text();
  const n = Number(t.trim());
  if (!Number.isInteger(n)) throw new Error("invalid tip height");
  return n;
}

export async function blockByHash(hash: string): Promise<BtcBlock> {
  if (!HEX64.test(hash)) throw new Error("invalid hash");
  return parseBlock(await (await get(`/block/${hash}`)).json());
}

export async function hashAtHeight(height: number): Promise<string> {
  const t = (await (await get(`/block-height/${height}`)).text()).trim();
  if (!HEX64.test(t)) throw new Error("invalid hash at height");
  return t;
}

/** Up to 10 most recent blocks ending at `startHeight` (inclusive), newest first. */
export async function recentBlocks(startHeight?: number): Promise<BtcBlock[]> {
  const path = startHeight == null ? "/blocks" : `/blocks/${startHeight}`;
  const arr = (await (await get(path)).json()) as unknown[];
  if (!Array.isArray(arr)) throw new Error("invalid blocks response");
  return arr.map(parseBlock);
}

export function mempoolBlockUrl(hash: string) {
  return `https://mempool.space/block/${hash}`;
}
