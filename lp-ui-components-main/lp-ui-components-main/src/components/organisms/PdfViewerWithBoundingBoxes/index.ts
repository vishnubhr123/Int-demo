/**
 * PdfViewerWithBoundingBoxes — barrel export (organism).
 *
 * Matches the design-system contract
 * (components/molecules/pdf-viewer-with-bounding-boxes.yaml): a PDF viewer with
 * clickable confidence bounding boxes, plus the DocumentReviewSplitView shell.
 *
 * @since 0.3.0
 */
export { PdfViewerWithBoundingBoxes } from './PdfViewerWithBoundingBoxes';
export { DocumentReviewSplitView } from './DocumentReviewSplitView';
export type {
  PdfViewerWithBoundingBoxesProps,
  DocumentReviewSplitViewProps,
  PdfBoundingBox,
  PdfBoundingBoxTone,
  PdfDocumentOption,
  PdfViewerState,
  PdfPageFit,
  ToolbarAction,
} from './types';
