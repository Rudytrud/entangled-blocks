import { config } from "./config";
import { q1, tx } from "./db";
import { generationAt } from "./generations";
import { connection, verifyLaunchTx } from "./pump";

export type LaunchRow = {
  id: string;
  mint: string;
  creator: string;
  signature: string | null;
  status: "prepared" | "submitted" | "confirmed" | "failed" | "expired";
  error: string | null;
  metadata_id: string | null;
  metadata_uri: string;
  last_valid_block_height: string | null;
  quoted_generation: number | null;
};

export type LaunchState = {
  id: string;
  status: LaunchRow["status"];
  mint: string;
  signature: string | null;
  error: string | null;
  generation: number | null;
};

/**
 * Advance a submitted launch: confirm on chain, verify, assign its generation and record the token.
 * Safe to call repeatedly and from several requests at once (unique mint + signature constraints).
 */
export async function advanceLaunch(id: string): Promise<LaunchState | null> {
  const l = await q1<LaunchRow>("select * from entangled.launch_transactions where id = $1", [id]);
  if (!l) return null;
  const base = { id: l.id, mint: l.mint, signature: l.signature, error: l.error };

  if (l.status === "confirmed") {
    const t = await q1<{ generation_height: number }>("select generation_height from entangled.tokens where mint = $1", [l.mint]);
    return { ...base, status: "confirmed", generation: t?.generation_height ?? null };
  }
  if (l.status !== "submitted" || !l.signature) return { ...base, status: l.status, generation: null };

  const conn = connection();
  // Read the height BEFORE the status: if the status is still empty afterwards, the transaction
  // cannot have landed by that height, so expiring is safe.
  const solHeight = await conn.getBlockHeight("confirmed");
  const st = (await conn.getSignatureStatuses([l.signature], { searchTransactionHistory: true })).value[0];
  if (!st) {
    if (l.last_valid_block_height && solHeight > Number(l.last_valid_block_height)) {
      await q1("update entangled.launch_transactions set status = 'expired', error = $2, updated_at = now() where id = $1 and status = 'submitted'", [
        id,
        "The transaction expired before it was confirmed. Nothing was charged; prepare it again.",
      ]);
      return { ...base, status: "expired", error: "The transaction expired before it was confirmed.", generation: null };
    }
    return { ...base, status: "submitted", generation: null };
  }
  if (st.err) {
    const msg = `Transaction failed on chain: ${JSON.stringify(st.err)}`;
    await q1("update entangled.launch_transactions set status = 'failed', error = $2, updated_at = now() where id = $1 and status = 'submitted'", [id, msg]);
    return { ...base, status: "failed", error: msg, generation: null };
  }
  if (st.confirmationStatus !== "confirmed" && st.confirmationStatus !== "finalized") {
    return { ...base, status: "submitted", generation: null };
  }

  let v;
  try {
    v = await verifyLaunchTx(l.signature, { mint: l.mint, creator: l.creator, uri: l.metadata_uri });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    // Deterministic mismatches will never resolve; transient RPC errors will.
    if (/did not sign|does not match|mismatch|No Pump\.fun create_v2|failed on chain/i.test(msg)) {
      await q1("update entangled.launch_transactions set status = 'failed', error = $2, updated_at = now() where id = $1 and status = 'submitted'", [id, msg.slice(0, 500)]);
      return { ...base, status: "failed", error: msg, generation: null };
    }
    throw e;
  }
  const height = await generationAt(v.blockTime);
  if (height == null) throw new Error("No generation recorded yet; the Bitcoin monitor has not started.");

  const meta = l.metadata_id
    ? await q1<{ json: { description?: string; image?: string; website?: string; twitter?: string; telegram?: string } }>(
        "select json from entangled.metadata_objects where id = $1",
        [l.metadata_id],
      )
    : null;
  const j = meta?.json ?? {};

  await tx(async (c) => {
    await c.query(
      `insert into entangled.tokens (mint, generation_height, name, symbol, description, image_url, metadata_uri,
         website, twitter, telegram, creator, signature, solana_slot, solana_block_time, network, launch_tx_id)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
       on conflict do nothing`,
      [
        v.mint, height, v.name, v.symbol, j.description ?? "", j.image ?? null, v.uri,
        j.website ?? null, j.twitter ?? null, j.telegram ?? null, v.creator, v.signature,
        v.slot, v.blockTime, config.solanaNetwork, l.id,
      ],
    );
    await c.query("update entangled.launch_transactions set status = 'confirmed', error = null, updated_at = now() where id = $1", [id]);
  });
  const t = await q1<{ generation_height: number }>("select generation_height from entangled.tokens where mint = $1", [l.mint]);
  return { ...base, status: "confirmed", error: null, generation: t?.generation_height ?? height };
}
