/**
 * PreviewControls — previewer toolbar with responsive overflow.
 *
 * Layout: [filename]            [page of N | zoom | rotate open-new fit | extras | ⋮]
 *
 * As the toolbar narrows, lower-priority controls collapse into the overflow
 * (⋮) menu. Download always lives in the overflow menu. A ResizeObserver maps
 * the toolbar width to a "level" that decides how many control groups stay
 * visible; everything hidden is rendered as a menu item instead.
 *
 * @since 0.3.0
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '../../atoms/Button';
import { Tooltip } from '../Tooltip';
import { PopoverDropdownMenu } from '../PopoverDropdownMenu';
import type { PopoverDropdownMenuEntry } from '../PopoverDropdownMenu';
import { ZoomControl } from './ZoomControl';
import type { PreviewControlsProps } from './types';

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 2.0;

/**
 * Width thresholds (px) at which each control group collapses into the overflow
 * menu. Ordered least-aggressive first. Below each width, the named groups (and
 * everything after them in the collapse order) move into the ⋮ menu.
 *
 * Collapse order (first to leave the bar): extras → fit → open-in-new → zoom →
 * rotate → page. Filename and the ⋮ menu are always visible.
 */
const BREAKPOINTS = {
  hideExtras: 640,
  hideFit: 560,
  hideOpen: 500,
  hideZoom: 430,
  hideRotate: 360,
  hidePage: 300,
} as const;

const CONTROLS_STYLES = `
.lp-file-preview__toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  border-bottom: 1px solid var(--lp-color-border, #e3e6ed);
  padding: 6px 20px;
  font-family: var(--lp-font-family, "Nunito Sans", "Open Sans", Arial, sans-serif);
  font-size: 13px;
  flex-shrink: 0;
  box-sizing: border-box;
}
.lp-file-preview__toolbar-left {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  flex: 1;
}
.lp-file-preview__toolbar-filename {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 600;
  color: var(--lp-color-text, #31374a);
}
.lp-file-preview__toolbar-right {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}
.lp-file-preview__toolbar-group {
  display: flex;
  align-items: center;
  gap: 2px;
}
.lp-file-preview__toolbar-pages {
  display: flex;
  align-items: center;
  gap: 4px;
}
.lp-file-preview__toolbar-page-label {
  color: var(--lp-color-text-muted, #525b75);
  font-weight: 600;
}
.lp-file-preview__toolbar-page-num {
  color: var(--lp-color-text, #31374a);
  font-weight: 600;
}
.lp-file-preview__toolbar-page-total {
  color: var(--lp-color-text-muted, #525b75);
}
`;

/** Reusable toolbar icon button wrapped in a tooltip. */
const ToolbarButton: React.FC<{
  tooltip: string;
  icon: string;
  onClick: () => void;
  disabled?: boolean;
}> = ({ tooltip, icon, onClick, disabled }) => (
  <Tooltip content={tooltip}>
    <Button
      variant="ghost"
      size="sm"
      iconOnly
      icon={`fa-classic fa-solid ${icon}`}
      onClick={onClick}
      ariaLabel={tooltip}
      disabled={disabled}
    />
  </Tooltip>
);

const PreviewControls: React.FC<PreviewControlsProps> = ({
  zoom,
  page,
  totalPages,
  isPdf,
  fileName,
  fitMode,
  onZoomIn,
  onZoomOut,
  onZoomChange,
  onRotate,
  onToggleFit,
  onDownload,
  onOpenInNewWindow,
  toolbarActions = [],
}) => {
  const zoomPercent = Math.round(zoom * 100);
  const fitLabel = fitMode === 'page' ? 'Fit width' : 'Fit page';
  const fitIcon = fitMode === 'page' ? 'fa-arrows-left-right' : 'fa-expand';

  // ── Responsive width tracking ──
  const toolbarRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState<number>(Number.POSITIVE_INFINITY);

  useEffect(() => {
    const el = toolbarRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width;
      if (typeof w === 'number') setWidth(w);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // What stays on the bar at the current width. Each becomes false → collapses.
  const showPage = isPdf && totalPages > 0 && width >= BREAKPOINTS.hidePage;
  const showRotate = width >= BREAKPOINTS.hideRotate;
  const showZoom = width >= BREAKPOINTS.hideZoom;
  const showOpen = width >= BREAKPOINTS.hideOpen;
  const showFit = width >= BREAKPOINTS.hideFit;
  const showExtras = width >= BREAKPOINTS.hideExtras;

  // ── Overflow menu items: download (always) + whatever is collapsed ──
  const menuItems: PopoverDropdownMenuEntry[] = [];
  menuItems.push({ id: 'download', label: `Download ${fileName}`, icon: 'download' });
  if (!showZoom) {
    menuItems.push(
      { id: 'zoom-in', label: 'Zoom in', icon: 'magnifying-glass-plus', disabled: zoom >= MAX_ZOOM },
      { id: 'zoom-out', label: 'Zoom out', icon: 'magnifying-glass-minus', disabled: zoom <= MIN_ZOOM },
      { id: 'zoom-label', label: `Actual size (${zoomPercent}%)`, disabled: true },
    );
  }
  if (!showRotate) menuItems.push({ id: 'rotate', label: 'Rotate', icon: 'rotate-right' });
  if (!showOpen) menuItems.push({ id: 'open', label: 'Open PDF in new window', icon: 'arrow-up-right-from-square' });
  if (!showFit) menuItems.push({ id: 'fit', label: fitLabel, icon: fitMode === 'page' ? 'arrows-left-right' : 'expand' });
  if (!showExtras) {
    for (const a of toolbarActions) {
      // Strip the FA family prefix → PopoverDropdownMenu wants the bare icon name.
      const bare = a.icon.replace(/^fa-classic\s+fa-(solid|regular|light|thin)\s+fa-/, '').replace(/^fa-/, '');
      menuItems.push({ id: `action:${a.id}`, label: a.label, icon: bare });
    }
  }

  const handleMenuSelect = useCallback(
    (id: string) => {
      switch (id) {
        case 'download': onDownload(); break;
        case 'zoom-in': onZoomIn(); break;
        case 'zoom-out': onZoomOut(); break;
        case 'rotate': onRotate(); break;
        case 'open': onOpenInNewWindow(); break;
        case 'fit': onToggleFit(); break;
        default:
          if (id.startsWith('action:')) {
            const actionId = id.slice('action:'.length);
            toolbarActions.find((a) => a.id === actionId)?.onClick();
          }
      }
    },
    [onDownload, onZoomIn, onZoomOut, onRotate, onOpenInNewWindow, onToggleFit, toolbarActions],
  );

  return (
    <div className="lp-file-preview__toolbar" ref={toolbarRef}>
      <style>{CONTROLS_STYLES}</style>

      {/* Left: filename */}
      <div className="lp-file-preview__toolbar-left">
        <span className="lp-file-preview__toolbar-filename" title={fileName}>
          {fileName}
        </span>
      </div>

      {/* Right: page + zoom + rotate/open/fit + extras + overflow */}
      <div className="lp-file-preview__toolbar-right">
        {showPage && (
          <div className="lp-file-preview__toolbar-pages">
            <span className="lp-file-preview__toolbar-page-label">Page:</span>
            <span className="lp-file-preview__toolbar-page-num">{page}</span>
            <span className="lp-file-preview__toolbar-page-total">of {totalPages}</span>
          </div>
        )}

        {showZoom && (
          <div className="lp-file-preview__toolbar-group">
            {/* "NN%" chip that opens a 50%–200% slider popover (replaces the +/-
                buttons). When the bar is too narrow it collapses to Zoom in /
                Zoom out rows in the ⋮ menu. */}
            <ZoomControl scale={zoom} min={MIN_ZOOM} max={MAX_ZOOM} onScaleChange={onZoomChange} />
          </div>
        )}

        <div className="lp-file-preview__toolbar-group">
          {showRotate && <ToolbarButton tooltip="Rotate" icon="fa-rotate-right" onClick={onRotate} />}
          {showOpen && (
            <ToolbarButton tooltip="Open PDF in new window" icon="fa-arrow-up-right-from-square" onClick={onOpenInNewWindow} />
          )}
          {showFit && <ToolbarButton tooltip={fitLabel} icon={fitIcon} onClick={onToggleFit} />}
        </div>

        {showExtras && toolbarActions.length > 0 && (
          <div className="lp-file-preview__toolbar-group">
            {toolbarActions.map((a) => (
              <ToolbarButton
                key={a.id}
                tooltip={a.label}
                icon={a.icon.replace(/^fa-classic\s+fa-(solid|regular|light|thin)\s+/, '')}
                onClick={a.onClick}
              />
            ))}
          </div>
        )}

        <PopoverDropdownMenu
          items={menuItems}
          onSelect={handleMenuSelect}
          ariaLabel="More document actions"
          align="bottom-end"
          portal
        />
      </div>
    </div>
  );
};

export default PreviewControls;
