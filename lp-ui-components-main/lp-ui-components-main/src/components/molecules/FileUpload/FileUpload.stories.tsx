import type { Meta, StoryObj } from '@storybook/react';
import { FileUpload } from './FileUpload';

/**
 * FileUpload – File upload entry point with drag-and-drop, validation, and progress.
 *
 * Provides a governed action entry point for file upload workflows.
 * Supports direct file picker, drag-and-drop, file type/size validation,
 * and disabled-with-reason state.
 *
 * @see design-system/components/molecules/upload-import-entry-point.yaml
 */
const meta: Meta<typeof FileUpload> = {
  title: 'Molecules/FileUpload/React',
  component: FileUpload,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
  },
  argTypes: {
    accept: {
      control: 'text',
      description: 'Accepted file types (MIME or extensions)',
    },
    multiple: {
      control: 'boolean',
      description: 'Allow multiple file selection',
    },
    maxFileSize: {
      control: 'number',
      description: 'Maximum file size in bytes',
    },
    maxFiles: {
      control: 'number',
      description: 'Maximum number of files (when multiple)',
    },
    disabled: {
      control: 'boolean',
      description: 'Whether the upload is disabled',
    },
    disabledReason: {
      control: 'text',
      description: 'Reason displayed when disabled',
    },
    label: {
      control: 'text',
      description: 'Custom button label',
    },
    helperText: {
      control: 'text',
      description: 'Helper text for file constraints',
    },
  },
};

export default meta;
type Story = StoryObj<typeof FileUpload>;

/** Default single file upload. */
export const Default: Story = {
  args: {
    helperText: 'Select a file to upload',
    onUpload: (files) => console.log('Upload:', files),
  },
};

/** Accept only PDF and CSV files with size limit. */
export const WithConstraints: Story = {
  args: {
    accept: '.pdf,.csv',
    maxFileSize: 10 * 1024 * 1024,
    helperText: 'PDF or CSV files, max 10MB',
    onUpload: (files) => console.log('Upload:', files),
    onValidationError: (errors) => console.log('Validation errors:', errors),
  },
};

/** Multiple file upload with max count. */
export const MultipleFiles: Story = {
  args: {
    multiple: true,
    maxFiles: 5,
    accept: 'image/*',
    helperText: 'Upload up to 5 images (PNG, JPG, GIF)',
    onUpload: (files) => console.log('Upload:', files),
  },
};

/** Disabled state with reason. */
export const Disabled: Story = {
  args: {
    disabled: true,
    disabledReason: 'Complete the form above before uploading files.',
    helperText: 'PDF or CSV files, max 10MB',
  },
};

/** Custom label. */
export const CustomLabel: Story = {
  args: {
    label: 'Import Records',
    accept: '.csv,.xlsx',
    helperText: 'CSV or Excel files for bulk import',
    onUpload: (files) => console.log('Import:', files),
  },
};

/** With custom validation function. */
export const CustomValidation: Story = {
  args: {
    accept: '.csv',
    helperText: 'CSV files only, filename must start with "report-"',
    validate: (file: File) => {
      if (!file.name.startsWith('report-')) {
        return { valid: false, error: 'Filename must start with "report-"' };
      }
      return { valid: true };
    },
    onUpload: (files) => console.log('Upload:', files),
    onValidationError: (errors) => console.log('Errors:', errors),
  },
};
