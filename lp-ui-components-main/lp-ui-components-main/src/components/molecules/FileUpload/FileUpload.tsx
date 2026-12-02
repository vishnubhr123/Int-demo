import React, { useCallback, useId, useRef, useState } from 'react';
import type { FileUploadProps, UploadFile, FileValidationResult } from './types';
import { Icon } from '../../atoms/Icon';


const FILE_UPLOAD_STYLES = `
.lp-file-upload__dropzone {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 32px 16px;
  border: 2px dashed var(--lp-color-border, #e3e6ed);
  border-radius: var(--lp-radius, 6px);
  background: var(--lp-color-surface, #ffffff);
  cursor: pointer;
  transition: border-color 150ms ease, background-color 150ms ease;
  text-align: center;
}
.lp-file-upload__dropzone:hover:not(.lp-file-upload__dropzone--disabled) {
  background: var(--lp-color-hover, #f3f8fc);
}
.lp-file-upload__dropzone:focus-visible {
  outline: none;
  box-shadow: 0 0 0 4px var(--lp-color-input-focus-ring, rgba(0, 83, 144, 0.24));
}
.lp-file-upload__dropzone--active {
  border-color: var(--lp-color-primary, #005390);
  background: #eef7fc;
}
.lp-file-upload__dropzone--disabled {
  cursor: not-allowed;
  opacity: 0.6;
}
.lp-file-upload__icon {
  font-size: 24px;
  color: var(--lp-color-text-muted, #525b75);
}
.lp-file-upload__text {
  font-family: var(--lp-font-family, "Nunito Sans", "Open Sans", Arial, sans-serif);
  font-size: 14px;
  font-weight: 700;
  color: var(--lp-color-text, #31374a);
}
.lp-file-upload__helper {
  font-family: var(--lp-font-family, "Nunito Sans", "Open Sans", Arial, sans-serif);
  font-size: 12px;
  color: var(--lp-color-text-muted, #525b75);
  margin-top: 4px;
}
.lp-file-upload__list {
  list-style: none;
  margin: 8px 0 0 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.lp-file-upload__item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border: 1px solid var(--lp-color-border, #e3e6ed);
  border-radius: var(--lp-radius, 6px);
  font-family: var(--lp-font-family, "Nunito Sans", "Open Sans", Arial, sans-serif);
  font-size: 13px;
  color: var(--lp-color-text, #31374a);
  background: var(--lp-color-surface, #ffffff);
}
.lp-file-upload__item-name {
  min-width: 0;
  flex: 1 1 auto;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.lp-file-upload__item-size {
  flex-shrink: 0;
  color: var(--lp-color-text-muted, #525b75);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
.lp-file-upload__item-status--error { color: var(--lp-color-danger, #b42318); font-size: 12px; }
.lp-file-upload__item-status--uploading { color: var(--lp-color-primary, #005390); font-size: 12px; }
.lp-file-upload__item-status--success { color: var(--lp-color-success, #0f7b4f); font-size: 12px; }
.lp-file-upload__remove {
  flex-shrink: 0;
  display: inline-flex;
  width: 24px;
  height: 24px;
  align-items: center;
  justify-content: center;
  border: none;
  border-radius: var(--lp-radius, 6px);
  background: transparent;
  cursor: pointer;
  color: var(--lp-color-text-muted, #525b75);
  font-size: 12px;
  padding: 0;
}
.lp-file-upload__remove:hover {
  background: var(--lp-color-hover, #f3f8fc);
  color: var(--lp-color-text, #31374a);
}
.lp-file-upload__remove:focus-visible {
  outline: none;
  box-shadow: 0 0 0 4px var(--lp-color-input-focus-ring, rgba(0, 83, 144, 0.24));
}

`;

let fileIdCounter = 0;
function generateFileId(): string {
  return `file-${++fileIdCounter}-${Date.now()}`;
}
function formatFileSize(bytes: number): string {
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

/** Checks whether a file matches the accepted MIME types / extensions string. */
function matchesAcceptedTypes(file: File, accept: string): boolean {
  const acceptedTypes = accept.split(',').map((t) => t.trim().toLowerCase());
  const fileExt = '.' + file.name.split('.').pop()?.toLowerCase();
  const fileMime = file.type.toLowerCase();
  return acceptedTypes.some((type) => {
    if (type.startsWith('.')) return fileExt === type;
    if (type.endsWith('/*')) return fileMime.startsWith(type.replace('/*', '/'));
    return fileMime === type;
  });
}

/** Validates a single file against built-in and custom validators. Returns error string or null. */
async function validateSingleFile(
  file: File,
  builtInValidate: (f: File) => { valid: boolean; error?: string },
  customValidate?: (f: File) => { valid: boolean; error?: string } | Promise<{ valid: boolean; error?: string }>,
): Promise<string | null> {
  const builtInResult = builtInValidate(file);
  if (!builtInResult.valid) return builtInResult.error!;
  if (customValidate) {
    const customResult = await customValidate(file);
    if (!customResult.valid) return customResult.error ?? 'Validation failed';
  }
  return null;
}

/**
 * FileUpload – File upload entry point with drag-and-drop, validation, and progress.
 * @since 0.5.0
 */
export const FileUpload: React.FC<FileUploadProps> = ({
  accept,
  multiple = false,
  maxFileSize,
  maxFiles,
  disabled = false,
  disabledReason,
  label,
  helperText,
  validate,
  onUpload,
  onRemove,
  onValidationError,
  className = '',
  id,
  ariaLabel,
}) => {
  const [files, setFiles] = useState<UploadFile[]>([]);
  const [isDragOver, setIsDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const generatedId = useId();
  const componentId = id ?? generatedId;
  const helperId = `${componentId}-helper`;
  const disabledReasonId = `${componentId}-disabled-reason`;
  const buttonLabel = label ?? (multiple ? 'Upload Files' : 'Upload File');

  const builtInValidate = useCallback(
    (file: File): FileValidationResult => {
      if (maxFileSize && file.size > maxFileSize)
        return { valid: false, error: `File exceeds maximum size of ${formatFileSize(maxFileSize)}` };
      if (accept) {
        if (!matchesAcceptedTypes(file, accept))
          return { valid: false, error: `File type not accepted. Allowed: ${accept}` };
      }
      return { valid: true };
    },
    [accept, maxFileSize],
  );

  const processFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const incoming = Array.from(fileList);

      // Enforce max files limit
      if (maxFiles && multiple) {
        const allowed = maxFiles - files.length;
        if (allowed <= 0) {
          onValidationError?.([{ file: incoming[0], error: `Maximum of ${maxFiles} files allowed` }]);
          return;
        }
        incoming.splice(allowed);
      }

      // Validate each file
      const validFiles: File[] = [];
      const errors: Array<{ file: File; error: string }> = [];
      const newUploadFiles: UploadFile[] = [];

      for (const file of incoming) {
        const error = await validateSingleFile(file, builtInValidate, validate);
        if (error) {
          errors.push({ file, error });
        } else {
          validFiles.push(file);
          newUploadFiles.push({ file, id: generateFileId(), status: 'idle', progress: 0 });
        }
      }

      if (errors.length > 0) onValidationError?.(errors);
      if (newUploadFiles.length > 0) {
        setFiles((prev) => (multiple ? [...prev, ...newUploadFiles] : newUploadFiles));
        onUpload?.(validFiles);
      }
    },
    [files, multiple, maxFiles, builtInValidate, validate, onUpload, onValidationError],
  );

  const handleInputChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      if (e.target.files && e.target.files.length > 0) processFiles(e.target.files);
      e.target.value = '';
    },
    [processFiles],
  );

  const handleTriggerClick = useCallback(() => {
    if (!disabled) inputRef.current?.click();
  }, [disabled]);

  const handleDragEnter = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (!disabled) setIsDragOver(true);
    },
    [disabled],
  );
  const handleDragOver = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (!disabled) setIsDragOver(true);
    },
    [disabled],
  );
  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
  }, []);
  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setIsDragOver(false);
      if (!disabled && e.dataTransfer.files.length > 0) processFiles(e.dataTransfer.files);
    },
    [disabled, processFiles],
  );

  const handleRemoveFile = useCallback(
    (uploadFile: UploadFile) => {
      setFiles((prev) => prev.filter((f) => f.id !== uploadFile.id));
      onRemove?.(uploadFile);
    },
    [onRemove],
  );

  const dropzoneClasses = [
    'lp-file-upload__dropzone',
    isDragOver ? 'lp-file-upload__dropzone--active' : '',
    disabled ? 'lp-file-upload__dropzone--disabled' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const describedBy =
    [helperText ? helperId : undefined, disabled && disabledReason ? disabledReasonId : undefined]
      .filter(Boolean)
      .join(' ') || undefined;

  return (
    <>
      <style>{FILE_UPLOAD_STYLES}</style>
      <div className={`lp-file-upload ${className}`.trim()} id={componentId}>
        {/* Dropzone — entire zone is a <button> for keyboard accessibility (matches ap-prototype) */}
        <button
          type="button"
          className={dropzoneClasses}
          disabled={disabled}
          aria-label={ariaLabel ?? buttonLabel}
          aria-describedby={describedBy}
          aria-busy={files.some((f) => f.status === 'uploading') || undefined}
          onClick={handleTriggerClick}
          onDragEnter={handleDragEnter}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
        >
          <span aria-hidden="true" className="lp-file-upload__icon">
            <Icon name="inbox" size="xl" />
          </span>
          <span className="lp-file-upload__text">
            {isDragOver ? 'Drop files here' : 'Drag and drop files here, or click to browse'}
          </span>
        </button>
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          multiple={multiple}
          disabled={disabled}
          onChange={handleInputChange}
          style={{ display: 'none' }}
          tabIndex={-1}
          aria-hidden="true"
        />

        {helperText && (
          <p id={helperId} className="lp-file-upload__helper">
            {helperText}
          </p>
        )}
        {disabled && disabledReason && (
          <p id={disabledReasonId} className="lp-file-upload__helper" style={{ fontStyle: 'italic' }}>
            {disabledReason}
          </p>
        )}

        {files.length > 0 && (
          <ul className="lp-file-upload__list" aria-label="Selected files">
            {files.map((uploadFile) => (
              <li key={uploadFile.id} className="lp-file-upload__item">
                <Icon name="file" size="md" decorative />
                <span className="lp-file-upload__item-name">{uploadFile.file.name}</span>
                <span className="lp-file-upload__item-size">{formatFileSize(uploadFile.file.size)}</span>
                {uploadFile.status === 'error' && (
                  <span className="lp-file-upload__item-status--error">{uploadFile.error}</span>
                )}
                {uploadFile.status === 'uploading' && (
                  <span className="lp-file-upload__item-status--uploading">{uploadFile.progress}%</span>
                )}
                {uploadFile.status === 'success' && (
                  <span className="lp-file-upload__item-status--success">✓ Uploaded</span>
                )}
                <button
                  type="button"
                  className="lp-file-upload__remove"
                  onClick={() => handleRemoveFile(uploadFile)}
                  aria-label={`Remove ${uploadFile.file.name}`}
                >
                  <Icon name="xmark" size="sm" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
};

FileUpload.displayName = 'LPFileUpload';
