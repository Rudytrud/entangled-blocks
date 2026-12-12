import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["pg", "opentimestamps"],
  images: { unoptimized: true },
  poweredByHeader: false,
  // One source of truth for the network: the browser sees the same value the server uses.
  env: {
    NEXT_PUBLIC_SOLANA_NETWORK: process.env.SOLANA_NETWORK === "mainnet" ? "mainnet" : "devnet",
    NEXT_PUBLIC_DEMO_MODE: process.env.DEMO_MODE === "1" ? "1" : "0",
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

export default nextConfig;
