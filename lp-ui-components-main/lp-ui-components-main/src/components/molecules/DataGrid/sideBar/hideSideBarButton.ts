/**
 * Hide one side-bar tool-panel button while keeping its panel openable through the grid API.
 *
 * AG Grid can only hide the WHOLE strip (`sideBar.hideButtons`). When a grid shows both the
 * Columns and the Filters panels but the host wants to open Filters from its own control (for
 * example a launcher beside the active tab), only the Filters button must disappear, so the
 * button is hidden in the DOM instead. Buttons are rendered in `toolPanels` order, so the target
 * is addressed by its index. A MutationObserver re-applies the rule when AG Grid rebuilds the
 * strip (for example after the sidebar config changes).
 *
 * Scoped to the passed container, so other grids on the page are never affected.
 *
 * @param root the grid container element
 * @param buttonIndex index of the button to hide, in tool panel order
 * @returns cleanup that stops observing and shows the button again
 * @since 0.2.43
 */
const SIDE_BUTTON_SELECTOR = '.ag-side-buttons .ag-side-button';

function applyHidden(root: HTMLElement, buttonIndex: number): void {
  const buttons = root.querySelectorAll<HTMLElement>(SIDE_BUTTON_SELECTOR);
  buttons.forEach((button, index) => {
    button.hidden = index === buttonIndex;
    button.style.display = index === buttonIndex ? 'none' : '';
  });
}

export function hideSideBarButton(root: HTMLElement | null, buttonIndex: number): () => void {
  if (!root) return () => undefined;
  applyHidden(root, buttonIndex);
  // Observe only the side bar (not the whole grid, whose rows mutate on every scroll).
  const bar = root.querySelector<HTMLElement>('.ag-side-bar') ?? root;
  const observer = new MutationObserver(() => applyHidden(root, buttonIndex));
  observer.observe(bar, { childList: true, subtree: true });
  return () => {
    observer.disconnect();
    root.querySelectorAll<HTMLElement>(SIDE_BUTTON_SELECTOR).forEach((button) => {
      button.hidden = false;
      button.style.display = '';
    });
  };
}
