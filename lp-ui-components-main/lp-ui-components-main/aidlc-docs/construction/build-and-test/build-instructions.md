# Build Instructions — Icon Expansion

## Prerequisites
- **Build Tool**: Vite 8 + TypeScript 6
- **Dependencies**: `@fortawesome/fontawesome-pro ^7.2.0` (already installed)
- **Node.js**: >=18
- **System Requirements**: macOS/Linux, 4GB RAM

## Build Steps

### 1. Install Dependencies
```bash
npm install
```

### 2. Type Check
```bash
npx tsc --noEmit
```
Expected: 0 errors.

### 3. Build Library
```bash
npm run build
```
This runs: `rm -rf dist && tsc && vite build && vite build --config vite.config.iife.ts`

### 4. Verify Build Success
- **Expected Output**: `✓ built in ~3s`
- **Build Artifacts**:
  - `dist/Icon.js` / `dist/Icon.cjs` — React component (< 1KB)
  - `dist/IconWebComponent-*.js` / `.cjs` — Web Component with embedded FA CSS (~240KB / 47KB gzip)
  - `dist/icon.register.js` / `.cjs` — Side-effect registration entry
  - `dist/index.js` / `.cjs` — Barrel export
- **Acceptable Size**: IconWebComponent chunk is ~240KB (47KB gzip) because it embeds FA's icon class definitions as a string for Shadow DOM injection. This is expected.

## Troubleshooting

### Build Fails with CSS Import Errors
- **Cause**: Vite `?raw` suffix not recognized
- **Solution**: Ensure Vite 8+ is installed. The `?raw` import suffix is a built-in Vite feature.

### IconWebComponent Chunk is 6MB+
- **Cause**: Using `?inline` instead of `?raw` — Vite is inlining font binaries as data URIs
- **Solution**: Ensure `injectFA.ts` uses `?raw` suffix on CSS imports (not `?inline`)

### Font Awesome CSS Not Found
- **Cause**: `@fortawesome/fontawesome-pro` not installed
- **Solution**: `npm install @fortawesome/fontawesome-pro@^7.2.0` (requires FA Pro license token in `.npmrc`)
