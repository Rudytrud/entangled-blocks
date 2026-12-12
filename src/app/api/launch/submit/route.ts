import { createPublicKey, verify as cryptoVerify } from "node:crypto";
import {
  ComputeBudgetProgram,
  PublicKey,
  SendTransactionError,
  TransactionMessage,
  VersionedMessage,
  VersionedTransaction,
  type TransactionInstruction,
} from "@solana/web3.js";
import { lookupTable } from "@/lib/alt";
import bs58 from "bs58";
import { z } from "zod";
import { fail, json, noDb } from "@/lib/api";
import { config } from "@/lib/config";
import { q1 } from "@/lib/db";
import { advanceLaunch, type LaunchRow } from "@/lib/launches";
import { connection } from "@/lib/pump";
import { allow } from "@/lib/ratelimit";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * The signed transaction must contain our instructions unchanged and in order, with the same fee
 * payer. Some wallets add their own compute-budget (priority fee) instructions; those alone are
 * tolerated. Anything else is rejected.
 */
// Instructions some wallets add on their own: compute budget (priority fees) and Phantom's
// Lighthouse assertions. They can only make the transaction stricter, never change what it does.
const WALLET_ADDED = [ComputeBudgetProgram.programId, new PublicKey("L2TExMFKdjpN9kozasaurPirfHy9P8sbXoAN1qA3S95")];
const walletAdded = (p: PublicKey) => WALLET_ADDED.some((w) => w.equals(p));

type Decoded = { payer: PublicKey; blockhash: string; instructions: TransactionInstruction[] };

async function decode(msg: VersionedMessage): Promise<Decoded | null> {
  const lookups = msg.addressTableLookups ?? [];
  // Only our own lookup table may be referenced.
  if (lookups.some((l) => l.accountKey.toBase58() !== config.pumpLookupTable)) return null;
  const tables = lookups.length ? [await lookupTable(connection(), config.pumpLookupTable!)] : [];
  const tm = TransactionMessage.decompile(msg, { addressLookupTableAccounts: tables });
  return { payer: tm.payerKey, blockhash: tm.recentBlockhash, instructions: tm.instructions };
}

/**
 * The signed transaction must contain our instructions unchanged and in order, with the same fee
 * payer and blockhash. Only the wallet-added instruction kinds above may differ.
 */
async function sameLaunch(signed: VersionedTransaction, preparedMessageB64: string): Promise<boolean> {
  const a = await decode(VersionedMessage.deserialize(Buffer.from(preparedMessageB64, "base64")));
  const b = await decode(signed.message);
  if (!a || !b) return false;
  if (!a.payer.equals(b.payer) || a.blockhash !== b.blockhash) return false;
  const key = (ix: TransactionInstruction) =>
    `${ix.programId.toBase58()}|${Buffer.from(ix.data).toString("hex")}|${ix.keys.map((k) => `${k.pubkey.toBase58()}${k.isSigner ? "s" : ""}${k.isWritable ? "w" : ""}`).join(",")}`;
  const ours = a.instructions.filter((ix) => !walletAdded(ix.programId)).map(key);
  const theirs = b.instructions.filter((ix) => !walletAdded(ix.programId)).map(key);
  return ours.length === theirs.length && ours.every((k, i) => k === theirs[i]);
}

/** Every required signer must have a valid ed25519 signature over the message. */
function allSigned(tx: VersionedTransaction): boolean {
  const msg = tx.message.serialize();
  const n = tx.message.header.numRequiredSignatures;
  const keys = tx.message.staticAccountKeys;
  for (let i = 0; i < n; i++) {
    const sig = tx.signatures[i];
    if (!sig || sig.every((x) => x === 0)) return false;
    const spki = Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), keys[i].toBuffer()]);
    const pub = createPublicKey({ key: spki, format: "der", type: "spki" });
    if (!cryptoVerify(null, msg, pub, sig)) return false;
  }
  return true;
}

const body = z.object({ launchId: z.string().uuid(), signedTransaction: z.string().min(100).max(4000) });

// Step 3: receive the fully signed transaction, check it is exactly what we prepared, broadcast it.
export async function POST(req: Request) {
  if (config.demoMode) return fail(403, "Launching is disabled in demo mode.");
  const nd = noDb();
  if (nd) return nd;
  if (!config.launchesEnabled) return fail(403, "Launching is paused while the launch flow is being tested.");
  if (!(await allow(req, "submit", 30, 3600))) return fail(429, "Too many submissions. Try again later.");
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, "Invalid request");

  const l = await q1<LaunchRow & { message_b64: string }>("select * from entangled.launch_transactions where id = $1", [parsed.data.launchId]);
  if (!l) return fail(404, "Launch not found. Start again.");
  if (l.status === "confirmed") return json(await advanceLaunch(l.id));
  if (l.status !== "prepared") return fail(409, `This launch is already ${l.status}.`);

  let tx: VersionedTransaction;
  try {
    tx = VersionedTransaction.deserialize(Buffer.from(parsed.data.signedTransaction, "base64"));
  } catch {
    return fail(400, "The signed transaction could not be read.");
  }
  if (!(await sameLaunch(tx, l.message_b64))) {
    return fail(400, "The signed transaction does not match the prepared launch.");
  }
  if (!allSigned(tx)) return fail(400, "The transaction is missing a signature.");
  const signature = bs58.encode(tx.signatures[0]);

  // Record the signature before broadcasting so a crash can never lose track of a live transaction.
  let upd: unknown;
  try {
    upd = await q1(
      "update entangled.launch_transactions set status = 'submitted', signature = $2, updated_at = now() where id = $1 and status = 'prepared' returning id",
      [l.id, signature],
    );
  } catch (e) {
    if ((e as { code?: string }).code === "23505") return fail(409, "This transaction was already submitted.");
    throw e;
  }
  if (!upd) return fail(409, "This launch was already submitted.");

  try {
    await connection().sendRawTransaction(tx.serialize(), { skipPreflight: false, maxRetries: 5 });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    // Only a preflight rejection (simulation logs present) proves the transaction can't land.
    // Timeouts, rate limits or "already processed" leave it 'submitted'; confirmation polling and
    // block-height expiry decide its fate.
    const logs = e instanceof SendTransactionError ? (e as SendTransactionError & { logs?: string[] }).logs : undefined;
    // Preflight failures that prove the transaction can never land, even when no logs come back.
    const definite = /BlockhashNotFound|InsufficientFundsForFee|insufficient funds/i.test(msg);
    if ((logs && logs.length) || definite) {
      await q1("update entangled.launch_transactions set status = 'failed', error = $2, updated_at = now() where id = $1", [
        l.id,
        msg.slice(0, 500),
      ]);
      return fail(400, /insufficient/i.test(msg + (logs ?? []).join(" ")) ? "Not enough SOL in this wallet to cover the launch." : `The network rejected the transaction: ${msg.slice(0, 200)}`);
    }
    console.error("send (left submitted)", msg);
  }
  return json({ id: l.id, status: "submitted", signature, mint: l.mint });
}
