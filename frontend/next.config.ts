import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "export",
  basePath: "/team-488-dealflow360",
  trailingSlash: true,
  images: {
    unoptimized: true,
  },
  typescript: {
    ignoreBuildErrors: false,
  },
};

export default nextConfig;
