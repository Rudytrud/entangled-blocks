import { timingSafeEqual } from "node:crypto";
import { AddressLookupTableProgram, Keypair, LAMPORTS_PER_SOL, PublicKey, SystemProgram, TransactionMessage, VersionedTransaction, type TransactionInstruction } from "@solana/web3.js";
import { fail, json } from "@/lib/api";
import { config } from "@/lib/config";
import { staticLaunchAccounts } from "@/lib/alt";
import { connection, prepareLaunchTx, verifyLaunchTx } from "@/lib/pump";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// DEVNET LAUNCH TEST. Runs the same build → sign → send → verify path the website uses, with a
// throwaway devnet test wallet (SMOKE_KEYPAIR). Refuses to run on any network but devnet.
// Steps (POST body {"step": ...}): wallet | metadata | create | alt | createbuy | full

function authorised(req: Request): boolean {
  const secret = process.env.CRON_SECRET ?? "";
  const given = req.headers.get("x-cron-secret") ?? "";
  if (secret.length < 32 || given.length !== secret.length) return false;
  return timingSafeEqual(Buffer.from(given), Buffer.from(secret));
}

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

export async function POST(req: Request) {
  if (!authorised(req)) return fail(401, "Unauthorised");
  const body = (await req.json().catch(() => ({}))) as { step?: string; buySol?: number; to?: string; sol?: number; name?: string; symbol?: string; description?: string; website?: string; twitter?: string; telegram?: string; imageB64?: string; imageType?: string; imagePath?: string };
  const step = body.step ?? "wallet";
  const mainnet = config.solanaNetwork === "mainnet";
  // On mainnet only two read/setup steps run, with the separate ops wallet (OPS_KEYPAIR):
  // "wallet" (address + balance) and "alt" (create the lookup table). Nothing launches or sends.
  if (mainnet && !["wallet", "alt", "simulate", "draft"].includes(step)) return fail(403, "Only the wallet, lookup-table and simulate steps run on mainnet");
  if (step === "draft") {
    // Prepare a coin for the owner to launch: upload its details and image through the site's own
    // metadata route and return a /launch?draft= link. No keys, no transaction, nothing launched.
    if (!body.name || !body.symbol || (!body.imageB64 && !body.imagePath)) return fail(400, "name, symbol and an image are required");
    // imagePath: a file this site serves (e.g. /drafts/coin.png); same origin only.
    let imageBytes: Buffer;
    if (body.imagePath) {
      if (!/^\/drafts\/[a-z0-9-]+\.(png|webp|jpg)$/.test(body.imagePath)) return fail(400, "imagePath must be /drafts/<name>.png");
      const ir = await fetch(new URL(body.imagePath, config.siteUrl));
      if (!ir.ok) return fail(400, `image not found at ${body.imagePath}`);
      imageBytes = Buffer.from(await ir.arrayBuffer());
    } else imageBytes = Buffer.from(body.imageB64!, "base64");
    const fd = new FormData();
    fd.append("name", body.name);
    fd.append("symbol", body.symbol);
    fd.append("description", body.description ?? "");
    fd.append("website", body.website ?? "");
    fd.append("twitter", body.twitter ?? "");
    fd.append("telegram", body.telegram ?? "");
    fd.append("image", new Blob([new Uint8Array(imageBytes)], { type: body.imageType ?? "image/png" }), "coin.png");
    const r = await fetch(new URL("/api/launch/metadata", config.siteUrl), { method: "POST", body: fd, signal: AbortSignal.timeout(25_000) });
    const j = (await r.json()) as { metadataId?: string; metadataUri?: string; storage?: string; error?: string; fields?: unknown };
    if (!r.ok || !j.metadataId) return json({ step, ok: false, status: r.status, body: j });
    const buy = body.buySol != null ? `&buy=${encodeURIComponent(String(body.buySol))}` : "";
    return json({ step, ok: true, metadataId: j.metadataId, metadataUri: j.metadataUri, storage: j.storage, link: `${config.siteUrl}/launch?draft=${j.metadataId}${buy}` });
  }
  const raw = mainnet ? process.env.OPS_KEYPAIR : process.env.SMOKE_KEYPAIR;
  if (!raw) return fail(500, mainnet ? "OPS_KEYPAIR not set" : "SMOKE_KEYPAIR not set");
  const payer = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(raw)));
  const conn = connection();

  try {
    if (step === "wallet") {
      let balance = await conn.getBalance(payer.publicKey, "confirmed");
      let airdrop: string | null = null;
      if (!mainnet && balance < 0.2 * LAMPORTS_PER_SOL) {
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

    if (step === "create" || step === "createbuy" || step === "full") {
      let uri = "https://entangled-blocks.vercel.app/brand/qblocks-mark.png";
      let upload: Record<string, unknown> | null = null;
      if (step === "full") {
        // Upload through the site's own launch metadata route, exactly as the Launch form does,
        // then confirm the metadata JSON and the image both load before using the URI on-chain.
        const img = await fetch(new URL("/demo/pebl.png", config.siteUrl)).then((r) => r.arrayBuffer());
        const fd = new FormData();
        fd.append("name", "QBLOCKS Smoke");
        fd.append("symbol", "QBSMK");
        fd.append("description", "Devnet launch test for QBLOCKS. Not a real coin.");
        fd.append("image", new Blob([img], { type: "image/png" }), "smoke.png");
        const up = await fetch(new URL("/api/launch/metadata", config.siteUrl), { method: "POST", body: fd, signal: AbortSignal.timeout(20_000) });
        const upBody = (await up.json()) as { metadataUri?: string; imageUrl?: string; storage?: string; error?: string };
        if (!up.ok || !upBody.metadataUri) return json({ step, ok: false, stage: "upload", status: up.status, body: upBody });
        const metaRes = await fetch(upBody.metadataUri);
        const meta = metaRes.ok ? ((await metaRes.json()) as Record<string, unknown>) : null;
        const imgRes = upBody.imageUrl ? await fetch(upBody.imageUrl) : null;
        upload = {
          storage: upBody.storage,
          metadataUri: upBody.metadataUri,
          metadataStatus: metaRes.status,
          metadata: meta,
          imageStatus: imgRes?.status ?? null,
          imageType: imgRes?.headers.get("content-type") ?? null,
        };
        if (!meta || !imgRes?.ok) return json({ step, ok: false, stage: "fetch-back", upload });
        uri = upBody.metadataUri;
      }
      const mint = Keypair.generate();
      const t0 = Date.now();
      const prepared = await prepareLaunchTx({
        creator: payer.publicKey,
        mint: mint.publicKey,
        name: "QBLOCKS Smoke",
        symbol: "QBSMK",
        uri,
        initialBuySol: step !== "create" ? (body.buySol ?? 0.01) : 0,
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
        upload,
      });
    }

    if (step === "simulate") {
      // Build a real launch (create + small buy) and simulate it. Nothing is signed or sent.
      const mint = Keypair.generate();
      const prepared = await prepareLaunchTx({
        creator: payer.publicKey,
        mint: mint.publicKey,
        name: "QBLOCKS Dry Run",
        symbol: "QBDRY",
        uri: `${config.siteUrl}/api/m/00000000-0000-0000-0000-000000000000`,
        initialBuySol: body.buySol ?? 0.001,
      });
      return json({ step, ok: !prepared.estimate.simulationError, network: config.solanaNetwork, version: prepared.version, bytes: Buffer.from(prepared.transactionBase64, "base64").length, estimate: prepared.estimate });
    }

    if (step === "send") {
      // Hand devnet test SOL to a tester's wallet. Devnet only (checked above), capped at 2 SOL.
      const to = new PublicKey(String(body.to ?? ""));
      const sol = Math.min(Number(body.sol ?? 1), 2);
      const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash("confirmed");
      const tx = new VersionedTransaction(
        new TransactionMessage({
          payerKey: payer.publicKey,
          recentBlockhash: blockhash,
          instructions: [SystemProgram.transfer({ fromPubkey: payer.publicKey, toPubkey: to, lamports: Math.round(sol * LAMPORTS_PER_SOL) })],
        }).compileToV0Message(),
      );
      tx.sign([payer]);
      const sig = await conn.sendTransaction(tx);
      await conn.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, "confirmed");
      const toBalance = await conn.getBalance(to, "confirmed");
      return json({ step, ok: true, to: to.toBase58(), sol, signature: sig, recipientBalanceSol: toBalance / LAMPORTS_PER_SOL });
    }

    if (step === "site") {
      // The website's own launch path, route by route, in the order LaunchForm calls it:
      // metadata → prepare → (wallet signs, then mint key) → submit → poll /api/launch/[id].
      const site = (p: string) => new URL(p, config.siteUrl);
      const trace: Record<string, unknown> = {};
      const img = await fetch(site("/demo/orphan.png")).then((r) => r.arrayBuffer());
      const fd = new FormData();
      fd.append("name", "QBLOCKS Site Test");
      fd.append("symbol", "QBTEST");
      fd.append("description", "End-to-end devnet test of the QBLOCKS launch form. Not a real coin.");
      fd.append("website", "https://entangled-blocks.vercel.app");
      fd.append("twitter", "https://x.com/quantumbitblock");
      fd.append("image", new Blob([img], { type: "image/png" }), "test.png");
      const m = await fetch(site("/api/launch/metadata"), { method: "POST", body: fd });
      const mb = (await m.json()) as { metadataId?: string; metadataUri?: string };
      trace.metadata = { status: m.status, ...mb };
      if (!m.ok || !mb.metadataId) return json({ step, ok: false, stage: "metadata", trace });

      const mint = Keypair.generate();
      const p = await fetch(site("/api/launch/prepare"), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ creator: payer.publicKey.toBase58(), mint: mint.publicKey.toBase58(), metadataId: mb.metadataId, initialBuySol: body.buySol ?? 0.02 }),
      });
      const pb = (await p.json()) as { launchId?: string; transaction?: string; version?: string; estimate?: unknown; generation?: unknown; error?: string };
      trace.prepare = { status: p.status, launchId: pb.launchId, version: pb.version, estimate: pb.estimate, generation: pb.generation, error: pb.error };
      if (!p.ok || !pb.transaction || !pb.launchId) return json({ step, ok: false, stage: "prepare", trace });

      const tx = VersionedTransaction.deserialize(Buffer.from(pb.transaction, "base64"));
      tx.sign([payer]);
      tx.sign([mint]);
      const s = await fetch(site("/api/launch/submit"), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ launchId: pb.launchId, signedTransaction: Buffer.from(tx.serialize()).toString("base64") }),
      });
      const sb = (await s.json()) as Record<string, unknown>;
      trace.submit = { status: s.status, ...sb };
      if (!s.ok) return json({ step, ok: false, stage: "submit", trace });

      let state: Record<string, unknown> = {};
      for (let i = 0; i < 15; i++) {
        await new Promise((r) => setTimeout(r, 2000));
        const g = await fetch(site(`/api/launch/${pb.launchId}`));
        state = { http: g.status, ...((await g.json()) as Record<string, unknown>) };
        if (g.status !== 200 || ["confirmed", "failed", "expired"].includes(String(state.status))) break;
      }
      trace.poll = state;
      const page = await fetch(site(`/coin/${mint.publicKey.toBase58()}`));
      trace.coinPage = page.status;
      const list = (await fetch(site(`/api/coins?q=${mint.publicKey.toBase58()}&scope=all`)).then((r) => r.json())) as unknown;
      trace.inDiscover = JSON.stringify(list).includes(mint.publicKey.toBase58());
      return json({ step, ok: true, mint: mint.publicKey.toBase58(), signature: sb.signature, trace });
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
      const ALT_PROGRAM = AddressLookupTableProgram.programId;
      // Reuse a table this wallet already owns (authority sits at byte 22 of the table account).
      const owned = await conn.getProgramAccounts(ALT_PROGRAM, { filters: [{ memcmp: { offset: 22, bytes: payer.publicKey.toBase58() } }] });
      let table = owned[0]?.pubkey ?? null;
      let created = false;
      if (!table) {
        const slot = (await conn.getSlot("confirmed")) - 20;
        const [createIx, t] = AddressLookupTableProgram.createLookupTable({ authority: payer.publicKey, payer: payer.publicKey, recentSlot: slot });
        await send([createIx]);
        table = t;
        created = true;
      }
      // Wait until the RPC serving us can see the table before extending it.
      for (let i = 0; i < 15; i++) {
        const info = await conn.getAccountInfo(table, "confirmed");
        if (info?.owner.equals(ALT_PROGRAM)) break;
        await new Promise((r) => setTimeout(r, 1500));
      }
      const current = (await conn.getAddressLookupTable(table, { commitment: "confirmed" })).value?.state.addresses ?? [];
      const missing = accounts.filter((a) => !current.some((c) => c.equals(a)));
      for (let i = 0; i < missing.length; i += 20) {
        const batch = missing.slice(i, i + 20);
        let lastErr: unknown = null;
        for (let attempt = 0; attempt < 4; attempt++) {
          try {
            await send([AddressLookupTableProgram.extendLookupTable({ lookupTable: table, authority: payer.publicKey, payer: payer.publicKey, addresses: batch })]);
            lastErr = null;
            break;
          } catch (e) {
            lastErr = e;
            await new Promise((r) => setTimeout(r, 2500));
          }
        }
        if (lastErr) throw lastErr;
      }
      const final = (await conn.getAddressLookupTable(table, { commitment: "confirmed" })).value?.state.addresses.length ?? 0;
      return json({ step, lookupTable: table.toBase58(), created, accounts: accounts.length, inTable: final });

    }

    return fail(400, "Unknown step");
  } catch (e) {
    console.error("smoke", step, e);
    return json({ step, ok: false, error: msg(e) }, { status: 500 });
  }
}
