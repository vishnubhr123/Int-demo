import { describe, it, expect, afterEach } from 'vitest';
import {
  SCRUBBER_CLEARANCE_ATTR,
  SCRUBBER_OVERFLOW_ATTR,
  SCRUBBER_PANEL_OPEN_ATTR,
  findOwnGridElement,
  findOwnRootWrapper,
  isRtlGrid,
  readScrubberMetrics,
  resolveScrubberGridParts,
} from './dom';

// ─── Hand-built AG Grid 36 fixture (jsdom has no layout, so boxes are faked) ────────────────────

function div(className: string, ...children: HTMLElement[]): HTMLElement {
  const element = document.createElement('div');
  if (className) element.className = className;
  element.append(...children);
  return element;
}

function setRect(element: HTMLElement, left: number, top: number, width: number, height: number): void {
  element.getBoundingClientRect = () =>
    ({
      x: left,
      y: top,
      left,
      top,
      width,
      height,
      right: left + width,
      bottom: top + height,
      toJSON: () => ({}),
    }) as DOMRect;
}

function setBox(element: HTMLElement, box: Partial<Record<'clientWidth' | 'scrollWidth' | 'clientLeft' | 'clientTop' | 'clientHeight', number>>): void {
  for (const [key, value] of Object.entries(box)) {
    Object.defineProperty(element, key, { configurable: true, value });
  }
}

interface GridFixture {
  /** The AG Grid wrapper the DataGrid renders (AgGridReact's outer div). */
  host: HTMLElement;
  styledRoot: HTMLElement;
  rootWrapper: HTMLElement;
  root: HTMLElement;
  gridViewport: HTMLElement;
  scrollingContainer: HTMLElement;
  pinnedBottom: HTMLElement;
  hScroll: HTMLElement;
  viewport: HTMLElement;
  scrollContainer: HTMLElement;
  footer: HTMLElement;
}

/** The DOM AG Grid 36 renders: `.ag-root > .ag-grid-viewport …` then the native h-scroll region. */
function buildGrid({ direction = 'ag-ltr', pinnedRows = false } = {}): GridFixture {
  const scrollingContainer = div('ag-grid-scrolling-container');
  const pinnedBottom = div(`ag-grid-pinned-bottom-rows${pinnedRows ? '' : ' ag-hidden'}`);
  const gridViewport = div(
    'ag-grid-viewport',
    div('ag-grid-scrollable-area', div('ag-grid-pinned-top-rows'), div('ag-grid-scrolling-rows', scrollingContainer), pinnedBottom),
  );
  gridViewport.setAttribute('role', 'grid');
  const scrollContainer = div('ag-body-horizontal-scroll-container');
  const viewport = div('ag-body-horizontal-scroll-viewport', scrollContainer);
  const hScroll = div('ag-body-horizontal-scroll', viewport);
  const root = div('ag-root', gridViewport, hScroll);
  const footer = div('ag-paging-panel');
  const rootWrapper = div('ag-root-wrapper', div('ag-root-wrapper-body', root), footer);
  const styledRoot = div(`ag-styled-root ${direction}`, rootWrapper);
  const host = div('', styledRoot);
  return { host, styledRoot, rootWrapper, root, gridViewport, scrollingContainer, pinnedBottom, hScroll, viewport, scrollContainer, footer };
}

function mountContainer(...children: HTMLElement[]): HTMLElement {
  const container = div('lp-datagrid-container', ...children);
  document.body.appendChild(container);
  return container;
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('attribute names', () => {
  it('are the documented data attributes', () => {
    expect(SCRUBBER_OVERFLOW_ATTR).toBe('data-horizontal-overflow');
    expect(SCRUBBER_CLEARANCE_ATTR).toBe('data-lp-scrubber-clearance');
    expect(SCRUBBER_PANEL_OPEN_ATTR).toBe('data-floating-panel-open');
  });
});

describe('resolveScrubberGridParts', () => {
  it("resolves the grid's own AG Grid 36 parts", () => {
    const grid = buildGrid();
    const container = mountContainer(grid.host);

    expect(resolveScrubberGridParts(container)).toEqual({
      rootWrapper: grid.rootWrapper,
      root: grid.root,
      gridViewport: grid.gridViewport,
      hScroll: grid.hScroll,
      viewport: grid.viewport,
      scrollContainer: grid.scrollContainer,
      pinnedBottom: grid.pinnedBottom,
      scrollingContainer: grid.scrollingContainer,
    });
  });

  it('ignores a nested detail grid whose parts come first in DOM order', () => {
    const grid = buildGrid();
    const nested = buildGrid({ pinnedRows: true });
    // Detail rows render inside the scrolling container, i.e. before the own pinned-bottom
    // region and the own native h-scroll in document order.
    grid.scrollingContainer.append(div('ag-row ag-full-width-row ag-details-row', div('ag-details-grid', nested.host)));
    const container = mountContainer(grid.host);

    expect(container.querySelector('.ag-body-horizontal-scroll-viewport')).toBe(nested.viewport);
    expect(container.querySelector('.ag-grid-pinned-bottom-rows')).toBe(nested.pinnedBottom);

    const parts = resolveScrubberGridParts(container)!;
    expect(parts.rootWrapper).toBe(grid.rootWrapper);
    expect(parts.viewport).toBe(grid.viewport);
    expect(parts.hScroll).toBe(grid.hScroll);
    expect(parts.scrollContainer).toBe(grid.scrollContainer);
    expect(parts.pinnedBottom).toBe(grid.pinnedBottom);
    expect(parts.scrollingContainer).toBe(grid.scrollingContainer);
    expect(findOwnGridElement(nested.rootWrapper, '.ag-root')).toBe(nested.root);
  });

  it('finds the own root wrapper when the whole grid sits inside another grid', () => {
    const grid = buildGrid();
    const container = div('lp-datagrid-container', grid.host);
    const outer = buildGrid();
    outer.scrollingContainer.append(div('ag-row ag-full-width-row', container));
    document.body.append(div('lp-datagrid-container', outer.host));

    expect(findOwnRootWrapper(container)).toBe(grid.rootWrapper);
    expect(resolveScrubberGridParts(container)?.viewport).toBe(grid.viewport);
  });

  it('returns null until the body and the native scrollbar exist', () => {
    expect(resolveScrubberGridParts(null)).toBeNull();
    expect(resolveScrubberGridParts(mountContainer(div('ag-styled-root')))).toBeNull();

    const noHScroll = buildGrid();
    noHScroll.hScroll.remove();
    expect(resolveScrubberGridParts(mountContainer(noHScroll.host))).toBeNull();

    const noViewport = buildGrid();
    noViewport.viewport.remove();
    expect(resolveScrubberGridParts(mountContainer(noViewport.host))).toBeNull();

    const noRoot = div('ag-root-wrapper', buildGrid().hScroll);
    expect(resolveScrubberGridParts(mountContainer(noRoot))).toBeNull();
  });

  it('leaves optional parts null when AG Grid did not render them', () => {
    const grid = buildGrid();
    grid.gridViewport.remove();
    grid.scrollContainer.remove();
    const parts = resolveScrubberGridParts(mountContainer(grid.host))!;

    expect(parts.viewport).toBe(grid.viewport);
    expect(parts.gridViewport).toBeNull();
    expect(parts.scrollContainer).toBeNull();
    expect(parts.pinnedBottom).toBeNull();
    expect(parts.scrollingContainer).toBeNull();
  });
});

describe('readScrubberMetrics', () => {
  /** A 400×360 grid with a 1px border at (100, 50) and a 61px footer under the body. */
  function measuredGrid({ pinnedRows = false } = {}) {
    const grid = buildGrid({ pinnedRows });
    const container = mountContainer(grid.host);
    setRect(container, 100, 50, 402, 362);
    setBox(container, { clientLeft: 1, clientTop: 1, clientHeight: 360 });
    setRect(grid.viewport, 145, 0, 356, 16);
    setBox(grid.viewport, { clientWidth: 356, scrollWidth: 900 });
    setRect(grid.root, 101, 51, 400, 299); // bottom 350 = padding-box bottom 411 - 61px footer
    setRect(grid.hScroll, 101, 334, 400, 0);
    setRect(grid.pinnedBottom, 101, 288, 400, 30);
    return { grid, container, parts: resolveScrubberGridParts(container)! };
  }

  it('reads widths and clamps the scroll offset', () => {
    const { grid, container, parts } = measuredGrid();

    grid.viewport.scrollLeft = 120;
    const metrics = readScrubberMetrics(container, parts);
    expect(metrics.clientWidth).toBe(356);
    expect(metrics.scrollWidth).toBe(900);
    expect(metrics.maxScrollLeft).toBe(544);
    expect(metrics.scrollLeft).toBe(120);

    grid.viewport.scrollLeft = 9000;
    expect(readScrubberMetrics(container, parts).scrollLeft).toBe(544);
    setBox(grid.viewport, { clientWidth: 356, scrollWidth: 300 });
    expect(readScrubberMetrics(container, parts).maxScrollLeft).toBe(0);
  });

  it('measures the offset and the bottom inset from the padding box, inside the border', () => {
    const { container, parts } = measuredGrid();
    const metrics = readScrubberMetrics(container, parts);

    // 145 - (100 + 1px border)
    expect(metrics.viewportOffsetLeft).toBe(44);
    // (50 + 1 + 360) - 350: the footer under the body
    expect(metrics.bottomInset).toBe(61);

    setRect(parts.root, 101, 51, 400, 400); // body taller than the padding box
    expect(readScrubberMetrics(container, parts).bottomInset).toBe(0);
  });

  it('falls back to a 16px scrollbar when the native region measures 0', () => {
    const { container, parts } = measuredGrid();
    expect(readScrubberMetrics(container, parts).scrollbarSize).toBe(16);

    setRect(parts.hScroll, 101, 338, 400, 12);
    expect(readScrubberMetrics(container, parts).scrollbarSize).toBe(12);
  });

  it('reads the pinned-bottom height, and 0 while the region is hidden', () => {
    const hidden = measuredGrid();
    expect(readScrubberMetrics(hidden.container, hidden.parts).pinnedBottomHeight).toBe(0);

    document.body.innerHTML = '';
    const shown = measuredGrid({ pinnedRows: true });
    expect(readScrubberMetrics(shown.container, shown.parts).pinnedBottomHeight).toBe(30);

    shown.grid.pinnedBottom.classList.add('ag-hidden');
    expect(readScrubberMetrics(shown.container, shown.parts).pinnedBottomHeight).toBe(0);
  });
});

describe('isRtlGrid', () => {
  const partsOf = (grid: GridFixture, container = mountContainer(grid.host)) => resolveScrubberGridParts(container)!;

  it('follows the nearest AG Grid direction class', () => {
    expect(isRtlGrid(partsOf(buildGrid({ direction: 'ag-ltr' })))).toBe(false);
    expect(isRtlGrid(partsOf(buildGrid({ direction: 'ag-rtl' })))).toBe(true);

    const onWrapper = buildGrid({ direction: '' });
    onWrapper.rootWrapper.classList.add('ag-rtl');
    expect(isRtlGrid(partsOf(onWrapper))).toBe(true);
  });

  it('treats an LTR grid nested inside an RTL grid as LTR', () => {
    const outer = buildGrid({ direction: 'ag-rtl' });
    const inner = buildGrid({ direction: 'ag-ltr' });
    const innerContainer = div('lp-datagrid-container', inner.host);
    outer.scrollingContainer.append(div('ag-row ag-full-width-row', innerContainer));
    mountContainer(outer.host);

    expect(isRtlGrid(resolveScrubberGridParts(innerContainer)!)).toBe(false);
  });

  it('honors a computed right-to-left direction on the native viewport', () => {
    const grid = buildGrid({ direction: '' });
    grid.viewport.style.direction = 'rtl';
    expect(isRtlGrid(partsOf(grid))).toBe(true);
  });
});
