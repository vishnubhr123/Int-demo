# FilePreview

A domain-agnostic, read-only file previewer (PDF + image). The consumer fetches a presigned URL and
passes it via props; `FilePreview` decides how to render it — multi-page PDF (via react-pdf / pdf.js),
image (native `<img>`), or a download-only fallback.

It supports two presentations via the `presentation` prop:
- `'drawer'` (default) — a resizable, side-attached `Drawer` with its own header/close chrome and scrim.
- `'inline'` — renders directly into the parent container (fills its box) with a lightweight header,
  for split-screen layouts where the parent owns placement and width. Set `showInlineClose` to render
  a close (×) button in the inline header.

```tsx
import { FilePreview } from '@procurementpartners/lp-ui-components/FilePreview';

<FilePreview
  open={isOpen}
  url={presignedUrl}
  fileName="invoice-1024.pdf"
  contentType="application/pdf"
  fileSizeBytes={482191}
  isLoading={false}
  error={null}
  onClose={() => setOpen(false)}
  onDownload={() => downloadFile()}
/>
```

## Render decision

| Input | Result |
|-------|--------|
| `application/pdf`, ≤ 20 MB, ≤ 100 pages, not password-protected | Multi-page pdf.js render with zoom / rotate / fit / page-nav |
| `image/png` \| `image/jpeg` \| `image/gif` \| `image/webp`, ≤ 20 MB | Native image render with zoom / rotate |
| Anything else (oversized, too many pages, password-protected, unsupported, missing) | Download-only fallback panel |

Size cap (`RENDER_SIZE_CAP_BYTES` = 20 MB) and page cap (`RENDER_PAGE_CAP` = 100) are exported from
the barrel alongside `getFileRenderMode` / `getFallbackReason` for consumers that want to pre-compute
the render decision.

## FR-08 foundation — read before extending

This component is the **reusable render core** that FR-08 (the "Extraction Review" bounding-box PDF
viewer) is intended to build on top of. The PDF path deliberately uses **react-pdf / pdf.js** rather
than a native `<iframe>` precisely because FR-08 needs per-page geometry to position
confidence-tinted bounding boxes over the document — something an `<iframe>` cannot expose. Do not
swap the PDF renderer for an iframe; it would dead-end the FR-08 overlay work.

The FR-08 layer (bounding-box overlay, two-way PDF↔field linking, box visibility toggle, split-view
shell) is **not** part of this component yet. It belongs here in `lp-ui-components` as new
presentation primitives built on this core; the confidence thresholds, persona suppression rules,
and coordinate mapping stay in `LP.Invoice.UI`.

## pdf.js worker

react-pdf (pdf.js) parses PDFs in a Web Worker whose source must be set before any PDF is opened.
This is configured automatically in `pdfWorker.ts` with the following resolution order:

1. An explicit source set via `setPdfWorkerSrc(...)` (highest priority).
2. The **locally bundled** worker, resolved from `pdfjs-dist` via
   `new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url)`. Both Vite and Webpack 5 emit
   this as a first-party asset — no CDN, no cross-origin cold-load.
3. The unpkg CDN (last-resort fallback only, preserves prior behavior).

The local-bundle default (step 2) is the fix for the slow first-preview cold-load reported in
IMA-1029: the worker ships with the app instead of being fetched from unpkg at runtime.

If your bundler does not resolve the bundled worker automatically (or you self-host it), override
the source once before the previewer mounts:

```ts
import { setPdfWorkerSrc } from '@procurementpartners/lp-ui-components/FilePreview';

setPdfWorkerSrc('/assets/pdf.worker.min.mjs'); // must match the installed pdfjs-dist version
```

The worker version must always match the installed `pdfjs-dist` version.

> **Version pin (required).** `pdfjs-dist` is pinned in `package.json` to the **exact** version
> `react-pdf` depends on (check `node_modules/react-pdf/package.json` → `dependencies.pdfjs-dist`).
> A loose range (e.g. `^6`) lets npm install a newer major than react-pdf expects; the worker then
> fails with "API version does not match Worker version" and the PDF is stuck on "Loading PDF...".
> When bumping `react-pdf`, re-check and re-pin `pdfjs-dist` to its new matching version.

## Dependencies

- `react-pdf` — PDF rendering (Document / Page components)
- `pdfjs-dist` — underlying pdf.js engine + worker
- `Drawer`, `Button`, `Icon`, `Tooltip` — internal lp-ui-components primitives

## Why React-only (no Web Component)

`FilePreview` ships React-only — no Custom Element wrapper. It composes `Drawer` (which portals a
dialog to `document.body`) and renders PDFs via pdf.js, whose worker and CSS layers do not function
inside a Shadow DOM boundary. Wrapping it as a Web Component would add no value, so it falls under the
composite-component exception in `project-conventions.md` §2.

## Sub-components (internal)

| File | Responsibility |
|------|----------------|
| `FilePreview.tsx` | Drawer shell + orchestration (render-mode decision, state reset) |
| `PdfRenderer.tsx` | Multi-page pdf.js render + IntersectionObserver page tracking |
| `ImageRenderer.tsx` | Image render with CSS zoom / rotation transforms |
| `PreviewControls.tsx` | Toolbar (filename, download, page indicator, zoom, rotate, fit) |
| `PdfPages.tsx` | Shared pdf.js page renderer + visible-page tracking hook, used by `PdfRenderer` and by `PdfViewerWithBoundingBoxes` (worker setup, `<Document>`/`<Page>`, text-layer CSS, load/password errors). Fix PDF rendering bugs here, once. |
| `ZoomControl.tsx` | `NN%` chip that opens a 50%–200% slider popover (shared with `PdfViewerWithBoundingBoxes`); collapses to Zoom in / Zoom out rows in the ⋮ menu on narrow toolbars |
| `FallbackView.tsx` | Download-only panel with reason message |
| `usePreviewState.ts` | Zoom / rotation / page / fit state hook |
| `types.ts` | Props, `FallbackReason`, render-mode helpers, caps |
