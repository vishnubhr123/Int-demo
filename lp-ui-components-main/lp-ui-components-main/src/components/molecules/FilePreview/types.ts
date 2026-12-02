/**
 * Types for the FilePreview component.
 *
 * FilePreview is a domain-agnostic, read-only file previewer: it receives a URL
 * and renders a PDF or image inside a resizable drawer. It is the reusable
 * render core intended as the foundation for richer document-review surfaces
 * (e.g. confidence-tinted bounding-box overlays) built on top of it.
 *
 * @since 0.3.0
 */

/** Props for the main FilePreview component. */
export interface FilePreviewProps {
  /**
   * Whether the previewer is shown.
   * - In `'drawer'` presentation: whether the drawer is open.
   * - In `'inline'` presentation: whether the previewer renders at all
   *   (when false, renders nothing).
   */
  open: boolean;
  /**
   * How the previewer is presented.
   * - `'drawer'` (default): a resizable, side-attached drawer with its own
   *   header/close chrome, scrim, focus trap, and Escape-to-close.
   * - `'inline'`: renders directly into the parent container (fills its box),
   *   with a lightweight header. No scrim/drawer — for split-screen layouts
   *   where the parent owns placement and width. `onClose` drives an optional
   *   close affordance only when `showInlineClose` is set.
   * @default 'drawer'
   */
  presentation?: 'drawer' | 'inline';
  /**
   * In `'inline'` presentation, whether to render a close (×) button in the
   * header. Ignored in `'drawer'` presentation (the drawer manages its own).
   * @default false
   */
  showInlineClose?: boolean;
  /** Presigned URL to the file (null while loading). */
  url: string | null;
  /** Display filename for the header and download. */
  fileName: string;
  /** MIME content type (e.g., `"application/pdf"`, `"image/png"`). */
  contentType: string;
  /** File size in bytes. Used to decide render vs fallback (20 MB cap). */
  fileSizeBytes: number;
  /** Whether the URL is currently being fetched by the consumer. */
  isLoading: boolean;
  /** Error message from the consumer's fetch attempt (null if no error). */
  error: string | null;
  /** Called when the user dismisses the drawer (Close, outside-click, Escape). */
  onClose: () => void;
  /** Called when the user clicks Download. The consumer handles the actual download. */
  onDownload: () => void;
  /**
   * Optional retry handler. When provided, the error fallback shows a "Try again"
   * action (the consumer re-attempts loading the file). Per the design-system
   * spec, a render/transport failure should offer retry rather than a dead end.
   */
  onRetry?: () => void;
  /**
   * Drawer width (CSS value). Defaults to `'55vw'`.
   * @default '55vw'
   */
  width?: string;
  /**
   * Minimum drawer width when resizing (CSS value).
   * @default '400px'
   */
  minWidth?: string;
  /**
   * Optional overlay render slot for PDF pages. The returned node is rendered
   * inside each react-pdf `<Page>` (a `position: relative` element sized to the
   * canvas), so an `position: absolute; inset: 0` overlay aligns to the page and
   * scales with zoom. Used to layer a document-review box overlay per page.
   *
   * Receives the 1-indexed `pageNumber` and the current `rotation` (degrees) so
   * an overlay can keep its boxes aligned when the page is rotated. Omit for a
   * plain preview. Has no effect on image or fallback render modes.
   */
  renderPageOverlay?: (pageNumber: number, rotation: number) => React.ReactNode;
  /**
   * Declarative extra toolbar actions injected by a composing viewer (e.g. a
   * bounding-box visibility toggle). Each participates in the responsive
   * overflow menu. Only shown while the controls toolbar is visible
   * (PDF/image render modes).
   */
  toolbarActions?: ToolbarAction[];
}

/** Props for the PDF renderer sub-component. */
export interface PdfRendererProps {
  url: string;
  zoom: number;
  rotation: number;
  onPageChange: (page: number) => void;
  onTotalPages: (total: number) => void;
  /** Called when the loaded PDF exceeds RENDER_PAGE_CAP pages. Parent should switch to fallback. */
  onExceedsPageCap?: () => void;
  /** Called when the PDF is password-protected. Parent should switch to fallback. */
  onPasswordProtected?: () => void;
  /** Called when the first page has rendered and the PDF is ready for interaction. */
  onReady?: () => void;
  /**
   * Optional overlay render slot. The returned node is rendered as a child of
   * each react-pdf `<Page>` — i.e. inside the `.react-pdf__Page` element, which
   * is `position: relative` and sized to the rendered canvas. An overlay using
   * `position: absolute; inset: 0` therefore aligns to the page and scales with
   * zoom automatically. Used to layer a box overlay over each page.
   *
   * Receives the 1-indexed `pageNumber` and the current `rotation` (degrees) so
   * an overlay can transform its coordinates to stay aligned when the page is
   * rotated. Omit for a plain preview (no overlay cost).
   */
  renderPageOverlay?: (pageNumber: number, rotation: number) => React.ReactNode;
}

/** Props for the image renderer sub-component. */
export interface ImageRendererProps {
  url: string;
  zoom: number;
  rotation: number;
  /** Filename shown in the fallback view if the image fails to load. */
  fileName?: string;
  /** Called when the user clicks Download in the fallback state. */
  onDownload?: () => void;
}

/** Props for the fallback view sub-component. */
export interface FallbackViewProps {
  fileName: string;
  reason: FallbackReason;
  onDownload: () => void;
  /**
   * Optional retry handler. When provided (used for the error/`missing` state),
   * a "Try again" action is shown and the view is announced as an alert.
   */
  onRetry?: () => void;
}

/**
 * A declarative toolbar action a composing viewer injects into the previewer
 * toolbar (e.g. a bounding-box visibility toggle). Declarative — rather than a
 * pre-rendered element — so the action can render either as a toolbar icon
 * button or as an entry in the overflow (⋮) menu as the toolbar narrows.
 *
 * @since 0.3.0
 */
export interface ToolbarAction {
  /** Stable id. */
  id: string;
  /** Accessible label + tooltip + overflow-menu label (reflect state if toggling). */
  label: string;
  /** Font Awesome icon class string, e.g. `'fa-classic fa-solid fa-eye'`. */
  icon: string;
  /** Activation handler. */
  onClick: () => void;
}

/** Props for the controls toolbar. */
export interface PreviewControlsProps {
  zoom: number;
  page: number;
  totalPages: number;
  isPdf: boolean;
  fileName: string;
  fitMode: 'none' | 'page' | 'width';
  onZoomIn: () => void;
  onZoomOut: () => void;
  /** Sets an exact zoom (fraction, 1 = 100%) from the zoom slider popover. */
  onZoomChange: (zoom: number) => void;
  onRotate: () => void;
  onToggleFit: () => void;
  onDownload: () => void;
  /** Opens the source document in a new browser tab/window. */
  onOpenInNewWindow: () => void;
  /**
   * Declarative extra actions injected by a composing viewer (e.g. a bounding-box
   * visibility toggle). Each participates in the responsive overflow: shown as a
   * toolbar button when there's room, moved into the ⋮ menu when space is tight.
   */
  toolbarActions?: ToolbarAction[];
}

/** Why the file cannot be rendered in-browser. */
export type FallbackReason =
  | 'unsupported'
  | 'oversized'
  | 'too-many-pages'
  | 'password-protected'
  | 'render-error'
  | 'missing';

/** The 20 MB render cap in bytes. */
export const RENDER_SIZE_CAP_BYTES = 20 * 1024 * 1024; // 20 MB

/** Maximum number of PDF pages to render in-browser. Beyond this, show download only. */
export const RENDER_PAGE_CAP = 100;

/** Content types that the previewer can render in-browser. */
export const RENDERABLE_PDF_TYPES = ['application/pdf'];
export const RENDERABLE_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];

/** Determines the render mode for a given content type. */
export function getFileRenderMode(
  contentType: string,
  fileSizeBytes: number,
): 'pdf' | 'image' | 'fallback' {
  if (fileSizeBytes > RENDER_SIZE_CAP_BYTES) return 'fallback';
  if (RENDERABLE_PDF_TYPES.includes(contentType)) return 'pdf';
  if (RENDERABLE_IMAGE_TYPES.includes(contentType)) return 'image';
  return 'fallback';
}

/** Determines the fallback reason for a file that can't be rendered. */
export function getFallbackReason(contentType: string, fileSizeBytes: number): FallbackReason {
  if (fileSizeBytes > RENDER_SIZE_CAP_BYTES) return 'oversized';
  if (
    !RENDERABLE_PDF_TYPES.includes(contentType) &&
    !RENDERABLE_IMAGE_TYPES.includes(contentType)
  ) {
    return 'unsupported';
  }
  return 'render-error';
}
