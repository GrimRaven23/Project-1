/** @type {import('next').NextConfig} */

// F-SEC-01: Content-Security-Policy + HSTS (added 2026-10-24).
//
// Verified facts that shaped this policy:
//  - the codebase loads NO external URLs (grep https:// in src/ = 0 hits),
//    no <img src>, no next/font, no dangerouslySetInnerHTML — so 'self' is
//    sufficient for scripts, styles, fonts, images and XHR;
//  - Next.js App Router emits inline bootstrap/RSC <script> tags, so a
//    nonce-based strict policy needs middleware plumbing — kept as a
//    documented follow-up rather than risk a page-breaking half-implementation;
//  - dev must keep eval + websocket origins or `next dev` HMR breaks (the
//    overhaul already has three F-DX-01 incidents — no new DX regressions);
//  - upgrade-insecure-requests / HSTS are production-only: over plain
//    http://localhost they are at best ignored and at worst rewrite dev
//    asset URLs to https.
const isDev = process.env.NODE_ENV !== "production";

const contentSecurityPolicy = [
  "default-src 'self'",
  // 'unsafe-inline' for scripts: required by Next's inline RSC bootstrap
  // (see note above — nonce migration is a tracked follow-up).
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  // Next.js injects inline styles; styled-jsx requires 'unsafe-inline'.
  "style-src 'self' 'unsafe-inline'",
  `connect-src 'self'${isDev ? " ws: wss:" : ""}`,
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(isDev ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  // Production only; browsers ignore HSTS on plain http, but scoping it
  // keeps the dev server completely unaffected.
  ...(isDev
    ? []
    : [
        {
          key: "Strict-Transport-Security",
          value: "max-age=31536000; includeSubDomains",
        },
      ]),
];

const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // F-DX-02: keep test/runtime artifacts out of the dev watcher.
  //
  // `next dev` watches the whole project root. PGLite writes its WAL into
  // `.data/` and Playwright drops traces into `test-results/` *while an E2E
  // run is in progress* — every such write used to invalidate webpack and
  // emit a Fast Refresh hot-update mid-test, which can cancel a page's
  // in-flight data loads (observed: the case workspace wedged on its
  // "Loading case…" spinner after both API responses had already been
  // served). Production builds are unaffected; this is dev-only DX hygiene.
  // The schema only allows `pollIntervalMs` at the top level, so the
  // ignore patterns are merged in through the webpack hook below.
  webpack: (config, { dev }) => {
    if (dev) {
      config.watchOptions = {
        ...config.watchOptions,
        ignored: [
          "**/.data/**",
          "**/test-results/**",
          "**/playwright-report/**",
          "**/*.tsbuildinfo",
        ],
      };
    }
    return config;
  },
  // Keep the database drivers out of the webpack bundle. Bundling them breaks
  // PGlite's import.meta.url-based WASM resolution (ERR_INVALID_ARG_TYPE at
  // runtime) and pg's native module loading; both must resolve as real Node
  // modules from node_modules.
  serverExternalPackages: ["@electric-sql/pglite", "pg"],
  headers: async () => {
    return [
      {
        source: "/(.*)",
        headers: securityHeaders,
      },
    ];
  },
};

export default nextConfig;
