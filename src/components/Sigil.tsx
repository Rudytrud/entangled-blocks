import { sigilSvg } from "@/lib/sigil";

export function Sigil({ fingerprint, size = 92, className, label }: { fingerprint: string | null; size?: number; className?: string; label?: string }) {
  return (
    <div
      className={className}
      style={{ width: size, height: size }}
      role="img"
      aria-label={label ?? (fingerprint ? "Generation visual" : "Generation visual pending quantum randomness")}
      dangerouslySetInnerHTML={{ __html: sigilSvg(fingerprint, size) }}
    />
  );
}
