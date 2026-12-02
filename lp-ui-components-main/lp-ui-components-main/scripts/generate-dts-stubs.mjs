/**
 * generate-dts-stubs.mjs
 *
 * After `tsc` emits declarations into `dist/` with the original folder structure,
 * this script generates flat stub `.d.ts` files (e.g. `dist/Button.d.ts`) that
 * re-export from the nested path. This makes `package.json#exports["./<Name>"].types`
 * resolve correctly for consumers using `moduleResolution: "bundler"`.
 *
 * Run as part of the build: `node scripts/generate-dts-stubs.mjs`
 */
import { readdirSync, writeFileSync, existsSync } from 'node:fs';
import { resolve, join } from 'node:path';

const DIST = resolve(import.meta.dirname, '..', 'dist');
const ATOMS = join(DIST, 'components', 'atoms');
const MOLECULES = join(DIST, 'components', 'molecules');
const ORGANISMS = join(DIST, 'components', 'organisms');

function generateStubs(baseDir) {
  if (!existsSync(baseDir)) return;
  for (const name of readdirSync(baseDir)) {
    const nested = join(baseDir, name, 'index.d.ts');
    if (!existsSync(nested)) continue;

    const stubPath = join(DIST, `${name}.d.ts`);
    if (existsSync(stubPath)) continue; // don't overwrite real files

    const relativePath = `./${nested.slice(DIST.length + 1).replace(/\\/g, '/').replace(/\.d\.ts$/, '')}`;
    writeFileSync(stubPath, `export * from '${relativePath}';\n`);
  }
}

generateStubs(ATOMS);
generateStubs(MOLECULES);
generateStubs(ORGANISMS);

console.log('✓ Generated flat .d.ts stubs for component exports');
