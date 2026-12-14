import { CopyButton } from "./CopyButton";
import { QBLOCK_CA } from "@/lib/token";

const short = `${QBLOCK_CA.slice(0, 6)}…${QBLOCK_CA.slice(-6)}`;

/** The project's contract address with a copy button. `tone="dark"` for the charcoal footer. */
export function TokenCA({ tone = "light", compact = false, className = "" }: { tone?: "light" | "dark"; compact?: boolean; className?: string }) {
  return (
    <div className={`token-ca ${className}`} data-tone={tone} data-compact={compact || undefined}>
      <span className="token-ca-label">
        <span className="token-ca-dot" aria-hidden="true" />
        QBLOCK CA
      </span>
      <span className="token-ca-addr mono" title={QBLOCK_CA}>
        <span className="token-ca-full">{QBLOCK_CA}</span>
        <span className="token-ca-short" aria-hidden="true">{short}</span>
      </span>
      <CopyButton value={QBLOCK_CA} label="QBLOCK contract address" />
    </div>
  );
}
