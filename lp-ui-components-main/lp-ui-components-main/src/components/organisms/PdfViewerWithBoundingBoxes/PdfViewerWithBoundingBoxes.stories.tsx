import { useMemo, useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import { PdfViewerWithBoundingBoxes } from './PdfViewerWithBoundingBoxes';
import { DocumentReviewSplitView } from './DocumentReviewSplitView';
import type { PdfBoundingBox, PdfDocumentOption, ToolbarAction } from './types';

const meta: Meta<typeof PdfViewerWithBoundingBoxes> = {
  title: 'Organisms/PdfViewerWithBoundingBoxes',
  component: PdfViewerWithBoundingBoxes,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'PDF viewer and split document-review workspace, matching the design-system contract ' +
          '(components/molecules/pdf-viewer-with-bounding-boxes.yaml). Toolbar: document selector, ' +
          'page selector, zoom, reset/rotation, overflow. Bounding boxes are real buttons with ' +
          'percentage geometry, confidence tone, and a tooltip. States: ready / loading / error. ' +
          'DocumentReviewSplitView provides the collapsible split frame.',
      },
    },
  },
  tags: ['autodocs'],
  argTypes: {
    state: { control: 'radio', options: ['ready', 'loading', 'error'] },
    pageFit: { control: 'radio', options: ['contain', 'fill'] },
    zoomLabel: { control: 'text' },
  },
};

export default meta;
type Story = StoryObj<typeof PdfViewerWithBoundingBoxes>;

const PDF_URL = '/sample-files/Extraction-Training-01.pdf';

const DOCUMENTS: PdfDocumentOption[] = [
  { id: 'document-1', label: 'Extraction-Training-01.pdf' },
  { id: 'document-2', label: 'Supporting Document.PDF' },
];

// Percentage geometry (0–100), 1-based page — the design-system box contract.
const BOXES: PdfBoundingBox[] = [
  { id: 'invoice-number', field: 'Invoice Number', text: 'TRAIN-1001', confidence: 'High confidence', tone: 'high', page: 1, x: 5, y: 14.5, width: 33, height: 3 },
  { id: 'invoice-date', field: 'Invoice Date', text: 'September 1, 2026', confidence: 'High confidence', tone: 'high', page: 1, x: 5, y: 16.5, width: 38, height: 3 },
  { id: 'bill-to', field: 'Bill To', text: 'Example Care Group', confidence: 'Medium confidence', tone: 'medium', page: 1, x: 5, y: 24, width: 40, height: 3 },
  { id: 'total', field: 'Total', text: '$196.35', confidence: 'Low confidence', tone: 'low', page: 1, x: 78, y: 62, width: 14, height: 3.5 },
];

const viewerArgs = {
  title: 'Extraction-Training-01.pdf',
  url: PDF_URL,
  documents: DOCUMENTS,
  selectedDocumentId: 'document-1',
  currentPage: 1,
  totalPages: 1,
  boxes: BOXES,
  state: 'ready' as const,
};

/**
 * A work-surface (app-owned content): a 60px header row (tabs + related links)
 * that aligns with the split-view toggle rail, then a scrollable field body.
 */
const WorkSurface: React.FC<{ activeId?: string; onSelect: (id: string) => void }> = ({ activeId, onSelect }) => (
  <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0, fontFamily: 'Arial' }}>
    {/* 60px header row. The left padding reserves the 72px leading slot the
        split-view toggle floats over, so the tabs start after it (like the
        design's document-review-tabs-bar). */}
    <div
      style={{
        height: 60,
        flexShrink: 0,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '0 36px 0 76px',
        borderBottom: '1px solid #e3e6ed',
        boxSizing: 'border-box',
      }}
    >
      <nav style={{ display: 'flex', gap: 20, fontSize: 14 }} aria-label="Review sections">
        <a href="#review" style={{ color: '#005390', fontWeight: 700, textDecoration: 'none', borderBottom: '2px solid #005390', paddingBottom: 18 }}>Header</a>
        <a href="#review" style={{ color: '#525b75', textDecoration: 'none' }}>Items</a>
        <a href="#review" style={{ color: '#525b75', textDecoration: 'none' }}>PO</a>
      </nav>
      <nav style={{ display: 'flex', gap: 16, fontSize: 13 }} aria-label="Related tools">
        <a href="#review" style={{ color: '#005390', textDecoration: 'none' }}>Distributions</a>
        <a href="#review" style={{ color: '#005390', textDecoration: 'none' }}>Workflow</a>
        <a href="#review" style={{ color: '#005390', textDecoration: 'none' }}>Notes &amp; History</a>
      </nav>
    </div>

    {/* Scrollable field body. */}
    <div id="review" style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: '16px 20px' }}>
      <h3 style={{ margin: '0 0 12px', color: '#005390', fontSize: 17, fontWeight: 700, borderBottom: '2px solid #005390', paddingBottom: 6 }}>
        Extracted fields
      </h3>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {BOXES.map((b) => (
          <button
            key={b.id}
            onClick={() => onSelect(b.id)}
            style={{
              display: 'flex', gap: 10, textAlign: 'left', padding: '10px 12px', borderRadius: 6,
              border: '1px solid', borderColor: b.id === activeId ? '#005390' : '#cbd0dd',
              background: b.id === activeId ? '#f3f8fc' : '#fff', cursor: 'pointer', fontSize: 13,
            }}
          >
            <span style={{ color: '#525b75', minWidth: 120 }}>{b.field}</span>
            <span style={{ color: '#31374a', fontWeight: 600 }}>{b.text}</span>
          </button>
        ))}
      </div>
    </div>
  </div>
);

/**
 * Shared split-view demo: stateful pane toggle + two-way box↔field linking.
 * Parameterized by the initial pane state so the open/closed/legacy story leaves
 * all reuse one render, keeping the markup in exactly one place.
 */
const SplitViewDemo: React.FC<{ initial: 'open' | 'closed' }> = ({ initial }) => {
  const [state, setState] = useState<'open' | 'closed'>(initial);
  const [activeId, setActiveId] = useState<string | undefined>();
  const boxes = BOXES.map((b) => ({ ...b, selected: b.id === activeId }));
  return (
    <div style={{ height: '100vh', width: '100vw' }}>
      <DocumentReviewSplitView
        label={`Document review workspace, document pane ${state}`}
        state={state}
        onToggleDocumentPane={setState}
        viewer={
          <PdfViewerWithBoundingBoxes
            {...viewerArgs}
            boxes={boxes}
            onBoundingBoxActivate={(b) => setActiveId(b.id)}
          />
        }
      >
        <WorkSurface activeId={activeId} onSelect={setActiveId} />
      </DocumentReviewSplitView>
    </div>
  );
};

/** Split view open: PDF pane left, work surface right. Toggle collapses the pane. */
export const SplitViewOpen: Story = {
  render: () => <SplitViewDemo initial="open" />,
};

/** Split view closed: document pane removed, work surface full width, reopen control in the rail. */
export const SplitViewClosed: Story = {
  render: () => <SplitViewDemo initial="closed" />,
};

/** Error fallback: viewer-local error alert inside the bounded viewer region. */
export const ErrorFallback: Story = {
  render: () => (
    <div style={{ height: '100vh', width: '100vw', padding: 24, boxSizing: 'border-box' }}>
      <div style={{ height: '100%', border: '1px solid #e3e6ed', borderRadius: 6, overflow: 'hidden' }}>
        <PdfViewerWithBoundingBoxes {...viewerArgs} url={null} boxes={[]} state="error" />
      </div>
    </div>
  ),
};

/**
 * One card at a time: the first box is selected, so its card stays open. Hover (or Tab to) another box and the selected box's
 * card hides so the two never overlap. Move the pointer away, or hover the selected box, and its card shows again.
 */
export const OneCardAtATime: Story = {
  render: () => (
    <div style={{ height: '100vh', width: '100vw', padding: 24, boxSizing: 'border-box' }}>
      <div style={{ height: '100%', border: '1px solid #e3e6ed', borderRadius: 6, overflow: 'hidden' }}>
        <PdfViewerWithBoundingBoxes {...viewerArgs} boxes={BOXES.map((box, index) => ({ ...box, selected: index === 0 }))} />
      </div>
    </div>
  ),
};
/**
 * Neutral boxes (`tone: 'neutral'`, `confidence: ''`): the brand blue, for hosts that hide confidence so no box
 * reads as good or bad. The tooltip shows only field + text and the aria-label omits confidence. The first box is
 * selected to show the stronger 32% fill on a neutral box.
 */
export const NeutralBoxes: Story = {
  render: () => (
    <div style={{ height: '100vh', width: '100vw', padding: 24, boxSizing: 'border-box' }}>
      <div style={{ height: '100%', border: '1px solid #e3e6ed', borderRadius: 6, overflow: 'hidden' }}>
        <PdfViewerWithBoundingBoxes
          {...viewerArgs}
          boxes={BOXES.map((box, index) => ({ ...box, tone: 'neutral' as const, confidence: '', selected: index === 0 }))}
        />
      </div>
    </div>
  ),
};
/**
 * Warning boxes (`tone: 'warning'`): the orange `--lp-color-warning`, with the same frame and fill as `low`. Use it for
 * low-confidence fields outlined in the warning tone, so a field and its PDF box share one colour. The first box is
 * selected to show the stronger 32% fill.
 */
export const WarningBoxes: Story = {
  render: () => (
    <div style={{ height: '100vh', width: '100vw', padding: 24, boxSizing: 'border-box' }}>
      <div style={{ height: '100%', border: '1px solid #e3e6ed', borderRadius: 6, overflow: 'hidden' }}>
        <PdfViewerWithBoundingBoxes
          {...viewerArgs}
          boxes={BOXES.map((box, index) => ({
            ...box,
            tone: 'warning' as const,
            confidence: 'Confidence 82%, below the 90% threshold',
            selected: index === 0,
          }))}
        />
      </div>
    </div>
  ),
};
/** Read-only fill preview: pageFit=fill, zoom label, no confidence boxes. */
export const ReadOnlyFillPreview: Story = {
  render: () => (
    <div style={{ height: '100vh', width: '100vw', padding: 24, boxSizing: 'border-box' }}>
      <div style={{ height: '100%', border: '1px solid #e3e6ed', borderRadius: 6, overflow: 'hidden' }}>
        <PdfViewerWithBoundingBoxes {...viewerArgs} boxes={[]} pageFit="fill" zoomLabel="100%" />
      </div>
    </div>
  ),
};

/**
 * Custom toolbar actions — how a consumer (e.g. LP.Invoices) adds its own toolbar
 * icon next to the built-in zoom/rotate controls, and adds entries to the overflow
 * (⋯) menu. Both are opt-in, declarative `ToolbarAction[]` props — the built-in
 * zoom/rotate/page controls are unaffected.
 *
 * - `extraActions`   → rendered as ghost icon buttons in the toolbar.
 * - `overflowActions`→ turns the ⋯ button into a real dropdown of these items.
 */
export const CustomToolbarActions: Story = {
  render: () => {
    const [log, setLog] = useState<string[]>([]);
    const record = (msg: string) => setLog((l) => [`${new Date().toLocaleTimeString()} — ${msg}`, ...l].slice(0, 6));

    // Custom icon buttons placed directly in the toolbar (after zoom/rotate).
    const extraActions: ToolbarAction[] = [
      {
        id: 'flag',
        label: 'Flag for review',
        icon: 'fa-classic fa-solid fa-flag',
        onClick: () => record('Flagged document for review'),
      },
      {
        id: 'open-new-window',
        label: 'Open in new window',
        icon: 'fa-classic fa-solid fa-arrow-up-right-from-square',
        onClick: () => { window.open(PDF_URL, '_blank', 'noopener,noreferrer'); record('Opened in new window'); },
      },
    ];

    // Items rendered inside the overflow (⋯) dropdown menu.
    const overflowActions: ToolbarAction[] = [
      { id: 'download', label: 'Download', icon: 'fa-classic fa-solid fa-download', onClick: () => record('Download clicked') },
      { id: 'print', label: 'Print', icon: 'fa-classic fa-solid fa-print', onClick: () => record('Print clicked') },
      { id: 'export', label: 'Export extracted data', icon: 'fa-classic fa-solid fa-file-export', onClick: () => record('Export clicked') },
    ];

    return (
      <div style={{ height: '100vh', width: '100vw', display: 'flex', flexDirection: 'column' }}>
        <div style={{ flex: 1, minHeight: 0, borderBottom: '1px solid #e3e6ed' }}>
          <PdfViewerWithBoundingBoxes
            {...viewerArgs}
            boxes={BOXES}
            extraActions={extraActions}
            overflowActions={overflowActions}
            onMoreActions={() => record('Overflow menu opened/selected')}
          />
        </div>
        <div style={{ flexShrink: 0, maxHeight: 160, overflow: 'auto', padding: '10px 16px', fontFamily: 'Arial', fontSize: 13, background: '#f8fafc' }}>
          <strong style={{ color: '#005390' }}>Action log</strong> (what the consumer handlers receive)
          <ul style={{ margin: '6px 0 0', paddingLeft: 18, color: '#525b75' }}>
            {log.length === 0 ? <li>Click the flag / open / ⋯ menu actions above…</li> : log.map((line) => <li key={line}>{line}</li>)}
          </ul>
        </div>
      </div>
    );
  },
};

/** Split View Open (Legacy Link) — same open split-view, retained story leaf name. */
export const States: Story = {
  name: 'Split View Open (Legacy Link)',
  render: () => <SplitViewDemo initial="open" />,
};

// ── Multiple-documents demo data ──────────────────────────────────────────────
//
// A document library the consumer (e.g. LP.Invoices) owns. Each entry carries its
// own source + page count + boxes. The component's built-in document button only
// re-selects the current doc, so the SWITCHING is driven by the consumer: it owns
// `selectedDocumentId` and swaps `url`/`pages`/`boxes` when the user picks one.

interface DemoDoc {
  id: string;
  label: string;
  /** Real PDF URL, or undefined to use placeholder page frames. */
  url?: string;
  /** Placeholder page count when `url` is undefined. */
  pages: number;
  boxes: PdfBoundingBox[];
}

// Spread a few boxes across several placeholder pages so page-tracking is visible.
const multiPageBoxes = (prefix: string, pageCount: number): PdfBoundingBox[] =>
  Array.from({ length: pageCount }, (_, i) => {
    const page = i + 1;
    return {
      id: `${prefix}-p${page}`,
      field: `Field on page ${page}`,
      text: `${prefix.toUpperCase()} value ${page}`,
      confidence: 'High confidence',
      tone: 'high' as const,
      page,
      x: 8,
      y: 12,
      width: 40,
      height: 4,
    };
  });

const DEMO_DOCS: DemoDoc[] = [
  { id: 'doc-a', label: 'Invoice A — 3 pages (placeholder)', pages: 3, boxes: multiPageBoxes('doc-a', 3) },
  { id: 'doc-b', label: 'Invoice B — 5 pages (placeholder)', pages: 5, boxes: multiPageBoxes('doc-b', 5) },
  { id: 'doc-c', label: 'Extraction-Training-01.pdf (real PDF)', url: PDF_URL, pages: 1, boxes: BOXES },
];

/**
 * Multiple documents, multiple pages — the full consumer pattern for the document
 * dropdown and page-number behavior.
 *
 * Document dropdown: with 2+ `documents`, the toolbar's document control is the
 * library's SingleSelect — it lists every option (current one checked) and fires
 * `onDocumentSelect(picked)` when you choose one. The consumer still owns the list
 * and the selected id, so on select it sets `selectedDocumentId` + swaps
 * `url`/`pages` + `boxes`, which re-renders the viewer with that document. No
 * separate picker is needed (this is the LP.Invoices full-document toggle pattern).
 *
 * Page number: the component tracks the visible page by scroll (IntersectionObserver)
 * and shows it in the "Page: N" control. There is no page-jump on click — the page
 * number changes as you scroll through the pages. The built-in page button fires
 * `onPageSelect(visiblePage)` for consumers that want to react (e.g. sync a field list).
 */
export const MultipleDocuments: Story = {
  render: () => {
    const [selectedId, setSelectedId] = useState<string>(DEMO_DOCS[0].id);
    const [log, setLog] = useState<string[]>([]);
    const record = (msg: string) => setLog((l) => [`${new Date().toLocaleTimeString()} — ${msg}`, ...l].slice(0, 6));

    const doc = useMemo(() => DEMO_DOCS.find((d) => d.id === selectedId) ?? DEMO_DOCS[0], [selectedId]);
    const documents: PdfDocumentOption[] = DEMO_DOCS.map((d) => ({ id: d.id, label: d.label }));

    return (
      <div style={{ height: '100vh', width: '100vw', display: 'flex', flexDirection: 'column', fontFamily: 'Arial' }}>
        {/* Hint bar — switching happens via the viewer's own toolbar document dropdown. */}
        <div style={{ flexShrink: 0, display: 'flex', alignItems: 'center', gap: 12, padding: '10px 16px', borderBottom: '1px solid #e3e6ed' }}>
          <span style={{ fontSize: 12, color: '#525b75' }}>
            Use the <strong>document dropdown in the toolbar</strong> (top-left) to switch between the {DEMO_DOCS.length} documents.
            Showing: {doc.url ? 'Real PDF' : `placeholder, ${doc.pages} pages`} — scroll the viewer to watch “Page: N” update.
          </span>
        </div>

        {/* Viewer — re-keyed per document so internal zoom/rotate/page reset on switch.
            The built-in toolbar dropdown drives selection via onDocumentSelect. */}
        <div style={{ flex: 1, minHeight: 0 }}>
          <PdfViewerWithBoundingBoxes
            key={doc.id}
            title={doc.label}
            url={doc.url}
            pages={doc.pages}
            totalPages={doc.pages}
            boxes={doc.boxes}
            documents={documents}
            selectedDocumentId={doc.id}
            onDocumentSelect={(d) => {
              setSelectedId(d.id);
              record(`Switched to "${d.label}" via toolbar dropdown`);
            }}
            onPageSelect={(p) => record(`Built-in page button fired onPageSelect(${p})`)}
          />
        </div>

        {/* Callback log. */}
        <div style={{ flexShrink: 0, maxHeight: 150, overflow: 'auto', padding: '10px 16px', fontSize: 13, background: '#f8fafc', borderTop: '1px solid #e3e6ed' }}>
          <strong style={{ color: '#005390' }}>Event log</strong>
          <ul style={{ margin: '6px 0 0', paddingLeft: 18, color: '#525b75' }}>
            {log.length === 0
              ? <li>Open the toolbar document dropdown and pick another document, or scroll the viewer to watch “Page: N”…</li>
              : log.map((line) => <li key={line}>{line}</li>)}
          </ul>
        </div>
      </div>
    );
  },
};

/**
 * Resizable split — drag the divider between the PDF pane and the work surface to
 * widen or narrow the document side. Resizing is on by default (`resizable`); the
 * pane width clamps to [`minPaneWidth`, `maxPaneWidth`] and the chosen width is
 * kept across open/close. The divider is keyboard-accessible: focus it and use
 * ←/→ (2% steps) or Home/End (min/max).
 *
 * This story reports the live width via `onPaneResize` and overrides the bounds
 * (20%–80%, starting at 50%).
 */
export const ResizableSplitView: Story = {
  render: () => {
    const [state, setState] = useState<'open' | 'closed'>('open');
    const [activeId, setActiveId] = useState<string | undefined>();
    const [width, setWidth] = useState(50);
    const boxes = BOXES.map((b) => ({ ...b, selected: b.id === activeId }));
    return (
      <div style={{ height: '100vh', width: '100vw', display: 'flex', flexDirection: 'column' }}>
        <div style={{ flexShrink: 0, padding: '8px 16px', borderBottom: '1px solid #e3e6ed', fontFamily: 'Arial', fontSize: 13, color: '#31374a' }}>
          Document pane width: <strong style={{ color: '#005390' }}>{Math.round(width)}%</strong>
          {'  '}— drag the divider, or focus it and press ←/→ (Home/End for min/max).
        </div>
        <div style={{ flex: 1, minHeight: 0 }}>
          <DocumentReviewSplitView
            label="Resizable document review workspace"
            state={state}
            onToggleDocumentPane={setState}
            resizable
            defaultPaneWidth={50}
            minPaneWidth={20}
            maxPaneWidth={80}
            onPaneResize={setWidth}
            viewer={
              <PdfViewerWithBoundingBoxes
                {...viewerArgs}
                boxes={boxes}
                onBoundingBoxActivate={(b) => setActiveId(b.id)}
              />
            }
          >
            <WorkSurface activeId={activeId} onSelect={setActiveId} />
          </DocumentReviewSplitView>
        </div>
      </div>
    );
  },
};

/**
 * Real invoice PDF — a multi-page, text-heavy PDF used to verify the pdf.js text
 * layer renders as an invisible overlay (regression check for the "duplicate plain
 * text under the canvas" bug seen in deployed apps).
 *
 * Requires `.storybook/sample-files/PDC-Invoice-9360612591.pdf` (dev-only, served at
 * `/sample-files/…`). What to check: only the canvas is visible — no second block of
 * smaller reflowed text — and text selection highlights in place.
 */
export const RealInvoicePdf: Story = {
  render: () => (
    <div style={{ height: '100vh', width: '100vw', padding: 24, boxSizing: 'border-box' }}>
      <div style={{ height: '100%', border: '1px solid #e3e6ed', borderRadius: 6, overflow: 'hidden' }}>
        <PdfViewerWithBoundingBoxes
          title="PDC-Invoice-9360612591.pdf"
          url="/sample-files/PDC-Invoice-9360612591.pdf"
          boxes={[]}
        />
      </div>
    </div>
  ),
};
