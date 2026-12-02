/**
 * Shared PDF page renderer used by both the file previewer (`PdfRenderer`) and the
 * document-review viewer (`PdfViewerWithBoundingBoxes`).
 *
 * Both components used to carry their own copy of the same pdf.js plumbing, and
 * bugs had to be fixed twice (the text layer showing as plain text in deployed
 * apps, the page number sticking at 1). This module is the single home for:
 *
 *  - the pdf.js worker setup,
 *  - the react-pdf `<Document>` / `<Page>` rendering of every page,
 *  - the text + annotation layer CSS (rendered in its own `<style>`, because a
 *    side-effect `.css` import is never shipped to consumers — see pdfLayerStyles.ts),
 *  - visible-page tracking,
 *  - load / password error reporting (no native browser password prompt).
 *
 * Each consumer still owns its own toolbar, zoom model and page sizing: it passes
 * either an explicit `pageWidth` (px) or a `scale`, plus an overlay slot for boxes.
 *
 * @since 0.3.5
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Document, Page } from 'react-pdf';
import { ensurePdfWorker } from './pdfWorker';
import { PDF_LAYER_STYLES } from './pdfLayerStyles';

// Configure the pdf.js worker (required by react-pdf) before any PDF is opened.
// Defaults to the locally bundled worker; consumers can override via
// setPdfWorkerSrc() — see pdfWorker.ts.
ensurePdfWorker();

/**
 * Tracks the most-visible page in a scroll container via IntersectionObserver and
 * reports it through `onVisiblePage`.
 *
 * Returns:
 *  - `scrollRef`: attach to the scrollable element (the observer's root). It is a
 *    callback ref backed by state, so a root that mounts after this hook first runs
 *    is still picked up.
 *  - `scrollEl`: the current root element (or null) for callers that also need to
 *    measure it.
 *  - `registerPage`: call from each page frame's `ref`.
 *
 * Pages are observed the moment they register, NOT at a fixed point in time —
 * react-pdf only renders page frames after the document has loaded, which is after
 * the observer is created, and the page count must not matter.
 *
 * "Current page" is the page showing the most pixels in the viewport. A ratio of the
 * page's own height is wrong for very tall pages (high zoom in a short pane).
 */
export function usePdfPageTracking(onVisiblePage: (page: number) => void) {
  const [scrollEl, setScrollEl] = useState<HTMLDivElement | null>(null);
  const observerRef = useRef<IntersectionObserver | null>(null);
  // Page frames registered so far, so a (re)created observer can observe them all.
  const pageRefs = useRef<Map<number, HTMLElement>>(new Map());
  // Latest visible height (px) reported per page.
  const visibleHeights = useRef<Map<number, number>>(new Map());
  // Always call the latest callback without re-creating the observer when it changes.
  const callbackRef = useRef(onVisiblePage);
  useEffect(() => {
    callbackRef.current = onVisiblePage;
  }, [onVisiblePage]);

  const registerPage = useCallback((pageNumber: number, el: HTMLElement | null) => {
    if (el) {
      pageRefs.current.set(pageNumber, el);
      observerRef.current?.observe(el); // no-op if already observed
    } else {
      pageRefs.current.delete(pageNumber);
    }
  }, []);

  useEffect(() => {
    if (!scrollEl || typeof IntersectionObserver === 'undefined') return;
    const heights = visibleHeights.current;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const target = entry.target as HTMLElement;
          const n = Number(target.dataset.pageNumber);
          if (Number.isNaN(n)) continue;
          if (target.isConnected) {
            heights.set(n, entry.intersectionRect.height);
          } else {
            // Frame was removed (e.g. the document changed): stop tracking it.
            observer.unobserve(target);
            heights.delete(n);
          }
        }
        let best = -1;
        let bestHeight = 0;
        heights.forEach((h, n) => {
          if (h > bestHeight) {
            bestHeight = h;
            best = n;
          }
        });
        if (best > 0) callbackRef.current(best);
      },
      // Fine-grained thresholds so the callback fires often enough while scrolling
      // through a tall page (0 = the moment a page starts to enter the viewport).
      { root: scrollEl, threshold: Array.from({ length: 21 }, (_, i) => i / 20) },
    );
    observerRef.current = observer;
    // Pages that registered before this observer existed.
    pageRefs.current.forEach((el) => observer.observe(el));
    return () => {
      observer.disconnect();
      observerRef.current = null;
      heights.clear();
    };
  }, [scrollEl]);

  return { scrollRef: setScrollEl, scrollEl, registerPage };
}

/**
 * A single page frame registered for visible-page tracking. Used for real PDF pages
 * and for the viewer's placeholder pages. The frame is a labelled `<section>`
 * (implicit region role); style it through `className`.
 */
export const PdfPageFrame: React.FC<{
  pageNumber: number;
  registerPage: (n: number, el: HTMLElement | null) => void;
  className?: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
}> = ({ pageNumber, registerPage, className, style, children }) => (
  <section
    className={className}
    aria-label={`Page ${pageNumber}`}
    data-page-number={pageNumber}
    ref={(el) => registerPage(pageNumber, el)}
    style={style}
  >
    {children}
  </section>
);

/** Size of a page at scale 1, in px. */
export interface PdfPageSize {
  width: number;
  height: number;
}

export interface PdfPagesProps {
  /** PDF source URL. */
  url: string;
  /**
   * Explicit render width (px) for every page. When set it wins over `scale`.
   * Leave undefined to render at the PDF's native width (× `scale`).
   */
  pageWidth?: number;
  /** Scale relative to native size; ignored when `pageWidth` is set. */
  scale?: number;
  /** Page rotation in degrees (multiples of 90). */
  rotation?: number;
  /** From `usePdfPageTracking` — registers each page frame for visible-page tracking. */
  registerPage: (n: number, el: HTMLElement | null) => void;
  /** Class applied to each page frame (consumer-owned layout/spacing). */
  pageClassName?: string;
  /** Shown while the document is loading. */
  loading?: React.ReactNode;
  /** Called once with the total page count when the document has loaded. */
  onLoadSuccess?: (numPages: number) => void;
  /** Called when the document fails to load (bad URL, corrupt file, not a PDF…). */
  onLoadError?: () => void;
  /**
   * Called when the PDF is password-protected. The native browser password prompt
   * is suppressed; the consumer decides what to show.
   */
  onPasswordProtected?: () => void;
  /** Called with the first page's native size once it has loaded. */
  onFirstPageLoad?: (size: PdfPageSize) => void;
  /** Called once the first page has finished rendering to the canvas. */
  onFirstPageRender?: () => void;
  /**
   * Overlay slot rendered inside each page (`.react-pdf__Page`, position: relative),
   * so it aligns to the canvas and scales with zoom. Used for bounding boxes.
   */
  renderPageOverlay?: (pageNumber: number) => React.ReactNode;
}

/**
 * Renders every page of a PDF stacked vertically. Does NOT render a scroll
 * container — the consumer owns that (and attaches `scrollRef` from
 * `usePdfPageTracking` to it).
 */
export const PdfPages: React.FC<PdfPagesProps> = ({
  url,
  pageWidth,
  scale,
  rotation,
  registerPage,
  pageClassName,
  loading,
  onLoadSuccess,
  onLoadError,
  onPasswordProtected,
  onFirstPageLoad,
  onFirstPageRender,
  renderPageOverlay,
}) => {
  const [numPages, setNumPages] = useState(0);
  // `onFirstPageRender` must fire once per document, not on every re-render at a new zoom.
  const renderedFor = useRef<string | null>(null);

  const handleLoadSuccess = useCallback(
    ({ numPages: total }: { numPages: number }) => {
      setNumPages(total);
      onLoadSuccess?.(total);
    },
    [onLoadSuccess],
  );

  // Reject password-protected PDFs immediately instead of letting pdf.js open the
  // native browser prompt.
  const handlePassword = useCallback(() => {
    onPasswordProtected?.();
  }, [onPasswordProtected]);

  const handleFirstPageRender = useCallback(() => {
    if (renderedFor.current === url) return;
    renderedFor.current = url;
    onFirstPageRender?.();
  }, [url, onFirstPageRender]);

  return (
    <>
      {/* pdf.js text/annotation layer rules — without these the text layer renders
          as plain unpositioned text under the canvas (see pdfLayerStyles.ts). */}
      <style>{PDF_LAYER_STYLES}</style>
      <Document
        file={url}
        onLoadSuccess={handleLoadSuccess}
        onLoadError={onLoadError}
        onPassword={handlePassword}
        loading={loading}
      >
        {Array.from({ length: numPages }, (_, i) => i + 1).map((pageNumber) => (
          <PdfPageFrame
            key={pageNumber}
            pageNumber={pageNumber}
            registerPage={registerPage}
            className={pageClassName}
          >
            <Page
              pageNumber={pageNumber}
              width={pageWidth}
              scale={pageWidth === undefined ? scale : undefined}
              rotate={rotation}
              renderTextLayer
              renderAnnotationLayer
              onLoadSuccess={
                pageNumber === 1 && onFirstPageLoad
                  ? (page) => onFirstPageLoad({ width: page.originalWidth, height: page.originalHeight })
                  : undefined
              }
              onRenderSuccess={pageNumber === 1 ? handleFirstPageRender : undefined}
            >
              {renderPageOverlay?.(pageNumber)}
            </Page>
          </PdfPageFrame>
        ))}
      </Document>
    </>
  );
};

PdfPages.displayName = 'LPPdfPages';

export default PdfPages;
