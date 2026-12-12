import { Stage } from "@/components/stage/Stage";
import { HowItWorks } from "@/components/HowItWorks";
import { Explorer } from "@/components/Explorer";
import { Verification } from "@/components/Verification";
import { Closing } from "@/components/Closing";
import { LiveProvider, type Coin } from "@/components/live";
import { config } from "@/lib/config";
import { maybeCatchUp } from "@/lib/generations";
import { after } from "next/server";
import { marketFor } from "@/lib/market";
import { getStatus, listGenerations, recentTokens, type GenerationRow, type Status } from "@/lib/queries";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function load(): Promise<{ status: Status | null; generations: GenerationRow[]; coins: Coin[]; error: string | null }> {
  if (!config.hasDatabase) return { status: null, generations: [], coins: [], error: "Live data is not configured on this deployment." };
  try {
    // Catch-up (only when the worker is quiet) runs after the response, never in the request path.
    after(() => maybeCatchUp().catch(() => {}));
    const [status, generations, tokens] = await Promise.all([getStatus(), listGenerations(16), recentTokens(12)]);
    const market = await marketFor(tokens.map((t) => t.mint));
    return {
      status,
      generations,
      coins: tokens.map((t) => ({ ...t, market: market.get(t.mint) ?? null })),
      error: null,
    };
  } catch (e) {
    console.error("home load", e);
    return { status: null, generations: [], coins: [], error: "Live data is temporarily unavailable." };
  }
}

export default async function Home() {
  const initial = await load();
  const sample = initial.generations.find((g) => g.fingerprint) ?? initial.generations[0];
  return (
    <LiveProvider initial={initial}>
      <Stage />
      {/* The scroll sequence ends with the cells lined up as a chain, which hands off to the live explorer. */}
      <Explorer />
      <HowItWorks sample={sample ? { blockHash: sample.block_hash, quantum: sample.value_hex, fingerprint: sample.fingerprint } : null} />
      <Verification />
      <Closing />
    </LiveProvider>
  );
}
