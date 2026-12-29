import type { NextConfig } from "next";

const config: NextConfig = {
  poweredByHeader: false,
  // A self-contained server in .next/standalone, for a small container image.
  output: "standalone",
  // Tells a browser that still runs the previous version to reload, instead of
  // mixing two versions during a rolling update.
  deploymentId: process.env.DEPLOYMENT_VERSION || undefined,
};
export default config;
