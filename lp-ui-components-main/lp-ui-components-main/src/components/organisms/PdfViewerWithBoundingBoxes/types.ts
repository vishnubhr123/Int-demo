/**
 * Types for the PdfViewerWithBoundingBoxes organism and its DocumentReviewSplitView
 * shell, matching the design-system contract
 * (design-system: components/molecules/pdf-viewer-with-bounding-boxes.yaml).
 *
 * Geometry note: per the design-system `boxes` contract, box coordinates are
 * **percentages (0–100)** of the page, with a 1-based `page`. Consumers mapping
 * from an OCR engine (e.g. Veryfi, whose `bounding_box` is `[page0, x1, y1, x2, y2]`
 * normalized 0–1) convert in their adapter: `page0 + 1`, and multiply the 0–1
 * corners by 100 into `{ x, y, width: (x2-x1)*100, height: (y2-y1)*100 }`.
 *
 * @since 0.3.0
 */
import type { ReactNode } from 'react';
import type { ToolbarAction } from '../../molecules/FilePreview/types';

export type { ToolbarAction } from '../../molecules/FilePreview/types';

/**
 * Color treatment of a box. `high` / `medium` / `low` are the confidence colors (green, orange, red). `warning` is
 * the same orange as `medium` (`--lp-color-warning`) under the name the field indicators use, so a host that outlines
 * a field with the warning tone can give its PDF box the identical colour (`warning` @since 0.2.46). `neutral` is
 * for hosts that hide confidence: the brand blue, which cannot be read as good or bad (`neutral` @since 0.2.40).
 */
export type PdfBoundingBoxTone = 'high' | 'medium' | 'warning' | 'low' | 'neutral';

/** An OCR/confidence region rendered over a PDF page. */
export interface PdfBoundingBox {
  /** Stable id (keys + tooltip id). */
  id: string;
  /** Field name associated with the extracted text. */
  field: string;
  /** OCR/extracted text shown in the box tooltip. */
  text: string;
  /** Human-readable confidence label (e.g. "High confidence"). */
  confidence: string;
  /** Confidence tone controlling the box color. */
  tone: PdfBoundingBoxTone;
  /** 1-based PDF page number. */
  page: number;
  /** Percent x-position (0–100) relative to the page. */
  x: number;
  /** Percent y-position (0–100) relative to the page. */
  y: number;
  /** Percent width (0–100) relative to the page. */
  width: number;
  /** Percent height (0–100) relative to the page. */
  height: number;
  /** Marks the region selected/focused by a sibling data field. */
  selected?: boolean;
}

/** Document option for the toolbar document selector. */
export interface PdfDocumentOption {
  id: string;
  label: string;
}

/** Viewer state. */
export type PdfViewerState = 'ready' | 'loading' | 'error';

/** Page-fit mode. `contain` caps page width; `fill` grows with the container. */
export type PdfPageFit = 'contain' | 'fill';

/** Props for PdfViewerWithBoundingBoxes. */
export interface PdfViewerWithBoundingBoxesProps {
  /** Accessible viewer title and default document name. */
  title: string;
  /**
   * Source PDF URL to render with pdf.js. When omitted, the viewer renders
   * `pages` placeholder page frames (useful for design/review demos).
   */
  url?: string | null;
  /** Number of placeholder pages when no `url` is given. @default 2 */
  pages?: number;
  /** Bounding boxes to render over the pages (percentage geometry). */
  boxes: PdfBoundingBox[];
  /** Viewer state. @default 'ready' */
  state?: PdfViewerState;
  /**
   * Documents offered by the toolbar's document selector. With 2+ entries the
   * selector renders as a `SingleSelect` listing all options (the selected one is
   * checked); choosing one fires {@link onDocumentSelect}. With a single entry the
   * control is a plain label button.
   */
  documents?: PdfDocumentOption[];
  /** Current document id — the selector marks the matching option as selected. */
  selectedDocumentId?: string;
  /** Current page shown in the page selector. @default 1 */
  currentPage?: number;
  /** Total page count shown in labels. @default pages */
  totalPages?: number;
  /**
   * @deprecated No longer used. The zoom control now always displays the true
   * rendered scale. Kept for backward compatibility; safe to remove from call sites.
   */
  zoomLabel?: string;
  /** Initial page-fit mode; also seeds the fit toggle. @default 'contain' */
  pageFit?: PdfPageFit;
  /**
   * Show the built-in "Open in new window" control. Hide it per requirement.
   * @default true
   * @since 0.3.4
   */
  showOpenInNewWindow?: boolean;
  /**
   * Show the built-in fit-to-width / fit-to-page toggle. Hide it per requirement.
   * @default true
   * @since 0.3.4
   */
  showFitToggle?: boolean;
  /**
   * Show the built-in show/hide bounding-boxes toggle. Hide it per requirement
   * (e.g. a read-only preview with no boxes). Hiding the control does not clear
   * `boxes`; it only removes the toggle affordance.
   * @default true
   * @since 0.3.4
   */
  showBoundingBoxToggle?: boolean;
  /**
   * Extra icon-button actions injected by the consumer (e.g. LP.Invoices adding a
   * "Download" or "Flag for review" button). Rendered as ghost icon buttons in the
   * toolbar, after the built-in zoom/rotate controls and before the overflow menu.
   * Each is a declarative {@link ToolbarAction} (`id`, `label`, `icon`, `onClick`).
   * @since 0.3.1
   */
  extraActions?: ToolbarAction[];
  /**
   * Items rendered inside the overflow (⋯) menu. When provided (non-empty), the
   * overflow button becomes a real dropdown menu (via PopoverDropdownMenu) listing
   * these actions. When omitted/empty, the overflow button simply fires
   * {@link PdfViewerWithBoundingBoxesProps.onMoreActions} (backward compatible).
   * @since 0.3.1
   */
  overflowActions?: ToolbarAction[];
  /** Additional CSS class on the viewer region. */
  className?: string;
  /**
   * Fired when the document selector is activated. With 2+ `documents` this is the
   * option the user picked from the `SingleSelect` — swap `selectedDocumentId` +
   * `url`/`pages` + `boxes` to it to switch the shown document. With a single
   * document it fires with the current document on click.
   */
  onDocumentSelect?: (document: PdfDocumentOption) => void;
  /** Page selector activation. */
  onPageSelect?: (page: number) => void;
  /** Zoom-in activation. */
  onZoomIn?: () => void;
  /** Zoom-out activation. */
  onZoomOut?: () => void;
  /** Reset/rotation activation. */
  onResetRotation?: () => void;
  /**
   * "Open in new window" activation. When omitted, the viewer opens `url` in a
   * new tab itself; provide this to override (e.g. open a presigned download URL).
   * @since 0.3.4
   */
  onOpenInNewWindow?: () => void;
  /**
   * Fit-toggle activation; fires with the new fit mode. The viewer also flips its
   * own `pageFit` internally so the toggle works without a controlled prop.
   * @since 0.3.4
   */
  onToggleFit?: (fit: PdfPageFit) => void;
  /**
   * Bounding-box visibility toggle; fires with the new visibility. The viewer
   * hides/shows the overlay internally.
   * @since 0.3.4
   */
  onToggleBoundingBoxes?: (visible: boolean) => void;
  /** Toolbar overflow activation. */
  onMoreActions?: () => void;
  /** Bounding-box activation (for cross-highlighting sibling fields). */
  onBoundingBoxActivate?: (box: PdfBoundingBox) => void;
}

/** Props for the DocumentReviewSplitView shell. */
export interface DocumentReviewSplitViewProps {
  /** Accessible label for the split view. */
  label: string;
  /** `open` shows the document pane; `closed` removes it. @default 'open' */
  state?: 'open' | 'closed';
  /** The PDF viewer pane (rendered when open). */
  viewer: ReactNode;
  /** Right-side review/data content. */
  children: ReactNode;
  /** Additional CSS class. */
  className?: string;
  /** Toggle callback for opening/closing the document pane. */
  onToggleDocumentPane?: (state: 'open' | 'closed') => void;
  /**
   * Allow the user to resize the document pane by dragging a divider between the
   * pane and the work surface. When `false`, the pane keeps a fixed width.
   * @default true
   * @since 0.3.3
   */
  resizable?: boolean;
  /**
   * Initial document-pane width as a percentage (0–100) of the split view.
   * Also used as the fixed width when `resizable` is `false`.
   * @default 50
   * @since 0.3.3
   */
  defaultPaneWidth?: number;
  /**
   * Minimum document-pane width (percent) the divider can be dragged to.
   * @default 25
   * @since 0.3.3
   */
  minPaneWidth?: number;
  /**
   * Maximum document-pane width (percent) the divider can be dragged to.
   * @default 75
   * @since 0.3.3
   */
  maxPaneWidth?: number;
  /**
   * Called with the new document-pane width (percent) as the user resizes.
   * Useful for persisting the preferred width.
   * @since 0.3.3
   */
  onPaneResize?: (widthPercent: number) => void;
}
