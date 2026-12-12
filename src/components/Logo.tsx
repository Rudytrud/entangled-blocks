export function LogoMark({ size = 22 }: { size?: number }) {
  // An isometric block with one lit cell: the generation that is open right now.
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <polygon points="12,2 21.5,7.5 12,13 2.5,7.5" fill="#cfcfcf" />
      <polygon points="2.5,7.5 12,13 12,23 2.5,17.5" fill="#5e5e5e" />
      <polygon points="21.5,7.5 12,13 12,23 21.5,17.5" fill="#8d8d8d" />
      <polygon points="12,13 16.75,10.25 16.75,15.75 12,18.5" fill="#F7931A" />
    </svg>
  );
}

export function Wordmark() {
  return (
    <>
      <LogoMark />
      <span>Entangled Blocks</span>
    </>
  );
}
