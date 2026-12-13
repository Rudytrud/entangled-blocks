// Server + worker configuration. Read lazily so missing values fail loudly at the point of use,
// not at import time (which would break the static parts of the site).

export type SolanaNetwork = "mainnet" | "devnet";

function env(name: string): string | undefined {
  const v = process.env[name];
  return v && v.trim() !== "" ? v.trim() : undefined;
}

export const config = {
  get databaseUrl() {
    const v = env("DATABASE_URL");
    if (!v) throw new Error("DATABASE_URL is not set");
    return v;
  },
  /**
   * Demo mode serves a fixed sample dataset (src/lib/demo.ts) instead of the database. Set
   * DEMO_MODE=1 on preview deployments only; it never reads or writes production data.
   */
  get demoMode() {
    return env("DEMO_MODE") === "1";
  },
  get hasDatabase() {
    return this.demoMode || Boolean(env("DATABASE_URL"));
  },
  get solanaNetwork(): SolanaNetwork {
    return env("SOLANA_NETWORK") === "mainnet" ? "mainnet" : "devnet";
  },
  get solanaRpcUrl() {
    return (
      env("SOLANA_RPC_URL") ??
      (this.solanaNetwork === "mainnet"
        ? "https://api.mainnet-beta.solana.com"
        : "https://api.devnet.solana.com")
    );
  },
  get launchesEnabled() {
    return !this.demoMode && env("LAUNCHES_ENABLED") === "true";
  },
  get siteUrl() {
    return (env("NEXT_PUBLIC_SITE_URL") ?? "http://localhost:3000").replace(/\/$/, "");
  },
  get mempoolBase() {
    return (env("MEMPOOL_API_BASE") ?? "https://mempool.space/api").replace(/\/$/, "");
  },
  /** Ordered list of quantum providers to try. */
  get quantumProviders(): Array<"curby-q" | "anu-aqn" | "anu-legacy" | "outshift-qrng"> {
    const raw = env("QUANTUM_PROVIDERS") ?? "outshift-qrng,anu-aqn,curby-q,anu-legacy";
    const allowed = new Set(["curby-q", "anu-aqn", "anu-legacy", "outshift-qrng"]);
    return raw
      .split(",")
      .map((s) => s.trim())
      .filter((s): s is "curby-q" | "anu-aqn" | "anu-legacy" | "outshift-qrng" => allowed.has(s));
  },
  get outshiftApiKey() {
    return env("OUTSHIFT_QRNG_API_KEY");
  },
  get anuApiKey() {
    return env("ANU_QRNG_API_KEY");
  },
  /** "pumpfun" uploads metadata to Pump.fun's IPFS endpoint and falls back to self-hosting. */
  get metadataStorage(): "pumpfun" | "self" {
    return env("METADATA_STORAGE") === "self" ? "self" : "pumpfun";
  },
  get maxInitialBuySol() {
    const v = Number(env("MAX_INITIAL_BUY_SOL") ?? "10");
    return Number.isFinite(v) && v >= 0 ? v : 10;
  },
  get ipHashSalt() {
    const v = env("IP_HASH_SALT");
    if (!v) console.warn("IP_HASH_SALT is not set; rate-limit buckets use a public default salt");
    return v ?? "entangled-blocks";
  },
  /** Address lookup table for create + first buy (v0 transactions). Created with `npm run setup:alt`. */
  get pinataJwt() {
    return env("PINATA_JWT");
  },
  get ipfsGateway() {
    return (env("IPFS_GATEWAY") ?? "https://ipfs.io/ipfs").replace(/\/$/, "");
  },
  get pumpLookupTable() {
    return env("PUMP_LOOKUP_TABLE");
  },
  get workerToken() {
    return env("WORKER_TOKEN");
  },
};

export const FINGERPRINT_VERSION = "eb-fp/1";
export const FINGERPRINT_DOMAIN = "entangled-blocks/generation-fingerprint/v1";
export const COMMITMENT_VERSION = "eb-commit/1";
