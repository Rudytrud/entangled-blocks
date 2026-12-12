"use client";

import { useState } from "react";
import { computeFingerprint, reproduceCommand } from "@/lib/fingerprint";
import { shortHash, utc } from "@/lib/format";
import type { GenerationRow } from "@/lib/queries";

const devnet = process.env.NEXT_PUBLIC_SOLANA_NETWORK !== "mainnet";
const sol = (kind: "tx" | "account" | "token", id: string) => `https://solscan.io/${kind}/${id}${devnet ? "?cluster=devnet" : ""}`;

export const PROVIDER_LABEL: Record<string, { name: string; url: string; note: string }> = {
  "curby-q": {
    name: "CURBy-Q · CU Boulder & NIST",
    url: "https://random.colorado.edu",
    note: "Publicly traceable: the round is published on CURBy's signed hash chains.",
  },
  "anu-aqn": {
    name: "ANU Quantum Numbers",
    url: "https://quantumnumbers.anu.edu.au",
    note: "Recorded as received. That ANU's device produced it is ANU's claim.",
  },
  "anu-legacy": {
    name: "ANU QRNG",
    url: "https://qrng.anu.edu.au",
    note: "Recorded as received. That ANU's device produced it is ANU's claim.",
  },
};

export function Recompute({ blockHash, quantum, fingerprint }: { blockHash: string; quantum: string; fingerprint: string }) {
  const [state, setState] = useState<"idle" | "match" | "mismatch">("idle");
  const [show, setShow] = useState(false);
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem 1rem", alignItems: "center" }}>
      <button
        className="btn btn-ghost btn-sm"
        onClick={async () => setState((await computeFingerprint(blockHash, quantum)) === fingerprint ? "match" : "mismatch")}
      >
        Recompute in your browser
      </button>
      <button className="btn btn-ghost btn-sm" onClick={() => setShow((s) => !s)} aria-expanded={show}>
        {show ? "Hide command" : "Show shell command"}
      </button>
      <span role="status" style={{ fontSize: "var(--fs-small)" }}>
        {state === "match" && <span style={{ color: "var(--ok)" }}>Matches. Recomputed from the public inputs.</span>}
        {state === "mismatch" && <span style={{ color: "var(--err)" }}>Does not match the stored fingerprint.</span>}
      </span>
      {show && (
        <pre className="mono" style={{ width: "100%", margin: 0, whiteSpace: "pre-wrap", overflowWrap: "anywhere", color: "var(--muted)", background: "#0d0d0d", border: "1px solid var(--line)", borderRadius: 4, padding: "0.75rem" }}>
          {reproduceCommand(blockHash, quantum)}
        </pre>
      )}
    </div>
  );
}

export function Ledger({
  g,
  coin,
  title,
}: {
  g: GenerationRow;
  coin?: { mint: string; signature: string } | null;
  title?: string;
}) {
  const p = g.provider ? PROVIDER_LABEL[g.provider] : null;
  return (
    <div className="ledger">
      <div className="ledger-head">
        <span>{title ?? `Generation ${g.height.toLocaleString("en-US")}`}</span>
        <span className="pill">
          <span className={`dot${g.sealed_at ? "" : " dot-live"}`} aria-hidden="true" />
          {g.sealed_at ? "Sealed" : "Open"}
        </span>
      </div>
      <dl style={{ margin: 0 }}>
        <div className="ledger-row">
          <dt>Bitcoin block hash</dt>
          <dd>
            <span>{g.block_hash}</span>
            <a className="link" href={`https://mempool.space/block/${g.block_hash}`} target="_blank" rel="noopener noreferrer">
              mempool.space
            </a>
          </dd>
        </div>
        <div className="ledger-row">
          <dt>Block time</dt>
          <dd>{utc(g.block_time)} · height {g.height.toLocaleString("en-US")}</dd>
        </div>
        <div className="ledger-row">
          <dt>Quantum randomness</dt>
          <dd>
            {g.quantum_status === "ready" && g.value_hex && p ? (
              <>
                <span>{g.value_hex}</span>
                <span style={{ fontFamily: "var(--font-sans)", color: "var(--muted)" }}>
                  <a className="link" href={p.url} target="_blank" rel="noopener noreferrer">{p.name}</a>
                  {g.provider_ref ? ` · ${g.provider_ref}` : ""}. {p.note}
                </span>
              </>
            ) : (
              <span style={{ fontFamily: "var(--font-sans)", color: "var(--warn)" }}>
                Pending. The provider was unavailable; the monitor retries and never substitutes ordinary randomness.
              </span>
            )}
          </dd>
        </div>
        <div className="ledger-row">
          <dt>Generation fingerprint</dt>
          <dd style={{ color: g.fingerprint ? "var(--accent)" : undefined }}>
            {g.fingerprint ?? <span style={{ fontFamily: "var(--font-sans)", color: "var(--muted)" }}>Waiting for quantum randomness</span>}
            {g.reorg_count > 0 && (
              <span style={{ fontFamily: "var(--font-sans)", color: "var(--warn)" }}>
                Re-derived after a Bitcoin reorganisation ({g.reorg_count}).
              </span>
            )}
          </dd>
        </div>
        <div className="ledger-row">
          <dt>Solana mint</dt>
          <dd>
            {coin ? (
              <>
                <span>{coin.mint}</span>
                <a className="link" href={sol("token", coin.mint)} target="_blank" rel="noopener noreferrer">Solscan</a>
              </>
            ) : (
              <span style={{ fontFamily: "var(--font-sans)", color: "var(--muted)" }}>No coins in this generation yet</span>
            )}
          </dd>
        </div>
        <div className="ledger-row">
          <dt>Launch transaction</dt>
          <dd>
            {coin ? (
              <>
                <span>{shortHash(coin.signature, 16, 16)}</span>
                <a className="link" href={sol("tx", coin.signature)} target="_blank" rel="noopener noreferrer">Solscan</a>
              </>
            ) : (
              <span style={{ fontFamily: "var(--font-sans)", color: "var(--muted)" }}>—</span>
            )}
          </dd>
        </div>
        <div className="ledger-row">
          <dt>Bitcoin timestamp</dt>
          <dd style={{ fontFamily: "var(--font-sans)" }}>
            {g.ts_status === "confirmed" ? (
              <>
                <span style={{ color: "var(--ok)" }}>Confirmed in Bitcoin block {g.ts_bitcoin_height?.toLocaleString("en-US")}</span>
                <a className="link" href={`/api/generation/${g.height}/proof?format=ots`}>Download .ots</a>
                <a className="link" href={`/api/generation/${g.height}/proof?format=json`}>Committed record</a>
              </>
            ) : g.ts_status === "pending" ? (
              <>
                <span className="muted">Pending. Submitted to OpenTimestamps; Bitcoin confirmation usually takes a few hours.</span>
                <a className="link" href={`/api/generation/${g.height}/proof?format=json`}>Committed record</a>
              </>
            ) : g.ts_status === "unavailable" ? (
              <span className="muted">Verification unavailable for this generation.</span>
            ) : (
              <span className="muted">{g.sealed_at ? "Queued. Stamped about 15 minutes after sealing." : "Stamped after this generation is sealed."}</span>
            )}
          </dd>
        </div>
      </dl>
      {g.fingerprint && g.value_hex && (
        <div className="ledger-foot">
          <Recompute blockHash={g.block_hash} quantum={g.value_hex} fingerprint={g.fingerprint} />
        </div>
      )}
    </div>
  );
}
