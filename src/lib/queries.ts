import { q, q1 } from "./db";
import { config } from "./config";
import { demo } from "./demo";

// Only coins from the network this deployment runs on (devnet test coins never show on mainnet).
const NET = () => `t.network = '${config.solanaNetwork === "mainnet" ? "mainnet" : "devnet"}'`;

export type GenerationRow = {
  height: number;
  block_hash: string;
  block_time: string;
  opened_at: string;
  sealed_at: string | null;
  quantum_status: "pending" | "ready";
  quantum_attempts: number;
  quantum_last_error: string | null;
  fingerprint: string | null;
  fingerprint_version: string | null;
  reorg_count: number;
  coin_count: number;
  provider: string | null;
  value_hex: string | null;
  provider_ref: string | null;
  provider_time: string | null;
  quantum_fetched_at: string | null;
  merkle_root: string | null;
  tx_count: number | null;
  ts_status: "pending" | "confirmed" | "unavailable" | null;
  ts_bitcoin_height: number | null;
  ts_commitment: string | null;
};

const GEN_SELECT = `
  select g.height, g.block_hash, b.block_time, g.opened_at, g.sealed_at, g.quantum_status, g.quantum_attempts,
         g.quantum_last_error, g.fingerprint, g.fingerprint_version, g.reorg_count,
         (select count(*)::int from entangled.tokens t where t.generation_height = g.height and ${NET()}) as coin_count,
         qr.provider, qr.value_hex, qr.provider_ref, qr.provider_time, qr.fetched_at as quantum_fetched_at,
         b.merkle_root, b.tx_count,
         p.status as ts_status, p.bitcoin_height as ts_bitcoin_height, p.commitment_hex as ts_commitment
    from entangled.generations g
    join entangled.bitcoin_blocks b on b.hash = g.block_hash
    left join entangled.quantum_records qr on qr.id = g.quantum_record_id
    left join entangled.timestamp_proofs p on p.height = g.height`;

function iso<T extends Record<string, unknown>>(r: T): T {
  const o: Record<string, unknown> = { ...r };
  for (const k of Object.keys(o)) if (o[k] instanceof Date) o[k] = (o[k] as Date).toISOString();
  return o as T;
}

export async function listGenerations(limit = 12, beforeHeight?: number): Promise<GenerationRow[]> {
  if (config.demoMode) return demo.listGenerations(limit, beforeHeight);
  const rows = await q<GenerationRow>(
    `${GEN_SELECT} ${beforeHeight != null ? "where g.height < $2" : ""} order by g.height desc limit $1`,
    beforeHeight != null ? [limit, beforeHeight] : [limit],
  );
  return rows.map(iso);
}

export async function getGeneration(height: number): Promise<GenerationRow | null> {
  if (config.demoMode) return demo.getGeneration(height);
  const r = await q1<GenerationRow>(`${GEN_SELECT} where g.height = $1`, [height]);
  return r ? iso(r) : null;
}

export async function neighbours(height: number): Promise<{ prev: number | null; next: number | null }> {
  if (config.demoMode) return demo.neighbours(height);
  const r = await q1<{ prev: number | null; next: number | null }>(
    `select (select max(height) from entangled.generations where height < $1) as prev,
            (select min(height) from entangled.generations where height > $1) as next`,
    [height],
  );
  return { prev: r?.prev ?? null, next: r?.next ?? null };
}

export type TokenRow = {
  mint: string;
  generation_height: number;
  name: string;
  symbol: string;
  description: string;
  image_url: string | null;
  metadata_uri: string;
  website: string | null;
  twitter: string | null;
  telegram: string | null;
  creator: string;
  signature: string;
  solana_slot: string;
  solana_block_time: string;
  network: string;
  fingerprint: string | null;
};

const TOKEN_SELECT_BASE = `select t.*, g.fingerprint from entangled.tokens t join entangled.generations g on g.height = t.generation_height`;

export async function recentTokens(limit = 20): Promise<TokenRow[]> {
  if (config.demoMode) return demo.recentTokens(limit);
  return (await q<TokenRow>(`${TOKEN_SELECT_BASE} where ${NET()} order by t.solana_block_time desc limit $1`, [limit])).map(iso);
}

export async function tokensForGeneration(height: number): Promise<TokenRow[]> {
  if (config.demoMode) return demo.tokensForGeneration(height);
  return (
    await q<TokenRow>(`${TOKEN_SELECT_BASE} where ${NET()} and t.generation_height = $1 order by t.solana_block_time asc`, [height])
  ).map(iso);
}

export async function getToken(mint: string): Promise<TokenRow | null> {
  if (config.demoMode) return demo.getToken(mint);
  const r = await q1<TokenRow>(`${TOKEN_SELECT_BASE} where ${NET()} and t.mint = $1`, [mint]);
  return r ? iso(r) : null;
}

export type Status = {
  tip: GenerationRow | null;
  totalCoins: number;
  monitorLastSeen: string | null;
  monitorSource: string | null;
  /** True when this deployment serves the sample dataset (DEMO_MODE). */
  demo?: boolean;
};

export async function getStatus(): Promise<Status> {
  if (config.demoMode) return demo.status();
  const [tip] = await listGenerations(1);
  const c = await q1<{ n: number }>(`select count(*)::int as n from entangled.tokens t where ${NET()}`);
  const m = await q1<{ id: string; last_seen_at: Date }>(
    "select id, last_seen_at from entangled.monitor_state where id <> 'site-claim' order by last_seen_at desc limit 1",
  );
  return {
    tip: tip ?? null,
    totalCoins: c?.n ?? 0,
    monitorLastSeen: m ? new Date(m.last_seen_at).toISOString() : null,
    monitorSource: m?.id ?? null,
  };
}

export async function getProof(height: number) {
  if (config.demoMode) return null;
  return q1<{ commitment_hex: string; commitment_json: unknown; ots_base64: string | null; status: string; bitcoin_height: number | null }>(
    "select commitment_hex, commitment_json, ots_base64, status, bitcoin_height from entangled.timestamp_proofs where height = $1",
    [height],
  );
}

/** Token search: name / ticker (case-insensitive), exact mint, or generation height. */
export async function searchTokens(opts: { q?: string; generation?: number | null; limit?: number }): Promise<TokenRow[]> {
  if (config.demoMode) return demo.searchTokens(opts);
  const where: string[] = [];
  const args: unknown[] = [];
  const term = opts.q?.trim().replace(/^\$/, "").replace(/^#/, "") ?? "";
  if (term) {
    args.push(term);
    const i = args.length;
    const parts = [`t.name ilike '%' || $${i} || '%'`, `t.symbol ilike $${i} || '%'`, `t.mint = $${i}`];
    if (/^\d{1,8}$/.test(term.replace(/,/g, ""))) {
      args.push(Number(term.replace(/,/g, "")));
      parts.push(`t.generation_height = $${args.length}`);
    }
    where.push(`(${parts.join(" or ")})`);
  }
  if (opts.generation != null) {
    args.push(opts.generation);
    where.push(`t.generation_height = $${args.length}`);
  }
  args.push(Math.min(200, opts.limit ?? 50));
  return (
    await q<TokenRow>(
      `${TOKEN_SELECT_BASE} where ${[NET(), ...where].join(" and ")} order by t.solana_block_time desc limit $${args.length}`,
      args,
    )
  ).map(iso);
}

/** Generation search: a height, or a prefix of the block hash or fingerprint (6+ hex chars). */
export async function searchGenerations(query: string, limit = 24): Promise<GenerationRow[]> {
  if (config.demoMode) return demo.searchGenerations(query).slice(0, limit);
  const s = query.trim().replace(/^#/, "").replace(/,/g, "").toLowerCase();
  if (/^\d{1,8}$/.test(s)) {
    const r = await getGeneration(Number(s));
    return r ? [r] : [];
  }
  if (/^[0-9a-f]{6,64}$/.test(s)) {
    return (await q<GenerationRow>(`${GEN_SELECT} where g.block_hash like $1 || '%' or g.fingerprint like $1 || '%' order by g.height desc limit $2`, [s, limit])).map(iso);
  }
  return [];
}
