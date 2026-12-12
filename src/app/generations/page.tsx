import type { Metadata } from "next";
import Link from "next/link";
import { Sigil } from "@/components/Sigil";
import { config } from "@/lib/config";
import { ago, int, shortHash } from "@/lib/format";
import { listGenerations } from "@/lib/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Generations", description: "Every Bitcoin block recorded by Entangled Blocks and the generation it opened." };

export default async function GenerationsPage({ searchParams }: { searchParams: Promise<{ before?: string }> }) {
  const { before } = await searchParams;
  const b = before && /^\d{1,9}$/.test(before) ? Number(before) : undefined;
  const gens = config.hasDatabase ? await listGenerations(36, b).catch(() => []) : [];
  const tip = b === undefined ? gens[0]?.height : undefined;
  return (
    <div className="page">
      <div className="wrap">
        <header style={{ maxWidth: "44rem", marginBottom: "clamp(2.5rem, 6vh, 4rem)" }}>
          <h1 className="h2">Generations.</h1>
          <p className="lead" style={{ marginTop: "1rem", maxWidth: "40ch" }}>
            One for every Bitcoin block since Entangled Blocks started watching the chain.
          </p>
        </header>
        {gens.length === 0 ? (
          <div className="empty">
            <p>No generations recorded yet. The first opens with the next Bitcoin block the monitor sees.</p>
          </div>
        ) : (
          <ol className="gen-grid" style={{ listStyle: "none", padding: 0, margin: 0 }}>
            {gens.map((g) => {
              const live = g.height === tip && !g.sealed_at;
              return (
                <li key={g.height} className="block" data-live={live} style={{ width: "auto" }}>
                  <div className="block-top">
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                      <span className={`dot${live ? " dot-live" : ""}`} aria-hidden="true" />
                      {live ? "Open" : "Sealed"}
                    </span>
                    <time dateTime={g.block_time}>{ago(g.block_time)}</time>
                  </div>
                  <div className="block-height">{int(g.height)}</div>
                  <Sigil className="block-sigil" fingerprint={g.fingerprint} />
                  <dl className="block-meta">
                    <dt>Fingerprint</dt>
                    <dd>{g.fingerprint ? shortHash(g.fingerprint, 5, 4) : "Pending"}</dd>
                    <dt>Coins</dt>
                    <dd>{int(g.coin_count)}</dd>
                  </dl>
                  <Link href={`/generation/${g.height}`} className="block-link" aria-label={`Generation ${g.height}`} />
                </li>
              );
            })}
          </ol>
        )}
        {gens.length === 36 && (
          <div style={{ marginTop: "2rem", display: "flex", justifyContent: "center" }}>
            <Link className="btn btn-ghost" href={`/generations?before=${gens[gens.length - 1].height}`}>
              Older generations
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
