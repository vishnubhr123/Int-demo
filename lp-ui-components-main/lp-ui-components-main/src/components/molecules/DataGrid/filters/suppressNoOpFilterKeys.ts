/**
 * No-op filter-key guard for the LP DataGrid.
 *
 * AG Grid's built-in text / number / date floating filter reacts to keydown on
 * its input and, after the debounce, re-applies the (unchanged) filter model.
 * That fires a `filterChanged` even for keys that cannot change the typed text:
 * Shift, Control, Alt, Meta, Caps Lock, arrows, Home/End, Page Up/Down, Tab, the
 * function keys, and so on. Under the server-side row model each `filterChanged`
 * purges the store and shows the loading row for a frame, so merely pressing a
 * modifier while the filter box is focused made the grid flash "loading" and, in
 * some setups, issue a redundant data request.
 *
 * This guard listens in the capture phase on the grid's own root element and
 * stops propagation of those no-op keys before AG Grid's own handler sees them,
 * but only when the focused element is a floating-filter input inside that grid.
 * Typing, real editing shortcuts (Ctrl/Cmd+A, C, V, X, Z) and every other grid
 * on the page are left untouched.
 *
 * Scoped to the passed root (the grid container), so nested or sibling grids are
 * never affected. Mirrors the setup/teardown shape of `setupFloatingFilterClear`.
 *
 * @since 0.2.18
 */

/**
 * Keys that never change a text input's value, so a floating filter should
 * ignore them. Values are `KeyboardEvent.key` names.
 */
const NON_VALUE_KEYS: ReadonlySet<string> = new Set([
  'Shift',
  'Control',
  'Alt',
  'Meta',
  'CapsLock',
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
  'Home',
  'End',
  'PageUp',
  'PageDown',
  'Tab',
  'Insert',
  'NumLock',
  'ScrollLock',
  'ContextMenu',
  'F1',
  'F2',
  'F3',
  'F4',
  'F5',
  'F6',
  'F7',
  'F8',
  'F9',
  'F10',
  'F11',
  'F12',
]);

/**
 * Modifier keys whose own keydown already reports the modifier as active
 * (pressing Control sets `event.ctrlKey`, Alt sets `event.altKey`, etc.). These
 * lone presses are no-ops and must be swallowed, so they are exempt from the
 * shortcut guard that otherwise lets modifier combinations through.
 */
const MODIFIER_KEYS: ReadonlySet<string> = new Set(['Shift', 'Control', 'Alt', 'Meta']);

/**
 * Attach the no-op key guard to a grid root. Returns a teardown function.
 *
 * `root` should be the grid's own container so other grids on the page are never
 * touched. A null root is a no-op (returns an empty teardown), matching
 * `setupFloatingFilterClear`.
 *
 * @since 0.2.18
 */
export function setupNoOpFilterKeyGuard(root: HTMLElement | null): () => void {
  if (!root) return () => {};

  const onKeyDown = (event: KeyboardEvent) => {
    if (!NON_VALUE_KEYS.has(event.key)) return;

    // Never interfere with modifier-based shortcuts (Ctrl/Cmd+A, C, V, ...). A
    // lone modifier press reports its own modifier flag as active, so only bail
    // out when a modifier is combined with a non-modifier value key.
    if (!MODIFIER_KEYS.has(event.key) && (event.ctrlKey || event.metaKey || event.altKey)) {
      return;
    }

    const target = event.target as HTMLElement | null;
    if (!target || target.tagName !== 'INPUT') return;
    // Only the floating-filter row inputs, and only within this grid.
    if (!target.closest('.ag-floating-filter')) return;
    if (!root.contains(target)) return;

    event.stopPropagation();
  };

  root.addEventListener('keydown', onKeyDown, true);
  return () => root.removeEventListener('keydown', onKeyDown, true);
}
