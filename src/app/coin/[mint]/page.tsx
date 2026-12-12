import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CopyAddress } from "@/components/CopyAddress";
import { CoinImage } from "@/components/CoinImage";
import { Ledger } from "@/components/Ledger";
import { Sigil } from "@/components/Sigil";
import { config } from "@/lib/config";
import { ago, int, shortHash } from "@/lib/format";
import { marketFor } from "@/lib/market";
import { curveProgress } from "@/lib/pump";
import { getGeneration, getToken } from "@/lib/queries";
import { CoinLive } from "./CoinLive";

export const dynamic = "force-dynamic";

type P = { params: Promise<{ mint: string }>; searchParams: Promise<{ launched?: string }> };

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const { mint } = await params;
  const t = config.hasDatabase && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint) ? await getToken(mint).catch(() => null) : null;
  return t ? { title: `${t.name} ($${t.symbol})`, description: `${t.name} — born in Bitcoin generation ${t.generation_height}.` } : { title: "Coin" };
}

export default async function CoinPage({ params, searchParams }: P) {
  const { mint } = await params;
  const { launched } = await searchParams;
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint) || !config.hasDatabase) notFound();
  const t = await getToken(mint);
  if (!t) notFound();
  const [g, market, curve] = await Promise.all([getGeneration(t.generation_height), marketFor([mint]), curveProgress(mint)]);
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
          <Link href={`/generation/${t.generation_height}`}>Generation {int(t.generation_height)}</Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page">${t.symbol}</span>
        </nav>

        {launched && (
          <p className="notice notice-ok" role="status" style={{ marginBottom: "1.5rem" }}>
            Your coin is live and recorded in generation {int(t.generation_height)}.
          </p>
        )}

        <header className="coin-head">
          <CoinImage className="coin-hero-img" src={t.image_url} symbol={t.symbol} size={96} />
          <div style={{ minWidth: 0 }}>
            <h1 className="h2" style={{ fontSize: "clamp(2rem, 1.2rem + 2.6vw, 3.25rem)", overflowWrap: "anywhere" }}>{t.name}</h1>
            <p className="muted" style={{ marginTop: "0.375rem" }}>
              ${t.symbol} · launched {ago(t.solana_block_time)}{devnet ? " · Solana devnet" : ""}
            </p>
          </div>
          <div className="coin-actions">
            <CopyAddress value={t.mint} />
            {devnet ? (
              <>
                <a className="btn btn-ghost" href={solscan("token", t.mint)} target="_blank" rel="noopener noreferrer">
                  View on Solscan
                </a>
                <span className="btn btn-primary" aria-disabled="true" title="Pump.fun trading is mainnet only">
                  Trade on Pump.fun · mainnet only
                </span>
              </>
            ) : (
              <a className="btn btn-primary" href={`https://pump.fun/coin/${t.mint}`} target="_blank" rel="noopener noreferrer">
                Trade on Pump.fun
              </a>
            )}
          </div>
        </header>

        <div style={{ marginTop: "2rem" }}>
          <CoinLive mint={t.mint} initial={market.get(t.mint) ?? null} initialCurve={curve} />
        </div>

        <div className="coin-detail">
          <section aria-labelledby="about-title">
            <h2 id="about-title" className="h3">About</h2>
            <p className="body-copy" style={{ marginTop: "0.75rem", whiteSpace: "pre-line", overflowWrap: "anywhere" }}>
              {t.description || "The creator did not add a description."}
            </p>
            {socials.length > 0 && (
              <ul className="social-list">
                {socials.map((s) => (
                  <li key={s.label}>
                    <a className="link" href={s.href} target="_blank" rel="noopener noreferrer nofollow ugc">
                      {s.label}
                    </a>
                  </li>
                ))}
              </ul>
            )}
            <dl className="launch-facts" style={{ marginTop: "1.5rem" }}>
              <div>
                <dt>Creator</dt>
                <dd><a className="link mono" href={solscan("account", t.creator)} target="_blank" rel="noopener noreferrer">{shortHash(t.creator, 6, 6)}</a></dd>
              </div>
              <div>
                <dt>Launch transaction</dt>
                <dd><a className="link mono" href={solscan("tx", t.signature)} target="_blank" rel="noopener noreferrer">{shortHash(t.signature, 8, 8)}</a></dd>
              </div>
              <div>
                <dt>Metadata</dt>
                <dd><a className="link" href={t.metadata_uri} target="_blank" rel="noopener noreferrer">JSON</a></dd>
              </div>
            </dl>
          </section>
          <section aria-labelledby="gen-title">
            <h2 id="gen-title" className="h3">Bitcoin generation</h2>
            <Link href={`/generation/${t.generation_height}`} className="coin-gen">
              <Sigil fingerprint={g?.fingerprint ?? null} size={88} />
              <span style={{ minWidth: 0 }}>
                <span className="mono" style={{ fontSize: "1.25rem", display: "block" }}>{int(t.generation_height)}</span>
                <span className="mono muted" style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis" }}>
                  {g?.fingerprint ? shortHash(g.fingerprint, 10, 8) : "Fingerprint pending"}
                </span>
              </span>
            </Link>
          </section>
        </div>

        {g && (
          <section style={{ marginTop: "clamp(3rem, 8vh, 4.5rem)" }} aria-labelledby="verif-title">
            <h2 id="verif-title" className="h3" style={{ marginBottom: "1rem" }}>Verification</h2>
            <Ledger g={g} coin={{ mint: t.mint, signature: t.signature }} title={`${t.name} · generation ${int(g.height)}`} />
          </section>
        )}
      </div>
    </div>
  );
}
