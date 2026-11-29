import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Native / asset packages must not be bundled (CLAUDE.md section 13):
  // pdfkit needs its .afm font files on disk; better-sqlite3 is a native addon.
  serverExternalPackages: ["better-sqlite3", "pdfkit"],
  // cacheComponents / partialPrefetching from the Next 16 template are left off:
  // with them on, `export const dynamic = 'force-dynamic'` is not allowed, and
  // CLAUDE.md relies on it for DB-reading pages. See docs/DECISIONS.md.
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
