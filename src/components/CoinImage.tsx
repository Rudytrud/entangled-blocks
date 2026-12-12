// Token image, or a two-letter monogram when the creator's image is unavailable.
export function CoinImage({ src, symbol, className, size }: { src: string | null; symbol: string; className: string; size: number }) {
  if (src) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img className={className} src={src} alt="" width={size} height={size} loading="lazy" />;
  }
  return (
    <span className={`${className} monogram`} role="img" aria-label={`${symbol} has no image`}>
      {symbol.slice(0, 2)}
    </span>
  );
}
