import Link from "next/link";
import { Brand } from "./Logo";
import { FooterStatus } from "./FooterStatus";
import { TokenCA } from "./TokenCA";
import { QBLOCK_PUMP_URL, QBLOCK_SOLSCAN_URL } from "@/lib/token";

const X_URL = "https://x.com/quantumbitblock";

export function Footer() {
  const devnet = process.env.NEXT_PUBLIC_SOLANA_NETWORK !== "mainnet";
  const cluster = devnet ? "?cluster=devnet" : "";
  return (
    <footer className="footer">
      <div className="wrap">
        <div className="footer-grid">
          <div className="footer-about">
            <Link href="/" className="brand" aria-label="QBLOCK home">
              <Brand mark={30} word={16} dark />
            </Link>
            <p>Every Bitcoin block opens a new generation of Solana memecoins, each generation sealed with a verifiable quantum fingerprint.</p>
            <TokenCA tone="dark" compact />
            <div className="footer-token-links">
              <a href={QBLOCK_PUMP_URL} target="_blank" rel="noopener noreferrer">QBLOCK on Pump.fun</a>
              <a href={QBLOCK_SOLSCAN_URL} target="_blank" rel="noopener noreferrer">Solscan</a>
            </div>
          </div>
          <div>
            <p className="foot-h">QBLOCK</p>
            <ul>
              <li><Link href="/explore">Explore</Link></li>
              <li><Link href="/generations">Generations</Link></li>
              <li><Link href="/launch">Launch</Link></li>
              <li><Link href="/#technology">Technology</Link></li>
              <li><Link href="/docs">Documentation</Link></li>
            </ul>
          </div>
          <div>
            <p className="foot-h">Explorers</p>
            <ul>
              <li><a href="https://mempool.space" target="_blank" rel="noopener noreferrer">mempool.space</a></li>
              <li><a href={`https://solscan.io/${cluster}`} target="_blank" rel="noopener noreferrer">Solscan</a></li>
              <li><a href="https://dexscreener.com/solana" target="_blank" rel="noopener noreferrer">DEX Screener</a></li>
              <li><a href="https://opentimestamps.org" target="_blank" rel="noopener noreferrer">OpenTimestamps</a></li>
            </ul>
          </div>
          <div>
            <p className="foot-h">Follow</p>
            <ul>
              <li><a href={X_URL} target="_blank" rel="noopener noreferrer">X · @quantumbitblock</a></li>
              <li><a href="https://pump.fun" target="_blank" rel="noopener noreferrer">Pump.fun</a></li>
            </ul>
          </div>
        </div>
        <FooterStatus devnet={devnet} />
        <p className="footer-risk">
          Memecoins are highly speculative and can lose all of their value. Apart from the QBLOCK token itself, QBLOCK does not issue, endorse or price any coin; coins are created
          by their launchers through Pump.fun on Solana. Quantum randomness decides each generation&apos;s fingerprint only; it does not
          make any coin more valuable or more secure. Nothing on this site is financial advice.
        </p>
      </div>
    </footer>
  );
}
