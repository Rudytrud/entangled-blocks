/* eslint-disable @next/next/no-img-element */
// The QBLOCKS mark (supplied artwork) and the light-background wordmark: orange Q, black BLOCKS.

export function LogoMark({ size = 34 }: { size?: number }) {
  return <img src="/brand/qblocks-mark.png" srcSet="/brand/qblocks-mark.png 1x, /brand/qblocks-mark@2x.png 2x" alt="" width={size} height={size} className="brand-mark" style={{ width: size, height: size }} />;
}

export function Wordmark({ height = 19, dark = false }: { height?: number; dark?: boolean }) {
  // viewBox 2697 × 400
  const w = Math.round((height * 2697) / 400);
  return (
    <img
      src={dark ? "/brand/qblocks-wordmark-dark.svg" : "/brand/qblocks-wordmark.svg"}
      alt="QBLOCKS"
      width={w}
      height={height}
      className="brand-word"
      style={{ height, width: w }}
    />
  );
}

export function Brand({ mark = 34, word = 19, dark = false }: { mark?: number; word?: number; dark?: boolean }) {
  return (
    <>
      <LogoMark size={mark} />
      <Wordmark height={word} dark={dark} />
    </>
  );
}

/** Small round Bitcoin badge for data rows (not the brand mark). */
export function BtcBadge({ size = 34, className = "btc-badge" }: { size?: number; className?: string }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 34 34" aria-hidden="true">
      <circle cx="17" cy="17" r="17" fill="#F7931A" />
      <path
        fill="#fff"
        transform="translate(5 5)"
        d="M17.288 10.291c.24-1.59-.974-2.45-2.64-3.03l.54-2.153-1.315-.33-.525 2.107c-.345-.087-.705-.167-1.064-.25l.526-2.127-1.32-.33-.54 2.165c-.285-.067-.565-.132-.84-.2l-1.815-.45-.35 1.407s.975.225.955.236c.535.136.63.486.615.766l-1.477 5.92c-.075.166-.24.406-.614.314.015.02-.96-.24-.96-.24l-.66 1.51 1.71.426.93.242-.54 2.19 1.32.327.54-2.17c.36.1.705.19 1.05.273l-.51 2.154 1.32.33.545-2.19c2.24.427 3.93.257 4.64-1.774.57-1.637-.03-2.58-1.217-3.196.854-.193 1.5-.76 1.68-1.93h.01zm-3.01 4.22c-.404 1.64-3.157.75-4.05.53l.72-2.9c.896.23 3.757.67 3.33 2.37zm.41-4.24c-.37 1.49-2.662.735-3.405.55l.654-2.64c.744.18 3.137.524 2.75 2.084v.006z"
      />
    </svg>
  );
}

export const ArrowRight = ({ size = 16 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M3 8h10M9 4l4 4-4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const External = ({ size = 14 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M6 3H3.5A.5.5 0 0 0 3 3.5v9a.5.5 0 0 0 .5.5h9a.5.5 0 0 0 .5-.5V10M9 3h4v4M13 3 7.5 8.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const SearchIcon = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <circle cx="7" cy="7" r="4.75" stroke="currentColor" strokeWidth="1.5" />
    <path d="m10.5 10.5 3 3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
  </svg>
);

/** Atom-style glyph for quantum randomness. */
export const QuantumIcon = ({ size = 22 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <circle cx="12" cy="12" r="1.8" fill="currentColor" />
    <ellipse cx="12" cy="12" rx="10" ry="4" stroke="currentColor" strokeWidth="1.3" />
    <ellipse cx="12" cy="12" rx="10" ry="4" stroke="currentColor" strokeWidth="1.3" transform="rotate(60 12 12)" />
    <ellipse cx="12" cy="12" rx="10" ry="4" stroke="currentColor" strokeWidth="1.3" transform="rotate(120 12 12)" />
  </svg>
);

export const SolanaIcon = ({ size = 22 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
    <defs>
      <linearGradient id="solg" x1="0" y1="24" x2="24" y2="0" gradientUnits="userSpaceOnUse">
        <stop offset="0" stopColor="#9945FF" />
        <stop offset="1" stopColor="#14F195" />
      </linearGradient>
    </defs>
    <path
      fill="url(#solg)"
      d="m23.876 18.031-3.962 4.14a.92.92 0 0 1-.673.284H.46a.46.46 0 0 1-.336-.775l3.965-4.14a.92.92 0 0 1 .671-.284h18.78a.46.46 0 0 1 .336.775zm-3.962-8.335a.92.92 0 0 0-.673-.285H.46a.46.46 0 0 0-.336.775l3.965 4.14a.92.92 0 0 0 .671.284h18.78a.46.46 0 0 0 .336-.775zM.46 6.723h18.781a.92.92 0 0 0 .673-.285l3.962-4.14A.46.46 0 0 0 23.54 1.5H4.76a.92.92 0 0 0-.671.284L.124 5.924a.46.46 0 0 0 .336.799z"
    />
  </svg>
);
