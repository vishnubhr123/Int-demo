/**
 * pdf.js worker configuration for FilePreview.
 *
 * react-pdf (pdf.js) parses PDFs in a Web Worker. The worker source must be set
 * once before any PDF is opened. Historically this component pointed `workerSrc`
 * at a public CDN (unpkg), which cold-loads the worker over the network on first
 * preview — the dominant latency contributor to slow PDF preview (see IMA-1029).
 *
 * This module instead resolves the worker from the **locally bundled**
 * `pdfjs-dist` package by default, so the app's own bundler (Vite/Webpack) emits
 * the worker as a first-party asset — no third-party runtime dependency and no
 * cross-origin cold-load. Consumers whose bundler needs an explicit path can
 * override it with {@link setPdfWorkerSrc} before the previewer mounts.
 *
 * Resolution order:
 *   1. An explicit value set via {@link setPdfWorkerSrc} (highest priority).
 *   2. The locally bundled worker, resolved relative to this module.
 *   3. The unpkg CDN (last-resort fallback, preserves prior behavior).
 *
 * @since 0.3.0
 */
import { pdfjs } from 'react-pdf';

/** The unpkg CDN URL — retained only as a last-resort fallback. */
const CDN_WORKER_SRC = `//unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`;

let explicitWorkerSrc: string | null = null;
let configured = false;

/**
 * Override the pdf.js worker source.
 *
 * Call this once, before the previewer mounts, if your bundler does not resolve
 * the bundled worker automatically and you need to point at a self-hosted asset:
 *
 * ```ts
 * import { setPdfWorkerSrc } from '@procurementpartners/lp-ui-components/FilePreview';
 * setPdfWorkerSrc('/assets/pdf.worker.min.mjs');
 * ```
 *
 * @param src Absolute or app-relative URL to a pdf.js worker matching the
 *            installed `pdfjs-dist` version.
 * @since 0.3.0
 */
export function setPdfWorkerSrc(src: string): void {
  explicitWorkerSrc = src;
  configured = false; // re-apply on next ensurePdfWorker()
}

/**
 * Resolves the locally bundled worker URL relative to this module.
 * Both Vite and Webpack 5 understand `new URL(..., import.meta.url)` and emit
 * the worker as a first-party asset. Returns null if resolution throws (e.g. an
 * environment without `import.meta.url`), letting the caller fall back.
 *
 * IMPORTANT: the resolved worker's pdf.js version MUST equal the pdfjs-dist
 * version react-pdf calls into on the main thread, or pdf.js aborts with
 * "API version does not match Worker version" and the document never resolves.
 * This is guaranteed by pinning `pdfjs-dist` in package.json to the exact version
 * react-pdf depends on (see its `dependencies.pdfjs-dist`), so the single
 * top-level copy is the matched one.
 */
function resolveBundledWorkerSrc(): string | null {
  try {
    return new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();
  } catch {
    return null;
  }
}

/**
 * Ensures `pdfjs.GlobalWorkerOptions.workerSrc` is set before a PDF is opened.
 * Idempotent: runs the resolution once and no-ops thereafter (until a new
 * explicit src is provided via {@link setPdfWorkerSrc}).
 *
 * @since 0.3.0
 */
export function ensurePdfWorker(): void {
  if (configured) return;

  const src = explicitWorkerSrc ?? resolveBundledWorkerSrc() ?? CDN_WORKER_SRC;
  pdfjs.GlobalWorkerOptions.workerSrc = src;
  configured = true;
}
