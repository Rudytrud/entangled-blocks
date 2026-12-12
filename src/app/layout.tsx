import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import "./globals.css";
import { Nav } from "@/components/Nav";
import { Footer } from "@/components/Footer";
import { WalletProviders } from "@/components/WalletProviders";
import { config } from "@/lib/config";

const site = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(site),
  title: { default: "QBLOCKS · A new generation. Every Bitcoin block.", template: "%s · QBLOCKS" },
  description:
    "Quantum randomness connects Bitcoin blocks to unique generations of memecoins on Solana. Launch on Pump.fun into the open generation and verify every fingerprint.",
  applicationName: "QBLOCKS",
  openGraph: {
    title: "QBLOCKS",
    description: "A new generation. Every Bitcoin block. Quantum randomness connects Bitcoin blocks to generations of memecoins on Solana.",
    type: "website",
    url: site,
    siteName: "QBLOCKS",
  },
  twitter: {
    card: "summary_large_image",
    title: "QBLOCKS",
    description: "A new generation. Every Bitcoin block.",
    site: "@quantumbitblock",
  },
};

export const viewport: Viewport = {
  themeColor: "#F5F0EA",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable}${config.demoMode ? " demo" : ""}`}>
      <body>
        <a href="#main" className="skip-link">Skip to content</a>
        <WalletProviders>
          <Nav demo={config.demoMode} />
          <main id="main">{children}</main>
          <Footer />
        </WalletProviders>
      </body>
    </html>
  );
}
