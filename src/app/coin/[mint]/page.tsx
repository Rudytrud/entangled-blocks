import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CopyAddress } from "@/components/CopyAddress";
import { CoinImage } from "@/components/CoinImage";
import { Ledger } from "@/components/Ledger";
import { External } from "@/components/Logo";
import { MiniCoin } from "@/components/MiniCoin";
import { config } from "@/lib/config";
import { ago, int, shortHash, shortUtc } from "@/lib/format";
import { marketFor } from "@/lib/market";
import { curveProgress } from "@/lib/pump";
import { getGeneration, getToken } from "@/lib/queries";
import { CoinChart } from "./CoinChart";
import { CoinLive } from "./CoinLive";

export const dynamic = "force-dynamic";

type P = { params: Promise<{ mint: string }>; searchParams: Promise<{ launched?: string }> };

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const { mint } = await params;
  const t = config.hasDatabase && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint) ? await getToken(mint).catch(() => null) : null;
  return t
    ? { title: `${t.name} ($${t.symbol})`, description: `${t.name} ($${t.symbol}), launched on QBLOCKS into Bitcoin generation #${t.generation_height}.` }
    : { title: "Coin" };
}

export default async function CoinPage({ params, searchParams }: P) {
  const { mint } = await params;
  const { launched } = await searchParams;
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint) || !config.hasDatabase) notFound();
  const t = await getToken(mint);
  if (!t) notFound();
  const [g, market, curve] = await Promise.all([getGeneration(t.generation_height), marketFor([mint]), curveProgress(mint)]);
  const m = market.get(t.mint) ?? null;
  const demo = t.network === "demo";
  const devnet = t.network === "devnet";
  const solscan = (kind: string, id: string) => `https://solscan.io/${kind}/${id}${devnet ? "?cluster=devnet" : ""}`;
  const socials = [
    t.website && { href: t.website, label: "Website" },
    t.twitter && { href: t.twitter, label: "X" },
    t.telegram && { href: t.telegram, label: "Telegram" },
  ].filter(Boolean) as Array<{ href: string; label: string }>;

  return (
    <div className="page">
      <div className="wrap">
        <nav className="crumbs" aria-label="Breadcrumb">
          <Link href="/explore">← Back to Discover</Link>
        </nav>

        {demo && (
          <p className="notice notice-warn" style={{ marginTop: "1rem" }}>
            <strong>Sample coin.</strong> This page shows demo data: the price, chart and figures are illustrative, and the coin does not exist on Solana.
          </p>
        )}
        {launched && (
          <p className="notice notice-ok" role="status" style={{ marginTop: "1rem" }}>
            <strong>Your coin is live.</strong> It is recorded in generation #{int(t.generation_height)}.
          </p>
        )}

        <header className="coin-head">
          <CoinImage className="coin-hero-img" src={t.image_url} symbol={t.symbol} size={76} />
          <div className="coin-id" style={{ minWidth: 0 }}>
            <h1 style={{ overflowWrap: "anywhere" }}>
              {t.name}
              <span className="sym">${t.symbol}</span>
            </h1>
            <div className="tags">
              <Link href={`/generation/${t.generation_height}`} className={`pill ${g && !g.sealed_at ? "pill-active" : ""}`}>
                Generation #{int(t.generation_height)}
              </Link>
              <span className="pill">Launched {ago(t.solana_block_time)}</span>
              {devnet && <span className="pill pill-warn">Solana devnet</span>}
            </div>
          </div>
        </header>

        <div className="coin-grid">
          <div style={{ minWidth: 0 }}>
            <CoinLive mint={t.mint} initial={m} initialCurve={curve} launchedAt={t.solana_block_time} />
            <div style={{ marginTop: "1.5rem" }}>
              <CoinChart mint={t.mint} devnet={devnet} demo={demo} />
            </div>
            <section style={{ marginTop: "2.5rem" }} aria-labelledby="about-title">
              <h2 id="about-title" className="h3">About {t.name}</h2>
              <p className="desc" style={{ overflowWrap: "anywhere" }}>{t.description || "The creator did not add a description."}</p>
              {socials.length > 0 && (
                <ul className="social-list">
                  {socials.map((s) => (
                    <li key={s.label}>
                      <a className="btn btn-ghost btn-sm" href={s.href} target="_blank" rel="noopener noreferrer nofollow ugc">
                        {s.label} <External size={12} />
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          <aside className="launch-side" style={{ gap: "1rem" }} aria-label="Trade and details">
            <div className="panel coin-actions">
              {demo ? (
                <span className="btn btn-primary" aria-disabled="true">Trade · sample coin</span>
              ) : devnet ? (
                <span className="btn btn-primary" aria-disabled="true" title="Pump.fun trading is mainnet only">Trade · mainnet only</span>
              ) : (
                <a className="btn btn-primary" href={`https://pump.fun/coin/${t.mint}`} target="_blank" rel="noopener noreferrer">
                  Trade on Pump.fun <External size={13} />
                </a>
              )}
              {!demo && m?.url && (
                <a className="btn btn-ghost" href={m.url} target="_blank" rel="noopener noreferrer">
                  View on DEX Screener <External size={13} />
                </a>
              )}
              {!demo && (
                <a className="btn btn-ghost" href={solscan("token", t.mint)} target="_blank" rel="noopener noreferrer">
                  View on Solscan <External size={13} />
                </a>
              )}
              <div style={{ marginTop: "0.4rem" }}>
                <p className="label" style={{ marginBottom: "0.35rem" }}>Contract address</p>
                <CopyAddress value={t.mint} />
              </div>
            </div>
            <div className="panel">
              <Link href={`/generation/${t.generation_height}`} style={{ display: "flex", gap: "0.9rem", alignItems: "center" }}>
                <MiniCoin active={Boolean(g && !g.sealed_at)} size={52} />
                <span style={{ minWidth: 0 }}>
                  <span className="label" style={{ display: "block" }}>Bitcoin generation</span>
                  <span className="tnum" style={{ fontSize: "1.375rem", fontWeight: 600, letterSpacing: "-0.03em" }}>#{int(t.generation_height)}</span>
                </span>
              </Link>
              <dl className="side-list" style={{ marginTop: "0.75rem" }}>
                <div><dt>Bitcoin block height</dt><dd>{int(t.generation_height)}</dd></div>
                <div><dt>Fingerprint</dt><dd className="mono">{g?.fingerprint ? shortHash(g.fingerprint, 6, 6) : "Pending"}</dd></div>
                <div><dt>Created</dt><dd>{shortUtc(t.solana_block_time)}</dd></div>
                {demo ? (
                  <div><dt>Creator</dt><dd className="mono">Sample</dd></div>
                ) : (
                  <>
                    <div><dt>Creator</dt><dd><a className="link mono" href={solscan("account", t.creator)} target="_blank" rel="noopener noreferrer">{shortHash(t.creator, 4, 4)}</a></dd></div>
                    <div><dt>Launch transaction</dt><dd><a className="link mono" href={solscan("tx", t.signature)} target="_blank" rel="noopener noreferrer">{shortHash(t.signature, 6, 6)}</a></dd></div>
                    <div><dt>Metadata</dt><dd><a className="link" href={t.metadata_uri} target="_blank" rel="noopener noreferrer">JSON</a></dd></div>
                  </>
                )}
              </dl>
            </div>
            <p className="hint">{demo ? "Demo mode: all figures on this page are illustrative. " : ""}Market data from DEX Screener. Bonding curve read from Pump.fun&apos;s on-chain account. Holder counts are not shown because no free source reports them reliably.</p>
          </aside>
        </div>

        {g && (
          <section style={{ marginTop: "clamp(3rem, 8vh, 4.5rem)" }} aria-labelledby="verif-title">
            <h2 id="verif-title" className="h3" style={{ marginBottom: "1.25rem" }}>Verification</h2>
            <Ledger g={g} coin={{ mint: t.mint, signature: t.signature }} title={`${t.name} · generation #${int(g.height)}`} />
          </section>
        )}
      </div>
    </div>
  );
}
