import { timingSafeEqual } from "node:crypto";
import { AddressLookupTableProgram, Keypair, LAMPORTS_PER_SOL, TransactionMessage, VersionedTransaction, type TransactionInstruction } from "@solana/web3.js";
import { fail, json } from "@/lib/api";
import { config } from "@/lib/config";
import { staticLaunchAccounts } from "@/lib/alt";
import { connection, prepareLaunchTx, verifyLaunchTx } from "@/lib/pump";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// DEVNET LAUNCH TEST. Runs the same build → sign → send → verify path the website uses, with a
// throwaway devnet test wallet (SMOKE_KEYPAIR). Refuses to run on any network but devnet.
// Steps (POST body {"step": ...}): wallet | metadata | create | alt | createbuy

function authorised(req: Request): boolean {
  const secret = process.env.CRON_SECRET ?? "";
  const given = req.headers.get("x-cron-secret") ?? "";
  if (secret.length < 32 || given.length !== secret.length) return false;
  return timingSafeEqual(Buffer.from(given), Buffer.from(secret));
}

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

export async function POST(req: Request) {
  if (!authorised(req)) return fail(401, "Unauthorised");
  if (config.solanaNetwork !== "devnet") return fail(403, "Smoke tests only run on devnet");
  const raw = process.env.SMOKE_KEYPAIR;
  if (!raw) return fail(500, "SMOKE_KEYPAIR not set");
  const payer = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(raw)));
  const conn = connection();
  const body = (await req.json().catch(() => ({}))) as { step?: string; buySol?: number };
  const step = body.step ?? "wallet";

  try {
    if (step === "wallet") {
      let balance = await conn.getBalance(payer.publicKey, "confirmed");
      let airdrop: string | null = null;
      if (balance < 0.2 * LAMPORTS_PER_SOL) {
        try {
          const sig = await conn.requestAirdrop(payer.publicKey, LAMPORTS_PER_SOL);
          const bh = await conn.getLatestBlockhash("confirmed");
          await conn.confirmTransaction({ signature: sig, ...bh }, "confirmed");
          airdrop = sig;
          balance = await conn.getBalance(payer.publicKey, "confirmed");
        } catch (e) {
          airdrop = `airdrop failed: ${msg(e)}`;
        }
      }
      return json({ step, wallet: payer.publicKey.toBase58(), balanceSol: balance / LAMPORTS_PER_SOL, airdrop, rpc: config.solanaRpcUrl.replace(/\?.*$/, "") });
    }

    if (step === "metadata") {
      const img = await fetch(new URL("/demo/pebl.png", config.siteUrl)).then((r) => r.arrayBuffer());
      const fd = new FormData();
      fd.append("file", new Blob([img], { type: "image/png" }), "image");
      fd.append("name", "QBLOCKS Smoke");
      fd.append("symbol", "QBSMK");
      fd.append("description", "Devnet launch test for QBLOCKS. Not a real coin.");
      fd.append("showName", "true");
      const res = await fetch("https://pump.fun/api/ipfs", { method: "POST", body: fd, signal: AbortSignal.timeout(20_000) });
      const text = await res.text();
      return json({ step, status: res.status, body: text.slice(0, 400) });
    }

    if (step === "create" || step === "createbuy") {
      const mint = Keypair.generate();
      const uri = "https://entangled-blocks.vercel.app/brand/qblocks-mark.png";
      const t0 = Date.now();
      const prepared = await prepareLaunchTx({
        creator: payer.publicKey,
        mint: mint.publicKey,
        name: "QBLOCKS Smoke",
        symbol: "QBSMK",
        uri,
        initialBuySol: step === "createbuy" ? (body.buySol ?? 0.01) : 0,
      });
      if (prepared.estimate.simulationError) return json({ step, ok: false, stage: "simulate", estimate: prepared.estimate });
      const tx = VersionedTransaction.deserialize(Buffer.from(prepared.transactionBase64, "base64"));
      tx.sign([payer]); // wallet signs first, as in the browser
      tx.sign([mint]);
      const sig = await conn.sendRawTransaction(tx.serialize(), { skipPreflight: false });
      await conn.confirmTransaction({ signature: sig, blockhash: tx.message.recentBlockhash, lastValidBlockHeight: prepared.lastValidBlockHeight }, "confirmed");
      const verified = await verifyLaunchTx(sig, { mint: mint.publicKey.toBase58(), creator: payer.publicKey.toBase58(), uri });
      return json({
        step,
        ok: true,
        version: prepared.version,
        bytes: Buffer.from(prepared.transactionBase64, "base64").length,
        estimate: prepared.estimate,
        signature: sig,
        mint: mint.publicKey.toBase58(),
        verified,
        ms: Date.now() - t0,
      });
    }

    if (step === "alt") {
      const send = async (ixs: TransactionInstruction[]) => {
        const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash("confirmed");
        const tx = new VersionedTransaction(new TransactionMessage({ payerKey: payer.publicKey, recentBlockhash: blockhash, instructions: ixs }).compileToV0Message());
        tx.sign([payer]);
        const sig = await conn.sendTransaction(tx);
        await conn.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, "confirmed");
        return sig;
      };
      const accounts = await staticLaunchAccounts(conn);
      const slot = (await conn.getSlot("confirmed")) - 20; // a little behind the tip so any load-balanced node has it in SlotHashes
      const [createIx, table] = AddressLookupTableProgram.createLookupTable({ authority: payer.publicKey, payer: payer.publicKey, recentSlot: slot });
      await send([createIx]);
      for (let i = 0; i < accounts.length; i += 20) {
        await send([AddressLookupTableProgram.extendLookupTable({ lookupTable: table, authority: payer.publicKey, payer: payer.publicKey, addresses: accounts.slice(i, i + 20) })]);
      }
      return json({ step, lookupTable: table.toBase58(), accounts: accounts.length });
    }

    return fail(400, "Unknown step");
  } catch (e) {
    console.error("smoke", step, e);
    return json({ step, ok: false, error: msg(e) }, { status: 500 });
  }
}
