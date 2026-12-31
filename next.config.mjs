/** @type {import('next').NextConfig} */
const nextConfig = {
  distDir: process.env.MIT_PREVIEW === "1" ? ".next-preview" : ".next",
  // Performance: Enable Gzip compression
  compress: true,
  // Security: Hide Next.js header
  poweredByHeader: false,
  // Strict Mode for better development practices
  reactStrictMode: true,
  // Compiler: Use SWC for minification
  swcMinify: true,

  // Production Optimizations
  compiler: {
    // Remove console.log in production for cleaner performance
    removeConsole: process.env.NODE_ENV === "production",
  },

  // Asset Optimization
  experimental: {
    // Preview builds share the machine with test browsers: one worker keeps their memory small.
    ...(process.env.MIT_PREVIEW === "1" ? { cpus: 1, webpackBuildWorker: false } : {}),
    // Tree shake heavy libraries
    optimizePackageImports: [
      "lucide-react",
    ],
  },

  webpack: (config, { isServer }) => {
    // Enable WebAssembly
    config.experiments = {
      ...config.experiments,
      asyncWebAssembly: true,
      layers: true,
    };

    // Fix for WASM in Next.js
    if (!isServer) {
      config.output.webassemblyModuleFilename = "static/wasm/[modulehash].wasm";
    }

    return config;
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          {
            key: "Cross-Origin-Opener-Policy",
            value: "same-origin",
          },
          {
            key: "Cross-Origin-Embedder-Policy",
            value: "require-corp",
          },
          // COEP=require-corp rejects same-origin sub-resources that don't
          // declare an embedding policy. Static assets in /public (logo,
          // favicon, the static-fallback render) and Next.js's optimized
          // image responses both go through this header rule, so a single
          // CORP=same-origin declaration unblocks every same-origin embed.
          {
            key: "Cross-Origin-Resource-Policy",
            value: "same-origin",
          },
        ],
      },
      {
        // Models, light and pictures: a phone keeps them for an hour without asking, then for a week shows
        // what it has while it checks for a newer one. Asking first held up every chapter on a slow connection.
        source: "/:folder(models|light|img|music|wasm)/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=3600, stale-while-revalidate=604800" }],
      },
    ];
  },
};

export default nextConfig;
