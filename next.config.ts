import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Lets phones on the local network (Wi-Fi 192.168.x.x) use the dev server, e.g. http://192.168.1.32:3001.
  // Development only: production builds are not affected.
  allowedDevOrigins: ['192.168.*.*'],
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
