import Link from "next/link";
import { Wordmark } from "./Logo";

// Social and contract links come from environment variables; nothing is invented here.
export function Footer() {
  const x = process.env.NEXT_PUBLIC_X_URL;
  const devnet = process.env.NEXT_PUBLIC_SOLANA_NETWORK !== "mainnet";
  return (
    <footer className="footer">
      <div className="wrap">
        <div className="footer-grid">
          <div>
            <Link href="/" className="brand" aria-label="Entangled Blocks home">
              <Wordmark />
            </Link>
            <p className="muted" style={{ marginTop: "0.75rem", maxWidth: "34ch", fontSize: "var(--fs-small)" }}>
              Every block. A new beginning.
            </p>
          </div>
          <div>
            <p className="foot-h">Product</p>
            <ul>
              <li><Link href="/generations">Explore</Link></li>
              <li><Link href="/launch">Launch</Link></li>
              <li><Link href="/docs">Documentation</Link></li>
              {x && (
                <li>
                  <a href={x} target="_blank" rel="noopener noreferrer">X</a>
                </li>
              )}
            </ul>
          </div>
          <div>
            <p className="foot-h">Bitcoin</p>
            <ul>
              <li><a href="https://mempool.space" target="_blank" rel="noopener noreferrer">mempool.space</a></li>
              <li><a href="https://opentimestamps.org" target="_blank" rel="noopener noreferrer">OpenTimestamps</a></li>
            </ul>
          </div>
          <div>
            <p className="foot-h">Solana</p>
            <ul>
              <li>
                <a href={devnet ? "https://solscan.io/?cluster=devnet" : "https://solscan.io"} target="_blank" rel="noopener noreferrer">
                  Solscan
                </a>
              </li>
              <li><a href="https://pump.fun" target="_blank" rel="noopener noreferrer">Pump.fun</a></li>
              <li><a href="https://dexscreener.com/solana" target="_blank" rel="noopener noreferrer">DEX Screener</a></li>
            </ul>
          </div>
        </div>
        <div className="footer-base">
          <span>Coins launch through Pump.fun on Solana{devnet ? " · currently on devnet" : ""}. Nothing here is financial advice.</span>
          <span>Bitcoin data: mempool.space · Quantum randomness: ANU, CURBy</span>
        </div>
      </div>
    </footer>
  );
}
