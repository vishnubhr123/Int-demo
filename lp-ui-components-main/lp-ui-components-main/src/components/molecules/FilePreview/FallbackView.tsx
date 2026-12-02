/**
 * FallbackView — displayed when a file cannot be rendered in-browser.
 * Shows a clear message and always offers a Download button.
 *
 * @since 0.3.0
 */
import React from 'react';
import { Button } from '../../atoms/Button';
import { Icon } from '../../atoms/Icon';
import type { FallbackViewProps, FallbackReason } from './types';

const FALLBACK_STYLES = `
.lp-file-preview__fallback {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  height: 100%;
  gap: 16px;
  padding: 32px;
  text-align: center;
  font-family: var(--lp-font-family, "Nunito Sans", "Open Sans", Arial, sans-serif);
}
.lp-file-preview__fallback-icon {
  width: 64px;
  height: 64px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--lp-radius-full, 9999px);
  background: var(--lp-color-subtle, #f8fafc);
  color: var(--lp-color-text-muted, #525b75);
}
.lp-file-preview__fallback-text {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.lp-file-preview__fallback-title {
  margin: 0;
  font-size: 14px;
  font-weight: 700;
  color: var(--lp-color-text, #31374a);
}
.lp-file-preview__fallback-sub {
  margin: 0;
  font-size: 13px;
  color: var(--lp-color-text-muted, #525b75);
}
`;

const REASON_MESSAGES: Record<FallbackReason, string> = {
  unsupported: "Can't preview this file type",
  oversized: 'File is too large to preview (over 20 MB)',
  'too-many-pages': 'PDF is too large to preview (over 100 pages)',
  'password-protected': 'This PDF is password protected',
  'render-error': "Can't preview this file",
  missing: 'File is not available',
};

const FALLBACK_ACTIONS_STYLES = `
.lp-file-preview__fallback-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}
`;

const FallbackView: React.FC<FallbackViewProps> = ({ fileName, reason, onDownload, onRetry }) => {
  // The 'missing' reason is a load/transport failure — announce it as an alert
  // and offer retry (per the design-system error-fallback contract).
  const isError = reason === 'missing';
  return (
    <div
      className="lp-file-preview__fallback"
      role={isError ? 'alert' : undefined}
    >
      <style>{FALLBACK_STYLES}</style>
      <style>{FALLBACK_ACTIONS_STYLES}</style>

      <div className="lp-file-preview__fallback-icon">
        <Icon name={isError ? 'triangle-exclamation' : 'file'} size="xl" />
      </div>

      <div className="lp-file-preview__fallback-text">
        <p className="lp-file-preview__fallback-title">{REASON_MESSAGES[reason]}</p>
        <p className="lp-file-preview__fallback-sub">Download to view: {fileName}</p>
      </div>

      <div className="lp-file-preview__fallback-actions">
        {onRetry && (
          <Button
            variant="secondary"
            icon="fa-classic fa-solid fa-rotate-right"
            onClick={onRetry}
            ariaLabel="Try again"
          >
            Try again
          </Button>
        )}
        <Button
          variant="primary"
          icon="fa-classic fa-solid fa-download"
          onClick={onDownload}
          ariaLabel={`Download ${fileName}`}
        >
          Download
        </Button>
      </div>
    </div>
  );
};

export default FallbackView;
