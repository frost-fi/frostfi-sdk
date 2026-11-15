/** @type {import('next').NextConfig} */
export default {
  reactStrictMode: true,
  // Lets a second build (the demo) live beside the main one.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  images: { unoptimized: true },
  agentRules: false,
  allowedDevOrigins: ['127.0.0.1'],
};
