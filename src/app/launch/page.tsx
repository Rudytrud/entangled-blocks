import type { Metadata } from "next";
import { config } from "@/lib/config";
import { getStatus } from "@/lib/queries";
import { LaunchForm } from "./LaunchForm";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Launch a Coin",
  description: "Launch a Pump.fun memecoin on Solana into the current QBLOCKS generation, opened by the latest Bitcoin block.",
};

export default async function LaunchPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? null;
  let tip = null;
  if (config.hasDatabase) {
    try {
      tip = (await getStatus()).tip;
    } catch {
      tip = null;
    }
  }
  return (
    <div className="page">
      <div className="wrap">
        <header style={{ maxWidth: "46rem" }}>
          <h1 className="h1">Launch into the next generation.</h1>
          <p className="lead" style={{ marginTop: "1.25rem", maxWidth: "46ch" }}>
            A standard Pump.fun coin on Solana. It joins the generation that is open when its transaction lands, which is the latest
            Bitcoin block&apos;s unless a new block arrives first.
          </p>
        </header>
        <LaunchForm
          enabled={config.launchesEnabled && config.hasDatabase}
          network={config.solanaNetwork}
          demo={config.demoMode}
          draft={one(sp.draft)}
          draftBuy={one(sp.buy)}
          initialGen={tip ? { height: tip.height, fingerprint: tip.fingerprint, quantum_status: tip.quantum_status, block_time: tip.block_time } : null}
        />
      </div>
    </div>
  );
}
