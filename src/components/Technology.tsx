"use client";

import Link from "next/link";
import { Ledger } from "./Ledger";
import { useLive } from "./live";
import { BtcBadge, QuantumIcon, SolanaIcon } from "./Logo";

const STEPS = [
  {
    icon: <BtcBadge size={22} className="" />,
    title: "A Bitcoin block is mined",
    body: "Our monitor follows mempool.space. Each new block opens a generation numbered by its height and seals the one before. Reorganised blocks are detected and their generations re-derived.",
  },
  {
    icon: <QuantumIcon size={20} />,
    title: "Quantum randomness is requested",
    body: "32 bytes are fetched from a public quantum random number service (Cisco Outshift's quantum vacuum-noise generator, CURBy-Q from CU Boulder and NIST, or ANU's quantum vacuum source). If none answers, the generation waits as pending. It never falls back to ordinary randomness.",
  },
  {
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="M12 3 20 7.5v9L12 21l-8-4.5v-9z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
        <path d="M4 7.5 12 12l8-4.5M12 12v9" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
      </svg>
    ),
    title: "The generation gets its fingerprint",
    body: "The block hash and the quantum bytes are hashed together with SHA-256. That is ordinary, deterministic arithmetic: anyone with the two public inputs gets the same fingerprint.",
  },
  {
    icon: <SolanaIcon size={20} />,
    title: "Coins launch on Solana",
    body: "Launchers create standard Pump.fun coins with their own wallets. Each coin joins the generation that was open when its transaction landed. Sealed generations are anchored in Bitcoin with OpenTimestamps.",
  },
];

export function Technology() {
  const { generations, coins } = useLive();
  const g = generations.find((x) => x.quantum_status === "ready") ?? generations[0] ?? null;
  const coin = g ? coins.find((c) => c.generation_height === g.height) : undefined;
  return (
    <section id="technology" className="section" aria-labelledby="tech-title">
      <div className="wrap tech">
        <div>
          <h2 id="tech-title" className="h2">The engine behind every generation.</h2>
          <p className="lead" style={{ marginTop: "1.25rem" }}>
            Bitcoin sets the rhythm, a quantum source adds randomness nobody can predict, and Solana carries the coins.
          </p>
          <ol className="tech-steps">
            {STEPS.map((s) => (
              <li key={s.title}>
                <span className="icon">{s.icon}</span>
                <div>
                  <h3>{s.title}</h3>
                  <p>{s.body}</p>
                </div>
              </li>
            ))}
          </ol>
          <p className="formula" aria-label="Fingerprint formula">
            fingerprint = SHA-256( <b>&quot;entangled-blocks/generation-fingerprint/v1&quot;</b> ‖ 0x00 ‖ <b>block hash</b> ‖ <b>quantum bytes</b> )
          </p>
          <div className="claims">
            <div className="yes">
              <h4>What QBLOCKS does</h4>
              <ul>
                <li>Uses quantum hardware randomness from named public providers</li>
                <li>Publishes every input so the fingerprint can be recomputed</li>
                <li>Timestamps sealed generations in Bitcoin</li>
              </ul>
            </div>
            <div>
              <h4>What it doesn&apos;t claim</h4>
              <ul>
                <li>A block hash is not quantum randomness</li>
                <li>No simulated quantum circuits are involved</li>
                <li>Nothing here makes coins quantum-secure or quantum-resistant</li>
              </ul>
            </div>
          </div>
          <p style={{ marginTop: "1.5rem" }}>
            <Link className="link link-tap" href="/docs#verification">Read the verification method</Link>
          </p>
        </div>
        <div>
          <h3 className="h4" style={{ marginBottom: "1rem" }}>Verify a real generation</h3>
          {g ? (
            <Ledger g={g} coin={coin ? { mint: coin.mint, signature: coin.signature } : null} />
          ) : (
            <div className="empty">
              <p>A live verification record appears here as soon as the monitor records its first Bitcoin block.</p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
