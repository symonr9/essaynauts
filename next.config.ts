import type { NextConfig } from "next";

const config: NextConfig = {
  output: "standalone",
  serverExternalPackages: ["better-sqlite3"],
  poweredByHeader: false,
  // A loopback server gains nothing from compression and it delays the first byte.
  compress: false,
  // Tests build into their own directory so they never replace a running development build.
  distDir: process.env.ESSAYNAUTS_DIST_DIR ?? ".next",
  outputFileTracingRoot: import.meta.dirname,
  // Addresses carry searches, and a development copy can hold a private library.
  logging: { incomingRequests: false },
  devIndicators: false,
};

export default config;
