/**
 * usePreviewState — manages zoom, rotation, and page state for the file previewer.
 * Pure React state hook with no side effects or API calls.
 *
 * @since 0.3.0
 */
import { useState, useCallback, useMemo } from 'react';

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 2.0;
const ZOOM_STEP = 0.1;
const DEFAULT_ZOOM = 1.0;

export interface PreviewState {
  zoom: number;
  rotation: number;
  page: number;
  totalPages: number;
  fitMode: 'none' | 'page' | 'width';
}

export interface PreviewActions {
  zoomIn: () => void;
  zoomOut: () => void;
  /** Set an exact zoom (fraction, clamped to 50%–200%); leaves any fit preset. */
  setZoomLevel: (zoom: number) => void;
  fitWidth: () => void;
  fitPage: () => void;
  resetZoom: () => void;
  rotate: () => void;
  toggleFit: () => void;
  setPage: (page: number) => void;
  setTotalPages: (total: number) => void;
  reset: () => void;
}

export function usePreviewState(): PreviewState & { actions: PreviewActions } {
  const [zoom, setZoom] = useState(DEFAULT_ZOOM);
  const [rotation, setRotation] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [fitMode, setFitMode] = useState<'none' | 'page' | 'width'>('none');

  const zoomIn = useCallback(() => {
    setZoom((z) => Math.min(Math.round((z + ZOOM_STEP) * 10) / 10, MAX_ZOOM));
  }, []);

  const zoomOut = useCallback(() => {
    setZoom((z) => Math.max(Math.round((z - ZOOM_STEP) * 10) / 10, MIN_ZOOM));
  }, []);

  const setZoomLevel = useCallback((next: number) => {
    setZoom(Math.min(Math.max(Math.round(next * 100) / 100, MIN_ZOOM), MAX_ZOOM));
    setFitMode('none');
  }, []);

  const fitWidth = useCallback(() => {
    setZoom(1.0);
    setFitMode('width');
  }, []);

  const fitPage = useCallback(() => {
    setZoom(0.75);
    setFitMode('page');
  }, []);

  const resetZoom = useCallback(() => {
    setZoom(DEFAULT_ZOOM);
    setFitMode('none');
  }, []);

  const rotate = useCallback(() => {
    setRotation((r) => (r + 90) % 360);
  }, []);

  const toggleFit = useCallback(() => {
    setFitMode((current) => {
      if (current === 'page') {
        setZoom(1.0);
        return 'width';
      } else {
        setZoom(0.75);
        return 'page';
      }
    });
  }, []);

  const reset = useCallback(() => {
    setZoom(DEFAULT_ZOOM);
    setRotation(0);
    setPage(1);
    setTotalPages(1);
    setFitMode('none');
  }, []);

  const actions = useMemo(
    () => ({
      zoomIn,
      zoomOut,
      setZoomLevel,
      fitWidth,
      fitPage,
      resetZoom,
      rotate,
      toggleFit,
      setPage,
      setTotalPages,
      reset,
    }),
    [zoomIn, zoomOut, setZoomLevel, fitWidth, fitPage, resetZoom, rotate, toggleFit, reset],
  );

  return { zoom, rotation, page, totalPages, fitMode, actions };
}
