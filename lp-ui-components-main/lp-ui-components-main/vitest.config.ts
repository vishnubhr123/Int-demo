import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      'lp-ui-components': resolve(__dirname, 'src'),
    },
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: './src/test-setup.ts',
    // Registering the full AG Grid Enterprise module set makes each grid heavier to construct.
    // Running many grid-heavy test files in parallel starves grid creation, so `waitFor`s flake
    // under load. Run test files one at a time (tests within a file still run normally) and give
    // grid-creation waits headroom. This is test-scheduling only — it does not touch any shipped
    // code or the build (vite build does not read this config).
    testTimeout: 20_000,
    fileParallelism: false,
    // This library's tests live under src/. The vendored design-system/ folder
    // is a read-only reference and ships its own Node-runtime tests
    // (import 'node:test'), which must not be picked up by this Vite/jsdom run.
    include: ['src/**/*.{test,spec}.{ts,tsx}'],
    exclude: ['node_modules/**', 'dist/**', 'design-system/**'],
  },
});
