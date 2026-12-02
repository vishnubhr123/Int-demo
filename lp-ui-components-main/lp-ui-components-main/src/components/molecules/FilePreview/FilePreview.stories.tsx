import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import { FilePreview } from './FilePreview';

const meta: Meta<typeof FilePreview> = {
  title: 'Molecules/FilePreview/React',
  component: FilePreview,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: `
## FilePreview

Domain-agnostic, read-only file previewer (PDF + image) rendered inside a resizable Drawer.
The consumer fetches the presigned URL and passes it via props; FilePreview decides how to
render it (PDF via react-pdf / pdf.js, image via a native \`<img>\`, or a download-only fallback).

This is the reusable render core intended as the foundation for richer document-review
surfaces (e.g. confidence-tinted bounding-box overlays) layered on top of it.

### React
\`\`\`tsx
import { FilePreview } from '@procurementpartners/lp-ui-components/FilePreview';

<FilePreview
  open={isOpen}
  url={presignedUrl}
  fileName="invoice-1024.pdf"
  contentType="application/pdf"
  fileSizeBytes={482191}
  isLoading={false}
  error={null}
  onClose={() => setOpen(false)}
  onDownload={() => downloadFile()}
/>
\`\`\`

### Props Summary Table
| Prop | Type | Default | Description |
|------|------|---------|-------------|
| open | boolean | — | Whether the drawer is visible |
| url | string \\| null | — | Presigned file URL (null while loading) |
| fileName | string | — | Display filename |
| contentType | string | — | MIME type (e.g. application/pdf, image/png) |
| fileSizeBytes | number | — | File size; drives the 20 MB render cap |
| isLoading | boolean | — | Consumer is still fetching the URL |
| error | string \\| null | — | Consumer fetch error (null if none) |
| onClose | () => void | — | Dismiss callback |
| onDownload | () => void | — | Download callback |
| width | string | '55vw' | Drawer width (CSS value) |
| minWidth | string | '400px' | Min resize width |

### Render decision
- **PDF** (\`application/pdf\`, ≤20 MB, ≤100 pages, not password-protected) → multi-page pdf.js render with zoom/rotate/fit/page-nav.
- **Image** (png/jpg/gif/webp, ≤20 MB) → native image render with zoom/rotate.
- **Fallback** otherwise → download-only panel (oversized, too many pages, password-protected, unsupported, missing).
        `,
      },
    },
  },
  tags: ['autodocs'],
};

export default meta;
type Story = StoryObj<typeof FilePreview>;

/** A small inline SVG data URI so the image path renders offline in Storybook. */
const SAMPLE_IMAGE_DATA_URI =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800" viewBox="0 0 600 800">
      <rect width="600" height="800" fill="#f8fafc"/>
      <rect x="40" y="40" width="520" height="90" fill="#005390"/>
      <text x="60" y="95" font-family="Arial" font-size="28" fill="#ffffff">INVOICE</text>
      <rect x="40" y="160" width="520" height="1" fill="#cbd0dd"/>
      <text x="40" y="210" font-family="Arial" font-size="16" fill="#31374a">Bill To: Acme Corp</text>
      <text x="40" y="240" font-family="Arial" font-size="16" fill="#31374a">Invoice #: INV-1024</text>
      <text x="40" y="270" font-family="Arial" font-size="16" fill="#31374a">Total: $4,820.19</text>
      <rect x="40" y="320" width="520" height="40" fill="#e3e6ed"/>
      <rect x="40" y="370" width="520" height="40" fill="#f3f8fc"/>
      <rect x="40" y="420" width="520" height="40" fill="#f3f8fc"/>
    </svg>`,
  );

/** Image preview — full zoom/rotate toolbar, renders offline. */
export const ImagePreview: Story = {
  render: () => {
    const [open, setOpen] = useState(true);
    return (
      <div style={{ minHeight: '600px', padding: '20px' }}>
        <button onClick={() => setOpen(true)}>Open Preview</button>
        <FilePreview
          open={open}
          url={SAMPLE_IMAGE_DATA_URI}
          fileName="invoice-1024.png"
          contentType="image/png"
          fileSizeBytes={128_000}
          isLoading={false}
          error={null}
          onClose={() => setOpen(false)}
          onDownload={() => alert('Download clicked')}
        />
      </div>
    );
  },
};

/** Loading state — shown while the consumer fetches the presigned URL. */
export const Loading: Story = {
  render: () => {
    const [open, setOpen] = useState(true);
    return (
      <div style={{ minHeight: '600px', padding: '20px' }}>
        <button onClick={() => setOpen(true)}>Open Preview</button>
        <FilePreview
          open={open}
          url={null}
          fileName="invoice-1024.pdf"
          contentType="application/pdf"
          fileSizeBytes={482_191}
          isLoading={true}
          error={null}
          onClose={() => setOpen(false)}
          onDownload={() => alert('Download clicked')}
        />
      </div>
    );
  },
};

/** Error state — consumer's fetch failed; shows the download-only fallback. */
export const FetchError: Story = {
  render: () => {
    const [open, setOpen] = useState(true);
    return (
      <div style={{ minHeight: '600px', padding: '20px' }}>
        <button onClick={() => setOpen(true)}>Open Preview</button>
        <FilePreview
          open={open}
          url={null}
          fileName="invoice-1024.pdf"
          contentType="application/pdf"
          fileSizeBytes={482_191}
          isLoading={false}
          error="Failed to load file"
          onClose={() => setOpen(false)}
          onDownload={() => alert('Download clicked')}
        />
      </div>
    );
  },
};

/** Oversized fallback — file exceeds the 20 MB render cap. */
export const OversizedFallback: Story = {
  render: () => {
    const [open, setOpen] = useState(true);
    return (
      <div style={{ minHeight: '600px', padding: '20px' }}>
        <button onClick={() => setOpen(true)}>Open Preview</button>
        <FilePreview
          open={open}
          url="https://example.com/huge.pdf"
          fileName="annual-report.pdf"
          contentType="application/pdf"
          fileSizeBytes={48 * 1024 * 1024}
          isLoading={false}
          error={null}
          onClose={() => setOpen(false)}
          onDownload={() => alert('Download clicked')}
        />
      </div>
    );
  },
};

/** Unsupported type fallback — e.g. a .docx that can't render in-browser. */
export const UnsupportedFallback: Story = {
  render: () => {
    const [open, setOpen] = useState(true);
    return (
      <div style={{ minHeight: '600px', padding: '20px' }}>
        <button onClick={() => setOpen(true)}>Open Preview</button>
        <FilePreview
          open={open}
          url="https://example.com/contract.docx"
          fileName="contract.docx"
          contentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          fileSizeBytes={64_000}
          isLoading={false}
          error={null}
          onClose={() => setOpen(false)}
          onDownload={() => alert('Download clicked')}
        />
      </div>
    );
  },
};


/**
 * Real PDF preview — renders an actual multi-page invoice through pdf.js so the
 * text layer / annotation layer can be inspected (regression check for the
 * "duplicate plain text under the canvas" bug).
 *
 * Requires the file at `.storybook/sample-files/PDC-Invoice-9360612591.pdf`
 * (served at `/sample-files/…`; dev-only, not published). If the file is missing
 * the preview falls back to the download-only panel.
 *
 * What to check: the page looks like the PDF (canvas only). There must be NO second
 * block of smaller, reflowed plain text beneath/over the page, and selecting text
 * should highlight it in place on the canvas.
 */
export const RealPdfInvoice: Story = {
  render: () => {
    const [open, setOpen] = useState(true);
    return (
      <div style={{ minHeight: '600px', padding: '20px' }}>
        <button onClick={() => setOpen(true)}>Open Preview</button>
        <FilePreview
          open={open}
          url="/sample-files/PDC-Invoice-9360612591.pdf"
          fileName="PDC-Invoice-9360612591.pdf"
          contentType="application/pdf"
          fileSizeBytes={250_000}
          isLoading={false}
          error={null}
          onClose={() => setOpen(false)}
          onDownload={() => alert('Download clicked')}
        />
      </div>
    );
  },
};
