import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CoinTableStatic } from "@/components/CoinTableStatic";
import { Ledger } from "@/components/Ledger";
import { Sigil } from "@/components/Sigil";
import { config } from "@/lib/config";
import { int, shortHash, shortUtc, usd, utc } from "@/lib/format";
import { marketFor } from "@/lib/market";
import { getGeneration, neighbours, tokensForGeneration } from "@/lib/queries";

export const dynamic = "force-dynamic";

type P = { params: Promise<{ height: string }> };

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const { height } = await params;
  return { title: `Generation ${height}`, description: `The generation of memecoins born with Bitcoin block ${height}.` };
}

export default async function GenerationPage({ params }: P) {
  const { height: raw } = await params;
  if (!/^\d{1,9}$/.test(raw) || !config.hasDatabase) notFound();
  const height = Number(raw);
  const g = await getGeneration(height);
  if (!g) notFound();
  const [tokens, nb] = await Promise.all([tokensForGeneration(height), neighbours(height)]);
  const market = await marketFor(tokens.map((t) => t.mint));
  const coins = tokens.map((t) => ({ ...t, market: market.get(t.mint) ?? null }));
  const caps = coins.map((c) => c.market?.marketCapUsd).filter((v): v is number => v != null);
  const vols = coins.map((c) => c.market?.volume24hUsd).filter((v): v is number => v != null);
  const partial = coins.length > 0 && (caps.length < coins.length || vols.length < coins.length);

  return (
    <div className="page">
      <div className="wrap">
        <nav className="crumbs" aria-label="Breadcrumb">
          <Link href="/generations">Generations</Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page">{int(height)}</span>
        </nav>

        <header className="gen-head">
          <Sigil fingerprint={g.fingerprint} size={240} className="gen-sigil" label={`Visual identity of generation ${height}`} />
          <div>
            <div style={{ display: "flex", gap: "0.75rem", alignItems: "center", marginBottom: "1rem" }}>
              <span className="pill">
                <span className={`dot${g.sealed_at ? "" : " dot-live"}`} aria-hidden="true" />
                {g.sealed_at ? "Sealed" : "Open for launches"}
              </span>
              {g.reorg_count > 0 && <span className="pill" style={{ color: "var(--warn)" }}>Reorganised</span>}
            </div>
            <h1 className="display" style={{ fontSize: "clamp(2.75rem, 1.5rem + 4vw, 5rem)" }}>
              Generation <span className="num">{int(height)}</span>
            </h1>
            <p className="mono muted" style={{ marginTop: "1rem", color: g.fingerprint ? "var(--accent)" : undefined, overflowWrap: "anywhere" }}>
              {g.fingerprint ?? "Fingerprint pending quantum randomness"}
            </p>
            <div style={{ display: "flex", gap: "0.75rem", marginTop: "1.75rem", flexWrap: "wrap" }}>
              {nb.prev != null ? (
                <Link className="btn btn-ghost btn-sm" href={`/generation/${nb.prev}`} aria-label={`Previous generation, ${nb.prev}`}>
                  ← {int(nb.prev)}
                </Link>
              ) : (
                <span className="btn btn-ghost btn-sm" aria-disabled="true">First recorded</span>
              )}
              {nb.next != null ? (
                <Link className="btn btn-ghost btn-sm" href={`/generation/${nb.next}`} aria-label={`Next generation, ${nb.next}`}>
                  {int(nb.next)} →
                </Link>
              ) : (
                !g.sealed_at && (
                  <Link className="btn btn-primary btn-sm" href="/launch">
                    Launch into this generation
                  </Link>
                )
              )}
            </div>
          </div>
        </header>

        <dl className="kv" style={{ marginTop: "clamp(2.5rem, 6vh, 4rem)" }}>
          <div>
            <dt>Block time</dt>
            <dd title={utc(g.block_time)}>{shortUtc(g.block_time)}</dd>
          </div>
          <div>
            <dt>Coins launched</dt>
            <dd>{int(g.coin_count)}</dd>
          </div>
          <div>
            <dt>Combined market cap{partial ? " (listed)" : ""}</dt>
            <dd>{coins.length === 0 ? "—" : caps.length ? usd(caps.reduce((a, b) => a + b, 0)) : "Unavailable"}</dd>
          </div>
          <div>
            <dt>Combined 24h volume{partial ? " (listed)" : ""}</dt>
            <dd>{coins.length === 0 ? "—" : vols.length ? usd(vols.reduce((a, b) => a + b, 0)) : "Unavailable"}</dd>
          </div>
        </dl>
        {partial && (
          <p className="muted" style={{ fontSize: "var(--fs-micro)", marginTop: "0.5rem" }}>
            Totals include only coins DEX Screener currently lists.
          </p>
        )}

        <section style={{ marginTop: "clamp(3rem, 8vh, 5rem)" }} aria-labelledby="coins-title">
          <h2 id="coins-title" className="h3" style={{ marginBottom: "1rem" }}>Coins in this generation</h2>
          {coins.length ? (
            <CoinTableStatic coins={coins} />
          ) : (
            <div className="empty">
              <p>{g.sealed_at ? "No coins launched while this generation was open." : "No coins yet. This generation is open right now."}</p>
              {!g.sealed_at && <Link className="btn btn-primary btn-sm" href="/launch">Launch the first coin</Link>}
            </div>
          )}
        </section>

        <section style={{ marginTop: "clamp(3rem, 8vh, 5rem)" }} aria-labelledby="verify-title">
          <h2 id="verify-title" className="h3" style={{ marginBottom: "1rem" }}>Verification</h2>
          <Ledger g={g} coin={coins[0] ? { mint: coins[0].mint, signature: coins[0].signature } : null} />
          {g.quantum_status === "pending" && g.quantum_last_error && (
            <p className="muted" style={{ fontSize: "var(--fs-micro)", marginTop: "0.75rem" }}>
              Last provider response: {shortHash(g.quantum_last_error, 120, 0)}
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
