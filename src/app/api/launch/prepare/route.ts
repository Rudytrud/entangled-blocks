import { PublicKey } from "@solana/web3.js";
import { z } from "zod";
import { fail, isBase58Address, json, noDb } from "@/lib/api";
import { config } from "@/lib/config";
import { q1 } from "@/lib/db";
import { prepareLaunchTx } from "@/lib/pump";
import { getStatus } from "@/lib/queries";
import { allow, ipHash } from "@/lib/ratelimit";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const body = z.object({
  creator: z.string().refine(isBase58Address, "Invalid wallet address"),
  mint: z.string().refine(isBase58Address, "Invalid mint address"),
  metadataId: z.string().uuid(),
  initialBuySol: z.number().min(0).max(1000),
});

// Step 2: build the unsigned Pump.fun transaction. The browser holds the mint keypair; the wallet
// signs. We store the exact message so a submitted transaction can be checked against it.
export async function POST(req: Request) {
  if (config.demoMode) return fail(403, "Launching is disabled in demo mode.");
  const nd = noDb();
  if (nd) return nd;
  if (!config.launchesEnabled) return fail(403, "Launching is paused while the launch flow is being tested.");
  if (!(await allow(req, "prepare", 30, 3600))) return fail(429, "Too many launch attempts from this connection. Try again later.");

  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, parsed.error.issues[0]?.message ?? "Invalid request");
  const p = parsed.data;
  if (p.initialBuySol > config.maxInitialBuySol) return fail(400, `Initial buy is limited to ${config.maxInitialBuySol} SOL.`);
  if (p.mint === p.creator) return fail(400, "Mint and creator must differ");

  const meta = await q1<{ json: { name?: string; symbol?: string }; ipfs_metadata: string | null }>(
    "select json, ipfs_metadata from entangled.metadata_objects where id = $1",
    [p.metadataId],
  );
  if (!meta?.json?.name || !meta.json.symbol) return fail(404, "Upload the token details again.");
  const uri = meta.ipfs_metadata ?? `${config.siteUrl}/api/m/${p.metadataId}`;

  try {
    const prepared = await prepareLaunchTx({
      creator: new PublicKey(p.creator),
      mint: new PublicKey(p.mint),
      name: meta.json.name,
      symbol: meta.json.symbol,
      uri,
      initialBuySol: p.initialBuySol,
    });
    const message = prepared.messageBase64;
    const status = await getStatus();
    const row = await q1<{ id: string }>(
      `insert into entangled.launch_transactions
         (mint, creator, metadata_id, metadata_uri, initial_buy_lamports, quoted_generation, last_valid_block_height, message_b64, client_ip_hash)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id`,
      [p.mint, p.creator, p.metadataId, uri, prepared.estimate.initialBuyLamports, status.tip?.height ?? null,
        prepared.lastValidBlockHeight, message, ipHash(req)],
    );
    return json({
      launchId: row!.id,
      transaction: prepared.transactionBase64,
      version: prepared.version,
      estimate: prepared.estimate,
      network: config.solanaNetwork,
      generation: status.tip
        ? { height: status.tip.height, fingerprint: status.tip.fingerprint, quantumStatus: status.tip.quantum_status }
        : null,
    });
  } catch (e) {
    console.error("prepare", e);
    return fail(502, e instanceof Error ? e.message : "Could not build the launch transaction");
  }
}
