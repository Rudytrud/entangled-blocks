"use client";

import { useState } from "react";
import { computeFingerprint, reproduceCommand } from "@/lib/fingerprint";
import { shortHash, utc } from "@/lib/format";
import { CopyButton } from "./CopyButton";
import type { GenerationRow } from "@/lib/queries";

const devnet = process.env.NEXT_PUBLIC_SOLANA_NETWORK !== "mainnet";
const sol = (kind: "tx" | "account" | "token", id: string) => `https://solscan.io/${kind}/${id}${devnet ? "?cluster=devnet" : ""}`;

export const PROVIDER_LABEL: Record<string, { name: string; url: string; note: string }> = {
  demo: {
    name: "Sample value (demo mode)",
    url: "/docs#quantum",
    note: "Demo mode: this value was generated for illustration. It did not come from a quantum source.",
  },
  "curby-q": {
    name: "CURBy-Q · CU Boulder & NIST",
    url: "https://random.colorado.edu",
    note: "Quantum hardware (entangled-photon Bell test). Publicly traceable: the round is published on CURBy's signed hash chains.",
  },
  "outshift-qrng": {
    name: "Cisco Outshift QRNG",
    url: "https://outshift.cisco.com/quantum-random-number-generator",
    note: "Quantum hardware (vacuum noise), as stated by Cisco Research. Recorded exactly as received.",
  },
  "anu-aqn": {
    name: "ANU Quantum Numbers",
    url: "https://quantumnumbers.anu.edu.au",
    note: "Quantum hardware (vacuum fluctuations), as stated by ANU. Recorded exactly as received.",
  },
  "anu-legacy": {
    name: "ANU QRNG",
    url: "https://qrng.anu.edu.au",
    note: "Quantum hardware (vacuum fluctuations), as stated by ANU. Recorded exactly as received.",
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
        {state === "match" && <span style={{ color: "var(--up)" }}>Matches. Recomputed from the public inputs.</span>}
        {state === "mismatch" && <span style={{ color: "var(--down)" }}>Does not match the stored fingerprint.</span>}
      </span>
      {show && (
        <pre className="mono" style={{ width: "100%", margin: 0, whiteSpace: "pre-wrap", overflowWrap: "anywhere", color: "var(--ink-2)", background: "#0d0d0d", border: "1px solid var(--line)", borderRadius: 4, padding: "0.75rem" }}>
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
  const demo = g.provider === "demo";
  return (
    <div className="ledger">
      {demo && (
        <p className="ledger-demo">
          Sample record. The block hash, quantum value, fingerprint and addresses below are demo data and cannot be checked on any explorer.
        </p>
      )}
      <div className="ledger-head">
        <span>{title ?? `Generation ${g.height.toLocaleString("en-US")}`}</span>
        <span className={`pill ${g.sealed_at ? "" : "pill-active"}`}>
          <span className={`dot${g.sealed_at ? "" : " dot-live"}`} aria-hidden="true" />
          {g.sealed_at ? "Completed" : "Active"}
        </span>
      </div>
      <dl style={{ margin: 0 }}>
        <div className="ledger-row">
          <dt>Bitcoin block hash</dt>
          <dd>
            <span>{g.block_hash}</span>
            <span className="row-actions">
              <CopyButton value={g.block_hash} label="block hash" />
              {!demo && (
                <a className="link" href={`https://mempool.space/block/${g.block_hash}`} target="_blank" rel="noopener noreferrer">
                  View on mempool.space
                </a>
              )}
            </span>
          </dd>
        </div>
        <div className="ledger-row">
          <dt>Block time</dt>
          <dd>{utc(g.block_time)} · height {g.height.toLocaleString("en-US")}{g.opened_at ? ` · recorded ${utc(g.opened_at)}` : ""}</dd>
        </div>
        <div className="ledger-row">
          <dt>Quantum randomness</dt>
          <dd>
            {g.quantum_status === "ready" && g.value_hex && p ? (
              <>
                <span>{g.value_hex}</span>
                <span className="row-actions">
                  <CopyButton value={g.value_hex} label="quantum value" />
                  {demo ? <span className="pill pill-warn">{p.name}</span> : <a className="link" href={p.url} target="_blank" rel="noopener noreferrer">{p.name}</a>}
                </span>
                <span style={{ fontFamily: "var(--font-sans)", color: "var(--ink-2)", fontSize: "var(--fs-sm)" }}>
                  {g.provider_ref ? `Request ${g.provider_ref}. ` : ""}
                  {g.provider_time ? `Issued ${utc(g.provider_time)}. ` : ""}
                  {p.note}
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
          <dd>
            {g.fingerprint ? (
              <>
                <span style={{ color: "var(--orange-ink)" }}>{g.fingerprint}</span>
                <span className="row-actions"><CopyButton value={g.fingerprint} label="fingerprint" /></span>
              </>
            ) : (
              <span style={{ fontFamily: "var(--font-sans)", color: "var(--ink-2)" }}>Waiting for quantum randomness</span>
            )}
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
                <span className="row-actions">
                  <CopyButton value={coin.mint} label="mint address" />
                  {!demo && <a className="link" href={sol("token", coin.mint)} target="_blank" rel="noopener noreferrer">View on Solscan</a>}
                </span>
              </>
            ) : (
              <span style={{ fontFamily: "var(--font-sans)", color: "var(--ink-2)" }}>No coins in this generation yet</span>
            )}
          </dd>
        </div>
        <div className="ledger-row">
          <dt>Launch transaction</dt>
          <dd>
            {coin ? (
              <>
                <span>{shortHash(coin.signature, 16, 16)}</span>
                <span className="row-actions">
                  <CopyButton value={coin.signature} label="transaction signature" />
                  {!demo && <a className="link" href={sol("tx", coin.signature)} target="_blank" rel="noopener noreferrer">View on Solscan</a>}
                </span>
              </>
            ) : (
              <span style={{ fontFamily: "var(--font-sans)", color: "var(--ink-2)" }}>—</span>
            )}
          </dd>
        </div>
        <div className="ledger-row">
          <dt>Bitcoin timestamp</dt>
          <dd style={{ fontFamily: "var(--font-sans)" }}>
            {g.ts_status === "confirmed" ? (
              <>
                <span style={{ color: "var(--up)" }}>Confirmed in Bitcoin block {g.ts_bitcoin_height?.toLocaleString("en-US")}</span>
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
            ) : demo ? (
              <span className="muted">Not available for sample generations.</span>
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
