// One-time setup per network: creates the address lookup table that lets "create + first buy"
// fit in one transaction. Prints the address to put in PUMP_LOOKUP_TABLE (Vercel + worker).
//
//   SOLANA_NETWORK=devnet SOLANA_RPC_URL=... KEYPAIR=~/.config/solana/devnet.json npm run setup:alt
//
// Costs about 0.003 SOL of rent (recoverable). The keypair file stays on this machine.

import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { AddressLookupTableProgram, Keypair, TransactionMessage, VersionedTransaction, type TransactionInstruction } from "@solana/web3.js";

const { staticLaunchAccounts } = await import("../src/lib/alt");
const { connection } = await import("../src/lib/pump");
const { config } = await import("../src/lib/config");

const path = (process.env.KEYPAIR ?? "~/.config/solana/id.json").replace(/^~/, homedir());
const payer = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(path, "utf8"))));
const conn = connection();

async function send(ixs: TransactionInstruction[]) {
  const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash("confirmed");
  const tx = new VersionedTransaction(new TransactionMessage({ payerKey: payer.publicKey, recentBlockhash: blockhash, instructions: ixs }).compileToV0Message());
  tx.sign([payer]);
  const sig = await conn.sendTransaction(tx);
  await conn.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, "confirmed");
  return sig;
}

const accounts = await staticLaunchAccounts(conn);
console.log(`network ${config.solanaNetwork}: ${accounts.length} shared launch accounts`);
const slot = await conn.getSlot("finalized");
const [createIx, table] = AddressLookupTableProgram.createLookupTable({ authority: payer.publicKey, payer: payer.publicKey, recentSlot: slot });
await send([createIx]);
for (let i = 0; i < accounts.length; i += 20) {
  await send([
    AddressLookupTableProgram.extendLookupTable({ lookupTable: table, authority: payer.publicKey, payer: payer.publicKey, addresses: accounts.slice(i, i + 20) }),
  ]);
}
console.log("\nPUMP_LOOKUP_TABLE=" + table.toBase58());
console.log("Set it on Vercel and in .env.worker. New tables become usable after one slot.");
