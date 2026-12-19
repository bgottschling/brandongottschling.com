// next.config.ts
import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";

const nextConfig: NextConfig = {
  transpilePackages: ["framer-motion"],

  /* Pin the workspace root so git worktrees (which carry their own lockfile
     and node_modules) don't resolve modules against the parent checkout. */
  turbopack: { root: process.cwd() },

  /* Hide "X-Powered-By: Next.js" — minor security hygiene */
  poweredByHeader: false,

  /* Serve AVIF (smaller) before WebP for next/image */
  images: { formats: ["image/avif", "image/webp"] },

  /* Allow preview tools to reach /_next/* without cross-origin warnings */
  allowedDevOrigins: ["127.0.0.1"],

  /* Renamed content slugs: keep old links and search results working */
  async redirects() {
    return [
      {
        source: "/research/proposal-persuasion-psychology-and-nlp-humanized",
        destination: "/research/proposal-persuasion-psychology-and-nlp",
        permanent: true,
      },
    ];
  },

  async headers() {
    // Nothing on the site loads images, scripts or data from other origins
    // (Vercel Analytics is served from this origin), so production allows only
    // 'self'. That also means injected markup couldn't send data anywhere.
    // 'unsafe-inline' scripts stay: Next.js inlines its bootstrap scripts, and
    // nonces would force every page to render per request.
    const csp = [
      "default-src 'self'",
      `img-src 'self' data:${isDev ? " blob: https:" : ""}`,
      `script-src 'self' ${isDev ? "'unsafe-inline' 'unsafe-eval'" : "'unsafe-inline'"}`,
      "style-src 'self' 'unsafe-inline'",
      "font-src 'self' data:",
      `connect-src 'self'${isDev ? " https: ws:" : ""}`,
      "object-src 'none'",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self' https://brandongottschling.com https://www.brandongottschling.com",
      ...(isDev ? [] : ["upgrade-insecure-requests"]),
      // If you later register a service worker, you can add: "worker-src 'self'"
    ].join("; ");

    return [
      // Global security headers (you already had these)
      {
        source: "/(.*)",
        headers: [
          { key: "Content-Security-Policy", value: csp },
          { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains; preload" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          // frame-ancestors covers current browsers; this covers older ones.
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
        ],
      },
      // Hard noindex for APIs
      {
        source: "/api/(.*)",
        headers: [
          { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive, nosnippet" },
          { key: "Cache-Control", value: "no-store" },
        ],
      },
      // Hard noindex for private card area
      {
        source: "/card(.*)",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      },
    ];
  },
};

export default nextConfig;
