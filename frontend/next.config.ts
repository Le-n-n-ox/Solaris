import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // No runtime CDN dependencies allowed (offline fallback): everything is bundled.
};

export default nextConfig;
