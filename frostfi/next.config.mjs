import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// The pnpm workspace root (sdk/), where node_modules and the lockfile live.
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** @type {import('next').NextConfig} */
export default {
  reactStrictMode: true,
  turbopack: { root },
  outputFileTracingRoot: root,
  // Lets a second build (the demo) live beside the main one.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  images: { unoptimized: true },
  // Never ship the local stack's test files with a deployed build.
  outputFileTracingExcludes: { '*': ['../playground/**', '../e2e/**'] },
  agentRules: false,
  allowedDevOrigins: ['127.0.0.1'],
};
