// Address lookup table support for launches with an initial buy.
//
// create_v2 + buy references ~26 accounts and does not fit Solana's 1,232-byte limit as a legacy
// transaction. A v0 transaction can reference the accounts that are the same for every launch
// (Pump.fun programs, global config, fee accounts, system/token programs) through a lookup table,
// saving ~31 bytes per account. The table is created once per network with
// `npm run setup:alt` and its address goes in PUMP_LOOKUP_TABLE.

import { AddressLookupTableAccount, Connection, Keypair, PublicKey, type TransactionInstruction } from "@solana/web3.js";
import BN from "bn.js";
import { OnlinePumpSdk, PUMP_SDK, getBuyTokenAmountFromSolAmount } from "@pump-fun/pump-sdk";
import { NATIVE_MINT } from "@solana/spl-token";

/**
 * Accounts shared by every launch: build two create+buy instruction sets with different mints and
 * creators and keep only the keys that appear in both. Mint- and user-derived accounts drop out.
 */
export async function staticLaunchAccounts(conn: Connection): Promise<PublicKey[]> {
  const online = new OnlinePumpSdk(conn);
  const [global, feeConfig] = await Promise.all([online.fetchGlobal(), online.fetchFeeConfig()]);
  const sample = async (): Promise<TransactionInstruction[]> => {
    const mint = Keypair.generate().publicKey;
    const user = Keypair.generate().publicKey;
    const solAmount = new BN(10_000_000);
    const amount = getBuyTokenAmountFromSolAmount({ global, feeConfig, mintSupply: null, bondingCurve: null, amount: solAmount, quoteMint: NATIVE_MINT });
    return PUMP_SDK.createV2AndBuyInstructions({
      global, mint, name: "x", symbol: "x", uri: "https://x", creator: user, user, amount, solAmount, mayhemMode: false,
    });
  };
  const keys = (ixs: TransactionInstruction[]) =>
    new Set(ixs.flatMap((ix) => [ix.programId, ...ix.keys.map((k) => k.pubkey)]).map((k) => k.toBase58()));
  const [a, b] = [keys(await sample()), keys(await sample())];
  return [...a].filter((k) => b.has(k)).map((k) => new PublicKey(k));
}

const cache = new Map<string, { at: number; acc: AddressLookupTableAccount }>();

export async function lookupTable(conn: Connection, address: string): Promise<AddressLookupTableAccount> {
  const hit = cache.get(address);
  if (hit && Date.now() - hit.at < 10 * 60_000) return hit.acc;
  const res = await conn.getAddressLookupTable(new PublicKey(address));
  if (!res.value) throw new Error("PUMP_LOOKUP_TABLE does not exist on this network");
  cache.set(address, { at: Date.now(), acc: res.value });
  return res.value;
}
