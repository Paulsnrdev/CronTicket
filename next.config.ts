import type { NextConfig } from "next";

const dev = process.env.NODE_ENV !== "production";

// Where a page may load things from. Scripts allow inline code because Next.js writes some into
// every page, and the per-request nonce that would avoid it switches off the cached page shells
// (Next's CSP guide). The rest is narrow: our own origin, Cloudinary (images, and uploads straight
// from the browser), Google Maps' venue frame, and forms that hand over to Paystack or Google
// sign-in. Development adds what the dev server needs.
const CSP = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://res.cloudinary.com",
  "font-src 'self' data:",
  `connect-src 'self' https://api.cloudinary.com${dev ? " ws: wss:" : ""}`,
  "frame-src 'self' https://www.google.com",
  "media-src 'self' blob:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self' https://checkout.paystack.com https://accounts.google.com",
].join("; ");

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
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          // Order and ticket links carry their key in the URL: other sites get the origin only.
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          // The scanner needs the camera; nothing needs the microphone or location.
          { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
        ],
      },
      // Only the ticket embed may be shown inside another site's frame. Everything else refuses, so
      // no site can lay a CronTicket page (a sign-in, a checkout) under a disguise and steer clicks.
      {
        source: "/((?!embed(?:/|$)).*)",
        headers: [
          { key: "Content-Security-Policy", value: `${CSP}; frame-ancestors 'none'` },
          { key: "X-Frame-Options", value: "DENY" },
        ],
      },
      { source: "/embed/:path*", headers: [{ key: "Content-Security-Policy", value: CSP }] },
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
