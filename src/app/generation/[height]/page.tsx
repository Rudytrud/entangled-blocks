import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CoinsTable } from "@/components/CoinsTable";
import { Ledger } from "@/components/Ledger";
import { MiniCoin } from "@/components/MiniCoin";
import { config } from "@/lib/config";
import { int, shortUtc, usd } from "@/lib/format";
import { marketFor, trendPoints } from "@/lib/market";
import { getGeneration, neighbours, tokensForGeneration } from "@/lib/queries";

export const dynamic = "force-dynamic";

type P = { params: Promise<{ height: string }> };

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const { height } = await params;
  return { title: `Generation #${height}`, description: `The QBLOCKS generation opened by Bitcoin block ${height}: its coins, block hash, quantum randomness and fingerprint.` };
}

export default async function GenerationPage({ params }: P) {
  const { height: raw } = await params;
  if (!/^\d{1,9}$/.test(raw) || !config.hasDatabase) notFound();
  const height = Number(raw);
  const g = await getGeneration(height);
  if (!g) notFound();
  const [tokens, nb] = await Promise.all([tokensForGeneration(height), neighbours(height)]);
  const market = await marketFor(tokens.map((t) => t.mint));
  const now = Date.now();
  const coins = tokens.map((t) => {
    const m = market.get(t.mint) ?? null;
    return { ...t, market: m, trend: trendPoints(m, now - new Date(t.solana_block_time).getTime()) };
  });
  const caps = coins.map((c) => c.market?.marketCapUsd).filter((v): v is number => v != null);
  const vols = coins.map((c) => c.market?.volume24hUsd).filter((v): v is number => v != null);
  const partial = coins.length > 0 && (caps.length < coins.length || vols.length < coins.length);
  const active = !g.sealed_at;

  return (
    <div className="page">
      <div className="wrap">
        <nav className="crumbs" aria-label="Breadcrumb">
          <Link href="/generations">Generations</Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page">#{int(height)}</span>
        </nav>

        <header style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "1.5rem", marginTop: "1.25rem" }}>
          <MiniCoin active={active} size={72} />
          <div style={{ flex: "1 1 320px" }}>
            <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
              <span className={`pill ${active ? "pill-active" : ""}`}>
                {active && <span className="dot dot-live" aria-hidden="true" />}
                {active ? "Active · open for launches" : "Completed"}
              </span>
              {g.reorg_count > 0 && <span className="pill pill-warn">Re-derived after a reorganisation</span>}
            </div>
            <h1 className="h2" style={{ marginTop: "0.6rem" }}>
              Generation <span className="tnum">#{int(height)}</span>
            </h1>
          </div>
          <div style={{ display: "flex", gap: "0.5rem" }}>
            {nb.prev != null && <Link className="btn btn-ghost btn-sm" href={`/generation/${nb.prev}`}>← #{int(nb.prev)}</Link>}
            {nb.next != null && <Link className="btn btn-ghost btn-sm" href={`/generation/${nb.next}`}>#{int(nb.next)} →</Link>}
          </div>
        </header>

        {g.provider === "demo" && (
          <p className="notice notice-warn" style={{ marginTop: "1.25rem" }}>
            <strong>Sample generation.</strong> Demo data: its block hash, quantum value and coins are illustrative.
          </p>
        )}
        <dl className="kv" style={{ marginTop: "1.75rem" }}>
          <div><dt>Bitcoin block</dt><dd>#{int(height)}</dd></div>
          <div><dt>Opened</dt><dd style={{ fontSize: "var(--fs-md)" }}>{shortUtc(g.opened_at)}</dd></div>
          <div><dt>{active ? "Status" : "Sealed"}</dt><dd style={{ fontSize: "var(--fs-md)" }}>{g.sealed_at ? shortUtc(g.sealed_at) : "Open now"}</dd></div>
          <div><dt>Coins</dt><dd>{int(coins.length)}</dd></div>
          <div><dt>Combined market cap</dt><dd>{caps.length ? usd(caps.reduce((a, b) => a + b, 0)) : "—"}</dd></div>
          <div><dt>24h volume</dt><dd>{vols.length ? usd(vols.reduce((a, b) => a + b, 0)) : "—"}</dd></div>
        </dl>
        {partial && <p className="table-note">Totals include only coins DEX Screener currently reports.</p>}

        <div className="gen-grid" style={{ gridTemplateColumns: "minmax(0, 1fr)" }}>
          <section aria-labelledby="coins-title">
            <h2 id="coins-title" className="h3">Coins in this generation</h2>
            {coins.length === 0 ? (
              <div className="empty" style={{ marginTop: "1.25rem" }}>
                <p>{active ? "No coins yet. This generation is open; the next coin launched joins it." : "No coins were launched while this generation was open."}</p>
                {active && <p style={{ marginTop: "1rem" }}><Link className="btn btn-primary btn-sm" href="/launch">Launch a Coin</Link></p>}
              </div>
            ) : (
              <CoinsTable coins={coins} caption={`Coins in generation ${height}`} />
            )}
          </section>
          <section aria-labelledby="verify-title">
            <h2 id="verify-title" className="h3" style={{ marginBottom: "1.25rem" }}>Verification</h2>
            <Ledger g={g} coin={coins[0] ? { mint: coins[0].mint, signature: coins[0].signature } : null} title={`Generation #${int(height)}`} />
            <p className="table-note">
              The mint row shows this generation&apos;s first coin. <Link className="link" href="/docs#verification">How to verify</Link>
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
