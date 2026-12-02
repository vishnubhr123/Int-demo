/**
 * Tests for the shared PDF page renderer (used by both PdfRenderer and
 * PdfViewerWithBoundingBoxes). react-pdf is stubbed because pdf.js needs browser
 * APIs jsdom does not provide (DOMMatrix, canvas); what is under test here is OUR
 * wiring: what we pass to <Page>, which CSS we render, and the page tracking.
 */

import { act, render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// ── react-pdf stub ────────────────────────────────────────────────────────────
const pageProps: Record<string, unknown>[] = [];
let documentBehaviour: 'success' | 'error' | 'password' = 'success';
let documentPages = 3;
let lastDocumentProps: Record<string, any> = {};

vi.mock('react-pdf', async () => {
  const R = await import('react');
  return {
    Document: (props: any) => {
      lastDocumentProps = props;
      R.useEffect(() => {
        if (documentBehaviour === 'success') props.onLoadSuccess?.({ numPages: documentPages });
        if (documentBehaviour === 'error') props.onLoadError?.(new Error('bad'));
        if (documentBehaviour === 'password') props.onPassword?.(() => {}, 1);
      }, []);
      return documentBehaviour === 'success' ? R.createElement('div', null, props.children) : null;
    },
    Page: (props: any) => {
      pageProps.push(props);
      R.useEffect(() => {
        props.onLoadSuccess?.({ originalWidth: 612, originalHeight: 792 });
        props.onRenderSuccess?.();
      }, [props.width, props.scale]); // re-render at a new size fires again, like the real thing
      return R.createElement('div', { 'data-testid': `page-${props.pageNumber}` }, props.children);
    },
    pdfjs: { GlobalWorkerOptions: {} },
  };
});
vi.mock('./pdfWorker', () => ({ ensurePdfWorker: () => {}, setPdfWorkerSrc: () => {} }));
const STUB_LAYER_CSS = '.textLayer{position:absolute}.textLayer span{color:transparent}';
vi.mock('./pdfLayerStyles', () => ({
  PDF_LAYER_STYLES: '.textLayer{position:absolute}.textLayer span{color:transparent}',
}));

import { PdfPages, usePdfPageTracking } from './PdfPages';

// ── Fake IntersectionObserver we can drive by hand ────────────────────────────
type Entry = { target: HTMLElement; intersectionRect: { height: number } };
const observed: HTMLElement[] = [];
let ioCallback: ((entries: Entry[]) => void) | null = null;
let ioCreated = 0;
class FakeIO {
  constructor(cb: (entries: Entry[]) => void) {
    ioCallback = cb;
    ioCreated += 1;
  }
  observe(el: HTMLElement) {
    if (!observed.includes(el)) observed.push(el);
  }
  unobserve(el: HTMLElement) {
    const i = observed.indexOf(el);
    if (i >= 0) observed.splice(i, 1);
  }
  disconnect() {}
}

beforeEach(() => {
  pageProps.length = 0;
  observed.length = 0;
  ioCallback = null;
  ioCreated = 0;
  documentBehaviour = 'success';
  documentPages = 3;
  lastDocumentProps = {};
  (globalThis as any).IntersectionObserver = FakeIO;
});

const noopRegister = () => {};

describe('PdfPages — rendering', () => {
  it('renders one frame per page and a labelled section for each', () => {
    const { getAllByLabelText } = render(<PdfPages url="a.pdf" registerPage={noopRegister} />);
    expect(getAllByLabelText(/^Page \d$/)).toHaveLength(3);
  });

  it('renders the text-layer CSS in its own <style> (does not rely on a consumer stylesheet)', () => {
    const { container } = render(<PdfPages url="a.pdf" registerPage={noopRegister} />);
    const css = Array.from(container.querySelectorAll('style')).map((s) => s.textContent);
    // Vitest does not process CSS, so the real stylesheet is stubbed (below) — this
    // asserts the WIRING. The real content shipping inside the bundle is checked by
    // grepping the production build for `color: transparent`.
    expect(css).toContain(STUB_LAYER_CSS);
  });

  it('uses an explicit pageWidth and does NOT also pass scale (zoom must not double-apply)', () => {
    render(<PdfPages url="a.pdf" pageWidth={500} scale={2} registerPage={noopRegister} />);
    expect(pageProps.at(-1)).toMatchObject({ width: 500 });
    expect(pageProps.at(-1)!.scale).toBeUndefined();
  });

  it('passes scale (no width) when only scale is given', () => {
    render(<PdfPages url="a.pdf" scale={1.5} registerPage={noopRegister} />);
    expect(pageProps.at(-1)!.width).toBeUndefined();
    expect(pageProps.at(-1)).toMatchObject({ scale: 1.5 });
  });

  it('always renders text + annotation layers and forwards rotation', () => {
    render(<PdfPages url="a.pdf" rotation={90} registerPage={noopRegister} />);
    expect(pageProps.at(-1)).toMatchObject({ rotate: 90, renderTextLayer: true, renderAnnotationLayer: true });
  });

  it('renders the overlay slot inside every page', () => {
    const { getByTestId } = render(
      <PdfPages url="a.pdf" registerPage={noopRegister} renderPageOverlay={(n) => <i data-testid={`ov-${n}`} />} />,
    );
    expect(getByTestId('page-2').querySelector('[data-testid="ov-2"]')).not.toBeNull();
  });

  it('applies the consumer page class to every frame', () => {
    const { container } = render(<PdfPages url="a.pdf" registerPage={noopRegister} pageClassName="my-page" />);
    expect(container.querySelectorAll('section.my-page')).toHaveLength(3);
  });
});

describe('PdfPages — callbacks', () => {
  it('reports the page count once the document loads', () => {
    const onLoadSuccess = vi.fn();
    render(<PdfPages url="a.pdf" registerPage={noopRegister} onLoadSuccess={onLoadSuccess} />);
    expect(onLoadSuccess).toHaveBeenCalledWith(3);
  });

  it('reports the first page native size (and only the first page)', () => {
    const onFirstPageLoad = vi.fn();
    render(<PdfPages url="a.pdf" registerPage={noopRegister} onFirstPageLoad={onFirstPageLoad} />);
    expect(onFirstPageLoad).toHaveBeenCalledTimes(1);
    expect(onFirstPageLoad).toHaveBeenCalledWith({ width: 612, height: 792 });
  });

  it('signals first-page render once per document, not on every re-render at a new zoom', () => {
    const onFirstPageRender = vi.fn();
    const { rerender } = render(<PdfPages url="a.pdf" scale={1} registerPage={noopRegister} onFirstPageRender={onFirstPageRender} />);
    rerender(<PdfPages url="a.pdf" scale={1.4} registerPage={noopRegister} onFirstPageRender={onFirstPageRender} />);
    expect(onFirstPageRender).toHaveBeenCalledTimes(1);
  });

  it('reports a load error', () => {
    documentBehaviour = 'error';
    const onLoadError = vi.fn();
    render(<PdfPages url="a.pdf" registerPage={noopRegister} onLoadError={onLoadError} />);
    expect(onLoadError).toHaveBeenCalledTimes(1);
  });

  it('reports a password-protected PDF and never opens the native prompt', () => {
    documentBehaviour = 'password';
    const onPasswordProtected = vi.fn();
    render(<PdfPages url="a.pdf" registerPage={noopRegister} onPasswordProtected={onPasswordProtected} />);
    expect(onPasswordProtected).toHaveBeenCalledTimes(1);
    // We always supply our own handler, so react-pdf's default window.prompt is never used.
    expect(typeof lastDocumentProps.onPassword).toBe('function');
  });
});

// ── Page tracking ─────────────────────────────────────────────────────────────
function Harness({ loaded = true, onPage }: { loaded?: boolean; onPage: (p: number) => void }) {
  const { scrollRef, registerPage } = usePdfPageTracking(onPage);
  return (
    <div ref={scrollRef}>
      {loaded &&
        [1, 2].map((n) => (
          <section key={n} data-page-number={n} ref={(el) => registerPage(n, el)} />
        ))}
    </div>
  );
}
const entry = (target: HTMLElement, height: number): Entry => ({ target, intersectionRect: { height } });

describe('usePdfPageTracking', () => {
  it('observes frames that mount AFTER the observer exists (regression: page stuck at 1)', () => {
    const onPage = vi.fn();
    const { rerender } = render(<Harness loaded={false} onPage={onPage} />);
    expect(observed).toHaveLength(0);
    rerender(<Harness loaded onPage={onPage} />); // same page count as the placeholder default
    expect(observed).toHaveLength(2);
  });

  it('reports the page showing the most pixels', () => {
    const onPage = vi.fn();
    render(<Harness onPage={onPage} />);
    const [p1, p2] = observed;
    act(() => ioCallback!([entry(p1, 300), entry(p2, 0)]));
    expect(onPage).toHaveBeenLastCalledWith(1);
    act(() => ioCallback!([entry(p1, 80), entry(p2, 260)]));
    expect(onPage).toHaveBeenLastCalledWith(2);
  });

  it('does not re-create the observer when the callback identity changes', () => {
    const { rerender } = render(<Harness onPage={() => {}} />);
    rerender(<Harness onPage={() => {}} />);
    rerender(<Harness onPage={() => {}} />);
    expect(ioCreated).toBe(1);
  });

  it('calls the LATEST callback after it changes', () => {
    const first = vi.fn();
    const second = vi.fn();
    const { rerender } = render(<Harness onPage={first} />);
    rerender(<Harness onPage={second} />);
    act(() => ioCallback!([entry(observed[0], 100)]));
    expect(second).toHaveBeenCalledWith(1);
    expect(first).not.toHaveBeenCalled();
  });

  it('stops tracking a frame that has been removed from the DOM', () => {
    const onPage = vi.fn();
    render(<Harness onPage={onPage} />);
    const [p1, p2] = observed;
    p1.remove(); // simulate the document being replaced
    act(() => ioCallback!([entry(p1, 500), entry(p2, 40)]));
    expect(onPage).toHaveBeenLastCalledWith(2);
    expect(observed).not.toContain(p1);
  });

  it('picks up a scroll root that mounts after the hook first runs', () => {
    function LateRoot({ show }: { show: boolean }) {
      const { scrollRef, registerPage } = usePdfPageTracking(() => {});
      return show ? (
        <div ref={scrollRef}>
          <section data-page-number={1} ref={(el) => registerPage(1, el)} />
        </div>
      ) : null;
    }
    const { rerender } = render(<LateRoot show={false} />);
    expect(ioCreated).toBe(0);
    rerender(<LateRoot show />);
    expect(ioCreated).toBe(1);
    expect(observed).toHaveLength(1);
  });
});

// ── PdfRenderer (the file previewer's wrapper) ────────────────────────────────
import PdfRenderer from './PdfRenderer';
import { RENDER_PAGE_CAP } from './types';

const baseRenderer = () => ({
  url: 'a.pdf',
  zoom: 1.25,
  rotation: 90,
  onPageChange: vi.fn(),
  onTotalPages: vi.fn(),
});

describe('PdfRenderer (file previewer wrapper)', () => {
  it('renders every page, passing zoom as scale (not width) and the rotation', () => {
    const { getAllByLabelText } = render(<PdfRenderer {...baseRenderer()} />);
    expect(getAllByLabelText(/^Page \d$/)).toHaveLength(3);
    expect(pageProps.at(-1)).toMatchObject({ scale: 1.25, rotate: 90 });
    expect(pageProps.at(-1)!.width).toBeUndefined();
  });

  it('keeps the previewer page frame class', () => {
    const { container } = render(<PdfRenderer {...baseRenderer()} />);
    expect(container.querySelectorAll('section.lp-file-preview__pdf-page')).toHaveLength(3);
  });

  it('reports the total page count', () => {
    const props = baseRenderer();
    render(<PdfRenderer {...props} />);
    expect(props.onTotalPages).toHaveBeenCalledWith(3);
  });

  it('renders nothing and tells the parent when the PDF exceeds the page cap', () => {
    documentPages = RENDER_PAGE_CAP + 1;
    const props = { ...baseRenderer(), onExceedsPageCap: vi.fn() };
    const { container } = render(<PdfRenderer {...props} />);
    expect(props.onExceedsPageCap).toHaveBeenCalledTimes(1);
    expect(container.querySelector('.lp-file-preview__pdf-scroll')).toBeNull();
  });

  it('renders nothing and tells the parent when the PDF is password-protected', () => {
    documentBehaviour = 'password';
    const props = { ...baseRenderer(), onPasswordProtected: vi.fn() };
    const { container } = render(<PdfRenderer {...props} />);
    expect(props.onPasswordProtected).toHaveBeenCalledTimes(1);
    expect(container.querySelector('.lp-file-preview__pdf-scroll')).toBeNull();
  });

  it('renders nothing when the PDF fails to load', () => {
    documentBehaviour = 'error';
    const { container } = render(<PdfRenderer {...baseRenderer()} />);
    expect(container.querySelector('.lp-file-preview__pdf-scroll')).toBeNull();
  });

  it('signals ready exactly once even when the zoom changes', () => {
    const onReady = vi.fn();
    const props = { ...baseRenderer(), onReady };
    const { rerender } = render(<PdfRenderer {...props} />);
    rerender(<PdfRenderer {...props} zoom={1.5} />);
    rerender(<PdfRenderer {...props} zoom={1.75} />);
    expect(onReady).toHaveBeenCalledTimes(1);
  });

  it('forwards the rotation to the overlay slot', () => {
    const renderPageOverlay = vi.fn((n: number, rot: number) => <i data-testid={`ov-${n}-${rot}`} />);
    const { getByTestId } = render(<PdfRenderer {...baseRenderer()} renderPageOverlay={renderPageOverlay} />);
    expect(getByTestId('ov-2-90')).toBeTruthy();
  });

  it('reports the visible page through the shared tracking', () => {
    const props = baseRenderer();
    render(<PdfRenderer {...props} />);
    const [p1, p2] = observed;
    act(() => ioCallback!([entry(p1, 20), entry(p2, 400)]));
    expect(props.onPageChange).toHaveBeenLastCalledWith(2);
  });
});
