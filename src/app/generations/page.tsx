import type { Metadata } from "next";
import Link from "next/link";
import { BtcBadge, SearchIcon } from "@/components/Logo";
import { MiniCoin } from "@/components/MiniCoin";
import { config } from "@/lib/config";
import { int, shortHash, shortUtc } from "@/lib/format";
import { getStatus, listGenerations, searchGenerations, type GenerationRow, type Status } from "@/lib/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Explore generations",
  description: "Every Bitcoin block recorded by QBLOCKS, the generation it opened, its coins and its quantum fingerprint.",
};

type SP = Promise<{ before?: string; q?: string }>;

export default async function GenerationsPage({ searchParams }: { searchParams: SP }) {
  const { before, q } = await searchParams;
  const b = before && /^\d{1,9}$/.test(before) ? Number(before) : undefined;
  const query = (q ?? "").slice(0, 64).trim();
  let gens: GenerationRow[] = [];
  let status: Status | null = null;
  let error: string | null = config.hasDatabase ? null : "Live data is not configured on this deployment.";
  if (config.hasDatabase) {
    try {
      [gens, status] = await Promise.all([query ? searchGenerations(query, 36) : listGenerations(36, b), getStatus()]);
    } catch {
      error = "Generations are temporarily unavailable.";
    }
  }
  const tip = status?.tip ?? null;
  const fresh = status?.monitorLastSeen ? Date.now() - new Date(status.monitorLastSeen).getTime() < 15 * 60_000 : false;

  return (
    <div className="page">
      <div className="wrap">
        <header className="gen-explorer-head">
          <div>
            <h1 className="h1">Explore generations.</h1>
            <p className="lead" style={{ marginTop: "1.25rem" }}>
              One generation for every Bitcoin block since QBLOCKS started watching the chain. Select one to see its coins and verification record.
            </p>
          </div>
          <div className="net-card" aria-label="Bitcoin network status">
            <div className="row">
              <BtcBadge size={28} />
              Bitcoin network
              <span className={`pill ${fresh ? "pill-live" : "pill-warn"}`} style={{ marginLeft: "auto" }}>
                <span className={`dot ${fresh ? "dot-live" : "dot-warn"}`} aria-hidden="true" />
                {status ? (fresh ? "Live" : "Delayed") : "Unavailable"}
              </span>
            </div>
            <div className="nums">
              <div><div className="k">Current block</div><div className="v">{tip ? `#${int(tip.height)}` : "—"}</div></div>
              <div><div className="k">Coins in generation</div><div className="v">{tip ? int(tip.coin_count) : "—"}</div></div>
              <div><div className="k">Coins launched</div><div className="v">{status ? int(status.totalCoins) : "—"}</div></div>
            </div>
          </div>
        </header>

        <form className="filters" action="/generations" role="search">
          <label className="search" style={{ flexBasis: 420 }}>
            <SearchIcon />
            <span className="sr-only">Search generations</span>
            <input type="search" name="q" defaultValue={query} placeholder="Block height, block hash or fingerprint" inputMode="search" />
          </label>
          {query && <Link className="btn btn-ghost btn-sm" href="/generations">Clear search</Link>}
        </form>

        {error ? (
          <div className="empty" style={{ marginTop: "1.5rem" }}><p>{error}</p></div>
        ) : gens.length === 0 ? (
          <div className="empty" style={{ marginTop: "1.5rem" }}>
            <p>{query ? `No generation matches “${query}”. Search by height (e.g. ${tip ? int(tip.height) : "927408"}) or at least 6 characters of a hash.` : "No generations recorded yet. The first opens with the next Bitcoin block the monitor sees."}</p>
          </div>
        ) : (
          <table className="market-table gen-table" style={{ display: "table" }}>
            <caption className="sr-only">Generations, newest first</caption>
            <thead>
              <tr>
                <th scope="col">Generation</th>
                <th scope="col" className="hide-md">Opened</th>
                <th scope="col" className="r">Coins</th>
                <th scope="col" className="hide-md">Block hash</th>
                <th scope="col" className="hide-md">Fingerprint</th>
                <th scope="col" className="r">Status</th>
              </tr>
            </thead>
            <tbody>
              {gens.map((g) => {
                const active = !g.sealed_at;
                return (
                  <tr key={g.height}>
                    <td>
                      <div className="token-cell">
                        <MiniCoin active={active} size={36} className="coin-img" />
                        <span>
                          <Link href={`/generation/${g.height}`} className="tnum">#{int(g.height)}</Link>
                          <span className="faint small show-md">{shortUtc(g.opened_at)}</span>
                        </span>
                      </div>
                    </td>
                    <td className="hide-md faint">{shortUtc(g.opened_at)}</td>
                    <td className="r">{int(g.coin_count)}</td>
                    <td className="hide-md mono faint">{shortHash(g.block_hash, 8, 6)}</td>
                    <td className="hide-md mono" style={{ color: g.fingerprint ? "var(--orange-ink)" : "var(--ink-3)" }}>
                      {g.fingerprint ? shortHash(g.fingerprint, 8, 6) : "Pending"}
                    </td>
                    <td className="r">
                      <span className={`pill ${active ? "pill-active" : ""}`}>
                        {active && <span className="dot dot-live" aria-hidden="true" />}
                        {active ? "Active" : "Completed"}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}

        {!query && gens.length === 36 && (
          <p style={{ marginTop: "2rem", display: "flex", gap: "0.75rem" }}>
            {b !== undefined && <Link className="btn btn-ghost btn-sm" href="/generations">Newest</Link>}
            <Link className="btn btn-ghost btn-sm" href={`/generations?before=${gens[gens.length - 1].height}`}>Older generations</Link>
          </p>
        )}
      </div>
    </div>
  );
}
