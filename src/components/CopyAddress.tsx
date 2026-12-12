"use client";

import { CopyButton } from "./CopyButton";

export function CopyAddress({ value, label = "contract address" }: { value: string; label?: string }) {
  return (
    <span className="addr">
      <span className="mono" title={value}>{value}</span>
      <CopyButton value={value} label={label} />
    </span>
  );
}
