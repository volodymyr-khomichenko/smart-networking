import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async headers() {
    const noIndex = { key: "X-Robots-Tag", value: "noindex, nofollow" };
    return [{
      source: process.env.VERCEL_ENV === "preview" ? "/:path*" : "/auth/:path*",
      headers: [noIndex],
    }];
  },
};

export default nextConfig;
