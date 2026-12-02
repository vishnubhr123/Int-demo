/**
 * FilePreview — barrel export.
 *
 * React-only component (no Web Component wrapper). Rationale: FilePreview
 * composes the Drawer (which portals a dialog to document.body) and renders
 * PDFs via react-pdf / pdf.js, whose worker and CSS layers do not work inside
 * a Shadow DOM boundary. Wrapping it as a Custom Element would add no value,
 * so it ships React-only per project-conventions.md §2 (composite component
 * exception).
 *
 * @since 0.3.0
 */
export { FilePreview } from './FilePreview';
export type {
  FilePreviewProps,
  FallbackReason,
  PdfRendererProps,
  ImageRendererProps,
  FallbackViewProps,
  PreviewControlsProps,
} from './types';
export {
  getFileRenderMode,
  getFallbackReason,
  RENDER_SIZE_CAP_BYTES,
  RENDER_PAGE_CAP,
  RENDERABLE_PDF_TYPES,
  RENDERABLE_IMAGE_TYPES,
} from './types';
export { usePreviewState } from './usePreviewState';
export type { PreviewState, PreviewActions } from './usePreviewState';
export { setPdfWorkerSrc, ensurePdfWorker } from './pdfWorker';
