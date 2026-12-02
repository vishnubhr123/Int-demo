import type { Meta, StoryObj } from '@storybook/react';
import { within, userEvent, fireEvent, waitFor, expect } from 'storybook/test';
import { DataGrid } from './DataGrid';
import type { LPDataGridElement } from './DataGridWebComponent';
import {
  CUSTOM_LABELS,
  CustomLabelsDemo,
  IndependentGridsDemo,
  NarrowGridPopupLayeringDemo,
  NoOverflowDemo,
  OptOutDemo,
  PaginationFooterDemo,
  PinnedBottomRowsDemo,
  ScrubberContractDemo,
  type ScrollRow,
} from './DataGridHorizontalScroll.stories.fixtures';
import { WebComponentHorizontalScrubberDemo } from './DataGridWebComponent.stories.fixtures';

// ─── Play helpers ────────────────────────────────────────────────────────────

const SCRUBBER_NAME = 'Scroll grid horizontally';
const WAIT = { timeout: 10_000 };

/** Waits for a story grid's rows and its scrubber, and returns the parts the plays measure. */
async function scrubberParts(root: HTMLElement, name = SCRUBBER_NAME) {
  await waitFor(() => expect(root.querySelector('.lp-datagrid-container .ag-row')).toBeInTheDocument(), WAIT);
  const scrubber = await within(root).findByRole('scrollbar', { name }, WAIT);
  const shell = scrubber.closest<HTMLElement>('.lp-datagrid-container')!;
  return {
    shell,
    scrubber,
    visual: scrubber.querySelector<HTMLElement>('.lp-datagrid-scrubber__visual')!,
    rootWrapper: shell.querySelector<HTMLElement>('.ag-root-wrapper')!,
    bodyViewport: shell.querySelector<HTMLElement>('.ag-grid-viewport')!,
    rowContainer: shell.querySelector<HTMLElement>('.ag-grid-scrolling-container')!,
    scrollRegion: shell.querySelector<HTMLElement>('.ag-body-horizontal-scroll')!,
    scrollViewport: shell.querySelector<HTMLElement>('.ag-body-horizontal-scroll-viewport')!,
  };
}

/** Waits for a grid that must not show a scrubber, then for several animation frames. */
async function settledGrid(root: HTMLElement) {
  await waitFor(() => expect(root.querySelector('.lp-datagrid-container .ag-row')).toBeInTheDocument(), WAIT);
  await new Promise((resolve) => setTimeout(resolve, 400));
  const shell = root.querySelector<HTMLElement>('.lp-datagrid-container')!;
  return {
    shell,
    rowContainer: shell.querySelector<HTMLElement>('.ag-grid-scrolling-container')!,
    scrollViewport: shell.querySelector<HTMLElement>('.ag-body-horizontal-scroll-viewport')!,
  };
}

const maxScroll = (viewport: HTMLElement) => viewport.scrollWidth - viewport.clientWidth;
const centerX = (element: HTMLElement) => {
  const rect = element.getBoundingClientRect();
  return rect.left + rect.width / 2;
};

/** Center of the overlap of two rects, or `null` when they do not overlap. */
function overlapCenter(a: DOMRect, b: DOMRect): { x: number; y: number } | null {
  const left = Math.max(a.left, b.left);
  const right = Math.min(a.right, b.right);
  const top = Math.max(a.top, b.top);
  const bottom = Math.min(a.bottom, b.bottom);
  if (right - left < 1 || bottom - top < 1) return null;
  return { x: (left + right) / 2, y: (top + bottom) / 2 };
}

/** Bottom edge of the lowest rendered row in the scrolling row container. */
const lastRowBottom = (rowContainer: HTMLElement) =>
  Math.max(...[...rowContainer.querySelectorAll<HTMLElement>('.ag-row')].map((row) => row.getBoundingClientRect().bottom));

const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

/**
 * Brings `element` into the canvas viewport before an `elementFromPoint` hit test, so the test does
 * not depend on the canvas height (`elementFromPoint` returns `null` outside the viewport).
 */
async function revealForHitTest(element: HTMLElement) {
  element.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  await nextFrame();
}

/**
 * Returns the story to its initial look after the assertions: nothing focused, the page scrolled
 * back to the top, and each given handle back at the start (Home).
 */
async function restoreInitialState(doc: Document, scrubbers: HTMLElement[] = []) {
  for (const scrubber of scrubbers) {
    fireEvent.keyDown(scrubber, { key: 'Home' });
    await waitFor(() => expect(scrubber).toHaveAttribute('aria-valuenow', '0'));
  }
  for (const scrubber of scrubbers) scrubber.blur();
  (doc.activeElement as HTMLElement | null)?.blur?.();
  doc.defaultView?.scrollTo(0, 0);
  await nextFrame();
}

/** Docs text shared by every test story: it runs its play on open, and names the static demo to view instead. */
const testDocs = (demo: string) => ({
  docs: {
    description: {
      story:
        'Automated interaction test: this story runs its play as soon as it opens, so the grid may scroll, ' +
        'open and close menus, or move focus on its own. That is the test driving it, not component ' +
        `behaviour; the play restores the initial state when it passes. For a static view, open ${demo}.`,
    },
  },
});

// ─── Meta ────────────────────────────────────────────────────────────────────

/**
 * Interaction tests for the DataGrid horizontal scrubber. Every story here has a play function that
 * drives the grid (menus, popups, focus, scrolling) as soon as it opens, and ends by setting a
 * `data-lp-scrubber-*="complete"` marker on the canvas. The static demos of the same scenarios are
 * in Molecules/DataGrid/Horizontal Scroll. No docs page: these are tests, not documentation.
 */
const meta: Meta<typeof DataGrid<ScrollRow>> = {
  title: 'Molecules/DataGrid/Horizontal Scroll Interaction Tests',
  component: DataGrid,
  tags: ['interaction'],
  parameters: {
    layout: 'padded',
  },
};

export default meta;
type Story = StoryObj<typeof DataGrid<ScrollRow>>;

// ─── Stories ─────────────────────────────────────────────────────────────────

/** Runs automatically when opened. The design-system horizontal scroll contract on a 390×246 grid: geometry, sync, drag, keyboard and safe area. Static view: Molecules/DataGrid/Horizontal Scroll → Scrubber Contract. */
export const ScrubberContract: Story = {
  parameters: testDocs('Molecules/DataGrid/Horizontal Scroll → Scrubber Contract'),
  render: () => <ScrubberContractDemo />,
  play: async ({ canvasElement }) => {
    delete canvasElement.dataset.lpScrubberContract;
    const canvas = within(canvasElement);
    const { shell, scrubber, visual, bodyViewport, rowContainer, scrollRegion, scrollViewport } =
      await scrubberParts(canvasElement);

    // Overflow stays inside AG Grid's native viewport; nothing else scrolls sideways.
    expect(scrollViewport.scrollWidth).toBeGreaterThan(scrollViewport.clientWidth);
    expect(shell).toHaveAttribute('data-horizontal-overflow', 'true');
    expect(getComputedStyle(rowContainer).paddingBottom).toBe('56px');
    expect(scrubber).toHaveAttribute('aria-valuemin', '0');
    expect(Number(scrubber.getAttribute('aria-valuemax'))).toBeGreaterThan(0);
    expect(bodyViewport).toHaveAttribute('role', 'grid');
    expect(scrubber).toHaveAttribute('aria-controls', bodyViewport.id);
    expect(shell.scrollWidth).toBeLessThanOrEqual(shell.clientWidth);
    expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth);
    expect(canvas.queryByRole('button', { name: 'Scroll grid left' })).not.toBeInTheDocument();
    expect(canvas.queryByRole('button', { name: 'Scroll grid right' })).not.toBeInTheDocument();

    // The pill sits 2px (±1) above the native scrollbar once AG Grid has settled its layout.
    await waitFor(
      () => {
        const gap = scrollRegion.getBoundingClientRect().top - visual.getBoundingClientRect().bottom;
        expect(gap).toBeGreaterThanOrEqual(1);
        expect(gap).toBeLessThanOrEqual(3);
      },
      { timeout: 3000 },
    );

    const controlRect = scrubber.getBoundingClientRect();
    const visualRect = visual.getBoundingClientRect();
    const viewportRect = scrollViewport.getBoundingClientRect();
    const thumb = (scrollViewport.clientWidth * scrollViewport.clientWidth) / scrollViewport.scrollWidth;
    expect(controlRect.height).toBeCloseTo(40, 0);
    expect(controlRect.width).toBeCloseTo(76, 0);
    expect(visualRect.height).toBeCloseTo(20, 0);
    expect(visualRect.width).toBeCloseTo(76, 0);
    expect(
      Math.abs(visualRect.top + visualRect.height / 2 - (controlRect.top + controlRect.height / 2)),
    ).toBeLessThanOrEqual(0.5);
    expect(Math.abs(controlRect.left + controlRect.width / 2 - (viewportRect.left + thumb / 2))).toBeLessThanOrEqual(1.5);
    expect(scrubber.querySelectorAll('.lp-datagrid-scrubber__grip-bar')).toHaveLength(3);
    expect(scrubber.querySelectorAll('button')).toHaveLength(0);

    // The safe area adds no vertical scroll to a short grid, and the last row clears the control.
    expect(bodyViewport.scrollHeight - bodyViewport.clientHeight).toBeLessThanOrEqual(1);
    bodyViewport.scrollTop = bodyViewport.scrollHeight;
    await waitFor(() => expect(lastRowBottom(rowContainer)).toBeLessThanOrEqual(scrubber.getBoundingClientRect().top + 1));

    // A press without movement never scrolls.
    await fireEvent.pointerDown(scrubber, { button: 0, clientX: controlRect.right - 2, pointerId: 1 });
    expect(scrollViewport.scrollLeft).toBe(0);
    await fireEvent.pointerUp(scrubber, { button: 0, clientX: controlRect.right - 2, pointerId: 1 });
    expect(scrollViewport.scrollLeft).toBe(0);
    expect(scrubber).not.toHaveAttribute('data-dragging');

    // A 24px drag scrolls relative to the press: 24 × max / travel.
    const max = maxScroll(scrollViewport);
    const travel = scrollViewport.clientWidth - thumb;
    await fireEvent.pointerDown(scrubber, { button: 0, clientX: controlRect.left + 2, pointerId: 2 });
    await fireEvent.pointerMove(scrubber, { button: 0, clientX: controlRect.left + 26, pointerId: 2 });
    await fireEvent.pointerUp(scrubber, { button: 0, clientX: controlRect.left + 26, pointerId: 2 });
    expect(scrubber).not.toHaveAttribute('data-dragging');
    await waitFor(() => {
      expect(scrollViewport.scrollLeft).toBeGreaterThan(0);
      expect(Math.abs(scrollViewport.scrollLeft - (24 * max) / travel)).toBeLessThanOrEqual(1);
      expect(scrubber.getBoundingClientRect().left).toBeGreaterThan(controlRect.left);
    });

    // Keyboard: Home, End (centered over the end thumb position), arrows, Home.
    scrubber.focus();
    await userEvent.keyboard('{Home}');
    await waitFor(() => {
      expect(scrollViewport.scrollLeft).toBe(0);
      expect(scrubber).toHaveAttribute('aria-valuenow', '0');
    });
    await userEvent.keyboard('{End}');
    await waitFor(() => {
      const end = scrubber.getBoundingClientRect();
      expect(scrollViewport.scrollLeft).toBe(max);
      expect(scrubber).toHaveAttribute('aria-valuenow', String(Math.round(max)));
      expect(Math.abs(end.left + end.width / 2 - (viewportRect.right - thumb / 2))).toBeLessThanOrEqual(1.5);
    });
    await userEvent.keyboard('{ArrowLeft}');
    await waitFor(() => expect(scrollViewport.scrollLeft).toBe(max - 40));
    await userEvent.keyboard('{Home}');
    await waitFor(() => {
      expect(scrollViewport.scrollLeft).toBe(0);
      expect(scrubber).toHaveAttribute('aria-valuenow', '0');
    });

    // Restore the initial look: top row, handle at the start, nothing focused.
    bodyViewport.scrollTop = 0;
    await waitFor(() => expect(bodyViewport.scrollTop).toBe(0));
    await restoreInitialState(canvasElement.ownerDocument, [scrubber]);

    canvasElement.dataset.lpScrubberContract = 'complete';
  },
};

/** Runs automatically when opened. Pinned-bottom entry and summary rows stay clear of the scrubber; the offset is measured and overridable. Static view: Molecules/DataGrid/Horizontal Scroll → Pinned Bottom Rows. */
export const PinnedBottomRows: Story = {
  parameters: testDocs('Molecules/DataGrid/Horizontal Scroll → Pinned Bottom Rows'),
  render: () => <PinnedBottomRowsDemo />,
  play: async ({ canvasElement }) => {
    delete canvasElement.dataset.lpScrubberPinned;
    const canvas = within(canvasElement);
    const host = canvasElement.querySelector<HTMLElement>('[data-testid="pinned-host"]')!;
    const { shell, scrubber, visual } = await scrubberParts(canvasElement);
    const pinnedRegion = () => shell.querySelector<HTMLElement>('.ag-grid-pinned-bottom-rows')!;
    const measured = (name: string) => Number.parseFloat(scrubber.style.getPropertyValue(`--lp-datagrid-scrubber-${name}`));
    const bottom = () => Number.parseFloat(getComputedStyle(scrubber).bottom);
    const base = () => measured('measured-bottom-inset') + measured('measured-scrollbar-size');
    const OVERRIDE = '--lp-datagrid-scrubber-pinned-bottom-offset';

    await waitFor(() => {
      expect(pinnedRegion().querySelectorAll('.ag-row')).toHaveLength(2);
      expect(scrubber).toHaveAttribute('data-pinned-bottom', 'true');
      expect(scrubber.getBoundingClientRect().bottom).toBeLessThanOrEqual(pinnedRegion().getBoundingClientRect().top + 1);
    }, WAIT);
    expect(measured('measured-pinned-bottom-offset')).toBeCloseTo(pinnedRegion().getBoundingClientRect().height, 0);

    // A consumer offset replaces the measured clearance, with pinned rows…
    for (const offset of [64, 96, 0]) {
      host.style.setProperty(OVERRIDE, `${offset}px`);
      await waitFor(() => expect(bottom()).toBeCloseTo(base() + offset, 0));
    }
    host.style.removeProperty(OVERRIDE);
    await waitFor(() => expect(bottom()).toBeCloseTo(base() + pinnedRegion().getBoundingClientRect().height, 0));

    // …and without them, keeping the 40px target and the 20px pill.
    await userEvent.click(canvas.getByRole('button', { name: 'Toggle pinned rows' }));
    await waitFor(() => expect(scrubber).not.toHaveAttribute('data-pinned-bottom'), WAIT);
    for (const offset of [64, 96, 0]) {
      host.style.setProperty(OVERRIDE, `${offset}px`);
      await waitFor(() => expect(bottom()).toBeCloseTo(base() + offset, 0));
      expect(scrubber.getBoundingClientRect().height).toBeCloseTo(40, 0);
      expect(visual.getBoundingClientRect().height).toBeCloseTo(20, 0);
    }
    host.style.removeProperty(OVERRIDE);
    // Without pinned rows or an override: 2px gap - 10px (half of 40 - 20) = -8px.
    await waitFor(() => expect(bottom()).toBeCloseTo(base() - 8, 0));

    await userEvent.click(canvas.getByRole('button', { name: 'Toggle pinned rows' }));
    await waitFor(() => {
      const pinned = pinnedRegion();
      expect(scrubber).toHaveAttribute('data-pinned-bottom', 'true');
      expect(pinned.querySelectorAll('.ag-row')).toHaveLength(2);
      expect(scrubber.getBoundingClientRect().bottom).toBeLessThanOrEqual(pinned.getBoundingClientRect().top + 1);
      expect(bottom()).toBeCloseTo(base() + pinned.getBoundingClientRect().height, 0);
    }, WAIT);

    await restoreInitialState(canvasElement.ownerDocument);

    canvasElement.dataset.lpScrubberPinned = 'complete';
  },
};

/** Runs automatically when opened. A narrow 320px grid: column menu, set filter, rows-per-page list and row actions all paint above the scrubber; Row Size hides it. Static view: Molecules/DataGrid/Horizontal Scroll → Narrow Grid Popup Layering. */
export const NarrowGridPopupLayering: Story = {
  parameters: testDocs('Molecules/DataGrid/Horizontal Scroll → Narrow Grid Popup Layering'),
  render: () => <NarrowGridPopupLayeringDemo />,
  play: async ({ canvasElement }) => {
    delete canvasElement.dataset.lpScrubberLayering;
    const doc = canvasElement.ownerDocument;
    const page = within(doc.body);
    const { shell, scrubber, rootWrapper, scrollViewport } = await scrubberParts(canvasElement);
    const inRootPopup = () =>
      rootWrapper.querySelector<HTMLElement>('.ag-popup-child:not(.ag-tooltip):not(.ag-tooltip-custom)');
    const statusMenuButton = () =>
      shell.querySelector<HTMLElement>('.ag-header-cell[col-id="status"] .ag-header-cell-menu-button')!;

    /** Where a popup overlaps the scrubber, the popup is the element on top. */
    const expectAboveScrubber = async (popup: HTMLElement) => {
      await revealForHitTest(scrubber);
      const center = overlapCenter(popup.getBoundingClientRect(), scrubber.getBoundingClientRect());
      expect(center, 'the popup overlaps the scrubber').not.toBeNull();
      expect(popup.contains(doc.elementFromPoint(center!.x, center!.y))).toBe(true);
    };
    const expectLiftedAbove = async (popup: HTMLElement) => {
      await waitFor(() => expect(getComputedStyle(rootWrapper).zIndex).toBe('5'));
      expect(getComputedStyle(scrubber).zIndex).toBe('4');
      await expectAboveScrubber(popup);
    };
    const closeInRootPopup = async () => {
      await userEvent.keyboard('{Escape}');
      if (inRootPopup()) await userEvent.click(doc.body);
      await waitFor(() => expect(inRootPopup()).toBeNull());
      await waitFor(() => expect(getComputedStyle(rootWrapper).zIndex).toBe('auto'));
    };
    const scrubToEnd = async () => {
      scrubber.focus();
      await userEvent.keyboard('{End}');
      await waitFor(() => expect(scrubber).toHaveAttribute('aria-valuenow', String(Math.round(maxScroll(scrollViewport)))));
    };
    /** Scrolls natively so the scrubber's center lands under `x` (sampled from both ends). */
    const scrubUnder = async (x: number) => {
      scrubber.focus();
      await userEvent.keyboard('{Home}');
      await waitFor(() => expect(scrubber).toHaveAttribute('aria-valuenow', '0'));
      const start = centerX(scrubber);
      await scrubToEnd();
      const end = centerX(scrubber);
      const ratio = Math.min(1, Math.max(0, (x - start) / Math.max(1, end - start)));
      scrollViewport.scrollLeft = ratio * maxScroll(scrollViewport);
      await waitFor(() => expect(Math.abs(centerX(scrubber) - (start + ratio * (end - start)))).toBeLessThanOrEqual(1.5));
    };

    // The scrubber sits at the end, under popups opened from the last column.
    await scrubToEnd();

    // 1. Governed column menu.
    await userEvent.click(statusMenuButton());
    await page.findByRole('menuitem', { name: /^row size$/i });
    const menu = await waitFor(() => {
      const popup = inRootPopup();
      expect(popup).not.toBeNull();
      return popup!;
    });
    await expectLiftedAbove(menu);
    await closeInRootPopup();

    // 2. Set filter popup, opened from the floating filter.
    await userEvent.click(within(shell).getByRole('button', { name: /^Filter Status/ }));
    const setFilter = await waitFor(() => {
      const popup = inRootPopup();
      expect(popup).not.toBeNull();
      return popup!;
    });
    await expectLiftedAbove(setFilter);
    await closeInRootPopup();

    // 3. Rows-per-page list, with the scrubber moved under the page-size selector.
    const picker = shell.querySelector<HTMLElement>('.ag-paging-page-size .ag-picker-field-wrapper')!;
    await scrubUnder(centerX(picker));
    await userEvent.click(picker);
    const list = await waitFor(() => {
      const popup = rootWrapper.querySelector<HTMLElement>('.lp-datagrid-page-size-list');
      expect(popup).not.toBeNull();
      return popup!;
    });
    await expectLiftedAbove(list);
    await closeInRootPopup();

    // 4. Row-actions menu (portaled to the body) from the last row above the scrubber.
    await scrubToEnd();
    const headerBottom = shell.querySelector<HTMLElement>('.ag-header')!.getBoundingClientRect().bottom;
    const scrubberTop = scrubber.getBoundingClientRect().top;
    const trigger = [...shell.querySelectorAll<HTMLElement>('.lp-datagrid-row-actions-cell .lp-dropdown-menu__trigger')]
      .filter((candidate) => {
        const rect = candidate.getBoundingClientRect();
        return rect.top >= headerBottom - 1 && rect.bottom <= scrubberTop;
      })
      .sort((a, b) => a.getBoundingClientRect().bottom - b.getBoundingClientRect().bottom)
      .at(-1);
    expect(trigger, 'a row-actions trigger above the scrubber').toBeDefined();
    await userEvent.click(trigger!);
    const rowMenu = await waitFor(() => {
      const surface = doc.body.querySelector<HTMLElement>('.lp-dropdown-menu__surface--portal.lp-dropdown-menu__surface--open');
      expect(surface).not.toBeNull();
      return surface!;
    });
    await expectAboveScrubber(rowMenu);
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(doc.body.querySelector('.lp-dropdown-menu__surface--open')).toBeNull());

    // 5. The Row Size panel hides the scrubber until it closes.
    await userEvent.click(statusMenuButton());
    await userEvent.click(await page.findByRole('menuitem', { name: /^row size$/i }));
    const dialog = await page.findByRole('dialog', { name: 'Row Size' });
    await waitFor(() => expect(shell).toHaveAttribute('data-floating-panel-open', 'true'));
    expect(scrubber).not.toBeVisible();
    expect(getComputedStyle(scrubber).pointerEvents).toBe('none');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Close row size' }));
    await waitFor(() => expect(page.queryByRole('dialog', { name: 'Row Size' })).not.toBeInTheDocument());
    await waitFor(() => expect(scrubber).toBeVisible());
    expect(shell).not.toHaveAttribute('data-floating-panel-open');
    expect(getComputedStyle(scrubber).pointerEvents).not.toBe('none');

    await restoreInitialState(doc, [scrubber]);
    expect(scrollViewport.scrollLeft).toBe(0);

    canvasElement.dataset.lpScrubberLayering = 'complete';
  },
};

/** Runs automatically when opened. Two overflowing grids: Row Size in grid A hides only grid A's scrubber; grid B keeps working. Static view: Molecules/DataGrid/Horizontal Scroll → Independent Grids. */
export const IndependentGrids: Story = {
  parameters: testDocs('Molecules/DataGrid/Horizontal Scroll → Independent Grids'),
  render: () => <IndependentGridsDemo />,
  play: async ({ canvasElement }) => {
    delete canvasElement.dataset.lpScrubberIndependent;
    const doc = canvasElement.ownerDocument;
    const page = within(doc.body);
    const a = await scrubberParts(canvasElement.querySelector<HTMLElement>('[data-testid="scroll-grid-a"]')!);
    const b = await scrubberParts(canvasElement.querySelector<HTMLElement>('[data-testid="scroll-grid-b"]')!);

    await userEvent.click(a.shell.querySelector<HTMLElement>('.ag-header-cell-menu-button')!);
    await userEvent.click(await page.findByRole('menuitem', { name: /^row size$/i }));
    const dialog = await page.findByRole('dialog', { name: 'Row Size' });
    expect(within(dialog).getByRole('region', { name: 'scroll-grid-a row size' })).toBeInTheDocument();

    await waitFor(() => expect(a.shell).toHaveAttribute('data-floating-panel-open', 'true'));
    expect(a.scrubber).not.toBeVisible();
    expect(b.shell).not.toHaveAttribute('data-floating-panel-open');
    expect(b.scrubber).toBeVisible();
    expect(getComputedStyle(b.scrubber).pointerEvents).not.toBe('none');
    await revealForHitTest(b.scrubber);
    const rect = b.scrubber.getBoundingClientRect();
    expect(b.scrubber.contains(doc.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2))).toBe(true);

    // Grid B's scrubber still scrolls grid B while grid A's panel is open.
    b.scrubber.focus();
    await userEvent.keyboard('{End}');
    await waitFor(() => expect(b.scrollViewport.scrollLeft).toBe(maxScroll(b.scrollViewport)));
    expect(a.scrollViewport.scrollLeft).toBe(0);

    await userEvent.click(within(dialog).getByRole('button', { name: 'Close row size' }));
    await waitFor(() => expect(page.queryByRole('dialog', { name: 'Row Size' })).not.toBeInTheDocument());
    await waitFor(() => expect(a.scrubber).toBeVisible());

    await restoreInitialState(doc, [a.scrubber, b.scrubber]);
    expect(b.scrollViewport.scrollLeft).toBe(0);

    canvasElement.dataset.lpScrubberIndependent = 'complete';
  },
};

/** Runs automatically when opened. A paginated 480×360 grid: the scrubber sits 2px above the native scrollbar, clear of the footer. Static view: Molecules/DataGrid/Horizontal Scroll → Pagination Footer. */
export const PaginationFooter: Story = {
  parameters: testDocs('Molecules/DataGrid/Horizontal Scroll → Pagination Footer'),
  render: () => <PaginationFooterDemo />,
  play: async ({ canvasElement }) => {
    delete canvasElement.dataset.lpScrubberPagination;
    const { shell, scrubber, visual, bodyViewport, rowContainer, scrollRegion } = await scrubberParts(canvasElement);
    const pager = shell.querySelector<HTMLElement>('.ag-paging-panel')!;

    await waitFor(
      () => {
        const gap = scrollRegion.getBoundingClientRect().top - visual.getBoundingClientRect().bottom;
        expect(gap).toBeGreaterThanOrEqual(1);
        expect(gap).toBeLessThanOrEqual(3);
      },
      { timeout: 3000 },
    );
    expect(scrubber.getBoundingClientRect().bottom).toBeLessThanOrEqual(pager.getBoundingClientRect().top);

    // At the end of the page, the last row scrolls clear of the scrubber.
    bodyViewport.scrollTop = bodyViewport.scrollHeight;
    await waitFor(() => {
      expect(rowContainer.querySelector('.ag-row[row-index="24"]')).not.toBeNull();
      expect(lastRowBottom(rowContainer)).toBeLessThanOrEqual(scrubber.getBoundingClientRect().top + 1);
    });

    // Restore the initial look: first row, nothing focused.
    bodyViewport.scrollTop = 0;
    await waitFor(() => expect(bodyViewport.scrollTop).toBe(0));
    await restoreInitialState(canvasElement.ownerDocument, [scrubber]);

    canvasElement.dataset.lpScrubberPagination = 'complete';
  },
};

/** Runs automatically when opened. Columns that fit: no scrubber, no overflow attribute and no safe area. Static view: Molecules/DataGrid/Horizontal Scroll → No Overflow. */
export const NoOverflow: Story = {
  parameters: testDocs('Molecules/DataGrid/Horizontal Scroll → No Overflow'),
  render: () => <NoOverflowDemo />,
  play: async ({ canvasElement }) => {
    delete canvasElement.dataset.lpScrubberNoOverflow;
    const { shell, rowContainer, scrollViewport } = await settledGrid(canvasElement);

    expect(scrollViewport.scrollWidth).toBeLessThanOrEqual(scrollViewport.clientWidth + 1);
    expect(shell.querySelector('.lp-datagrid-scrubber')).toBeNull();
    expect(shell).not.toHaveAttribute('data-horizontal-overflow');
    expect(getComputedStyle(rowContainer).paddingBottom).toBe('0px');

    await restoreInitialState(canvasElement.ownerDocument);

    canvasElement.dataset.lpScrubberNoOverflow = 'complete';
  },
};

/** Runs automatically when opened. `horizontalScrubber={false}` on an overflowing grid: only AG Grid's native scrollbar remains. Static view: Molecules/DataGrid/Horizontal Scroll → Opt Out. */
export const OptOut: Story = {
  parameters: testDocs('Molecules/DataGrid/Horizontal Scroll → Opt Out'),
  render: () => <OptOutDemo />,
  play: async ({ canvasElement }) => {
    delete canvasElement.dataset.lpScrubberOptOut;
    const { shell, rowContainer, scrollViewport } = await settledGrid(canvasElement);

    expect(scrollViewport.scrollWidth).toBeGreaterThan(scrollViewport.clientWidth);
    expect(shell.querySelector('.lp-datagrid-scrubber')).toBeNull();
    expect(shell).not.toHaveAttribute('data-horizontal-overflow');
    expect(getComputedStyle(rowContainer).paddingBottom).toBe('0px');

    await restoreInitialState(canvasElement.ownerDocument);

    canvasElement.dataset.lpScrubberOptOut = 'complete';
  },
};

/** Runs automatically when opened. Translated accessible name and value text through `horizontalScrubber={{ ariaLabel, ariaValueText }}`. Static view: Molecules/DataGrid/Horizontal Scroll → Custom Labels. */
export const CustomLabels: Story = {
  parameters: testDocs('Molecules/DataGrid/Horizontal Scroll → Custom Labels'),
  render: () => <CustomLabelsDemo />,
  play: async ({ canvasElement }) => {
    delete canvasElement.dataset.lpScrubberCustomLabels;
    const { scrubber } = await scrubberParts(canvasElement, CUSTOM_LABELS.ariaLabel);

    expect(scrubber).toHaveAttribute('aria-valuetext', '0 % desplazado');
    scrubber.focus();
    await userEvent.keyboard('{End}');
    await waitFor(() => expect(scrubber).toHaveAttribute('aria-valuetext', '100 % desplazado'));
    await userEvent.keyboard('{Home}');
    await waitFor(() => expect(scrubber).toHaveAttribute('aria-valuetext', '0 % desplazado'));

    await restoreInitialState(canvasElement.ownerDocument, [scrubber]);

    canvasElement.dataset.lpScrubberCustomLabels = 'complete';
  },
};

/** Runs automatically when opened. The `<lp-data-grid>` horizontal scrubber inside the shadow root, and `horizontal-scrubber="false"` on a second grid. Static view: Molecules/DataGrid/Web Component → Horizontal Scrubber. */
export const WebComponentScrubber: Story = {
  parameters: { layout: 'fullscreen', ...testDocs('Molecules/DataGrid/Web Component → Horizontal Scrubber') },
  render: () => <WebComponentHorizontalScrubberDemo />,
  play: async ({ canvasElement }) => {
    delete canvasElement.dataset.lpScrubberWc;
    const [on, off] = await waitFor(
      () => {
        const scrubbing = canvasElement.querySelector<LPDataGridElement>('[data-testid="wc-scrubber-on"]');
        const optedOut = canvasElement.querySelector<LPDataGridElement>('[data-testid="wc-scrubber-off"]');
        expect(scrubbing?.shadowRoot?.querySelector('.ag-row')).toBeTruthy();
        expect(optedOut?.shadowRoot?.querySelector('.ag-row')).toBeTruthy();
        return [scrubbing!, optedOut!] as const;
      },
      { timeout: 10_000 },
    );
    const shadow = on.shadowRoot!;
    const scrubber = await waitFor(
      () => {
        const found = shadow.querySelector<HTMLElement>('[role="scrollbar"]');
        expect(found).not.toBeNull();
        return found!;
      },
      { timeout: 5_000 },
    );
    const viewport = shadow.querySelector<HTMLElement>('.ag-body-horizontal-scroll-viewport')!;
    const max = viewport.scrollWidth - viewport.clientWidth;
    expect(scrubber).toHaveAttribute('aria-label', 'Scroll grid horizontally');
    expect(max).toBeGreaterThan(1);
    expect(shadow.getElementById(scrubber.getAttribute('aria-controls')!)).toBe(shadow.querySelector('.ag-grid-viewport'));

    // Hit test inside the shadow root: nothing covers the scrubber.
    await revealForHitTest(scrubber);
    const rect = scrubber.getBoundingClientRect();
    expect(scrubber.contains(shadow.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2))).toBe(true);

    // Keyboard and drag scroll the native viewport inside the shadow root.
    fireEvent.keyDown(scrubber, { key: 'End' });
    await waitFor(() => {
      expect(viewport.scrollLeft).toBe(max);
      expect(scrubber).toHaveAttribute('aria-valuenow', String(Math.round(max)));
    });
    fireEvent.keyDown(scrubber, { key: 'Home' });
    await waitFor(() => {
      expect(viewport.scrollLeft).toBe(0);
      expect(scrubber).toHaveAttribute('aria-valuenow', '0');
    });
    const start = scrubber.getBoundingClientRect();
    fireEvent.pointerDown(scrubber, { button: 0, pointerId: 7, clientX: start.left + 10 });
    fireEvent.pointerMove(scrubber, { button: 0, pointerId: 7, clientX: start.left + 40 });
    fireEvent.pointerUp(scrubber, { button: 0, pointerId: 7, clientX: start.left + 40 });
    await waitFor(() => expect(viewport.scrollLeft).toBeGreaterThan(0));

    // The opted-out grid shows no scrubber until the attribute allows it.
    const offShadow = off.shadowRoot!;
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(offShadow.querySelector('[role="scrollbar"]')).toBeNull();
    off.setAttribute('horizontal-scrubber', 'true');
    await waitFor(() => expect(offShadow.querySelector('[role="scrollbar"]')).not.toBeNull(), { timeout: 5_000 });

    // Restore the initial look: grid 1 back at the start, grid 2 opted out again, nothing focused.
    off.setAttribute('horizontal-scrubber', 'false');
    await waitFor(() => expect(offShadow.querySelector('[role="scrollbar"]')).toBeNull(), { timeout: 5_000 });
    await restoreInitialState(canvasElement.ownerDocument, [scrubber]);
    expect(viewport.scrollLeft).toBe(0);

    canvasElement.dataset.lpScrubberWc = 'complete';
  },
};
