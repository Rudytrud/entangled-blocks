import type { Metadata } from "next";
import { config } from "@/lib/config";
import { getStatus } from "@/lib/queries";
import { LaunchForm } from "./LaunchForm";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Launch a coin", description: "Launch a Pump.fun coin into the current Bitcoin generation." };

export default async function LaunchPage() {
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
        <header style={{ maxWidth: "44rem", marginBottom: "clamp(2.5rem, 6vh, 4rem)" }}>
          <h1 className="h2">Launch a coin.</h1>
          <p className="lead" style={{ marginTop: "1rem", maxWidth: "40ch" }}>
            A standard Pump.fun coin, born into the generation of the current Bitcoin block.
          </p>
        </header>
        <LaunchForm
          enabled={config.launchesEnabled && config.hasDatabase}
          network={config.solanaNetwork}
          initialGen={tip ? { height: tip.height, fingerprint: tip.fingerprint, quantum_status: tip.quantum_status, block_time: tip.block_time } : null}
        />
      </div>
    </div>
  );
}
