/**
 * PreviewSkeleton — a page-shaped shimmer placeholder shown while a PDF is
 * downloading/parsing, before the first page has rendered.
 *
 * This addresses the *perceived* latency of PDF preview (IMA-1029 #4): pdf.js
 * must fetch bytes and parse the document before any page can paint, which left
 * the content area near-blank for a noticeable moment. A skeleton makes the
 * surface feel responsive immediately without changing the actual parse time.
 *
 * @since 0.3.0
 */
import React from 'react';

const SKELETON_STYLES = `
.lp-file-preview__skeleton {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  height: 100%;
  width: 100%;
  overflow: hidden;
  padding: 8px 0;
  box-sizing: border-box;
}
.lp-file-preview__skeleton-page {
  width: min(78%, 620px);
  max-width: 100%;
  aspect-ratio: 1 / 1.3;
  border: 1px solid var(--lp-color-border, #e3e6ed);
  border-radius: var(--lp-radius, 6px);
  background:
    linear-gradient(
      100deg,
      var(--lp-color-subtle, #f8fafc) 30%,
      var(--lp-color-hover, #f3f8fc) 50%,
      var(--lp-color-subtle, #f8fafc) 70%
    );
  background-size: 200% 100%;
  animation: lp-file-preview-shimmer 1.4s ease-in-out infinite;
  flex-shrink: 0;
}
.lp-file-preview__skeleton-caption {
  font-family: var(--lp-font-family, "Nunito Sans", "Open Sans", Arial, sans-serif);
  font-size: 13px;
  color: var(--lp-color-text-muted, #525b75);
}
@keyframes lp-file-preview-shimmer {
  0% { background-position: 200% 0; }
  100% { background-position: -200% 0; }
}
@media (prefers-reduced-motion: reduce) {
  .lp-file-preview__skeleton-page { animation: none; }
}
`;

/**
 * @param caption Optional status text shown below the page placeholder.
 * @since 0.3.0
 */
const PreviewSkeleton: React.FC<{ caption?: string }> = ({ caption = 'Loading preview…' }) => (
  <div className="lp-file-preview__skeleton" aria-hidden="true" data-testid="file-preview-skeleton">
    <style>{SKELETON_STYLES}</style>
    <div className="lp-file-preview__skeleton-page" />
    <span className="lp-file-preview__skeleton-caption">{caption}</span>
  </div>
);

export default PreviewSkeleton;
