import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  images: {
    // Event banners and organizer logos are on Cloudinary, which also resizes them (lib/image-loader.ts).
    loader: "custom",
    loaderFile: "./src/lib/image-loader.ts",
    remotePatterns: [{ protocol: "https", hostname: "res.cloudinary.com" }],
  },
  // Only the ticket embed (/embed, which sends no frame rule) may be shown inside another site's
  // frame. Everything else refuses, so no
  // site can lay a CronTicket page (a sign-in, a checkout) under a disguise and steer clicks on it.
  async headers() {
    return [
      {
        source: "/((?!embed(?:/|$)).*)",
        headers: [
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "X-Frame-Options", value: "DENY" },
        ],
      },
    ];
  },
  experimental: {
    // Dev only: where something on the machine drops WebSocket data, pages never hydrate while
    // waiting for this channel. Off, the same debug data is sent inside the page.
    reactDebugChannel: false,
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
