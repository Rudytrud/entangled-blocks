import { CopyButton } from "./CopyButton";
import { QBLOCK_CA } from "@/lib/token";

/**
 * The project's contract address, always shown in full, with a copy button.
 * `stack` puts the address on its own line (narrow spots like the footer); phones always stack.
 */
/** Phone hero: one slim line (address + icon copy) that sits above the buttons, clear of the coin. */
export function TokenCABar() {
  return (
    <div className="token-ca-bar">
      <span className="token-ca-bar-label">
        <span className="token-ca-dot" aria-hidden="true" />
        QBLOCK CA
      </span>
      <div className="token-ca-bar-box">
        <span className="token-ca-addr mono">{QBLOCK_CA}</span>
        <CopyButton value={QBLOCK_CA} label="QBLOCK contract address" iconOnly />
      </div>
    </div>
  );
}

export function TokenCA({ tone = "light", stack = false, className = "" }: { tone?: "light" | "dark"; stack?: boolean; className?: string }) {
  return (
    <div className={`token-ca ${className}`} data-tone={tone} data-stack={stack || undefined}>
      <span className="token-ca-label">
        <span className="token-ca-dot" aria-hidden="true" />
        QBLOCK CA
      </span>
      <span className="token-ca-addr mono">{QBLOCK_CA}</span>
      <CopyButton value={QBLOCK_CA} label="QBLOCK contract address" />
    </div>
  );
}
