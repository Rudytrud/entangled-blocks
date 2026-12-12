// Real end-to-end launch test on Solana devnet, using the same code paths as the website.
//
//   SOLANA_NETWORK=devnet SOLANA_RPC_URL=https://api.devnet.solana.com \
//   KEYPAIR=~/.config/solana/devnet.json npx tsx scripts/devnet-smoke.ts
//
// The keypair file is read locally and never leaves the machine. Needs ~0.05 devnet SOL.
// Run twice: once as is, and once with SMOKE_BUY_SOL=0.01 after `npm run setup:alt` (tests the v0 path).

import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { Keypair, VersionedTransaction } from "@solana/web3.js";

const { prepareLaunchTx, verifyLaunchTx, connection } = await import("../src/lib/pump");
const { config } = await import("../src/lib/config");

if (config.solanaNetwork !== "devnet") {
  console.error("Refusing to run: SOLANA_NETWORK must be devnet.");
  process.exit(1);
}
const path = (process.env.KEYPAIR ?? "~/.config/solana/id.json").replace(/^~/, homedir());
const payer = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(path, "utf8"))));
const mint = Keypair.generate();
const uri = process.env.SMOKE_URI ?? "https://example.com/entangled-blocks-smoke.json";

console.log("payer", payer.publicKey.toBase58(), "mint", mint.publicKey.toBase58());
const prepared = await prepareLaunchTx({
  creator: payer.publicKey,
  mint: mint.publicKey,
  name: "Entangled Smoke",
  symbol: "EBSMK",
  uri,
  initialBuySol: Number(process.env.SMOKE_BUY_SOL ?? "0"),
});
console.log("estimate", prepared.estimate);
if (prepared.estimate.simulationError) {
  console.error("Simulation failed:", prepared.estimate.simulationError);
  process.exit(1);
}
console.log("transaction", prepared.version, Buffer.from(prepared.transactionBase64, "base64").length, "bytes");
const tx = VersionedTransaction.deserialize(Buffer.from(prepared.transactionBase64, "base64"));
tx.sign([payer]);
tx.sign([mint]);
const conn = connection();
const sig = await conn.sendRawTransaction(tx.serialize(), { skipPreflight: false });
console.log("sent", sig);
await conn.confirmTransaction({ signature: sig, blockhash: tx.message.recentBlockhash, lastValidBlockHeight: prepared.lastValidBlockHeight }, "confirmed");
const v = await verifyLaunchTx(sig, { mint: mint.publicKey.toBase58(), creator: payer.publicKey.toBase58(), uri });
console.log("VERIFIED", v);
