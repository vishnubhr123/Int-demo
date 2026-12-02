/**
 * Tests for the toolbar document selector on PdfViewerWithBoundingBoxes.
 *
 * react-pdf (and the shared pdf.js wiring it pulls in) is stubbed because pdf.js
 * needs browser APIs jsdom lacks; these tests render with `url={null}` (placeholder
 * page frames) so pdf.js is never exercised — what is under test is the toolbar's
 * document-selector behavior: a dropdown with 2+ documents, a plain button with one.
 */

import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, onTestFinished, vi } from 'vitest';

// Stub the shared pdf.js layer so importing the viewer does not load pdf.js.
vi.mock('react-pdf', async () => {
  const R = await import('react');
  return {
    Document: (props: any) => R.createElement('div', null, props.children),
    Page: (props: any) => R.createElement('div', { 'data-testid': `page-${props.pageNumber}` }),
    pdfjs: { GlobalWorkerOptions: {} },
  };
});
vi.mock('../../molecules/FilePreview/pdfWorker', () => ({
  ensurePdfWorker: () => {},
  setPdfWorkerSrc: () => {},
}));
vi.mock('../../molecules/FilePreview/pdfLayerStyles', () => ({
  PDF_LAYER_STYLES: '.textLayer{position:absolute}',
}));

import { PdfViewerWithBoundingBoxes } from './PdfViewerWithBoundingBoxes';
import type { PdfDocumentOption } from './types';

const DOCS: PdfDocumentOption[] = [
  { id: 'child', label: 'wbmason_alternate.pdf' },
  { id: 'source', label: 'Original: wbmason_alternate.pdf' },
];

describe('PdfViewerWithBoundingBoxes — document selector', () => {
  it('renders a plain label button (no listbox) with a single document', () => {
    const onDocumentSelect = vi.fn();
    render(
      <PdfViewerWithBoundingBoxes
        title="one.pdf"
        url={null}
        boxes={[]}
        documents={[{ id: 'only', label: 'one.pdf' }]}
        selectedDocumentId="only"
        onDocumentSelect={onDocumentSelect}
      />,
    );

    // Single document: a plain label button, not a SingleSelect combobox.
    const trigger = screen.getByRole('button', { name: 'Select document' });
    expect(screen.queryByRole('combobox')).toBeNull();

    fireEvent.click(trigger);

    // Clicking re-reports the current document, opens no listbox.
    expect(onDocumentSelect).toHaveBeenCalledWith({ id: 'only', label: 'one.pdf' });
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('renders a SingleSelect that lists every document when there are 2+', () => {
    render(
      <PdfViewerWithBoundingBoxes
        title={DOCS[0].label}
        url={null}
        boxes={[]}
        documents={DOCS}
        selectedDocumentId="child"
        onDocumentSelect={vi.fn()}
      />,
    );

    const trigger = screen.getByRole('combobox', { name: 'Select document' });
    // Value reflects the selected document.
    expect(trigger.textContent).toContain('wbmason_alternate.pdf');

    fireEvent.click(trigger);

    const listbox = screen.getByRole('listbox');
    const options = within(listbox).getAllByRole('option');
    expect(options).toHaveLength(2);
    expect(options[0].textContent).toContain('wbmason_alternate.pdf');
    expect(options[1].textContent).toContain('Original: wbmason_alternate.pdf');
  });

  it('fires onDocumentSelect with the picked option (not the current one)', () => {
    const onDocumentSelect = vi.fn();
    render(
      <PdfViewerWithBoundingBoxes
        title={DOCS[0].label}
        url={null}
        boxes={[]}
        documents={DOCS}
        selectedDocumentId="child"
        onDocumentSelect={onDocumentSelect}
      />,
    );

    fireEvent.click(screen.getByRole('combobox', { name: 'Select document' }));
    const listbox = screen.getByRole('listbox');
    fireEvent.click(within(listbox).getByText('Original: wbmason_alternate.pdf'));

    expect(onDocumentSelect).toHaveBeenCalledTimes(1);
    expect(onDocumentSelect).toHaveBeenCalledWith({
      id: 'source',
      label: 'Original: wbmason_alternate.pdf',
    });
  });
});

describe('PdfViewerWithBoundingBoxes — toolbar actions', () => {
  it('omits the kebab when there is nothing for it to do', () => {
    render(<PdfViewerWithBoundingBoxes title="invoice.pdf" url={null} boxes={[]} showOpenInNewWindow={false} />);
    expect(screen.queryByRole('button', { name: 'More document actions' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Rotate' })).toBeTruthy();
  });
});
describe('PdfViewerWithBoundingBoxes — fit and bounding box toggles', () => {
  const BOX = { id: 'b1', field: 'total', text: '10.00', confidence: 'High confidence', tone: 'success', page: 1, x: 10, y: 10, width: 10, height: 5 };
  it('names the fit button after the mode a click switches to', () => {
    const { rerender } = render(<PdfViewerWithBoundingBoxes title="a.pdf" url={null} boxes={[]} pageFit="contain" />);
    // Fit to width is the current mode, so the button offers fit to page.
    const toPage = screen.getByRole('button', { name: 'Fit to page' });
    expect(toPage.querySelector('.fa-expand')).toBeTruthy();
    fireEvent.click(toPage);
    const toWidth = screen.getByRole('button', { name: 'Fit to width' });
    expect(toWidth.querySelector('.fa-arrows-left-right')).toBeTruthy();
    rerender(<PdfViewerWithBoundingBoxes title="a.pdf" url={null} boxes={[]} pageFit="fill" />);
    expect(screen.getByRole('button', { name: 'Fit to width' })).toBeTruthy();
  });
  it('shows an eye-slash while boxes are shown (the click hides them) and an eye once hidden', () => {
    render(<PdfViewerWithBoundingBoxes title="a.pdf" url={null} boxes={[BOX as never]} />);
    const hide = screen.getByRole('button', { name: 'Hide bounding boxes' });
    expect(hide.querySelector('.fa-eye-slash')).toBeTruthy();
    fireEvent.click(hide);
    const show = screen.getByRole('button', { name: 'Show bounding boxes' });
    expect(show.querySelector('.fa-eye')).toBeTruthy();
    expect(show.querySelector('.fa-eye-slash')).toBeNull();
  });
});
describe('PdfViewerWithBoundingBoxes — one tooltip card at a time', () => {
  const box = (id: string, selected: boolean) => ({ id, field: id, text: id, confidence: '90%', tone: 'high', page: 1, x: 10, y: 10, width: 10, height: 5, selected });
  const setup = () => {
    // jsdom has no scrollIntoView; the viewer scrolls the selected box into view.
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = vi.fn();
    onTestFinished(() => { Element.prototype.scrollIntoView = original; });
    const result = render(<PdfViewerWithBoundingBoxes title="a.pdf" url={null} boxes={[box('sel', true) as never, box('other', false) as never]} />);
    const root = result.container.querySelector('.lp-pdfv') as HTMLElement;
    const sel = result.container.querySelector('.lp-pdfv__box.selected') as HTMLElement;
    const other = result.container.querySelector('.lp-pdfv__box:not(.selected)') as HTMLElement;
    return { ...result, root, sel, other };
  };
  it('marks the viewer while another box is hovered and clears it on leaving', () => {
    const { root, other } = setup();
    expect(root.hasAttribute('data-other-box-active')).toBe(false);
    fireEvent.mouseOver(other);
    expect(root.hasAttribute('data-other-box-active')).toBe(true);
    fireEvent.mouseLeave(root);
    expect(root.hasAttribute('data-other-box-active')).toBe(false);
  });
  it('does not mark the viewer when the selected box itself is hovered', () => {
    const { root, sel } = setup();
    fireEvent.mouseOver(sel);
    expect(root.hasAttribute('data-other-box-active')).toBe(false);
  });
  it('clears the mark when the pointer moves from another box onto a non-box area', () => {
    const { root, other } = setup();
    fireEvent.mouseOver(other);
    fireEvent.mouseOver(root.querySelector('.lp-pdfv__toolbar') as HTMLElement);
    expect(root.hasAttribute('data-other-box-active')).toBe(false);
  });
  it('marks the viewer while another box has keyboard focus and clears it on blur', () => {
    const { root, other } = setup();
    // jsdom never matches :focus-visible for programmatic focus; a Tab key press does in a browser.
    const matches = Element.prototype.matches;
    vi.spyOn(Element.prototype, 'matches').mockImplementation(function (this: Element, selector: string) {
      return selector === ':focus-visible' ? this === document.activeElement : matches.call(this, selector);
    });
    onTestFinished(() => { vi.restoreAllMocks(); });
    act(() => other.focus());
    expect(root.hasAttribute('data-other-box-active')).toBe(true);
    act(() => other.blur());
    expect(root.hasAttribute('data-other-box-active')).toBe(false);
  });
  it('re-evaluates when the hovered box becomes the selected one (a click selects it)', () => {
    const { root, other, rerender } = setup();
    fireEvent.mouseOver(other);
    expect(root.hasAttribute('data-other-box-active')).toBe(true);
    rerender(<PdfViewerWithBoundingBoxes title="a.pdf" url={null} boxes={[box('sel', false) as never, box('other', true) as never]} />);
    expect(root.hasAttribute('data-other-box-active')).toBe(false);
  });
  it('clears the mark when the hovered box is removed while the pointer stays still', () => {
    const { root, other, rerender } = setup();
    fireEvent.mouseOver(other);
    expect(root.hasAttribute('data-other-box-active')).toBe(true);
    rerender(<PdfViewerWithBoundingBoxes title="a.pdf" url={null} boxes={[box('sel', true) as never]} />);
    expect(root.hasAttribute('data-other-box-active')).toBe(false);
  });
  it('writes the attribute only when the state flips, not on every mouseover', () => {
    const { root, sel, other } = setup();
    const set = vi.spyOn(root, 'setAttribute');
    const remove = vi.spyOn(root, 'removeAttribute');
    onTestFinished(() => { set.mockRestore(); remove.mockRestore(); });
    fireEvent.mouseOver(sel);
    fireEvent.mouseOver(sel);
    fireEvent.mouseOver(other);
    fireEvent.mouseOver(other);
    expect(set).toHaveBeenCalledTimes(1);
    expect(remove).not.toHaveBeenCalled();
  });
  it('hides the selected card only while the viewer is marked, and never changes selection', () => {
    // jsdom does not evaluate selectors against computed style, so assert the shipped rule.
    setup();
    const css = Array.from(document.querySelectorAll('style')).map((n) => n.textContent ?? '').join('\n');
    expect(css).toContain('.lp-pdfv[data-other-box-active] .lp-pdfv__box.selected .lp-pdfv__box-tooltip { display: none; }');
    expect(css).not.toContain('.lp-pdfv:has(.lp-pdfv__box:hover)');
  });
});
describe('PdfViewerWithBoundingBoxes — warning box tone', () => {
  const WARNING = { id: 'w1', field: 'Total', text: '10.00', confidence: '82%', tone: 'warning', page: 1, x: 10, y: 10, width: 10, height: 5 };
  it('draws a warning box in the warning orange with the same frame and fill as low', () => {
    const { container } = render(<PdfViewerWithBoundingBoxes title="a.pdf" url={null} boxes={[WARNING as never]} />);
    const box = container.querySelector('.lp-pdfv__box.warning');
    expect(box).toBeTruthy();
    expect(box?.getAttribute('data-confidence')).toBe('warning');
    expect(box?.getAttribute('aria-label')).toBe('Page 1, Total, extracted text 10.00, confidence 82%');
    const css = Array.from(document.querySelectorAll('style')).map((node) => node.textContent ?? '').join('\n');
    // One tone variable drives the frame and fill, so warning shares low's treatment and differs only in colour.
    expect(css).toMatch(/\.lp-pdfv__box\.warning \{ --lp-pdfv-box-tone: var\(--lp-color-warning, #b54708\); \}/);
    expect(css).toMatch(/\.lp-pdfv__box\.low \{ --lp-pdfv-box-tone: var\(--lp-color-danger, #b42318\); \}/);
    expect(css).not.toMatch(/\.lp-pdfv__box\.warning::before/);
  });
});
describe('PdfViewerWithBoundingBoxes — neutral box tone', () => {
  const NEUTRAL = { id: 'n1', field: 'Total', text: '10.00', confidence: '', tone: 'neutral', page: 1, x: 10, y: 10, width: 10, height: 5 };
  it('renders a neutral box in the brand blue with the Veryfi-style frame and fill', () => {
    const { container } = render(<PdfViewerWithBoundingBoxes title="a.pdf" url={null} boxes={[NEUTRAL as never]} />);
    const box = container.querySelector('.lp-pdfv__box.neutral');
    expect(box).toBeTruthy();
    expect(box?.getAttribute('data-confidence')).toBe('neutral');
    const css = Array.from(document.querySelectorAll('style')).map((node) => node.textContent ?? '').join('\n');
    expect(css).toContain('.lp-pdfv__box.neutral { --lp-pdfv-box-tone: var(--lp-color-primary, #005390); }');
    // Veryfi-style frame: drawn outside the text (3px / 4px clear space), thin tone border, light tint.
    const frame = css.slice(css.indexOf('.lp-pdfv__box::before'), css.indexOf('.lp-pdfv__box.high'));
    expect(frame).toContain('inset: -3px -4px');
    expect(frame).toContain('border: 1.5px solid var(--lp-pdfv-box-tone');
    expect(frame).toContain('border-radius: 4px');
    expect(frame).toContain('12%, transparent');
  });

  it('omits "confidence" from the aria-label and the tooltip when the confidence string is empty', () => {
    const { container } = render(<PdfViewerWithBoundingBoxes title="a.pdf" url={null} boxes={[NEUTRAL as never]} />);
    const box = container.querySelector('.lp-pdfv__box.neutral') as HTMLElement;
    expect(box.getAttribute('aria-label')).toBe('Page 1, Total, extracted text 10.00');
    // Tooltip: field + text only, no empty third line.
    expect(box.querySelectorAll('.lp-pdfv__box-tooltip > *')).toHaveLength(2);
  });

  it('keeps the confidence in the aria-label and tooltip for the confidence tones', () => {
    const high = { ...NEUTRAL, id: 'h1', tone: 'high', confidence: '98%' };
    const { container } = render(<PdfViewerWithBoundingBoxes title="a.pdf" url={null} boxes={[high as never]} />);
    const box = container.querySelector('.lp-pdfv__box.high') as HTMLElement;
    expect(box.getAttribute('aria-label')).toBe('Page 1, Total, extracted text 10.00, confidence 98%');
    expect(box.querySelectorAll('.lp-pdfv__box-tooltip > *')).toHaveLength(3);
  });

  it('treats a missing confidence like an empty one (no crash, no confidence text)', () => {
    const { confidence: _omit, ...noConfidence } = NEUTRAL;
    const { container } = render(<PdfViewerWithBoundingBoxes title="a.pdf" url={null} boxes={[noConfidence as never]} />);
    const box = container.querySelector('.lp-pdfv__box.neutral') as HTMLElement;
    expect(box.getAttribute('aria-label')).toBe('Page 1, Total, extracted text 10.00');
    expect(box.querySelectorAll('.lp-pdfv__box-tooltip > *')).toHaveLength(2);
  });

  it('gives a focused neutral box a focus ring (its border is already the focus colour)', () => {
    render(<PdfViewerWithBoundingBoxes title="a.pdf" url={null} boxes={[NEUTRAL as never]} />);
    const css = Array.from(document.querySelectorAll('style')).map((node) => node.textContent ?? '').join('\n');
    expect(css).toContain('.lp-pdfv__box.neutral:focus-visible::before');
    // The confidence tones get no new focus rule.
    expect(css).not.toMatch(/\.lp-pdfv__box\.(high|medium|low):focus-visible/);
  });

  it('draws a selected neutral box with a stronger fill than an unselected one', () => {
    // jsdom has no scrollIntoView; the viewer scrolls the selected box into view.
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = vi.fn();
    onTestFinished(() => { Element.prototype.scrollIntoView = original; });
    const { container } = render(<PdfViewerWithBoundingBoxes title="a.pdf" url={null} boxes={[{ ...NEUTRAL, selected: true } as never]} />);
    expect(container.querySelector('.lp-pdfv__box.neutral.selected')).toBeTruthy();
    const css = Array.from(document.querySelectorAll('style')).map((node) => node.textContent ?? '').join('\n');
    // Unselected 12% tint, selected 32% tint of the same brand-blue tone.
    expect(css).toContain('.lp-pdfv__box.selected::before');
    expect(css).toMatch(/\.lp-pdfv__box\.selected::before \{\s*background: color-mix\(in srgb, var\(--lp-pdfv-box-tone[^)]*\)[^)]*\) 32%, transparent\);/);
  });
});

