/**
 * PdfRenderer — renders multi-page PDFs for the file previewer.
 * Pages are stacked in a continuous vertical scroll; the PDF plumbing (pdf.js worker,
 * `<Document>`/`<Page>`, text-layer CSS, visible-page tracking) lives in the shared
 * `PdfPages` module, which the document-review viewer also uses. This component adds
 * only what is specific to the previewer: its scroll container, the page-count cap,
 * the "ready" signal and the load/password fallbacks.
 *
 * Dependencies: react-pdf, pdfjs-dist (declared in this package's dependencies).
 *
 * @since 0.3.0
 */
import React, { useCallback, useRef, useState } from 'react';
import { RENDER_PAGE_CAP, type PdfRendererProps } from './types';
import { PdfPages, usePdfPageTracking } from './PdfPages';
import PreviewSkeleton from './PreviewSkeleton';

const PDF_STYLES = `
.lp-file-preview__pdf-scroll {
  overflow: auto;
  height: 100%;
  width: 100%;
}
.lp-file-preview__pdf-page {
  display: flex;
  justify-content: center;
  margin-bottom: 8px;
}
`;

const PdfRenderer: React.FC<PdfRendererProps> = ({
  url,
  zoom,
  rotation,
  onPageChange,
  onTotalPages,
  onExceedsPageCap,
  onPasswordProtected,
  onReady,
  renderPageOverlay,
}) => {
  const [loadError, setLoadError] = useState(false);
  const [exceedsPageCap, setExceedsPageCap] = useState(false);
  const hasSignalledReady = useRef(false);

  // Visible-page indicator (shared hook: pages are observed as they mount).
  const { scrollRef, registerPage } = usePdfPageTracking(onPageChange);

  const handleLoadSuccess = useCallback(
    (total: number) => {
      onTotalPages(total);
      if (total > RENDER_PAGE_CAP) {
        setExceedsPageCap(true);
        onExceedsPageCap?.();
      }
    },
    [onTotalPages, onExceedsPageCap],
  );

  // Password-protected PDFs are rejected immediately (no native browser prompt);
  // this triggers the fallback view with a specific password-protected message.
  const handlePassword = useCallback(() => {
    setLoadError(true);
    onPasswordProtected?.();
  }, [onPasswordProtected]);

  const handleFirstPageRender = useCallback(() => {
    if (hasSignalledReady.current) return;
    hasSignalledReady.current = true;
    onReady?.();
  }, [onReady]);

  const renderOverlay = useCallback(
    // Rendered inside .react-pdf__Page (position: relative), so it aligns to the page
    // canvas and scales with zoom. Rotation is forwarded so overlays can keep boxes
    // aligned when the page rotates.
    (pageNumber: number) => renderPageOverlay?.(pageNumber, rotation),
    [renderPageOverlay, rotation],
  );

  if (loadError || exceedsPageCap) {
    return null; // Parent handles fallback
  }

  return (
    <div ref={scrollRef} className="lp-file-preview__pdf-scroll" aria-label="PDF document">
      <style>{PDF_STYLES}</style>
      <PdfPages
        url={url}
        scale={zoom}
        rotation={rotation}
        registerPage={registerPage}
        pageClassName="lp-file-preview__pdf-page"
        loading={<PreviewSkeleton caption="Loading PDF…" />}
        onLoadSuccess={handleLoadSuccess}
        onLoadError={() => setLoadError(true)}
        onPasswordProtected={handlePassword}
        onFirstPageRender={handleFirstPageRender}
        renderPageOverlay={renderPageOverlay ? renderOverlay : undefined}
      />
    </div>
  );
};

export default PdfRenderer;
