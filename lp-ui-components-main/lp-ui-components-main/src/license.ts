/**
 * AG Grid Enterprise License — auto-applied at module load time.
 *
 * The license key is injected at build time via the `VITE_AG_GRID_LICENSE_KEY`
 * environment variable. Set this in your `.env` file for local dev or in CI
 * environment variables for production builds.
 *
 * Consumers of this library do NOT need to call any license function —
 * the key is embedded in the built bundle.
 *
 * @since 0.2.0
 * @module license
 * @internal
 */
import { LicenseManager } from 'ag-grid-enterprise';

declare const __AG_GRID_LICENSE_KEY__: string;

const AG_GRID_LICENSE_KEY: string =
  typeof __AG_GRID_LICENSE_KEY__ !== 'undefined'
    ? __AG_GRID_LICENSE_KEY__
    : (import.meta.env.VITE_AG_GRID_LICENSE_KEY as string | undefined) ?? '';

if (AG_GRID_LICENSE_KEY) {
  LicenseManager.setLicenseKey(AG_GRID_LICENSE_KEY);
}
