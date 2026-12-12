import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import "./globals.css";
import { Nav } from "@/components/Nav";
import { Footer } from "@/components/Footer";
import { WalletProviders } from "@/components/WalletProviders";

const site = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(site),
  title: { default: "Entangled Blocks — Every block. A new beginning.", template: "%s · Entangled Blocks" },
  description: "A new generation of memecoins, born with every Bitcoin block. Launch on Pump.fun; every generation carries a quantum fingerprint you can verify.",
  openGraph: {
    title: "Entangled Blocks",
    description: "A new generation of memecoins, born with every Bitcoin block.",
    type: "website",
    url: site,
  },
  twitter: { card: "summary_large_image", title: "Entangled Blocks", description: "A new generation of memecoins, born with every Bitcoin block." },
  icons: { icon: "/icon.svg" },
};

export const viewport: Viewport = {
  themeColor: "#0A0A0A",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <body>
        <a href="#main" className="skip-link">Skip to content</a>
        <WalletProviders>
          <Nav />
          <main id="main">{children}</main>
          <Footer />
        </WalletProviders>
      </body>
    </html>
  );
}
