import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // sharp is a native module; keep it out of the bundle.
  serverExternalPackages: ["sharp"],
  poweredByHeader: false,
  // The frame is a plain static page (public/frame) so it runs on old Android WebViews.
  async rewrites() {
    return [{ source: "/frame", destination: "/frame/index.html" }];
  },
  async headers() {
    const noCache = [{ key: "Cache-Control", value: "no-cache" }];
    return [
      { source: "/frame-sw.js", headers: noCache },
      { source: "/frame", headers: noCache },
      { source: "/frame/:path*", headers: noCache },
    ];
  },
};

export default nextConfig;
