// OpenTimestamps for sealed generations. Used by the VPS worker only (never blocks launches).
//
// commitment = SHA-256( canonical JSON of the generation's identity + its launch records )
// The commitment is submitted to public OpenTimestamps calendars, which aggregate it into a
// Bitcoin transaction. A proof becomes "confirmed" once it carries a Bitcoin block-header
// attestation AND the attested merkle root matches that block's header (checked here against
// mempool.space), so we do not trust the calendar's word alone.

import { createHash } from "node:crypto";
import { COMMITMENT_VERSION, config } from "./config";
import { q, q1 } from "./db";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const OTS = require("opentimestamps");

export type CommitmentDoc = {
  version: string;
  height: number;
  block_hash: string;
  fingerprint: string | null;
  quantum: { provider: string; value_hex: string } | null;
  tokens: Array<{ mint: string; signature: string; creator: string; slot: number }>;
};

export function canonicalJson(doc: CommitmentDoc): string {
  // Fixed key order, no whitespace. Tokens sorted by mint.
  return JSON.stringify({
    version: doc.version,
    height: doc.height,
    block_hash: doc.block_hash,
    fingerprint: doc.fingerprint,
    quantum: doc.quantum ? { provider: doc.quantum.provider, value_hex: doc.quantum.value_hex } : null,
    tokens: [...doc.tokens]
      .sort((a, b) => (a.mint < b.mint ? -1 : a.mint > b.mint ? 1 : 0))
      .map((t) => ({ mint: t.mint, signature: t.signature, creator: t.creator, slot: t.slot })),
  });
}

export async function buildCommitment(height: number): Promise<{ doc: CommitmentDoc; json: string; hex: string } | null> {
  const g = await q1<{ block_hash: string; fingerprint: string | null; provider: string | null; value_hex: string | null }>(
    `select g.block_hash, g.fingerprint, qr.provider, qr.value_hex
       from entangled.generations g left join entangled.quantum_records qr on qr.id = g.quantum_record_id
      where g.height = $1`,
    [height],
  );
  if (!g) return null;
  const tokens = await q<{ mint: string; signature: string; creator: string; solana_slot: string }>(
    "select mint, signature, creator, solana_slot from entangled.tokens where generation_height = $1",
    [height],
  );
  const doc: CommitmentDoc = {
    version: COMMITMENT_VERSION,
    height,
    block_hash: g.block_hash,
    fingerprint: g.fingerprint,
    quantum: g.provider && g.value_hex ? { provider: g.provider, value_hex: g.value_hex } : null,
    tokens: tokens.map((t) => ({ mint: t.mint, signature: t.signature, creator: t.creator, slot: Number(t.solana_slot) })),
  };
  const json = canonicalJson(doc);
  const hex = createHash("sha256").update(json, "utf8").digest("hex");
  return { doc, json, hex };
}

/**
 * Stamp sealed generations once they are final enough: sealed 15+ minutes, 6+ blocks deep (past
 * any realistic reorg), no launch for them still confirming, and a fingerprint (or 6 hours waited).
 * If a generation's record changes afterwards (a late coin, a deep reorg), it is stamped again.
 */
export async function stampSealed(limit = 3): Promise<number[]> {
  const due = await q<{ height: number; commitment_hex: string | null; has_proof: boolean; retry_ok: boolean }>(
    `select g.height, p.commitment_hex, (p.ots_base64 is not null) as has_proof,
            (p.height is null or p.updated_at < now() - interval '10 minutes') as retry_ok
       from entangled.generations g
       left join entangled.timestamp_proofs p on p.height = g.height
      where g.sealed_at is not null and g.sealed_at < now() - interval '15 minutes'
        and g.height <= (select max(height) from entangled.generations) - 6
        and (g.quantum_status = 'ready' or g.sealed_at < now() - interval '6 hours')
        and not exists (select 1 from entangled.launch_transactions l
                         where l.status = 'submitted' and l.created_at <= g.sealed_at
                           and l.quoted_generation is not null and l.quoted_generation >= g.height - 1)
        and (p.height is null or p.status <> 'unavailable')
      order by (p.ots_base64 is null) desc, g.height desc limit 40`,
  );
  const done: number[] = [];
  for (const row of due) {
    if (done.length >= limit) break;
    const { height } = row;
    const c = await buildCommitment(height);
    if (!c) continue;
    // Already stamped with exactly this record: nothing to do.
    if (row.has_proof && row.commitment_hex === c.hex) continue;
    // Not stamped yet (or a failed attempt): respect the retry spacing.
    if (!row.has_proof && !row.retry_ok) continue;
    try {
      const detached = OTS.DetachedTimestampFile.fromHash(new OTS.Ops.OpSHA256(), Buffer.from(c.hex, "hex"));
      await OTS.stamp(detached);
      // The library resolves even when every calendar refused; a proof with no attestation is useless.
      if (detached.timestamp.allAttestations().size === 0) throw new Error("No OpenTimestamps calendar accepted the commitment");
      const b64 = Buffer.from(detached.serializeToBytes()).toString("base64");
      await q(
        `insert into entangled.timestamp_proofs (height, commitment_hex, commitment_json, ots_base64, status, attempts, submitted_at, updated_at)
         values ($1,$2,$3,$4,'pending',1,now(),now())
         on conflict (height) do update set commitment_hex = excluded.commitment_hex, commitment_json = excluded.commitment_json,
           ots_base64 = excluded.ots_base64, attempts = entangled.timestamp_proofs.attempts + 1,
           status = 'pending', bitcoin_height = null, confirmed_at = null,
           submitted_at = now(), last_error = null, updated_at = now()`,
        [height, c.hex, c.json, b64],
      );
      done.push(height);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      await q(
        `insert into entangled.timestamp_proofs (height, commitment_hex, commitment_json, status, attempts, last_error, updated_at)
         values ($1,$2,$3,'pending',1,$4,now())
         on conflict (height) do update set attempts = entangled.timestamp_proofs.attempts + 1, last_error = $4,
           status = case when entangled.timestamp_proofs.status = 'confirmed' then 'confirmed'
                         when entangled.timestamp_proofs.attempts >= 20 then 'unavailable' else 'pending' end,
           updated_at = now()`,
        [height, c.hex, c.json, msg.slice(0, 500)],
      );
    }
  }
  return done;
}

async function merkleRootAt(height: number): Promise<string | null> {
  const base = config.mempoolBase;
  const hash = (await (await fetch(`${base}/block-height/${height}`, { signal: AbortSignal.timeout(10_000) })).text()).trim();
  if (!/^[0-9a-f]{64}$/.test(hash)) return null;
  const blk = (await (await fetch(`${base}/block/${hash}`, { signal: AbortSignal.timeout(10_000) })).json()) as {
    merkle_root?: string;
  };
  return blk.merkle_root ?? null;
}

/** Ask calendars for completed proofs and verify any Bitcoin attestation against the real header. */
export async function upgradePending(limit = 10): Promise<number[]> {
  const rows = await q<{ height: number; ots_base64: string; submitted_at: Date }>(
    `select height, ots_base64, submitted_at from entangled.timestamp_proofs
      where status = 'pending' and ots_base64 is not null and updated_at < now() - interval '20 minutes'
      order by height asc limit $1`,
    [limit],
  );
  const confirmed: number[] = [];
  for (const r of rows) {
    try {
      const detached = OTS.DetachedTimestampFile.deserialize(Buffer.from(r.ots_base64, "base64"));
      await OTS.upgrade(detached);
      const b64 = Buffer.from(detached.serializeToBytes()).toString("base64");
      let anchored: number | null = null;
      const atts: Map<number[], { height?: number; constructor: { name: string } }> = detached.timestamp.allAttestations();
      for (const [msg, att] of atts) {
        if (att.constructor.name !== "BitcoinBlockHeaderAttestation" || typeof att.height !== "number") continue;
        const root = await merkleRootAt(att.height);
        const attested = Buffer.from(msg).reverse().toString("hex");
        if (root && root === attested) {
          anchored = att.height;
          break;
        }
      }
      if (anchored !== null) {
        await q(
          `update entangled.timestamp_proofs set ots_base64 = $2, status = 'confirmed', bitcoin_height = $3,
             confirmed_at = now(), last_error = null, updated_at = now() where height = $1`,
          [r.height, b64, anchored],
        );
        confirmed.push(r.height);
      } else {
        const stale = Date.now() - new Date(r.submitted_at).getTime() > 3 * 24 * 3600_000;
        await q(
          `update entangled.timestamp_proofs set ots_base64 = $2, updated_at = now(),
             status = case when $3 then 'unavailable' else 'pending' end,
             last_error = case when $3 then 'No Bitcoin attestation after 3 days' else null end
           where height = $1`,
          [r.height, b64, stale],
        );
      }
    } catch (e) {
      await q(
        `update entangled.timestamp_proofs set last_error = $2, attempts = attempts + 1, updated_at = now(),
           status = case when submitted_at < now() - interval '3 days' then 'unavailable' else status end
         where height = $1`,
        [r.height, (e instanceof Error ? e.message : String(e)).slice(0, 500)],
      );
    }
  }
  return confirmed;
}
