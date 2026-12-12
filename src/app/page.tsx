import { after } from "next/server";
import { Hero } from "@/components/coin/Hero";
import { LiveGeneration } from "@/components/LiveGeneration";
import { Timeline } from "@/components/Timeline";
import { Discover } from "@/components/Discover";
import { Technology } from "@/components/Technology";
import { Closing } from "@/components/Closing";
import { LiveProvider, type Coin } from "@/components/live";
import { config } from "@/lib/config";
import { discover } from "@/lib/discover";
import { maybeCatchUp } from "@/lib/generations";
import { getStatus, listGenerations, type GenerationRow, type Status } from "@/lib/queries";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function load(): Promise<{ status: Status | null; generations: GenerationRow[]; coins: Coin[]; error: string | null }> {
  if (!config.hasDatabase) return { status: null, generations: [], coins: [], error: "Live data is not configured on this deployment." };
  try {
    // Catch-up (only when the worker is quiet) runs after the response, never in the request path.
    after(() => maybeCatchUp().catch((e) => console.error("catch-up failed", e)));
    const [status, generations, d] = await Promise.all([getStatus(), listGenerations(16), discover({ limit: 12 })]);
    return { status, generations, coins: d.coins, error: null };
  } catch (e) {
    console.error("home load", e);
    return { status: null, generations: [], coins: [], error: "Live data is temporarily unavailable." };
  }
}

export default async function Home() {
  const initial = await load();
  return (
    <LiveProvider initial={initial}>
      <Hero />
      <LiveGeneration />
      <Timeline />
      <Discover initial={initial.coins.slice(0, 8)} limit={8} />
      <Technology />
      <Closing />
    </LiveProvider>
  );
}
