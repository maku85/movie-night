import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The local environment (tests/local) sets this so its dev server does not collide with a
  // normal `pnpm dev`: Next allows one dev server per build directory.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  images: {
    // Posters and provider logos are served by TMDB's CDN; the logo for the credits is on its site.
    remotePatterns: [
      { protocol: "https", hostname: "image.tmdb.org", pathname: "/t/p/**" },
      { protocol: "https", hostname: "www.themoviedb.org", pathname: "/assets/**" },
    ],
  },
  async redirects() {
    return [
      // Older address of the screening page; a config redirect answers 308 without rendering.
      { source: "/admin/screening", destination: "/admin/selections", permanent: true },
    ];
  },
  async headers() {
    return [
      {
        // The token is in the URL: keep it out of Referer headers and caches.
        source: "/invite/:path*",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "Cache-Control", value: "no-store" },
        ],
      },
    ];
  },
};

export default nextConfig;
