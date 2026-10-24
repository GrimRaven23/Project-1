/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Keep the database drivers out of the webpack bundle. Bundling them breaks
  // PGlite's import.meta.url-based WASM resolution (ERR_INVALID_ARG_TYPE at
  // runtime) and pg's native module loading; both must resolve as real Node
  // modules from node_modules.
  serverExternalPackages: ["@electric-sql/pglite", "pg"],
  headers: async () => {
    return [
      {
        source: "/(.*)",
        headers: [
          {
            key: "X-Frame-Options",
            value: "DENY",
          },
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
