/**
 * Status of a file being uploaded.
 * @since 0.5.0
 */
export type FileUploadStatus = 'idle' | 'validating' | 'uploading' | 'success' | 'error';

/**
 * Represents a single file in the upload queue with its processing state.
 * @since 0.5.0
 */
export interface UploadFile {
  /** The native File object. */
  file: File;
  /** Unique identifier for tracking this file in the queue. */
  id: string;
  /** Current processing status. */
  status: FileUploadStatus;
  /** Upload progress percentage (0–100). Only meaningful when status is 'uploading'. */
  progress: number;
  /** Error message when status is 'error'. */
  error?: string;
}

/**
 * Result of file validation before upload begins.
 * @since 0.5.0
 */
export interface FileValidationResult {
  /** Whether the file is valid and can proceed to upload. */
  valid: boolean;
  /** Human-readable error message when invalid. */
  error?: string;
}

/**
 * FileUpload component props – fully dynamic, data-driven configuration.
 *
 * A file upload entry point with drag-and-drop support, file validation,
 * and progress tracking. Keeps domain-specific validation rules outside
 * the component via the `validate` callback.
 *
 * Design-system alignment:
 * - Uses Button as the visible trigger
 * - Native file input for accessibility
 * - Drag-and-drop zone with visual feedback
 * - Progress indicator per file
 * - Validation errors via inline messages
 *
 * @see design-system/components/molecules/upload-import-entry-point.yaml
 * @since 0.5.0
 */
export interface FileUploadProps {
  /**
   * Accepted file types (MIME types or extensions).
   * Passed to the native input's `accept` attribute.
   * @example '.pdf,.csv' or 'image/*,application/pdf'
   */
  accept?: string;

  /**
   * Whether multiple files can be selected at once.
   * @default false
   */
  multiple?: boolean;

  /**
   * Maximum file size in bytes. Files exceeding this are rejected during validation.
   * When undefined, no size limit is enforced by the component.
   */
  maxFileSize?: number;

  /**
   * Maximum number of files allowed when `multiple` is true.
   * When undefined, no count limit is enforced by the component.
   */
  maxFiles?: number;

  /**
   * Whether the upload control is disabled.
   * @default false
   */
  disabled?: boolean;

  /**
   * Reason displayed when disabled. Required for accessibility when disabled is true.
   */
  disabledReason?: string;

  /**
   * Custom label for the trigger button.
   * @default 'Upload File' or 'Upload Files' based on `multiple`
   */
  label?: string;

  /**
   * Helper text shown below the drop zone describing accepted file types or constraints.
   */
  helperText?: string;

  /**
   * Custom validation function. Called for each file before upload begins.
   * Return `{ valid: true }` to proceed or `{ valid: false, error: '...' }` to reject.
   * When not provided, only `accept` and `maxFileSize` are checked.
   */
  validate?: (file: File) => FileValidationResult | Promise<FileValidationResult>;

  /**
   * Called when files are selected and pass validation.
   * The consumer is responsible for performing the actual upload.
   */
  onUpload?: (files: File[]) => void;

  /**
   * Called when a file is removed from the queue by the user.
   */
  onRemove?: (file: UploadFile) => void;

  /**
   * Called when files fail validation.
   */
  onValidationError?: (errors: Array<{ file: File; error: string }>) => void;

  /**
   * Additional CSS class name(s).
   */
  className?: string;

  /**
   * DOM id.
   */
  id?: string;

  /**
   * Accessible label override for the trigger button.
   */
  ariaLabel?: string;
}
