import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  // The SDK's source, so this tests what's in the repo rather than a stale build.
  resolve: { alias: { '@yetiswap/sdk': fileURLToPath(new URL('../src/index.ts', import.meta.url)) } },
});
