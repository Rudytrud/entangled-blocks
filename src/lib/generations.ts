import type { PoolClient } from "pg";
import { recentBlocks, type BtcBlock } from "./bitcoin";
import { computeFingerprint } from "./fingerprint";
import { config, FINGERPRINT_VERSION } from "./config";
import { obtainQuantum } from "./quantum";
import { q, q1, tx } from "./db";

// Generation lifecycle. Shared by the VPS worker (primary, real time) and the website
// (fallback catch-up when a page asks for status and the worker has been quiet).
// Every write is idempotent and runs under one advisory lock, so two processes racing on
// the same block can never create duplicate generations.

const LOCK_KEY = 0x0eb10c; // arbitrary, stable

export type SyncReport = { opened: number[]; reorged: number[]; tip: number | null };

async function lock(c: PoolClient) {
  await c.query("select pg_advisory_xact_lock($1)", [LOCK_KEY]);
}

/** Non-blocking variant for the website path: if the worker holds the lock, just skip. */
async function tryLock(c: PoolClient): Promise<boolean> {
  const r = await c.query<{ ok: boolean }>("select pg_try_advisory_xact_lock($1) as ok", [LOCK_KEY]);
  return Boolean(r.rows[0]?.ok);
}

async function fingerprintInTx(c: PoolClient, height: number, blockHash: string) {
  const qr = await c.query<{ id: string; value_hex: string }>(
    `select qr.id, qr.value_hex from entangled.generations g
       join entangled.quantum_records qr on qr.id = g.quantum_record_id where g.height = $1`,
    [height],
  );
  const rec = qr.rows[0];
  if (!rec) return;
  const fp = await computeFingerprint(blockHash, rec.value_hex);
  await c.query(
    "update entangled.generations set fingerprint = $2, fingerprint_version = $3, updated_at = now() where height = $1",
    [height, fp, FINGERPRINT_VERSION],
  );
  await c.query(
    `insert into entangled.fingerprint_history (height, block_hash, quantum_record_id, fingerprint, version)
     values ($1,$2,$3,$4,$5)
     on conflict (height, block_hash, quantum_record_id, version) do update set superseded_at = null`,
    [height, blockHash, rec.id, fp, FINGERPRINT_VERSION],
  );
}

async function insertBlock(c: PoolClient, b: BtcBlock) {
  await c.query(
    `insert into entangled.bitcoin_blocks (hash, height, prev_hash, merkle_root, block_time, tx_count, active)
     values ($1,$2,$3,$4,to_timestamp($5),$6,true)
     on conflict (hash) do update set active = true, orphaned_at = null`,
    [b.hash, b.height, b.prevHash, b.merkleRoot, b.timestamp, b.txCount],
  );
}

/** Apply a batch of blocks (any order) from the data provider. */
export async function applyBlocks(
  blocks: BtcBlock[],
  opts: { bootstrap?: number; nonBlocking?: boolean } = {},
): Promise<SyncReport> {
  const asc = [...blocks].sort((a, b) => a.height - b.height);
  const report: SyncReport = { opened: [], reorged: [], tip: asc.at(-1)?.height ?? null };
  if (asc.length === 0) return report;

  await tx(async (c) => {
    if (opts.nonBlocking) {
      if (!(await tryLock(c))) return;
    } else await lock(c);
    const top = await c.query<{ height: number | null; low: number | null }>(
      "select max(height) as height, min(height) as low from entangled.generations",
    );
    let dbTip: number | null = top.rows[0]?.height ?? null;
    const dbLow: number | null = top.rows[0]?.low ?? null;

    // First run: start the chain of generations at the current tip only (no invented history).
    let candidates = asc;
    if (dbTip === null) {
      const keep = Math.max(1, opts.bootstrap ?? 1);
      candidates = asc.slice(-keep);
    }

    for (const b of candidates) {
      if (dbTip !== null && b.height < dbTip - 12) continue; // beyond the reorg window we track
      if (dbLow !== null && b.height < dbLow) continue; // never invent history before our first generation

      const existing = await c.query<{ hash: string }>(
        "select hash from entangled.bitcoin_blocks where height = $1 and active",
        [b.height],
      );
      const current = existing.rows[0]?.hash;

      if (current === b.hash) {
        const hasGen = await c.query("select 1 from entangled.generations where height = $1", [b.height]);
        if (hasGen.rowCount) continue; // already known
      }

      if (current && current !== b.hash) {
        // Reorganisation: the provider now reports a different block at this height.
        await c.query(
          "update entangled.bitcoin_blocks set active = false, orphaned_at = now() where hash = $1",
          [current],
        );
        await insertBlock(c, b);
        await c.query(
          `update entangled.generations
             set block_hash = $2, reorg_count = reorg_count + 1, fingerprint = null,
                 updated_at = now()
           where height = $1`,
          [b.height, b.hash],
        );
        await c.query(
          "update entangled.fingerprint_history set superseded_at = now() where height = $1 and superseded_at is null",
          [b.height],
        );
        // Re-derive inside the same transaction so a generation is never left without a fingerprint.
        await fingerprintInTx(c, b.height, b.hash);
        report.reorged.push(b.height);
        continue;
      }

      if (dbTip !== null && b.height <= dbTip) {
        // A height below our tip that we never recorded (gap). Record it already sealed, with the
        // opening time of the next recorded generation, so it can never win the assignment rule.
        await insertBlock(c, b);
        const ins = await c.query(
          `insert into entangled.generations (height, block_hash, opened_at, sealed_at)
           select $1, $2, t, t from (select coalesce(min(opened_at), now()) as t from entangled.generations where height > $1) x
           on conflict (height) do nothing returning height`,
          [b.height, b.hash],
        );
        if (ins.rowCount) report.opened.push(b.height);
        continue;
      }

      // New tip.
      await insertBlock(c, b);
      const ins = await c.query(
        `insert into entangled.generations (height, block_hash, opened_at)
         values ($1,$2,now()) on conflict (height) do nothing returning height, opened_at`,
        [b.height, b.hash],
      );
      if (ins.rowCount) {
        await c.query(
          `update entangled.generations set sealed_at = $2, updated_at = now()
           where height < $1 and sealed_at is null`,
          [b.height, ins.rows[0].opened_at],
        );
        report.opened.push(b.height);
      }
      dbTip = Math.max(dbTip ?? b.height, b.height);
    }
  });

  return report;
}

/** Fetch the latest blocks from the provider and apply them. */
export async function syncFromProvider(opts: { bootstrap?: number; nonBlocking?: boolean } = {}): Promise<SyncReport> {
  const blocks = await recentBlocks();
  return applyBlocks(blocks, opts);
}

export async function refreshFingerprint(height: number) {
  const g = await q1<{ block_hash: string; quantum_record_id: string | null; value_hex: string | null }>(
    `select g.block_hash, g.quantum_record_id, qr.value_hex
       from entangled.generations g left join entangled.quantum_records qr on qr.id = g.quantum_record_id
      where g.height = $1`,
    [height],
  );
  if (!g || !g.quantum_record_id || !g.value_hex) return;
  const fp = await computeFingerprint(g.block_hash, g.value_hex);
  await tx(async (c) => {
    await c.query(
      `update entangled.generations set fingerprint = $2, fingerprint_version = $3, quantum_status = 'ready', updated_at = now()
       where height = $1 and block_hash = $4`,
      [height, fp, FINGERPRINT_VERSION, g.block_hash],
    );
    await c.query(
      `insert into entangled.fingerprint_history (height, block_hash, quantum_record_id, fingerprint, version)
       values ($1,$2,$3,$4,$5)
     on conflict (height, block_hash, quantum_record_id, version) do update set superseded_at = null`,
      [height, g.block_hash, g.quantum_record_id, fp, FINGERPRINT_VERSION],
    );
  });
}

/**
 * Give pending generations their quantum identity. Never substitutes classical randomness:
 * on failure the generation stays pending and the error is recorded for the next retry.
 */
export async function fillQuantum(limit = 2): Promise<{ filled: number[]; failed: number[] }> {
  const pending = await q<{ height: number; block_hash: string; opened_at: Date; quantum_attempts: number }>(
    `select height, block_hash, opened_at, quantum_attempts from entangled.generations
      where quantum_status = 'pending'
        and (quantum_attempts < 3 or updated_at < now() - make_interval(secs => least(1800, 30 * power(2, least(quantum_attempts, 6)))))
      order by height desc limit $1`,
    [limit],
  );
  const filled: number[] = [];
  const failed: number[] = [];
  for (const g of pending) {
    const { result, errors } = await obtainQuantum({
      notBefore: g.opened_at,
      isUsed: async (hex) =>
        Boolean(await q1("select 1 from entangled.quantum_records where value_hex = $1 limit 1", [hex.slice(0, 128)])),
    });
    if (!result) {
      await q(
        `update entangled.generations set quantum_attempts = quantum_attempts + 1,
           quantum_last_error = $2, updated_at = now() where height = $1`,
        [g.height, errors.join(" | ").slice(0, 900)],
      );
      failed.push(g.height);
      continue;
    }
    const fp = await computeFingerprint(g.block_hash, result.valueHex.slice(0, 128));
    try {
    await tx(async (c) => {
      await lock(c);
      const cur = await c.query<{ quantum_status: string; block_hash: string }>(
        "select quantum_status, block_hash from entangled.generations where height = $1 for update",
        [g.height],
      );
      if (cur.rows[0]?.quantum_status !== "pending" || cur.rows[0].block_hash !== g.block_hash) return;
      const rec = await c.query<{ id: string }>(
        `insert into entangled.quantum_records (provider, value_hex, provider_ref, provider_time, raw)
         values ($1,$2,$3,$4,$5) returning id`,
        [result.provider, result.valueHex.slice(0, 128), result.providerRef, result.providerTime, result.raw],
      );
      const id = rec.rows[0].id;
      await c.query(
        `update entangled.generations set quantum_record_id = $2, quantum_status = 'ready', fingerprint = $3,
           fingerprint_version = $4, quantum_last_error = null, updated_at = now() where height = $1`,
        [g.height, id, fp, FINGERPRINT_VERSION],
      );
      await c.query(
        `insert into entangled.fingerprint_history (height, block_hash, quantum_record_id, fingerprint, version)
         values ($1,$2,$3,$4,$5)
     on conflict (height, block_hash, quantum_record_id, version) do update set superseded_at = null`,
        [g.height, g.block_hash, id, fp, FINGERPRINT_VERSION],
      );
    });
    } catch (e) {
      // 23505: another process stored this exact value first (unique index) — try again next cycle.
      if ((e as { code?: string }).code === "23505") {
        failed.push(g.height);
        continue;
      }
      throw e;
    }
    filled.push(g.height);
  }
  return { filled, failed };
}

/**
 * The documented assignment rule: a coin belongs to the newest generation that had opened on
 * QBLOCKS at the Solana block time of its confirmed creation transaction.
 */
export async function generationAt(when: Date): Promise<number | null> {
  const row =
    (await q1<{ height: number }>(
      "select height from entangled.generations where opened_at <= $1 order by height desc limit 1",
      [when],
    )) ??
    (await q1<{ height: number }>("select height from entangled.generations order by height asc limit 1"));
  return row?.height ?? null;
}

export async function heartbeat(id: string, tip: number | null, note?: string) {
  await q(
    `insert into entangled.monitor_state (id, last_seen_at, last_tip, note) values ($1, now(), $2, $3)
     on conflict (id) do update set last_seen_at = now(), last_tip = excluded.last_tip, note = excluded.note`,
    [id, tip, note ?? null],
  );
}

/** Website fallback: if neither the worker nor a recent request has synced, catch up (bounded). */
export async function maybeCatchUp(): Promise<void> {
  if (config.demoMode) return;
  const st = await q1<{ last_seen_at: Date }>(
    "select max(last_seen_at) as last_seen_at from entangled.monitor_state",
  );
  const age = st?.last_seen_at ? Date.now() - new Date(st.last_seen_at).getTime() : Infinity;
  if (age < 60_000) return;
  // Claim the run so concurrent requests don't all sync (and spend quantum quota) at once.
  const claim = await q1(
    `insert into entangled.monitor_state (id, last_seen_at, note) values ('site-claim', now(), 'catch-up claimed')
     on conflict (id) do update set last_seen_at = now(), note = 'catch-up claimed'
     where entangled.monitor_state.last_seen_at < now() - interval '60 seconds'
     returning id`,
  );
  if (!claim) return;
  try {
    const r = await syncFromProvider({ nonBlocking: true });
    await heartbeat("site-fallback", r.tip, "catch-up from page request");
    await fillQuantum(1);
  } catch (e) {
    // Provider down or database refused: status endpoints still serve what we have, with its age.
    console.error("catch-up failed", e);
  }
}
