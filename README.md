# QBLOCKS

**A new generation. Every Bitcoin block.** A Solana memecoin launchpad where every Bitcoin block opens a new generation of coins.

> Formerly *Entangled Blocks*. The rename is cosmetic: the database schema (`entangled`), the fingerprint domain tag
> (`entangled-blocks/generation-fingerprint/v1`) and the version strings (`eb-fp/1`, `eb-commit/1`) are unchanged on purpose, so every
> fingerprint and timestamp recorded before the rename still verifies. Each generation gets a fingerprint derived from the block hash and genuine quantum randomness. Coins are standard Pump.fun coins.

```
Bitcoin block mined ──► monitor (VPS) ──► generation opened, previous sealed
                                    ├──► quantum randomness (ANU / CURBy) ──► fingerprint
                                    └──► OpenTimestamps (after sealing)
Browser ──► /launch ──► Pump.fun create_v2 (signed in the user's wallet) ──► verified on chain ──► recorded in its generation
```

## Stack

| Part | Choice |
|---|---|
| Web | Next.js 16 (App Router), TypeScript, hand-written CSS (warm light design system in `globals.css`), Geist |
| 3D | three.js + React Three Fiber + Drei, GSAP ScrollTrigger. The layered coin is procedural (no model files): see `src/components/coin/coinParts.ts` |
| Data | Postgres (Supabase) in its own `entangled` schema, server-only access via `DATABASE_URL`, RLS on with no policies |
| Solana | `@pump-fun/pump-sdk` 4.3.1 (`create_v2`, `createV2AndBuyInstructions`), `@solana/web3.js`, Wallet Standard via wallet-adapter |
| Bitcoin | mempool.space REST + WebSocket |
| Quantum | ANU Quantum Numbers (API key), ANU QRNG legacy API, CURBy-Q (`@buff-beacon-project/curby-client`) |
| Market | DEX Screener `tokens/v1` API (price, market cap, changes, volume, liquidity), GeckoTerminal OHLCV for candles (TradingView Lightweight Charts), Pump.fun bonding curve read on chain |
| Timestamps | OpenTimestamps (`opentimestamps` npm) |
| Hosting | Vercel (site + API routes), VPS with pm2 (worker) |

## Layout

```
src/app/                 pages and API routes
  page.tsx               homepage (pinned coin deconstruction, live generation, timeline, discover, technology, CTA)
  explore/               coin discovery (filters, search, sorting)
  launch/                launch flow
  generation/[height]    generation detail      generations/  explorer with search
  coin/[mint]            token page + chart     docs/         documentation
  api/                   status, generations (?q=), coins (?sort=&scope=&q=), coin, coin/[mint]/candles, sigil, proof,
                         launch (metadata → prepare → submit → status), m (self-hosted metadata)
src/components/coin/     layered 3D coin (coinParts.ts), scene + scroll mapping (CoinCanvas.tsx), pinned hero (Hero.tsx)
public/hero/             posters and still renders of the same model (loading state, reduced motion, no-WebGL)
src/lib/                 bitcoin, quantum, fingerprint, generations, timestamps, pump, launches, market, queries, validation
worker/index.mts         the persistent monitor
scripts/                 migrate.mts, devnet-smoke.mts
db/migrations/           SQL schema
```

## Monitor (no server needed)

The monitor runs as a scheduled function, not on a VPS. Supabase's scheduler calls the site once a minute:

```
pg_cron (every minute) → pg_net POST https://<site>/api/cron/monitor  (header x-cron-secret)
                         → sync Bitcoin blocks, reorgs, gaps → fetch quantum values → fingerprints
                         → confirm pending launches → OpenTimestamps (every 5th minute)
```

The code is `src/lib/monitor.ts` (stages) and `src/app/api/cron/monitor/route.ts` (secret check). Set `CRON_SECRET` on Vercel
and store the same value in Supabase Vault as `qblocks_cron_secret`; the scheduler SQL reads it from the Vault. Page loads
still trigger a catch-up if the scheduler ever stops. `worker/index.mts` remains as an optional always-on alternative.

## Demo mode

`DEMO_MODE=1` (set on Vercel **Preview** only) swaps every data function in `src/lib/queries.ts` and `src/lib/market.ts` for the
fixed sample dataset in `src/lib/demo.ts`: 8 coins with their own artwork (`public/demo/`) across 6 sample generations,
illustrative prices and candles. It never touches the database. The interface marks it everywhere: a banner under the header,
"Sample" notes in every verification record, disabled Trade/explorer links, and "illustrative" on all market figures. Launch
endpoints refuse requests. The live Bitcoin block height in the generation panel still comes from mempool.space.

## Key rules

* **Generation assignment.** A coin joins the newest generation that had opened on QBLOCKS (`generations.opened_at`, the moment the monitor recorded the block) at the Solana block time of its confirmed creation transaction. Implemented in `src/lib/generations.ts → generationAt`.
* **Fingerprint.** `SHA-256(utf8("entangled-blocks/generation-fingerprint/v1") ‖ 0x00 ‖ block_hash ‖ quantum_value)`, version `eb-fp/1`. Recomputable in the browser and with a shell one-liner.
* **No fake quantum.** If every provider fails, the generation stays `pending` and the worker retries with backoff. A value already used by another generation is rejected.
* **Reorgs.** The worker re-checks the last ~12 heights. A replaced block keeps the generation (and its coins), updates the hash, re-derives the fingerprint and keeps history.
* **Idempotency.** All chain writes run under one Postgres advisory lock with `on conflict` guards; unique constraints on block hash, generation height, token mint and launch signature.
* **Launch safety.** Mint keypair generated in the browser; wallet signs. The server rebuilds nothing after signing: it checks that the signed transaction contains exactly the prepared instructions (only extra compute-budget instructions are tolerated), broadcasts, waits for confirmation, verifies `create_v2` for that mint, creator and metadata URI plus the bonding-curve account, and only then records the coin.

## Deploy

### 1. Database (Supabase)

Already applied to the Hatchery Supabase project (`entangled` schema, RLS on, no API access). For any other database, apply `db/migrations/001_init.sql` (idempotent) through the SQL editor, or:

```bash
DATABASE_URL="postgres://…:6543/postgres" npm run migrate
```

### 2. Website (Vercel)

Create a Vercel project from this repo (install command `npm install --legacy-peer-deps`, already set by `.npmrc`) and set the variables from `.env.example`: at minimum `DATABASE_URL` (Supabase transaction pooler URI, port 6543), `NEXT_PUBLIC_SITE_URL`, `SOLANA_NETWORK`, `SOLANA_RPC_URL`, `IP_HASH_SALT`. `NEXT_PUBLIC_SOLANA_NETWORK` is derived from `SOLANA_NETWORK` at build time. Keep `LAUNCHES_ENABLED=false` until step 4 passes.

Without the worker, the site still catches up on its own: any page view more than a minute after the last heartbeat syncs blocks from mempool.space and requests quantum randomness. The worker gives real-time detection, reorg tracking between page views, and timestamps.

### 3. Worker (VPS, pm2)

```bash
git clone <repo> entangled-blocks && cd entangled-blocks
npm ci --legacy-peer-deps
cp .env.example .env.worker   # fill DATABASE_URL, QUANTUM_PROVIDERS, ANU_QRNG_API_KEY
pm2 start ecosystem.config.cjs && pm2 save
pm2 logs entangled-worker
```

### 4. Devnet launch test, then enable launches

```bash
solana-keygen new -o ~/.config/solana/devnet.json      # if you don't have one
solana airdrop 1 --url devnet -k ~/.config/solana/devnet.json
SOLANA_NETWORK=devnet SOLANA_RPC_URL=https://api.devnet.solana.com KEYPAIR=~/.config/solana/devnet.json npm run smoke:devnet
```

It prints `VERIFIED` when a real `create_v2` transaction landed and passed the same verification the site uses.

Launches with an initial buy need a one-time address lookup table (create + buy is over Solana's 1,232-byte limit as a legacy transaction):

```bash
KEYPAIR=~/.config/solana/devnet.json npm run setup:alt          # prints PUMP_LOOKUP_TABLE=...
PUMP_LOOKUP_TABLE=... SMOKE_BUY_SOL=0.01 KEYPAIR=... npm run smoke:devnet
```

Put `PUMP_LOOKUP_TABLE` on Vercel. Without it, launches without an initial buy still work and the site says so when a buy is requested. Then set `LAUNCHES_ENABLED=true` on Vercel and redeploy. For mainnet: Helius `SOLANA_RPC_URL`, `SOLANA_NETWORK=mainnet`.

## Integration status

| Integration | Status |
|---|---|
| Pump.fun SDK | Built against `@pump-fun/pump-sdk` 4.3.1 type definitions and IDL (`create_v2` discriminator and account order read from the SDK's IDL). Not yet executed on chain from this workspace (no Solana network access here). **Run the devnet smoke test.** Note: the SDK's `devnet` npm tag is `1.31.0-devnet.2`; if the devnet program lags mainnet, the smoke test will say so, and mainnet is the authoritative target. |
| mempool.space | REST and WebSocket per official docs. Verified live on the deployed site. |
| ANU Quantum Numbers | Per published API (`x-api-key`, `type=hex16&size=32`). Needs a key. |
| ANU legacy API | Per published API; throttled (about one request a minute), which is enough for one block every ~10 minutes. |
| CURBy-Q | Official client `DIRNGClient.latest()`; accepted only when the round is complete and valid. |
| OpenTimestamps | Official JS library; confirmation is checked against the real block merkle root from mempool.space. |
| DEX Screener | Public `tokens/v1/solana/{mints}` endpoint, 60 s cache. Trending = 1h volume; gainers/losers = 1h price change. |
| GeckoTerminal | Public OHLCV endpoint for the coin's main pool (pair from DEX Screener), 60 s cache, ~30 req/min upstream. Empty state when no pool or history. |
| Pump.fun IPFS upload | `https://pump.fun/api/ipfs` is not an official, documented API. If it fails, metadata and image are hosted by this site at `/api/m/<id>` automatically. |

## Known limits / not done

* Real on-chain launch not executed yet (needs the devnet smoke test on a machine with Solana access). Transaction building, signing order, signature checks, v0/lookup-table compilation and the create_v2 parser were tested offline against the real SDK.
* Coin page charts need a pool indexed by GeckoTerminal; devnet coins and brand-new coins show an empty state. Holder counts are not shown (no free, reliable source).
* Table trend lines are derived from DEX Screener's 24h/6h/1h/5m changes, not tick history.
* Self-hosted metadata (fallback) depends on this site staying online; Pump.fun IPFS (default) does not.
* Rate limiting is per hashed IP in Postgres (fixed window); put Vercel's firewall in front for heavier abuse.
* No buybacks, rewards, staking, fee sharing or custody, by design.
