"use client";

import { ConnectionProvider, WalletProvider } from "@solana/wallet-adapter-react";
import { WalletModalProvider } from "@solana/wallet-adapter-react-ui";
import "@solana/wallet-adapter-react-ui/styles.css";
import { useMemo, type ReactNode } from "react";
import { OpenInWalletSheet } from "./OpenInWallet";

// Wallets are discovered through the Wallet Standard (Phantom, Solflare, Backpack, and mobile
// wallets' in-app browsers), so no wallet-specific adapters are bundled.
export function WalletProviders({ children }: { children: ReactNode }) {
  const endpoint = useMemo(
    () =>
      process.env.NEXT_PUBLIC_SOLANA_NETWORK === "mainnet"
        ? "https://api.mainnet-beta.solana.com"
        : "https://api.devnet.solana.com",
    [],
  );
  return (
    <ConnectionProvider endpoint={endpoint}>
      <WalletProvider wallets={[]} autoConnect>
        <WalletModalProvider>
          {children}
          <OpenInWalletSheet />
        </WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
  );
}
