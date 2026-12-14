import type { Metadata } from "next";
import Link from "next/link";
import { TokenCA } from "@/components/TokenCA";
import { QBLOCK_PUMP_URL } from "@/lib/token";
import { FINGERPRINT_DOMAIN, FINGERPRINT_VERSION, COMMITMENT_VERSION } from "@/lib/config";

export const metadata: Metadata = { title: "Documentation", description: "How QBLOCK ties Bitcoin blocks, quantum randomness and Pump.fun launches together." };

const toc = [
  ["token", "QBLOCK token"],
  ["generations", "Generations"],
  ["assignment", "Which generation a coin joins"],
  ["fingerprint", "The generation fingerprint"],
  ["quantum", "Quantum randomness"],
  ["verification", "Verification"],
  ["timestamps", "Bitcoin timestamps"],
  ["launching", "Launching"],
  ["data", "Data sources"],
  ["limits", "What this is not"],
] as const;

export default function Docs() {
  return (
    <div className="page">
      <div className="wrap">
        <header className="docs-head">
          <h1 className="h1">Documentation</h1>
          <p className="lead">How a Bitcoin block becomes a generation of Solana memecoins, and how to check every step yourself.</p>
        </header>
      </div>
      <div className="wrap docs">
        <nav className="docs-toc" aria-label="On this page">
          <p className="docs-toc-title">On this page</p>
          <ol>
            {toc.map(([id, label]) => (
              <li key={id}><a href={`#${id}`}>{label}</a></li>
            ))}
          </ol>
        </nav>
        <details className="docs-toc-m">
          <summary>Contents</summary>
          <ol>
            {toc.map(([id, label]) => (
              <li key={id}><a href={`#${id}`}>{label}</a></li>
            ))}
          </ol>
        </details>
        <article className="prose">
          <h2 id="token">QBLOCK token</h2>
          <p>
            The project&apos;s own token is on Solana, launched through Pump.fun. This is its only contract address; always check it matches before
            you buy. <a href={QBLOCK_PUMP_URL} target="_blank" rel="noopener noreferrer">View it on Pump.fun</a>.
          </p>
          <TokenCA className="docs-token" />

          <h2 id="generations">Generations</h2>
          <p>
            A monitor watches Bitcoin through mempool.space. Each time a block is mined, it records the block, opens a new generation
            named after the block&apos;s height, and seals the previous one. Sealed generations are closed to new launches; their coins keep
            trading on Pump.fun and Solana as usual.
          </p>
          <p>
            Bitcoin blocks arrive at irregular intervals, about ten minutes apart on average but sometimes seconds, sometimes an hour.
            The site shows time since the last block, never a countdown.
          </p>
          <p>
            If Bitcoin reorganises (a different block wins at the same height), the generation keeps its height and its coins, takes the new
            block hash, and its fingerprint is re-derived. The previous fingerprint is kept in history and the generation is marked as
            reorganised.
          </p>

          <h2 id="assignment">Which generation a coin joins</h2>
          <p>
            A coin joins <strong>the newest generation that had opened on QBLOCK at the Solana block time of its confirmed
            creation transaction</strong>. The launch page shows the open generation while you fill in the form, but the confirmed
            transaction decides. If a Bitcoin block lands while you are signing, your coin joins the new generation.
          </p>
          <p>
            &quot;Opened&quot; is the moment our monitor recorded the block, stored with every generation. Bitcoin header timestamps are set
            by miners and can be off by up to two hours, so they are shown but not used for assignment.
          </p>

          <h2 id="fingerprint">The generation fingerprint</h2>
          <pre><code>{`fingerprint = SHA-256(
  utf8("${FINGERPRINT_DOMAIN}")
  || 0x00
  || block_hash          (32 bytes, as shown by block explorers)
  || quantum_value       (bytes, as recorded)
)
version: ${FINGERPRINT_VERSION}`}</code></pre>
          <p>
            Every input is public and stored, so anyone can reproduce the fingerprint. Each generation page has a button that recomputes it
            in your browser, and a shell command that does the same with standard tools.
          </p>
          <p>
            The domain tag still carries the project&apos;s original name, <code>entangled-blocks</code>. QBLOCK kept it unchanged
            when it was renamed so that every fingerprint recorded before the rename can still be recomputed exactly.
          </p>

          <h2 id="quantum">Quantum randomness</h2>
          <p>Providers are tried in a configured order. All of them are quantum sources:</p>
          <ul>
            <li>
              <strong>Cisco Outshift QRNG</strong> (Cisco Research) measures quantum vacuum noise on Cisco-built hardware. The value is
              stored exactly as received.
            </li>
            <li>
              <strong>ANU Quantum Numbers</strong> (Australian National University) measures quantum fluctuations of the vacuum. The value is
              stored exactly as received.
            </li>
            <li>
              <strong>CURBy-Q</strong> (University of Colorado Boulder and NIST) produces randomness from a loophole-free Bell test and
              publishes each round on signed, intertwined hash chains, so the round can be traced independently.
            </li>
          </ul>
          <p>
            If every provider is unavailable, the generation&apos;s quantum identity stays <em>pending</em> and the monitor retries with
            backoff. Ordinary randomness is never substituted, and a value already used by another generation is rejected. Launches keep
            working while a generation is pending.
          </p>

          <h2 id="verification">Verification</h2>
          <p>There are two different claims, and they are checked differently:</p>
          <ul>
            <li>
              <strong>The fingerprint is correct.</strong> Pure arithmetic over public inputs. Anyone can recompute it; no trust needed.
            </li>
            <li>
              <strong>The quantum value came from a quantum device.</strong> This rests on the provider. CURBy rounds can be traced through
              CURBy&apos;s published chains; Cisco and ANU values are each provider&apos;s word.
            </li>
          </ul>
          <p>
            Each coin&apos;s page links its Solana mint and creation transaction on Solscan. We verify every launch on chain before
            recording it: the transaction succeeded, it was signed by the creator and the mint, it contains Pump.fun&apos;s create
            instruction for that mint with the expected creator and metadata, and the bonding curve exists.
          </p>

          <h2 id="timestamps">Bitcoin timestamps</h2>
          <p>
            About fifteen minutes after a generation is sealed, the monitor builds a record of it (version <code>{COMMITMENT_VERSION}</code>:
            height, block hash, fingerprint, quantum value, and every coin&apos;s mint, transaction and creator, sorted by mint), hashes it with
            SHA-256, and submits the hash to the public OpenTimestamps calendars. Within a few hours the calendars anchor it in a Bitcoin
            transaction.
          </p>
          <p>
            The status reads <em>Pending</em> until then, <em>Confirmed</em> once the proof carries a Bitcoin block attestation whose
            merkle root we have checked against that block, and <em>Verification unavailable</em> if no attestation arrives within three
            days. You can download the committed record and the <code>.ots</code> proof from any generation page and check them with{" "}
            <a className="link" href="https://opentimestamps.org" target="_blank" rel="noopener noreferrer">opentimestamps.org</a> or{" "}
            <code>ots verify</code>. Timestamping never delays a launch.
          </p>

          <h2 id="launching">Launching</h2>
          <p>
            Coins are standard Pump.fun coins created with the official Pump.fun SDK (<code>create_v2</code>, optionally with a first buy in
            the same transaction). Pump.fun&apos;s bonding curve, tokenomics and migration apply unchanged. QBLOCK deploys no
            programs of its own and takes no fee.
          </p>
          <p>
            The new coin&apos;s mint key is generated in your browser and used once to sign. Your wallet signs as creator and payer. Before
            you sign, the transaction is simulated against the current chain state to estimate what will leave your wallet. The server
            checks that the signed transaction is the one it prepared, broadcasts it, waits for confirmation, verifies it, and only then
            records the coin.
          </p>

          <h2 id="data">Data sources</h2>
          <ul>
            <li>Bitcoin blocks: mempool.space REST and WebSocket APIs.</li>
            <li>Quantum randomness: Cisco Outshift QRNG, ANU Quantum Numbers, CURBy.</li>
            <li>Solana: a Solana RPC endpoint (Helius in production) and the Pump.fun SDK.</li>
            <li>Market data: DEX Screener. When it has no listing for a coin, the site says &quot;Unavailable&quot; instead of estimating.</li>
            <li>Timestamps: the public OpenTimestamps calendars.</li>
          </ul>

          <h2 id="limits">What this is not</h2>
          <ul>
            <li>Coins are not quantum-resistant. Quantum randomness names the generation; it does not protect keys.</li>
            <li>Coins are not stored on Bitcoin. Only a hash of each sealed generation&apos;s record is anchored there.</li>
            <li>There are no buybacks, rewards, staking or fee sharing in this version.</li>
            <li>Nothing on this site is financial advice. Memecoins are volatile and most go to zero.</li>
          </ul>
          <p style={{ marginTop: "3rem" }}>
            <Link className="btn btn-primary" href="/launch">Launch a coin</Link>
          </p>
        </article>
      </div>
    </div>
  );
}
