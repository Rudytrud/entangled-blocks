"use client";

import { useState } from "react";

export function CopyAddress({ value, label = "Copy contract address" }: { value: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="copy"
      aria-label={`${label}: ${value}`}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
        } catch {
          const t = document.createElement("textarea");
          t.value = value;
          document.body.appendChild(t);
          t.select();
          document.execCommand("copy");
          t.remove();
        }
        setCopied(true);
        setTimeout(() => setCopied(false), 1600);
      }}
    >
      <span className="addr">{value}</span>
      <span aria-live="polite" style={{ color: copied ? "var(--ok)" : "var(--muted)", fontFamily: "var(--font-sans)", flex: "none" }}>
        {copied ? "Copied" : "Copy"}
      </span>
    </button>
  );
}
