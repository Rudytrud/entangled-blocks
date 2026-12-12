"use client";

import { CoinTable } from "./Explorer";
import type { Coin } from "./live";

export function CoinTableStatic({ coins }: { coins: Coin[] }) {
  return <CoinTable coins={coins} emptyAction={false} showBlock={false} />;
}
