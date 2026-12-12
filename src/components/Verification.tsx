"use client";

import Link from "next/link";
import { Ledger } from "./Ledger";
import { useLive } from "./live";

export function Verification() {
  const { generations, coins } = useLive();
  const g = generations.find((x) => x.quantum_status === "ready") ?? generations[0] ?? null;
  const coin = g ? coins.find((c) => c.generation_height === g.height) : undefined;
  return (
    <section id="verify" className="section" aria-labelledby="verify-title">
      <div className="wrap verify">
        <div className="verify-copy">
          <h2 id="verify-title" className="h2">Every origin is verifiable.</h2>
          <p className="lead" style={{ marginTop: "1.5rem", maxWidth: "36ch" }}>
            Each generation is tied to a real Bitcoin block and a quantum value. Both are public, so anyone can rebuild the fingerprint.
          </p>
          <p className="body-copy" style={{ marginTop: "1.5rem" }}>
            Two different kinds of proof are involved. The fingerprint is pure arithmetic: same inputs, same output, checkable by anyone.
            Whether the quantum value really came from a quantum device rests on the provider; CURBy publishes signed, traceable rounds,
            while ANU values are recorded exactly as received.
          </p>
          <p className="body-copy">
            Once a generation is sealed, a hash of its record and every coin in it is anchored in Bitcoin through OpenTimestamps. The coins
            themselves live on Solana; nothing about them is stored on Bitcoin.
          </p>
          <p style={{ marginTop: "1.75rem" }}>
            <Link className="link link-tap" href="/docs#verification">How verification works</Link>
          </p>
        </div>
        {g ? (
          <Ledger g={g} coin={coin ? { mint: coin.mint, signature: coin.signature } : null} />
        ) : (
          <div className="empty">
            <p>The verification record appears as soon as the monitor records its first Bitcoin block.</p>
          </div>
        )}
      </div>
    </section>
  );
}
