// Server-side Pump.fun integration through the official SDK (@pump-fun/pump-sdk).
// We build standard create_v2 (+ optional first buy) transactions. No custom programs, no custom
// curve: tokenomics, bonding curve and migration are Pump.fun's own.
// The server never sees a private key: the browser generates the mint keypair and signs with it,
// and the user's wallet signs as creator and fee payer.

import {
  ComputeBudgetProgram,
  Connection,
  PublicKey,
  Transaction,
  LAMPORTS_PER_SOL,
  TransactionMessage,
  VersionedTransaction,
  type VersionedTransactionResponse,
} from "@solana/web3.js";
import BN from "bn.js";
import {
  OnlinePumpSdk,
  PUMP_SDK,
  PUMP_PROGRAM_ID,
  getBuyTokenAmountFromSolAmount,
  pumpIdl,
} from "@pump-fun/pump-sdk";
import { NATIVE_MINT } from "@solana/spl-token";
import { config } from "./config";
import { lookupTable } from "./alt";

export function connection(): Connection {
  return new Connection(config.solanaRpcUrl, { commitment: "confirmed" });
}

const CREATE_V2 = (pumpIdl as { instructions: Array<{ name: string; discriminator: number[]; accounts: Array<{ name: string }> }> })
  .instructions.find((i) => i.name === "create_v2")!;
const CREATE_V2_DISC = Buffer.from(CREATE_V2.discriminator);
const MINT_INDEX = CREATE_V2.accounts.findIndex((a) => a.name === "mint");
const USER_INDEX = CREATE_V2.accounts.findIndex((a) => a.name === "user");

export type PreparedLaunch = {
  transactionBase64: string;
  messageBase64: string;
  version: "legacy" | "v0";
  lastValidBlockHeight: number;
  estimate: {
    walletBalanceLamports: number;
    totalLamports: number | null; // what leaves the wallet: rent + first buy + network fee
    networkFeeLamports: number | null;
    initialBuyLamports: number;
    simulationError: string | null;
  };
};

/**
 * Priority fee in micro-lamports per compute unit. Uses Helius' estimate when the RPC is Helius,
 * otherwise PRIORITY_FEE_MICROLAMPORTS (default 50,000 ≈ 0.000016 SOL for a plain create).
 */
async function priorityFee(conn: Connection): Promise<number> {
  const fallback = Math.max(0, Math.min(5_000_000, Number(process.env.PRIORITY_FEE_MICROLAMPORTS ?? "50000") || 0));
  if (!/helius/i.test(config.solanaRpcUrl)) return fallback;
  try {
    const res = (await (conn as unknown as { _rpcRequest: (m: string, a: unknown[]) => Promise<unknown> })._rpcRequest(
      "getPriorityFeeEstimate",
      [{ accountKeys: [PUMP_PROGRAM_ID.toBase58()], options: { priorityLevel: "High" } }],
    )) as { result?: { priorityFeeEstimate?: number } };
    const est = Math.round(res.result?.priorityFeeEstimate ?? NaN);
    return Number.isFinite(est) ? Math.min(5_000_000, Math.max(1_000, est)) : fallback;
  } catch {
    return fallback;
  }
}

export async function prepareLaunchTx(p: {
  creator: PublicKey;
  mint: PublicKey;
  name: string;
  symbol: string;
  uri: string;
  initialBuySol: number;
}): Promise<PreparedLaunch> {
  const conn = connection();
  const existing = await conn.getAccountInfo(p.mint);
  if (existing) throw new Error("That mint address is already in use. Generate a new one and try again.");

  const buyLamports = Math.round(p.initialBuySol * LAMPORTS_PER_SOL);
  const ixs = [
    ComputeBudgetProgram.setComputeUnitLimit({ units: buyLamports > 0 ? 320_000 : 220_000 }),
    ComputeBudgetProgram.setComputeUnitPrice({ microLamports: await priorityFee(conn) }),
  ];

  if (buyLamports > 0) {
    const online = new OnlinePumpSdk(conn);
    // Quoting with the wrong fee schedule would make the first buy fail on chain, so a missing
    // fee config is an error rather than a silent fallback.
    const [global, feeConfig] = await Promise.all([online.fetchGlobal(), online.fetchFeeConfig()]);
    const solAmount = new BN(buyLamports);
    const amount = getBuyTokenAmountFromSolAmount({
      global,
      feeConfig,
      mintSupply: null,
      bondingCurve: null,
      amount: solAmount,
      quoteMint: NATIVE_MINT,
    });
    ixs.push(
      ...(await PUMP_SDK.createV2AndBuyInstructions({
        global,
        mint: p.mint,
        name: p.name,
        symbol: p.symbol,
        uri: p.uri,
        creator: p.creator,
        user: p.creator,
        amount,
        solAmount,
        mayhemMode: false,
      })),
    );
  } else {
    ixs.push(
      await PUMP_SDK.createV2Instruction({
        mint: p.mint,
        name: p.name,
        symbol: p.symbol,
        uri: p.uri,
        creator: p.creator,
        user: p.creator,
        mayhemMode: false,
      }),
    );
  }

  const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash("confirmed");

  // Legacy transaction when it fits; v0 with the shared lookup table when it doesn't (a first buy
  // pushes create+buy past Solana's 1,232-byte limit).
  let version: "legacy" | "v0" = "legacy";
  let serialized: Uint8Array;
  let messageBytes: Uint8Array;
  const legacy = new Transaction({ feePayer: p.creator, blockhash, lastValidBlockHeight }).add(...ixs);
  const legacyMsg = legacy.serializeMessage();
  const legacySize = 1 + 64 * legacy.compileMessage().header.numRequiredSignatures + legacyMsg.length;
  if (legacySize <= 1232) {
    messageBytes = legacyMsg;
    serialized = legacy.serialize({ requireAllSignatures: false, verifySignatures: false });
  } else {
    if (!config.pumpLookupTable) {
      throw new Error("An initial purchase is not available on this deployment yet. Launch without one, then buy on Pump.fun.");
    }
    const table = await lookupTable(conn, config.pumpLookupTable);
    const msg = new TransactionMessage({ payerKey: p.creator, recentBlockhash: blockhash, instructions: ixs }).compileToV0Message([table]);
    const vtx = new VersionedTransaction(msg);
    serialized = vtx.serialize();
    if (serialized.length > 1232) throw new Error("This launch is too large for one Solana transaction. Shorten the name or metadata.");
    messageBytes = msg.serialize();
    version = "v0";
  }
  const raw = Buffer.from(serialized).toString("base64");

  const balance = await conn.getBalance(p.creator, "confirmed");
  let total: number | null = null;
  let fee: number | null = null;
  let simErr: string | null = null;
  try {
    const feeMsg = version === "legacy" ? legacy.compileMessage() : VersionedTransaction.deserialize(serialized).message;
    fee = (await conn.getFeeForMessage(feeMsg, "confirmed")).value ?? null;
  } catch {
    fee = null;
  }
  try {
    // Raw RPC call: web3.js's helper cannot request post-balances for an unsigned transaction.
    const res = (await (conn as unknown as { _rpcRequest: (m: string, a: unknown[]) => Promise<unknown> })._rpcRequest(
      "simulateTransaction",
      [raw, { encoding: "base64", sigVerify: false, commitment: "confirmed", accounts: { encoding: "base64", addresses: [p.creator.toBase58()] } }],
    )) as { result?: { value?: { err: unknown; logs?: string[]; accounts?: Array<{ lamports: number } | null> } }; error?: { message: string } };
    const v = res.result?.value;
    if (res.error) simErr = res.error.message;
    else if (v?.err) simErr = describeSimError(v.err, v.logs ?? [], balance);
    else if (v?.accounts?.[0]) {
      const post = v.accounts[0].lamports;
      // Simulation runs the transaction against current state, fee payer debit included.
      total = Math.max(balance - post, fee ?? 0);
    }
  } catch (e) {
    simErr = e instanceof Error ? e.message : String(e);
  }

  return {
    transactionBase64: raw,
    messageBase64: Buffer.from(messageBytes).toString("base64"),
    version,
    lastValidBlockHeight,
    estimate: {
      walletBalanceLamports: balance,
      totalLamports: total,
      networkFeeLamports: fee,
      initialBuyLamports: buyLamports,
      simulationError: simErr,
    },
  };
}

function describeSimError(err: unknown, logs: string[], balance: number): string {
  const s = JSON.stringify(err);
  const joined = logs.join("\n");
  // The fee payer has no account on this cluster: the connected wallet holds no SOL on this network.
  if (balance === 0 || /InvalidAccountForFee|AccountNotFound/.test(s)) {
    return `The connected wallet has no SOL on Solana ${config.solanaNetwork}. Check that your wallet is set to ${config.solanaNetwork} and that the account you connected is the one holding the SOL.`;
  }
  if (/insufficient lamports|InsufficientFundsForRent|0x1\b|insufficient funds/i.test(joined + s)) {
    return "Not enough SOL in this wallet to cover the launch.";
  }
  const last = logs.filter((l) => /Error|failed/i.test(l)).slice(-1)[0];
  return last ? `Simulation failed: ${last.replace(/^Program log: /, "")}` : `Simulation failed: ${s}`;
}

function readString(buf: Buffer, off: number): [string, number] {
  const len = buf.readUInt32LE(off);
  if (len > 1000) throw new Error("bad string length");
  return [buf.subarray(off + 4, off + 4 + len).toString("utf8"), off + 4 + len];
}

export type VerifiedLaunch = {
  signature: string;
  mint: string;
  creator: string;
  name: string;
  symbol: string;
  uri: string;
  slot: number;
  blockTime: Date;
};

/**
 * Confirms a launch on chain: succeeded, signed by creator and mint, contains Pump.fun create_v2
 * for that mint with the expected creator and metadata URI, and the bonding curve now exists.
 */
export async function verifyLaunchTx(
  signature: string,
  expect: { mint: string; creator: string; uri: string },
  txResp?: VersionedTransactionResponse | null,
): Promise<VerifiedLaunch> {
  const conn = connection();
  const t =
    txResp ??
    (await conn.getTransaction(signature, { commitment: "confirmed", maxSupportedTransactionVersion: 0 }));
  if (!t) throw new Error("Transaction not found yet");
  if (t.meta?.err) throw new Error(`Transaction failed on chain: ${JSON.stringify(t.meta.err)}`);
  if (!t.blockTime) throw new Error("Transaction has no block time yet");

  const msg = t.transaction.message;
  const keys = msg.getAccountKeys({ accountKeysFromLookups: t.meta?.loadedAddresses });
  const signerCount = msg.header.numRequiredSignatures;
  const signers = new Set<string>();
  for (let i = 0; i < signerCount; i++) signers.add(keys.get(i)!.toBase58());
  if (!signers.has(expect.creator)) throw new Error("Creator did not sign this transaction");
  if (!signers.has(expect.mint)) throw new Error("Mint did not sign this transaction");

  let found: VerifiedLaunch | null = null;
  for (const ix of msg.compiledInstructions) {
    const program = keys.get(ix.programIdIndex);
    if (!program?.equals(PUMP_PROGRAM_ID)) continue;
    const data = Buffer.from(ix.data);
    if (!data.subarray(0, 8).equals(CREATE_V2_DISC)) continue;
    const mint = keys.get(ix.accountKeyIndexes[MINT_INDEX])?.toBase58();
    const user = keys.get(ix.accountKeyIndexes[USER_INDEX])?.toBase58();
    let off = 8;
    const [name, o1] = readString(data, off);
    const [symbol, o2] = readString(data, o1);
    const [uri, o3] = readString(data, o2);
    off = o3;
    const creator = new PublicKey(data.subarray(off, off + 32)).toBase58();
    if (mint !== expect.mint) continue;
    if (creator !== expect.creator || user !== expect.creator) throw new Error("Creator in instruction does not match");
    if (uri !== expect.uri) throw new Error("Metadata URI in instruction does not match the prepared launch");
    found = { signature, mint, creator, name, symbol, uri, slot: t.slot, blockTime: new Date(t.blockTime * 1000) };
  }
  if (!found) throw new Error("No Pump.fun create_v2 instruction for this mint in the transaction");

  const online = new OnlinePumpSdk(conn);
  const curve = await online.fetchBondingCurve(found.mint);
  if (!curve) throw new Error("Bonding curve account not found");
  if (curve.creator.toBase58() !== found.creator) throw new Error("Bonding curve creator mismatch");
  return found;
}

const curveCache = new Map<string, { at: number; v: { progress: number; complete: boolean } | null }>();

/** Bonding-curve progress from chain state, cached 15 s per mint. null when unavailable. */
export async function curveProgress(mint: string): Promise<{ progress: number; complete: boolean } | null> {
  if (config.demoMode) return null;
  const hit = curveCache.get(mint);
  if (hit && Date.now() - hit.at < 15_000) return hit.v;
  const v = await readCurve(mint);
  curveCache.set(mint, { at: Date.now(), v });
  if (curveCache.size > 500) curveCache.delete(curveCache.keys().next().value as string);
  return v;
}

async function readCurve(mint: string): Promise<{ progress: number; complete: boolean } | null> {
  try {
    const online = new OnlinePumpSdk(connection());
    const [global, curve] = await Promise.all([online.fetchGlobal(), online.fetchBondingCurve(mint)]);
    if (curve.complete) return { progress: 1, complete: true };
    const initial = Number(global.initialRealTokenReserves.toString());
    const left = Number(curve.realTokenReserves.toString());
    if (!initial) return null;
    return { progress: Math.min(1, Math.max(0, 1 - left / initial)), complete: false };
  } catch {
    return null;
  }
}

export function explorerTx(sig: string) {
  return `https://solscan.io/tx/${sig}${config.solanaNetwork === "devnet" ? "?cluster=devnet" : ""}`;
}
export function explorerAccount(addr: string) {
  return `https://solscan.io/account/${addr}${config.solanaNetwork === "devnet" ? "?cluster=devnet" : ""}`;
}
