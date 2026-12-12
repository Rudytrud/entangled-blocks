// Entangled Blocks monitor — runs persistently on the VPS (pm2).
//
//  • Listens to mempool.space's WebSocket for new Bitcoin blocks (real time).
//  • Polls the REST API every 30 s as a safety net (WebSocket drops, restarts, reorgs).
//  • Opens a generation per block, seals the previous one, fetches quantum randomness,
//    derives the fingerprint, and records everything idempotently.
//  • Every few minutes: stamps sealed generations with OpenTimestamps and upgrades pending proofs.
//
// Run:  npx tsx worker/index.mts     (needs DATABASE_URL in the environment or .env.worker)

process.env.EB_WORKER = "1";
import { readFileSync, existsSync } from "node:fs";

// Minimal .env loader so pm2 setups don't need an extra dependency.
for (const f of [".env.worker", ".env.local", ".env"]) {
  if (!existsSync(f)) continue;
  for (const line of readFileSync(f, "utf8").split("\n")) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

const { parseBlock } = await import("../src/lib/bitcoin");
const { applyBlocks, syncFromProvider, fillQuantum, heartbeat } = await import("../src/lib/generations");
const { stampSealed, upgradePending } = await import("../src/lib/timestamps");
const { q } = await import("../src/lib/db");
// Note: never import @pump-fun/pump-sdk directly in this .mts file (its ESM build fails to load);
// go through the CommonJS src/lib modules, which tsx loads with require().
const { advanceLaunch } = await import("../src/lib/launches");
const { config } = await import("../src/lib/config");

const WS_URL = (process.env.MEMPOOL_WS_URL ?? "wss://mempool.space/api/v1/ws").trim();
const log = (...a: unknown[]) => console.log(new Date().toISOString(), ...a);

let lastTip: number | null = null;
let busy = false;

async function cycle(reason: string) {
  if (busy) return;
  busy = true;
  try {
    // Each stage is independent: a Bitcoin API outage must not stop quantum retries, and vice versa.
    let synced = false;
    try {
      const r = await syncFromProvider({ bootstrap: Number(process.env.BOOTSTRAP_BLOCKS ?? "1") });
      lastTip = r.tip ?? lastTip;
      if (r.opened.length) log(`[${reason}] opened generation(s) ${r.opened.join(", ")}`);
      if (r.reorged.length) log(`[${reason}] REORG at height(s) ${r.reorged.join(", ")} — generations updated`);
      synced = true;
    } catch (e) {
      log(`[${reason}] Bitcoin sync failed:`, e instanceof Error ? e.message : e);
    }
    try {
      const qf = await fillQuantum(3);
      if (qf.filled.length) log(`quantum identity ready for ${qf.filled.join(", ")}`);
      if (qf.failed.length) log(`quantum pending (provider unavailable) for ${qf.failed.join(", ")}`);
    } catch (e) {
      log("quantum step failed:", e instanceof Error ? e.message : e);
    }
    // Only a successful Bitcoin sync counts as a heartbeat, so the website takes over when we cannot sync.
    if (synced) await heartbeat("worker", lastTip, reason).catch((e) => log("heartbeat failed:", e instanceof Error ? e.message : e));
  } finally {
    busy = false;
  }
}

async function onWsBlock(raw: unknown) {
  try {
    const b = parseBlock(raw);
    log(`ws: block ${b.height} ${b.hash.slice(0, 16)}…`);
    await applyBlocks([b]);
  } catch (e) {
    log("ws block rejected:", e instanceof Error ? e.message : e);
  }
  // Follow with a REST sync to validate against the provider and catch any reorg.
  await cycle("ws-block");
}

function connect(attempt = 0) {
  let ws: WebSocket;
  try {
    ws = new WebSocket(WS_URL);
  } catch (e) {
    log("ws construct failed", e);
    setTimeout(() => connect(attempt + 1), Math.min(60_000, 2_000 * 2 ** attempt));
    return;
  }
  let ping: NodeJS.Timeout | undefined;
  ws.addEventListener("open", () => {
    log("ws connected");
    attempt = 0;
    ws.send(JSON.stringify({ action: "want", data: ["blocks"] }));
    ping = setInterval(() => ws.readyState === ws.OPEN && ws.send(JSON.stringify({ action: "ping" })), 30_000);
  });
  ws.addEventListener("message", (ev) => {
    try {
      const msg = JSON.parse(String(ev.data));
      if (msg.block) void onWsBlock(msg.block);
    } catch {
      /* ignore non-JSON */
    }
  });
  let reconnecting = false;
  ws.addEventListener("close", () => {
    clearInterval(ping);
    if (reconnecting) return;
    reconnecting = true;
    const wait = Math.min(60_000, 2_000 * 2 ** attempt);
    log(`ws closed; reconnecting in ${wait / 1000}s`);
    setTimeout(() => connect(attempt + 1), wait);
  });
  // A failed connection fires "error" then "close"; reconnecting is handled on close.
  ws.addEventListener("error", (e) => log("ws error", (e as ErrorEvent).message ?? ""));
}

// Finish launches whose browser went away: confirm, verify, assign the generation, record.
let launchesBusy = false;
async function launches() {
  if (launchesBusy) return;
  launchesBusy = true;
  try {
    const rows = await q<{ id: string }>(
      `select id from entangled.launch_transactions
        where status = 'submitted' and updated_at < now() - interval '10 seconds'
        order by updated_at asc limit 10`,
    );
    for (const r of rows) {
      try {
        const s = await advanceLaunch(r.id);
        if (s && s.status !== "submitted") log(`launch ${r.id}: ${s.status}${s.generation != null ? ` → generation ${s.generation}` : ""}`);
      } catch (e) {
        log(`launch ${r.id} not verified yet:`, e instanceof Error ? e.message : e);
      }
    }
    // Prepared but never signed: tidy after a day.
    await q("update entangled.launch_transactions set status = 'expired', updated_at = now() where status = 'prepared' and created_at < now() - interval '1 day'");
  } catch (e) {
    log("launch job failed:", e instanceof Error ? e.message : e);
  } finally {
    launchesBusy = false;
  }
}

async function timestamps() {
  try {
    const s = await stampSealed(3);
    if (s.length) log(`OpenTimestamps: submitted commitments for ${s.join(", ")}`);
    const u = await upgradePending(10);
    if (u.length) log(`OpenTimestamps: Bitcoin-confirmed proofs for ${u.join(", ")}`);
  } catch (e) {
    log("timestamp job failed:", e instanceof Error ? e.message : e);
  }
}

log(`Entangled Blocks worker starting · mempool ${config.mempoolBase} · quantum ${config.quantumProviders.join(" → ")}`);
await cycle("startup");
connect();
setInterval(() => void cycle("poll"), 30_000);
setInterval(() => void timestamps(), 5 * 60_000);
setInterval(() => void launches(), 15_000);
setTimeout(() => void timestamps(), 20_000);

for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, () => {
    log(`${sig} received, exiting`);
    process.exit(0);
  });
}
