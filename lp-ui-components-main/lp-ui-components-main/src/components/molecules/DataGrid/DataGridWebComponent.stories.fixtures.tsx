/**
 * Shared fixtures for the `<lp-data-grid>` stories.
 *
 * Imported by `DataGridWebComponent.stories.tsx` and by the Web Component scrubber test in
 * `DataGridHorizontalScroll.interactions.stories.tsx`, so both render the exact same elements. This
 * is not a stories file: the `.stories.fixtures.tsx` name keeps it out of the Storybook stories glob
 * and, through `tsconfig.build.json`'s `src/**\/*.stories.*` exclude, out of the published types.
 */
import { useEffect, useRef } from 'react';
import { registerDataGridElement, type LPDataGridElement } from './DataGridWebComponent';
import type { DataGridProps, LPColDef } from './types';

// Register the custom element (idempotent).
registerDataGridElement();

interface SampleRow {
  fileName: string;
  sender: string;
  recipient: string;
  subject: string;
  receivedAt: string;
  stage: string;
  status: string;
}

/** Five sample document rows used by the Web Component stories. */
export const sampleData: SampleRow[] = [
  {
    fileName: 'DOC-2026-0016.pdf',
    sender: 'john.doe@acme.com',
    recipient: 'inbox@company.com',
    subject: 'Document DOC-2026-0016',
    receivedAt: 'May 15, 9:15 PM',
    stage: 'Pending',
    status: 'Ready for Assignment',
  },
  {
    fileName: 'DOC-2026-0014.pdf',
    sender: 'accounts@vendor.com',
    recipient: 'inbox@company.com',
    subject: 'Document 66014',
    receivedAt: 'May 15, 1:53 PM',
    stage: 'Pending',
    status: 'Ready for Assignment',
  },
  {
    fileName: 'DOC-2026-0002.pdf',
    sender: 'john.doe@acme.com',
    recipient: 'inbox@company.com',
    subject: 'Document DOC-2026-0002',
    receivedAt: 'May 13, 9:30 PM',
    stage: 'Draft',
    status: 'Queued for Processing',
  },
  {
    fileName: 'DOC-2026-0053.pdf',
    sender: 'billing@supplier.com',
    recipient: 'inbox@company.com',
    subject: 'Document A12-0053',
    receivedAt: 'May 13, 5:43 PM',
    stage: 'Pending',
    status: 'Ready for Assignment',
  },
  {
    fileName: 'DOC-2026-7738.pdf',
    sender: 'ar@partner.com',
    recipient: 'inbox@company.com',
    subject: 'Document PFG-7738',
    receivedAt: 'May 12, 6:26 PM',
    stage: 'Draft',
    status: 'Queued for Processing',
  },
];

/** Seven sample columns (1,200px of minimum widths) used by the Web Component stories. */
export const sampleColumns: LPColDef<SampleRow>[] = [
  { field: 'fileName', headerName: 'File', minWidth: 200 },
  { field: 'sender', headerName: 'From', minWidth: 200 },
  { field: 'recipient', headerName: 'To', minWidth: 150 },
  { field: 'subject', headerName: 'Subject', minWidth: 200 },
  { field: 'receivedAt', headerName: 'Received', minWidth: 150 },
  { field: 'stage', headerName: 'Stage', minWidth: 120 },
  { field: 'status', headerName: 'Status', minWidth: 180 },
];

/**
 * Two 360×300 `<lp-data-grid>` elements with wide columns: `wc-scrubber-on` shows the horizontal
 * scrubber inside its shadow root; `wc-scrubber-off` has `horizontal-scrubber="false"`.
 */
export function WebComponentHorizontalScrubberDemo() {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = containerRef.current;
    if (!host) return;
    const scrubbing = document.createElement('lp-data-grid') as LPDataGridElement;
    scrubbing.dataset.testid = 'wc-scrubber-on';
    const optedOut = document.createElement('lp-data-grid') as LPDataGridElement;
    optedOut.dataset.testid = 'wc-scrubber-off';
    optedOut.setAttribute('horizontal-scrubber', 'false');
    host.append(scrubbing, optedOut);
    const config = {
      rowData: sampleData,
      columnDefs: sampleColumns,
      width: 360,
      height: 300,
    } as unknown as DataGridProps<unknown>;
    scrubbing.config = config;
    optedOut.config = config;
    return () => {
      scrubbing.remove();
      optedOut.remove();
    };
  }, []);

  return (
    <div style={{ padding: '20px' }}>
      <h3 style={{ marginBottom: '12px', fontFamily: 'sans-serif' }}>{'<lp-data-grid>'} horizontal scrubber</h3>
      <p
        style={{
          marginBottom: '16px',
          color: 'var(--lp-color-text-muted, #525b75)',
          fontFamily: 'sans-serif',
          fontSize: '14px',
        }}
      >
        Wide columns in a 360px grid: the scrubber floats above the native scrollbar inside the shadow root. The second
        grid has <code>horizontal-scrubber=&quot;false&quot;</code>.
      </p>
      <div ref={containerRef} style={{ display: 'grid', gap: 20 }} />
    </div>
  );
}
