/**
 * ImageRenderer — renders PNG/JPG/GIF/WEBP images with CSS transforms.
 * Uses a native `<img>` element; zoom and rotation applied via CSS transform.
 * No external library needed.
 *
 * When the image fails to load, renders a FallbackView inline (the parent
 * does not need to know about the error).
 *
 * @since 0.3.0
 */
import React, { useState } from 'react';
import FallbackView from './FallbackView';
import type { ImageRendererProps } from './types';

const IMAGE_STYLES = `
.lp-file-preview__image-scroll {
  overflow: auto;
  height: 100%;
  width: 100%;
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding: 16px;
  box-sizing: border-box;
}
.lp-file-preview__image {
  max-width: none;
  transition: transform 150ms ease;
  transform-origin: center center;
  user-select: none;
}
`;

const ImageRenderer: React.FC<ImageRendererProps> = ({
  url,
  zoom,
  rotation,
  fileName = 'image',
  onDownload,
}) => {
  const [hasError, setHasError] = useState(false);

  if (hasError) {
    return (
      <FallbackView
        fileName={fileName}
        reason="render-error"
        onDownload={onDownload ?? (() => {})}
      />
    );
  }

  return (
    <div className="lp-file-preview__image-scroll">
      <style>{IMAGE_STYLES}</style>
      <img
        src={url}
        alt="File preview"
        onError={() => setHasError(true)}
        className="lp-file-preview__image"
        style={{ transform: `scale(${zoom}) rotate(${rotation}deg)` }}
        draggable={false}
      />
    </div>
  );
};

export default ImageRenderer;
