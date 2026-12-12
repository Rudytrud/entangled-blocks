import type { Metadata } from "next";
import { Discover } from "@/components/Discover";
import { LiveProvider } from "@/components/live";
import { config } from "@/lib/config";
import { discover } from "@/lib/discover";
import { getStatus, listGenerations } from "@/lib/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Discover coins",
  description: "Every memecoin launched through QBLOCKS: market cap, price, change, volume and the Bitcoin generation it joined.",
};

export default async function ExplorePage() {
  let initial = { status: null as Awaited<ReturnType<typeof getStatus>> | null, generations: [] as Awaited<ReturnType<typeof listGenerations>>, coins: [] as Awaited<ReturnType<typeof discover>>["coins"], error: null as string | null };
  if (!config.hasDatabase) initial.error = "Live data is not configured on this deployment.";
  else {
    try {
      const [status, generations, d] = await Promise.all([getStatus(), listGenerations(2), discover({ limit: 50 })]);
      initial = { status, generations, coins: d.coins, error: null };
    } catch {
      initial.error = "Live data is temporarily unavailable.";
    }
  }
  return (
    <LiveProvider initial={initial}>
      <div className="page">
        <div className="wrap">
          {initial.error && <p className="notice notice-warn" style={{ marginBottom: "1.5rem" }}>{initial.error}</p>}
          <Discover initial={initial.coins} limit={50} full headingLevel={1} />
        </div>
      </div>
    </LiveProvider>
  );
}
