import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';

/**
 * lp-ui-components — IIFE build for plain HTML <script> consumers.
 *
 * This build INLINES React and ReactDOM so Web Components work
 * without any bundler or import maps.
 *
 * Usage:
 *   <script src="dist/lp-ui-common.global.js"></script>
 *   <lp-button variant="primary">Save</lp-button>
 *
 * Run: npx vite build --config vite.config.iife.ts
 *
 * NOTE: To revert, simply delete this file and remove the
 * "build:iife" script from package.json.
 */
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');

  return {
  define: {
    '__AG_GRID_LICENSE_KEY__': JSON.stringify(
      env.VITE_AG_GRID_LICENSE_KEY ?? ''
    ),
  },
  plugins: [react()],
  resolve: {
    alias: {
      'lp-ui-components': resolve(__dirname, 'src'),
    },
  },
  build: {
    lib: {
      entry: resolve(__dirname, 'src/global.ts'),
      name: 'LPUIControls',
      formats: ['iife'],
      fileName: () => 'lp-ui-common.global.js',
    },
    rollupOptions: {
      // DO NOT externalize React — it must be bundled for <script> usage
      output: {
        globals: {},
      },
    },
    outDir: 'dist/global',
    emptyDirBeforeWrite: false, // Don't wipe the ES/CJS outputs
  },
  };
});
