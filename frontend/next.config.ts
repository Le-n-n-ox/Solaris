import type { NextConfig } from "next";

const BACKEND = process.env.SOLARIS_BACKEND_URL ?? "http://127.0.0.1:8000";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Lets a second build (e.g. a verification copy on another port) not clobber the running one.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // No runtime CDN dependencies allowed (offline fallback): everything is bundled.
  // Paystack's own checkout popup is the one exception (it only loads when paying).
  async rewrites() {
    return [
      // Same-origin proxy for payments: one ngrok tunnel to :3000 serves the
      // dashboard, /rider, /payment/callback AND the Paystack webhook. The proxy
      // streams the raw body unchanged, so the HMAC signature still verifies.
      { source: "/api/pay/:path*", destination: `${BACKEND}/payments/:path*` },
    ];
  },
};

export default nextConfig;
