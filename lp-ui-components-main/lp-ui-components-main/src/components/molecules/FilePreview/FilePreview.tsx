/**
 * FilePreview — reusable, read-only file previewer (PDF + image).
 *
 * Renders a presigned file URL inside a resizable Drawer. Domain-agnostic:
 * the consumer fetches the URL and passes it via props. This is the reusable
 * render core intended as the foundation for richer document-review surfaces
 * (e.g. confidence-tinted bounding-box overlays) layered on top of it.
 *
 * Uses the Drawer component (variant="resizable") which provides focus trap,
 * Escape close, scroll lock, focus restore, backdrop dismiss, resizable width,
 * and slide-in animation.
 *
 * @see design-system — document preview surface
 * @since 0.3.0
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Drawer } from '../Drawer';
import { Icon } from '../../atoms/Icon';
import FallbackView from './FallbackView';
import ImageRenderer from './ImageRenderer';
import PdfRenderer from './PdfRenderer';
import PreviewControls from './PreviewControls';
import { usePreviewState } from './usePreviewState';
import { getFileRenderMode, getFallbackReason, RENDERABLE_PDF_TYPES } from './types';
import type { FilePreviewProps } from './types';

const CONTENT_STYLES = `
.lp-file-preview__root {
  display: flex;
  flex-direction: column;
  height: 100%;
  font-family: var(--lp-font-family, "Nunito Sans", "Open Sans", Arial, sans-serif);
}
/* ─── Inline presentation (no drawer): fills the parent container ─── */
.lp-file-preview__inline {
  display: flex;
  flex-direction: column;
  height: 100%;
  width: 100%;
  min-height: 0;
  background: var(--lp-color-surface, #ffffff);
  color: var(--lp-color-text, #31374a);
  box-sizing: border-box;
}
.lp-file-preview__inline-header {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 20px;
  border-bottom: 1px solid var(--lp-color-border, #e3e6ed);
  flex-shrink: 0;
}
.lp-file-preview__inline-title {
  margin: 0;
  font-size: 15px;
  font-weight: 700;
  line-height: 1.3;
  color: var(--lp-color-primary, #005390);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.lp-file-preview__inline-close {
  margin-left: auto;
  width: 24px;
  height: 24px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: none;
  border-radius: var(--lp-radius, 6px);
  background: transparent;
  color: var(--lp-color-primary, #005390);
  cursor: pointer;
  flex-shrink: 0;
  padding: 0;
}
.lp-file-preview__inline-close:hover { opacity: 0.7; }
.lp-file-preview__inline-close:focus-visible {
  box-shadow: 0 0 0 var(--lp-focus-ring-width, 4px) var(--lp-color-input-focus-ring, rgba(0, 83, 144, 0.24));
  outline: none;
}
.lp-file-preview__content {
  flex: 1 1 auto;
  overflow: hidden;
  position: relative;
  padding: 16px;
  box-sizing: border-box;
}
.lp-file-preview__center {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 100%;
}
.lp-file-preview__loading {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
}
.lp-file-preview__spinner {
  width: 32px;
  height: 32px;
  border: 2px solid var(--lp-color-primary, #005390);
  border-top-color: transparent;
  border-radius: var(--lp-radius-full, 9999px);
  animation: lp-file-preview-spin 0.7s linear infinite;
}
.lp-file-preview__loading-text {
  font-size: 13px;
  color: var(--lp-color-text-muted, #525b75);
}
@keyframes lp-file-preview-spin { to { transform: rotate(360deg); } }
`;

export const FilePreview: React.FC<FilePreviewProps> = ({
  open,
  url,
  fileName,
  contentType,
  fileSizeBytes,
  isLoading,
  error,
  onClose,
  onDownload,
  onRetry,
  width = '55vw',
  minWidth = '400px',
  renderPageOverlay,
  toolbarActions,
  presentation = 'drawer',
  showInlineClose = false,
}) => {
  const { zoom, rotation, page, totalPages, fitMode, actions } = usePreviewState();
  const [pdfExceedsPageCap, setPdfExceedsPageCap] = useState(false);
  const [pdfPasswordProtected, setPdfPasswordProtected] = useState(false);
  const [pdfReady, setPdfReady] = useState(false);

  // Reset state when a new file is opened
  useEffect(() => {
    if (open) {
      actions.reset();
      setPdfExceedsPageCap(false);
      setPdfPasswordProtected(false);
      setPdfReady(false);
    }
  }, [open, actions]);

  const renderMode = url ? getFileRenderMode(contentType, fileSizeBytes) : 'fallback';
  const isPdf = RENDERABLE_PDF_TYPES.includes(contentType);
  const effectiveRenderMode =
    pdfExceedsPageCap || pdfPasswordProtected ? 'fallback' : renderMode;

  /** Determines the specific fallback reason when the previewer cannot render. */
  const fallbackReason = useMemo(() => {
    if (pdfPasswordProtected) return 'password-protected' as const;
    if (pdfExceedsPageCap) return 'too-many-pages' as const;
    return getFallbackReason(contentType, fileSizeBytes);
  }, [pdfPasswordProtected, pdfExceedsPageCap, contentType, fileSizeBytes]);

  const showControls =
    !isLoading &&
    !error &&
    !!url &&
    effectiveRenderMode !== 'fallback' &&
    (!isPdf || pdfReady);

  // Shared inner body: toolbar + content area. Used by both presentations.
  const body = (
    <div className="lp-file-preview__root">
      <style>{CONTENT_STYLES}</style>

      {/* Controls toolbar: shown when file is renderable and content has loaded.
          For PDFs, wait until the first page has actually rendered (pdfReady).
          For images, show immediately (no secondary loading phase). */}
      {showControls && (
        <PreviewControls
          zoom={zoom}
          page={page}
          totalPages={totalPages}
          isPdf={isPdf}
          fileName={fileName}
          fitMode={fitMode}
          onZoomIn={actions.zoomIn}
          onZoomOut={actions.zoomOut}
          onZoomChange={actions.setZoomLevel}
          onRotate={actions.rotate}
          onToggleFit={actions.toggleFit}
          onDownload={onDownload}
          onOpenInNewWindow={() => { if (url) window.open(url, '_blank', 'noopener,noreferrer'); }}
          toolbarActions={toolbarActions}
        />
      )}

      {/* Content area */}
      <div className="lp-file-preview__content">
        {/* Loading state */}
        {isLoading && (
          <div className="lp-file-preview__center">
            <div className="lp-file-preview__loading">
              <div className="lp-file-preview__spinner" />
              <span className="lp-file-preview__loading-text">Loading file...</span>
            </div>
          </div>
        )}

        {/* Error state (transport/backend failure) */}
        {!isLoading && error && (
          <FallbackView fileName={fileName} reason="missing" onDownload={onDownload} onRetry={onRetry} />
        )}

        {/* Render the file */}
        {!isLoading && !error && url && (
          <>
            {effectiveRenderMode === 'pdf' && (
              <PdfRenderer
                url={url}
                zoom={zoom}
                rotation={rotation}
                onPageChange={actions.setPage}
                onTotalPages={actions.setTotalPages}
                onExceedsPageCap={() => setPdfExceedsPageCap(true)}
                onPasswordProtected={() => setPdfPasswordProtected(true)}
                onReady={() => setPdfReady(true)}
                renderPageOverlay={renderPageOverlay}
              />
            )}

            {effectiveRenderMode === 'image' && (
              <ImageRenderer
                url={url}
                zoom={zoom}
                rotation={rotation}
                fileName={fileName}
                onDownload={onDownload}
              />
            )}

            {effectiveRenderMode === 'fallback' && (
              <FallbackView
                fileName={fileName}
                reason={fallbackReason}
                onDownload={onDownload}
              />
            )}
          </>
        )}
      </div>
    </div>
  );

  // ── Inline presentation: render directly into the parent, no drawer/scrim ──
  if (presentation === 'inline') {
    if (!open) return null;
    return (
      <section
        className="lp-file-preview__inline"
        aria-label={`Preview: ${fileName}`}
        aria-busy={isLoading || undefined}
      >
        <style>{CONTENT_STYLES}</style>
        <header className="lp-file-preview__inline-header">
          <h2 className="lp-file-preview__inline-title">{`Preview - ${fileName}`}</h2>
          {showInlineClose && (
            <button
              type="button"
              className="lp-file-preview__inline-close"
              onClick={onClose}
              aria-label="Close"
            >
              <Icon name="xmark" size="md" />
            </button>
          )}
        </header>
        {body}
      </section>
    );
  }

  // ── Drawer presentation (default) ──
  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={`Preview - ${fileName}`}
      variant="resizable"
      side="right"
      modal={true}
      dismissible={true}
      closeOnBackdropClick={true}
      width={width}
      minWidth={minWidth}
      aria-label={`Preview: ${fileName}`}
    >
      {body}
    </Drawer>
  );
};

FilePreview.displayName = 'LPFilePreview';

export default FilePreview;
