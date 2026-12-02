# PdfViewerWithBoundingBoxes

A document-review PDF viewer with clickable, confidence-tinted bounding boxes, plus
a collapsible split-view shell (`DocumentReviewSplitView`). Matches the design-system
contract (`components/molecules/pdf-viewer-with-bounding-boxes.yaml`).

This doc explains **what `lp-ui-components` owns** vs. **what a consuming app (e.g.
LP.Invoices) must send**, every prop, and how to pass the right-side review content.

---

## What's new (for consumers upgrading)

All changes below are **backward compatible** — every new prop is optional and
defaults to sensible behavior. Most require **no code change** to adopt; a couple
are worth a quick look.

| Change | What it means for you | Action needed |
|---|---|---|
| **PDF now sizes to the pane** | Pages no longer clip on narrow panes; fit-to-width/page actually fit. | None. |
| **Browser-style zoom + fit** | "Fit to width" / "Fit to page" are zoom presets; the zoom % shows the **true** rendered scale. Zoom is now a `NN%` chip that opens a **slider (50%–200%)** — the separate +/- buttons were removed. | None. Optional: `onToggleFit`, `onZoomIn`/`onZoomOut` still fire. |
| **3 new built-in toolbar controls** | Open-in-new-window, fit toggle, show/hide boxes — all on by default. | None. Hide any via `showOpenInNewWindow` / `showFitToggle` / `showBoundingBoxToggle={false}`. |
| **Responsive toolbar overflow** | Controls collapse into the ⋯ menu (right-to-left) as the toolbar narrows. | None. |
| **Resizable document pane** | Draggable divider; width persists across open/close. | None. Optional: `resizable={false}`, `defaultPaneWidth`, `min/maxPaneWidth`, `onPaneResize`. |
| **Toggle now floats top-left (layout fix)** | The collapse/reopen toggle no longer takes a left column — it floats over a reserved top-left slot so your right-side content aligns with the toolbar header. | **Reserve a 72×60 leading slot in your header row** (`padding-left: 84px`, 60px height). See [How to pass the right-side content](#how-to-pass-the-right-side-content). |
| **Load failures show the error panel** | A PDF that can't be opened (bad URL, corrupt file, not a PDF, password-protected) now shows the viewer's "Unable to preview document." panel instead of react-pdf's raw "Failed to load PDF file." text, and the native browser password prompt is never opened. | None. You can still set `state="error"` yourself for failures before the PDF reaches the viewer (e.g. the presigned-URL fetch). |
| **a11y passthroughs** | Toggle exposes `aria-expanded`; boxes expose `aria-describedby`; box toggle uses `aria-pressed`. | None. |

> The one item that may need a CSS tweak on your side is the **leading-slot
> reservation** in your header row (last row above) — otherwise your first tab can
> sit under the floating toggle.

---

## The ownership split in one picture

```
┌─ DocumentReviewSplitView (library shell) ───────────────────────────────┐
│                                                                          │
│  ┌─ viewer pane (left) ───────────┐ │ ┌─ work surface (right) ────────┐  │
│  │ PdfViewerWithBoundingBoxes     │ │ │ [◀▢] ← toggle floats top-left │  │
│  │  • toolbar (library)           │ │ │       over YOUR header slot   │  │
│  │  • zoom / fit / rotate / page  │ │ │                               │  │
│  │  • pdf.js rendering (lib)      │ ⇕ │  children  ← YOUR panel        │  │
│  │  • bounding boxes (lib draws,  │ │ │  (LP.Invoices owns the whole  │  │
│  │    app supplies `boxes` data)  │ │ │   right side)                 │  │
│  └────────────────────────────────┘ │ └───────────────────────────────┘  │
│           resizable divider ─────────┘                                    │
└──────────────────────────────────────────────────────────────────────────┘
```

| Concern | Owner | How |
|---|---|---|
| Split layout, resizable divider, collapse/expand, floating toggle, focus restoration, scroll | **ui-components** | automatic |
| PDF rendering + sizing, toolbar, zoom/fit/rotate/page controls, responsive overflow, box drawing + tooltips | **ui-components** | automatic |
| Right-side review panel (fields, tabs, inputs, save, validation) | **LP.Invoices** | `children` of `DocumentReviewSplitView` |
| Open/closed state value | **LP.Invoices** (state) | `state` + `onToggleDocumentPane` |
| `boxes` data (geometry + text + confidence) | **LP.Invoices** (Veryfi adapter) | `boxes` prop |
| Which box is highlighted (two-way linking) | **LP.Invoices** (shared id) | `boxes[].selected` + `onBoundingBoxActivate` |
| Toolbar extra icons / overflow menu items | **LP.Invoices** (optional) | `extraActions` / `overflowActions` |

> The library deliberately does **not** ship an editable-field panel. The right-side
> content and its logic are LP.Invoices' job.

---

## Install & import

```bash
npm install @procurementpartners/lp-ui-components
```

```tsx
import {
  PdfViewerWithBoundingBoxes,
  DocumentReviewSplitView,
  type PdfBoundingBox,
  type PdfDocumentOption,
  type ToolbarAction,
} from '@procurementpartners/lp-ui-components/PdfViewerWithBoundingBoxes';
```

`react-pdf` / `pdfjs-dist` are bundled transitively; the pdf.js worker is wired
internally (no CDN, no app setup required).

---

## Minimal end-to-end example (what LP.Invoices writes)

```tsx
function InvoiceReviewScreen({ pdfUrl, veryfiDoc }: Props) {
  // 1) App owns the open/closed state.
  const [paneState, setPaneState] = useState<'open' | 'closed'>('open');

  // 2) App owns the shared highlight id — this is the ONLY glue between sides.
  const [activeFieldId, setActiveFieldId] = useState<string>();

  // 3) App builds `boxes` from Veryfi (adapter lives in LP.Invoices — see the
  //    PdfBoundingBox section below), then marks the active one `selected` so the
  //    library highlights + scrolls to it.
  const boxes: PdfBoundingBox[] = useMemo(
    () => veryfiToBoxes(veryfiDoc).map((b) => ({ ...b, selected: b.id === activeFieldId })),
    [veryfiDoc, activeFieldId],
  );

  return (
    <DocumentReviewSplitView
      label="Invoice review workspace"
      state={paneState}
      onToggleDocumentPane={setPaneState}
      viewer={
        <PdfViewerWithBoundingBoxes
          title="Invoice-1001.pdf"
          url={pdfUrl}
          boxes={boxes}
          onBoundingBoxActivate={(box) => setActiveFieldId(box.id)} // PDF → panel
        />
      }
    >
      {/* RIGHT SIDE — 100% LP.Invoices. Call setActiveFieldId on focus/click. */}
      <InvoiceFieldPanel
        activeId={activeFieldId}
        onFieldFocus={setActiveFieldId}                            // panel → PDF
      />
    </DocumentReviewSplitView>
  );
}
```

---

## How to pass the right-side content

The right side is the `children` of `DocumentReviewSplitView`. It is a **plain React
slot** — pass any node:

```tsx
<DocumentReviewSplitView label="…" viewer={<PdfViewerWithBoundingBoxes … />}>
  <YourReviewPanel />        {/* ← right-side content goes here */}
</DocumentReviewSplitView>
```

What the library does for that slot, so you don't have to:

- The slot fills the full work area; your content (header row + body) spans it
  edge-to-edge. The collapse/reopen **toggle floats in the top-left 60px corner**
  (it does not take a column), so it never pushes your content down or right.
- **Reserve a leading slot for the toggle in your header row.** The toggle cell is
  **76px wide × 60px tall**. Give your header row `padding-left: 76px` (the DS
  `document-review-tabs-bar` clearance) and a height of 60px so your tabs/links start after the toggle and line up
  with it — exactly like the design's `document-review-tabs-bar`. See the
  `SplitViewOpen` story's `WorkSurface` for a reference.
- `overflow: hidden` on the slot — **your panel owns its own scroll** (wrap your body
  in a `flex:1; overflow:auto` div).

What the library does **not** do: it will not render fields, inputs, tabs, save
buttons, or validation. That's all your node.

### Two-way highlighting (the one real contract between the two sides)

The left (PDF boxes) and right (your fields) are linked by a **shared string id**:

1. A `PdfBoundingBox.id` must equal the id your field row uses.
2. **Panel → PDF**: when a field is focused/clicked, call your `setActiveFieldId(id)`,
   then recompute `boxes` with `selected: b.id === activeFieldId`. The library
   highlights that box and smooth-scrolls it into view, and sets `aria-pressed`.
3. **PDF → panel**: the library calls `onBoundingBoxActivate(box)` when a box is
   clicked; you set `activeFieldId = box.id` and your panel highlights that row.

You own `activeFieldId`. The library is stateless about selection — it only reads
`boxes[].selected` and emits `onBoundingBoxActivate`.

---

## Multiple documents & page-number behavior

See the **Multiple Documents** Storybook story for a runnable version of this.

### Document dropdown — built in

When you pass **two or more** `documents`, the toolbar's document control is the
library's `SingleSelect` listing every option (the current one is checked). Picking
an option fires `onDocumentSelect(pickedDocument)`. The consumer still owns the
document list and the selected id, so on select you swap `selectedDocumentId` **and**
`url` (or `pages`) **and** `boxes` for the chosen document, and the viewer re-renders
with it.

With **one** document (the default), the control is a plain label button that fires
`onDocumentSelect(currentDocument)` on click — there is nothing to choose, so no
listbox opens.

1. You own the document list and the selected id.
2. On `onDocumentSelect(picked)`, set `selectedDocumentId = picked.id` and swap
   `url` (or `pages`) + `boxes` for that document.
3. Re-key the viewer (`key={documentId}`) so internal zoom/rotate/page state resets
   when the document changes.

```tsx
const [docId, setDocId] = useState(docs[0].id);
const doc = docs.find((d) => d.id === docId)!;

<PdfViewerWithBoundingBoxes
  key={doc.id}                    // reset zoom/rotate/page on switch
  title={doc.label}
  url={doc.url}
  boxes={doc.boxes}
  documents={docs}                // 2+ → toolbar button is a dropdown
  selectedDocumentId={doc.id}
  onDocumentSelect={(d) => setDocId(d.id)}   // switch document here
/>
```

> Earlier versions (≤ 0.2.x) did **not** render the option list — the button only
> re-reported the current document, so consumers had to supply their own picker. The
> built-in `SingleSelect` replaces that; an existing `onDocumentSelect` that just
> swaps the selected document keeps working unchanged.

### Page number — tracked by scroll, not a jump control

The viewer renders **all pages stacked** in a scroll area. The "Page: N" control
shows whichever page is most visible, tracked internally via `IntersectionObserver`.

- The number **changes as you scroll** — there is no page-jump-on-click built in.
- Clicking the page button fires `onPageSelect(visiblePage)` so you can react
  (e.g. filter your field list to the current page). It does not navigate.
- Seed the initial page with `currentPage`; set `totalPages` for the "N of M" label
  (auto-derived from the loaded PDF when omitted).

If you need click-to-jump page navigation, that's a component change — raise it with
the team (the built-in contract is scroll-tracking only).

---

## `PdfViewerWithBoundingBoxes` props

Legend — **Sent by LP.Invoices** = you provide it; **Handled by ui-components** =
library behavior you get for free.

### Required

| Prop | Type | Who sends | Notes |
|---|---|---|---|
| `title` | `string` | **LP.Invoices** | Accessible viewer label + default document name. |
| `boxes` | `PdfBoundingBox[]` | **LP.Invoices** | Overlay regions in **percentage geometry**. Empty array = read-only preview. |

### Document source

| Prop | Type | Default | Who sends | Notes |
|---|---|---|---|---|
| `url` | `string \| null` | — | **LP.Invoices** | PDF URL rendered via pdf.js. Omit/`null` → placeholder page frames (demo only). |
| `pages` | `number` | `2` | LP.Invoices (opt) | Placeholder page count when no `url`. |
| `documents` | `PdfDocumentOption[]` | `[{id:'document',label:title}]` | LP.Invoices (opt) | Options for the toolbar document selector. |
| `selectedDocumentId` | `string` | first doc | LP.Invoices (opt) | Current document id. |

### Display / state

| Prop | Type | Default | Who sends | Notes |
|---|---|---|---|---|
| `state` | `'ready' \| 'loading' \| 'error'` | `'ready'` | **LP.Invoices** | Drives loading spinner / error alert. Set `'loading'` while fetching, `'error'` on failure. |
| `currentPage` | `number` | `1` | LP.Invoices (opt) | Seeds the page selector; the library then tracks the visible page by scroll. |
| `totalPages` | `number` | `pages` / pdf count | LP.Invoices (opt) | Shown in the "page X of Y" label. Auto-derived from the loaded PDF if omitted. |
| `zoomLabel` | `string` | computed | LP.Invoices (opt) | Fallback label shown only before the PDF is measured. Once a page loads, the library always shows the **true rendered scale** (e.g. "78%"), browser-style. |
| `pageFit` | `'contain' \| 'fill'` | `'contain'` | LP.Invoices (opt) | Seeds the initial fit preset: `contain` → Fit-to-width, `fill` → Fit-to-page. Both size the page to the actual pane (not a fixed width). The user can then switch presets or zoom freely. |
| `className` | `string` | `''` | LP.Invoices (opt) | Extra class on the viewer region. |

### Toolbar extensions (optional)

| Prop | Type | Who sends | Notes |
|---|---|---|---|
| `extraActions` | `ToolbarAction[]` | LP.Invoices (opt) | Custom icon buttons added to the toolbar, after the built-in controls. |
| `overflowActions` | `ToolbarAction[]` | LP.Invoices (opt) | Items for the ⋯ menu. Non-empty → the ⋯ becomes a real dropdown. Empty/omitted → ⋯ just fires `onMoreActions`. |

### Built-in toolbar controls (shown by default, individually hide-able)

Three controls render by default and are fully functional inside the component.
Hide any of them per requirement with its `show*` prop; each also fires a callback.

| Prop | Type | Default | Notes |
|---|---|---|---|
| `showOpenInNewWindow` | `boolean` | `true` | "Open in new window" icon. Auto-hidden when there's no `url` and no `onOpenInNewWindow`. |
| `showFitToggle` | `boolean` | `true` | Fit-to-width ↔ fit-to-page toggle. Flips the viewer's internal `pageFit`. |
| `showBoundingBoxToggle` | `boolean` | `true` | Show/hide bounding boxes toggle. Auto-hidden when `boxes` is empty. Hiding the control does not clear `boxes`. |

All toolbar controls (built-in + `extraActions`) participate in **responsive
overflow**: as the toolbar narrows, lower-priority controls collapse right-to-left
into the ⋯ menu (kept-longest → first-to-go: page, zoom, rotate, open, fit, boxes,
`extraActions`). The document selector and ⋯ are always visible. This is measured
from actual control widths — no fixed breakpoints — so it adapts to the document
title length and the number of `extraActions`.

### Callbacks (all optional)

| Prop | Signature | Who handles | Notes |
|---|---|---|---|
| `onBoundingBoxActivate` | `(box) => void` | **LP.Invoices** | A box was clicked — set your `activeFieldId = box.id`. The key hook for two-way linking. |
| `onDocumentSelect` | `(document) => void` | LP.Invoices (opt) | Document selector clicked. |
| `onPageSelect` | `(page) => void` | LP.Invoices (opt) | Page selector clicked (fires with the current visible page). |
| `onZoomIn` / `onZoomOut` | `() => void` | LP.Invoices (opt) | Fire **in addition to** the library's internal zoom. Use for analytics/telemetry; zoom works without them. |
| `onResetRotation` | `() => void` | LP.Invoices (opt) | Fires alongside the internal 90° clockwise rotate-per-click. |
| `onOpenInNewWindow` | `() => void` | LP.Invoices (opt) | Overrides the default "open `url` in a new tab" (e.g. open a presigned download URL). |
| `onToggleFit` | `(fit) => void` | LP.Invoices (opt) | Fires with the new fit mode; the viewer also flips `pageFit` internally. |
| `onToggleBoundingBoxes` | `(visible) => void` | LP.Invoices (opt) | Fires with the new visibility; the viewer hides/shows the overlay internally. |
| `onMoreActions` | `() => void` | LP.Invoices (opt) | ⋯ overflow activation. Also fires after an overflow menu item is selected. |

> **Zoom / fit / rotate / page are functional inside the component.** Unlike the
> design-system mock (callback-only), this viewer renders real pages, so it behaves
> like a browser PDF viewer:
> - **Fit to width / Fit to page** are zoom presets sized to the actual pane.
> - **Zoom** is a `NN%` chip that opens a **slider popover (50%–200%)**; dragging it
>   sets an absolute scale and switches to a free/custom zoom. The chip always shows
>   the *true* on-screen scale (fit presets display their computed %, e.g. "78%").
>   When the toolbar is too narrow, the zoom control collapses to Zoom in / Zoom out
>   rows in the ⋯ menu.
> - Rotation is 90° clockwise per click; page is tracked by scroll.
>
> All still fire the callbacks above (`onToggleFit`, `onZoomIn`/`onZoomOut`, …), so
> callback-only consumers keep working.

---

## `DocumentReviewSplitView` props

| Prop | Type | Default | Who sends | Notes |
|---|---|---|---|---|
| `label` | `string` | — | **LP.Invoices** | Accessible label for the split region. |
| `viewer` | `ReactNode` | — | **LP.Invoices** | The left pane — pass a `<PdfViewerWithBoundingBoxes />`. |
| `children` | `ReactNode` | — | **LP.Invoices** | **The right-side review panel.** |
| `state` | `'open' \| 'closed'` | `'open'` | **LP.Invoices** | `open` shows the pane; `closed` removes its width (reopen control stays in the rail). |
| `onToggleDocumentPane` | `(state) => void` | — | **LP.Invoices** | Store the new state; the library drives the toggle UI + focus restoration. |
| `className` | `string` | `''` | LP.Invoices (opt) | Extra class on the shell. |
| `resizable` | `boolean` | `true` | LP.Invoices (opt) | Show a draggable divider so the user can widen/narrow the document pane. Set `false` for a fixed width. |
| `defaultPaneWidth` | `number` | `50` | LP.Invoices (opt) | Initial document-pane width (percent). Also the fixed width when `resizable` is `false`. |
| `minPaneWidth` | `number` | `25` | LP.Invoices (opt) | Smallest pane width (percent) the divider allows. |
| `maxPaneWidth` | `number` | `75` | LP.Invoices (opt) | Largest pane width (percent) the divider allows. |
| `onPaneResize` | `(widthPercent) => void` | — | LP.Invoices (opt) | Fires as the user resizes — use it to persist the preferred width. |

### Resizing the document pane

When `resizable` (the default), a draggable divider sits between the PDF pane and
the work surface. The user drags it to change the split; width is clamped to
`[minPaneWidth, maxPaneWidth]` and kept across open/close. The divider is a
keyboard-accessible ARIA `slider` — focus it and use ←/→ (2% steps) or Home/End
(min/max). Visually it's a thin line that turns blue on hover/focus/drag (it adds
no horizontal gap between the pane and the work surface). Persist the width via
`onPaneResize` if you want it to survive reloads:

```tsx
<DocumentReviewSplitView
  label="Invoice review workspace"
  state={paneState}
  onToggleDocumentPane={setPaneState}
  resizable                 // default; set false to lock the width
  defaultPaneWidth={50}
  minPaneWidth={30}
  maxPaneWidth={75}
  onPaneResize={(w) => localStorage.setItem('reviewPaneWidth', String(w))}
  viewer={<PdfViewerWithBoundingBoxes … />}
>
  <YourReviewPanel />
</DocumentReviewSplitView>
```

---

## `PdfBoundingBox` — the data LP.Invoices builds

Percentage geometry (0–100), 1-based `page`. The Veryfi→box adapter is **app-owned**
(it lives in LP.Invoices, not the library). Convert with: `page = page0 + 1`, corners
`× 100` — see the snippet below.

| Field | Type | Notes |
|---|---|---|
| `id` | `string` | Stable id. **Must match your field-row id** for two-way linking. |
| `field` | `string` | Field name (tooltip heading). |
| `text` | `string` | Extracted text (tooltip body). |
| `confidence` | `string` | Human label, e.g. `"High confidence"`. Pass `''` to hide it: the tooltip then shows no confidence line and the aria-label drops "confidence …" (`@since 0.2.41`). |
| `tone` | `'high' \| 'medium' \| 'warning' \| 'low' \| 'neutral'` | Box color treatment. `warning` (`@since 0.2.46`) is the orange `--lp-color-warning` / `#b54708`, identical to `medium`, with the same frame and fill as `low`; use it so a box matches a field outlined with the warning tone. `neutral` (`@since 0.2.40`, brand blue `--lp-color-primary` / `#005390` frame, 12% tint fill, 32% when selected) is for hosts that hide confidence, so a box is not read as good or bad. |

### Hiding confidence (neutral boxes)

When confidence must not be shown (for example, the extraction was confirmed by
someone else), keep the boxes but pass `tone: 'neutral'` and `confidence: ''`:

```ts
const boxes = hideConfidence
  ? confidenceBoxes.map((b) => ({ ...b, tone: 'neutral' as const, confidence: '' }))
  : confidenceBoxes;
```

Every box then draws in the brand blue (it doesn't use the green, orange, or red
confidence colours). The tooltip shows only the field and text, and screen readers
hear "Page 1, Total, extracted text 10.00" with no confidence. A selected neutral
box stays blue but takes the stronger 32% fill, the same rule as the other tones.
| `page` | `number` | 1-based page number. |
| `x` / `y` | `number` | Top-left position, percent (0–100). |
| `width` / `height` | `number` | Size, percent (0–100). |
| `selected?` | `boolean` | Set by the app to highlight + scroll-to this box. |

```ts
// Veryfi bounding_box = [page0, x1, y1, x2, y2] normalized 0–1
function veryfiToBox(field: VeryfiField): PdfBoundingBox {
  const [page0, x1, y1, x2, y2] = field.bounding_box;
  return {
    id: field.id,
    field: field.label,
    text: field.value,
    confidence: field.confidence >= 0.9 ? 'High confidence'
              : field.confidence >= 0.7 ? 'Medium confidence' : 'Low confidence',
    tone:       field.confidence >= 0.9 ? 'high'
              : field.confidence >= 0.7 ? 'medium' : 'low',
    page: page0 + 1,
    x: x1 * 100,
    y: y1 * 100,
    width: (x2 - x1) * 100,
    height: (y2 - y1) * 100,
  };
}
```

---

## `ToolbarAction` — custom toolbar/overflow actions

Declarative shape reused across viewers. Rendered as a toolbar icon (`extraActions`)
or a dropdown entry (`overflowActions`).

| Field | Type | Notes |
|---|---|---|
| `id` | `string` | Stable id. |
| `label` | `string` | Accessible label + tooltip + overflow-menu text. |
| `icon` | `string` | Font Awesome class, e.g. `'fa-classic fa-solid fa-download'`. |
| `onClick` | `() => void` | Activation handler. |

```tsx
const extraActions: ToolbarAction[] = [
  { id: 'flag', label: 'Flag for review', icon: 'fa-classic fa-solid fa-flag', onClick: flag },
];
const overflowActions: ToolbarAction[] = [
  { id: 'download', label: 'Download', icon: 'fa-classic fa-solid fa-download', onClick: download },
  { id: 'export',   label: 'Export',   icon: 'fa-classic fa-solid fa-file-export', onClick: exportData },
];

<PdfViewerWithBoundingBoxes … extraActions={extraActions} overflowActions={overflowActions} />
```

See the **Custom Toolbar Actions** Storybook story for a live example.

---

## Storybook reference stories

| Story | Shows |
|---|---|
| `Split View Open` | Full split view + a reference right-side `WorkSurface` with two-way linking. |
| `Split View Closed` | Collapsed pane, reopen control in the rail. |
| `Error Fallback` | `state="error"` viewer-local alert. |
| `Read-Only Fill Preview` | `pageFit="fill"`, no boxes. |
| `Custom Toolbar Actions` | `extraActions` + `overflowActions`. |
| `Multiple Documents` | Consumer-owned document dropdown + scroll-driven page tracking across multi-page docs. |
| `Resizable Split View` | Draggable divider to widen/narrow the document pane (`resizable` + bounds). |
