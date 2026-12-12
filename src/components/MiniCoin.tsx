/* eslint-disable @next/next/no-img-element */
// Small renders of the QBLOCKS coin (made from the same 3D model as the hero).
// Gold marks the open generation; sealed generations use silver.
export function MiniCoin({ active = false, size = 64, className = "gen-coin" }: { active?: boolean; size?: number; className?: string }) {
  const src = active ? "/brand/coin-mini-gold" : "/brand/coin-mini-silver";
  return <img src={`${src}.png`} srcSet={`${src}.png 1x, ${src}@2x.png 2x`} alt="" width={size} height={size} className={className} style={{ width: size, height: size }} loading="lazy" />;
}
