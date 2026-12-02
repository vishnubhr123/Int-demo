import React, { useState, useRef, useEffect, useCallback, useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';
import type { PopoverDropdownMenuProps, PopoverDropdownMenuItem, PopoverDropdownMenuEntry } from './types';

/** True for a checkbox item (`checked` is set, true or false). */
function isCheckboxItem(item: PopoverDropdownMenuItem): boolean {
  return typeof item.checked === 'boolean';
}

function isSeparator(entry: PopoverDropdownMenuEntry): entry is { type: 'separator' } {
  return 'type' in entry && entry.type === 'separator';
}

const DROPDOWN_MENU_STYLES = `
.lp-dropdown-menu {
  position: relative;
  display: inline-flex;
}

.lp-dropdown-menu__trigger {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: none;
  background: transparent;
  cursor: pointer;
  border-radius: var(--lp-radius, 6px);
  color: var(--lp-color-text, #31374a);
  padding: 4px;
  min-width: 28px;
  min-height: 28px;
  transition: background-color 0.15s ease;
}

/* Icon (kebab) trigger is a fixed square — equal width and height, no stretch from a
   flex/grid cell — so the hover/active area reads as a tidy square around the dots. */
.lp-dropdown-menu__trigger:has(.lp-dropdown-menu__trigger-dots),
.lp-dropdown-menu__trigger--icon {
  box-sizing: border-box;
  width: 39px;
  /* Default height. A host (e.g. the grid row-actions cell in a short/dense row)
     can shrink this via the triggerHeight prop, which sets height inline so the
     active box's top/bottom borders are not clipped by the row's overflow.
     Width stays fixed at 39px. */
  height: 39px;
  min-width: 39px;
  min-height: 39px;
  /* 1px transparent border by default so the box doesn't shift when the active
     border appears on open. */
  border: 1px solid transparent;
  padding: 0;
  flex: 0 0 auto;
  /* No transition on the icon trigger: the active box must appear instantly with
     no movement/animation of the dots. */
  transition: none;
}

.lp-dropdown-menu__trigger:hover {
  background-color: var(--lp-color-hover, #f3f8fc);
}

/* The icon (kebab) trigger stays transparent on hover — no grey background box
   behind the dots. Other trigger types keep the hover background above. */
.lp-dropdown-menu__trigger--icon:hover {
  background-color: transparent;
}

/* On click/open, the trigger shows a subtle grey square box with a light border.
   The size does NOT change (stays the fixed 39px), so the dots never shift and
   there is no animation — only the background + border appear. */
.lp-dropdown-menu__trigger--icon[aria-expanded='true'] {
  background-color: var(--lp-color-subtle, #f8fafc);
  /* Darker border on the active box so it stands out from the surrounding
     cells (the default --lp-color-border reads the same as every other cell
     divider). --lp-color-border-input is the darkest neutral border token. */
  border-color: var(--lp-color-border-input, #9fa6bc);
  /* Full square — overrides the base trigger's 6px radius for the active box only. */
  border-radius: 0;
}

.lp-dropdown-menu__trigger:focus-visible {
  outline: none;
  box-shadow: 0 0 0 var(--lp-focus-ring-width, 4px) var(--lp-color-input-focus-ring, rgba(0, 83, 144, 0.2));
}

.lp-dropdown-menu__trigger--disabled {
  opacity: 0.5;
  cursor: not-allowed;
  pointer-events: none;
}

.lp-dropdown-menu__trigger-icon {
  font-family: var(--lp-font-family-icon, 'Font Awesome 7 Pro');
  font-weight: var(--lp-font-weight-icon, 900);
  font-size: 14px;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
  color: #181D1F;
}

/* Vertical three-dot (kebab) trigger — evenly spaced square dots. */
.lp-dropdown-menu__trigger-dots {
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 1px;
  /* The dots are absolute px; this guards against a host flex context squashing them. */
  flex: 0 0 auto;
  line-height: 0;
}

.lp-dropdown-menu__trigger-dot {
  box-sizing: border-box;
  /* flex:none + explicit min sizes so a host reset / tight cell can't shrink the dots
     (this is why they looked smaller in Hybrent than in Storybook). */
  flex: 0 0 auto;
  width: 3px;
  height: 3px;
  min-width: 3px;
  min-height: 3px;
  border-radius: 1px;
  background-color: var(--lp-color-primary, #005390);
}

.lp-dropdown-menu__trigger-label {
  font-family: var(--lp-font-family, 'Nunito Sans', 'Open Sans', Arial, sans-serif);
  font-size: 13px;
  font-weight: 600;
  margin-right: 6px;
}

.lp-dropdown-menu__trigger-chevron {
  font-family: var(--lp-font-family-icon, 'Font Awesome 7 Pro');
  font-weight: var(--lp-font-weight-icon, 900);
  font-size: 10px;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
}

/* ─── Surface ─────────────────────────────────────────────────────────── */

.lp-dropdown-menu__surface {
  position: absolute;
  z-index: 1000;
  min-width: 220px;
  max-width: 320px;
  /* Cap the height so a long menu scrolls instead of running off the viewport. */
  max-height: min(60vh, 420px);
  overflow-y: auto;
  overflow-x: hidden;
  overscroll-behavior: contain;
  background: var(--lp-color-surface, #ffffff);
  border: 1px solid var(--lp-color-border, #e3e6ed);
  border-radius: var(--lp-radius, 6px);
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.08);
  padding: 4px 0;
  opacity: 0;
  transform: translateY(-4px);
  transition: opacity 0.15s ease, transform 0.15s ease;
  pointer-events: none;
}

.lp-dropdown-menu__surface--open {
  opacity: 1;
  transform: translateY(0);
  pointer-events: auto;
}

.lp-dropdown-menu__surface--bottom-start {
  top: 100%;
  left: 0;
  margin-top: 4px;
}

.lp-dropdown-menu__surface--bottom-end {
  top: 100%;
  right: 0;
  margin-top: 4px;
}

.lp-dropdown-menu__surface--top-start {
  bottom: 100%;
  left: 0;
  margin-bottom: 4px;
}

.lp-dropdown-menu__surface--top-end {
  bottom: 100%;
  right: 0;
  margin-bottom: 4px;
}

/* Portal variant — the surface is fixed-positioned via inline top/left (measured
   from the trigger), so the align-class offsets must not also apply. The entrance
   transform is dropped so it never shifts away from the measured coordinate. */
.lp-dropdown-menu__surface--portal {
  top: auto;
  left: auto;
  right: auto;
  bottom: auto;
  margin: 0;
  transform: none;
  /* No vertical padding on the surface, so a hovered item's highlight fills the
     surface edge-to-edge with no white strip above/below. Taller items keep the
     spacing instead (see item padding below). overflow-x:hidden + the inherited
     radius keep the hover corners rounded; overflow-y:auto lets a long menu
     scroll within the inherited max-height instead of running off-screen. */
  padding: 0;
  overflow-x: hidden;
  overflow-y: auto;
}

/* Restore the breathing room the surface padding used to give by making the items
   a touch taller in the portal variant. */
.lp-dropdown-menu__surface--portal .lp-dropdown-menu__item {
  padding-top: 10px;
  padding-bottom: 10px;
}

/* Consumer-controlled item height (set via the itemHeight prop -> CSS variable).
   When present it wins over the padding above: the item is exactly this tall and its
   contents are vertically centered. The hover fill still spans the full height. */
.lp-dropdown-menu__surface[style*='--lp-dropdown-item-height'] .lp-dropdown-menu__item {
  min-height: var(--lp-dropdown-item-height);
  padding-top: 0;
  padding-bottom: 0;
}

/* The portal root is a bare positioning context at document.body — it must not
   inherit the inline-flex trigger layout from the base wrapper rule. */
.lp-dropdown-menu--portal-root {
  position: static;
  display: block;
}

/* ─── Items ───────────────────────────────────────────────────────────── */

/* Label plus a secondary description line (0.2.34, ap-prototype row menu). */
.lp-dropdown-menu__item-copy {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  min-width: 0;
  text-align: left;
}
.lp-dropdown-menu__item-description {
  font-size: 12px;
  font-weight: 400;
  line-height: 1.3;
  color: var(--lp-color-text-muted, #525b75);
  white-space: normal;
}
.lp-dropdown-menu__item--disabled .lp-dropdown-menu__item-description {
  color: inherit;
}

.lp-dropdown-menu__item {
  box-sizing: border-box;
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 8px 12px;
  border: none;
  background: transparent;
  cursor: pointer;
  font-family: var(--lp-font-family, 'Nunito Sans', 'Open Sans', Arial, sans-serif);
  font-size: 13px;
  color: var(--lp-color-text, #31374a);
  text-align: left;
  border-radius: 0;
  transition: background-color 0.1s ease;
  /* Anchor items (href variant) must not show the browser's default link underline. */
  text-decoration: none;
}

/* Row-actions (portal) menu items match the facility-grid design: Nunito Sans,
   14px, normal weight at rest (bold appears on hover, see the hover rule below).
   Scoped to the portal variant so other PopoverDropdownMenu consumers keep the neutral
   13px item styling above. */
.lp-dropdown-menu__surface--portal .lp-dropdown-menu__item {
  font-family: var(--lp-font-family, 'Nunito Sans', 'Open Sans', Arial, sans-serif);
  font-size: 14px;
  font-weight: 400;
}

/* Bold only on hover/focus. */
.lp-dropdown-menu__surface--portal .lp-dropdown-menu__item:hover,
.lp-dropdown-menu__surface--portal .lp-dropdown-menu__item:focus-visible {
  font-weight: 700;
}

/* Host apps often ship a global link rule like "a { text-decoration: underline }".
   The menu is portaled to document.body (light DOM), so those global link styles can
   reach our anchor items. Target the anchor element directly (higher specificity than a
   bare "a") and force no underline in every state so the host rule can never win. */
a.lp-dropdown-menu__item,
a.lp-dropdown-menu__item:link,
a.lp-dropdown-menu__item:visited,
a.lp-dropdown-menu__item:hover,
a.lp-dropdown-menu__item:focus,
a.lp-dropdown-menu__item:focus-visible,
a.lp-dropdown-menu__item:active {
  text-decoration: none !important;
  /* Also neutralize a host "a { color: ... }" so anchor items match button items. */
  color: var(--lp-color-text, #31374a);
}

/* In the row-actions (portal) menu, anchor items use the brand color at rest and on
   hover/focus — overriding the neutral anchor-color reset above for this variant. */
.lp-dropdown-menu__surface--portal a.lp-dropdown-menu__item,
.lp-dropdown-menu__surface--portal a.lp-dropdown-menu__item:hover,
.lp-dropdown-menu__surface--portal a.lp-dropdown-menu__item:focus-visible {
  color: var(--lp-color-primary, #005390);
}

.lp-dropdown-menu__item:hover,
.lp-dropdown-menu__item:focus-visible {
  text-decoration: none;
}

.lp-dropdown-menu__item:hover {
  background-color: var(--lp-color-hover, #f3f8fc);
}

.lp-dropdown-menu__item:focus-visible {
  outline: none;
  background-color: var(--lp-color-hover, #f3f8fc);
}

/* Row-actions / portal variant hover: light primary-tinted background with bold
   primary-colored text, matching the facility-grid design. Scoped to the portal
   surface so other PopoverDropdownMenu consumers keep the neutral hover above. */
.lp-dropdown-menu__surface--portal .lp-dropdown-menu__item:hover,
.lp-dropdown-menu__surface--portal .lp-dropdown-menu__item:focus-visible {
  background-color: var(--lp-color-primary-highlight, #d8eaf6);
  color: var(--lp-color-primary, #005390);
  font-weight: 600;
}

.lp-dropdown-menu__item--destructive {
  color: var(--lp-color-danger, #dc2626);
}

/* Destructive items keep the danger color even on the primary-tinted hover. */
.lp-dropdown-menu__surface--portal .lp-dropdown-menu__item--destructive:hover,
.lp-dropdown-menu__surface--portal .lp-dropdown-menu__item--destructive:focus-visible {
  background-color: var(--lp-color-primary-highlight, #d8eaf6);
  color: var(--lp-color-danger, #dc2626);
}

.lp-dropdown-menu__item--disabled {
  opacity: 0.5;
  cursor: not-allowed;
  pointer-events: none;
}

.lp-dropdown-menu__item-icon {
  font-family: var(--lp-font-family-icon, 'Font Awesome 7 Pro');
  font-weight: var(--lp-font-weight-icon, 900);
  font-size: 13px;
  width: 16px;
  text-align: center;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
}

/* Checkbox item (0.2.40): a 16px box before the label, filled with the success color and a white check
   when checked (design-system checkbox look). The box is decorative; the button carries
   role="menuitemcheckbox" and aria-checked. */
.lp-dropdown-menu__item-checkbox {
  box-sizing: border-box;
  flex: 0 0 auto;
  width: 16px;
  height: 16px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--lp-color-control-off-border, #9fa6bc);
  border-radius: 3px;
  background: var(--lp-color-surface, #ffffff);
  color: var(--lp-color-surface, #ffffff);
  font-family: var(--lp-font-family-icon, 'Font Awesome 7 Pro');
  font-weight: var(--lp-font-weight-icon, 900);
  font-size: 10px;
  line-height: 1;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
}

.lp-dropdown-menu__item-checkbox--checked {
  border-color: var(--lp-color-success, #0f7b4f);
  background: var(--lp-color-success, #0f7b4f);
}

.lp-dropdown-menu__separator {
  height: 1px;
  margin: 4px 0;
  border: none;
  background: var(--lp-color-border, #e3e6ed);
}
`;

/** FA unicode lookup for common action icons */
const FA_ICONS: Record<string, string> = {
  'pen-to-square': '\uf044',
  'trash-can': '\uf2ed',
  'copy': '\uf0c5',
  'eye': '\uf06e',
  'eye-slash': '\uf070',
  'download': '\uf019',
  'arrow-up-right-from-square': '\uf08e',
  'ellipsis-vertical': '\uf142',
  'chevron-down': '\uf078',
  'share-nodes': '\uf1e0',
  'archive': '\uf187',
  'flag': '\uf024',
  'star': '\uf005',
  'bell': '\uf0f3',
  'link': '\uf0c1',
  'rotate': '\uf2f1',
  'rotate-right': '\uf2f9',
  'ban': '\uf05e',
  'check': '\uf00c',
  'xmark': '\uf00d',
  'plus': '\u002b',
  'arrow-rotate-left': '\uf0e2',
  'rotate-left': '\uf2ea',
  'receipt': '\uf543',
  'location-crosshairs': '\uf601',
  'gear': '\uf013',
  'file-export': '\uf56e',
  'print': '\uf02f',
  'magnifying-glass-plus': '\uf00e',
  'magnifying-glass-minus': '\uf010',
  'expand': '\uf065',
  'arrows-left-right': '\uf337',
  'arrow-right-arrow-left': '\uf0ec',
};

/**
 * PopoverDropdownMenu — Anchored action menu triggered by click.
 *
 * Default trigger is a 3-dot (ellipsis-vertical) icon button.
 * Supports keyboard navigation, outside-click dismissal, and focus management.
 *
 * @since 0.16.0
 */
export const PopoverDropdownMenu: React.FC<PopoverDropdownMenuProps> = ({
  items,
  onSelect,
  triggerType = 'icon',
  triggerLabel,
  ariaLabel = 'Actions',
  align = 'bottom-end',
  children,
  className = '',
  disabled = false,
  portal = false,
  itemHeight,
  menuGap = 3,
  verticalAnchorSelector,
  triggerHeight,
}) => {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);

  // Fixed-position coordinates for the portaled surface, measured from the trigger.
  const [portalPos, setPortalPos] = useState<{ top: number; left: number } | null>(null);

  const toggle = useCallback(() => {
    if (disabled) return;
    setOpen((prev) => !prev);
  }, [disabled]);

  const close = useCallback(() => {
    setOpen(false);
    // preventScroll: returning focus to the trigger must not scroll the page
    // (the trigger sits in a scrollable grid; a plain focus() would jump it).
    triggerRef.current?.focus({ preventScroll: true });
  }, []);

  const handleSelect = useCallback(
    (item: PopoverDropdownMenuItem) => {
      if (item.disabled) return;
      onSelect(item.id);
      // A checkbox item toggles in place: the menu stays open so the new state is visible.
      if (!isCheckboxItem(item)) close();
    },
    [onSelect, close],
  );

  // Position the portaled surface against the trigger using fixed coordinates.
  // Runs while open; recomputes on scroll/resize so the menu tracks the trigger.
  // Only active when `portal` is set (AG Grid / overflow-clipped use).
  useLayoutEffect(() => {
    if (!portal || !open) {
      setPortalPos(null);
      return;
    }

    const measure = () => {
      const trigger = triggerRef.current;
      const surface = surfaceRef.current;
      if (!trigger) return;
      const t = trigger.getBoundingClientRect();
      // Vertical anchor: use an ancestor's box (e.g. the grid row) when a
      // selector is supplied and matches, so the menu's gap is measured from the
      // row — whose height tracks density — rather than from the trigger's
      // fixed-size box (which can overflow a dense row and make the gap look
      // larger). Horizontal anchor always stays on the trigger so the menu lines
      // up with the ⋮ column, not the full-width row.
      const anchorEl = verticalAnchorSelector
        ? (trigger.closest(verticalAnchorSelector) as HTMLElement | null)
        : null;
      const vRect = anchorEl?.getBoundingClientRect() ?? t;
      const surfaceWidth = surface?.offsetWidth ?? 190;
      const surfaceHeight = surface?.offsetHeight ?? 0;
      // Vertical offset between the anchor and the open menu. Positive values
      // push the menu away from the anchor (down for bottom-aligned). Supplied
      // by the consumer via `menuGap` (default 3) so it stays a constant 3px at
      // every grid density.
      const gap = menuGap;

      const alignsTop = align === 'top-start' || align === 'top-end';
      const alignsEnd = align === 'bottom-end' || align === 'top-end';

      let top = alignsTop ? vRect.top - surfaceHeight - gap : vRect.bottom + gap;
      let left = alignsEnd ? t.right - surfaceWidth : t.left;

      // Keep the surface within the viewport.
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      if (left + surfaceWidth > vw - 8) left = vw - 8 - surfaceWidth;
      if (left < 8) left = 8;
      if (top + surfaceHeight > vh - 8) top = Math.max(8, vRect.top - surfaceHeight - gap);
      if (top < 8) top = 8;

      setPortalPos({ top, left });
    };

    measure();
    // A second pass after the surface has rendered gives an accurate height.
    const raf = requestAnimationFrame(measure);

    // Close the menu when the surrounding content scrolls. The portaled menu is
    // position:fixed and anchored to a trigger that lives inside a scroll
    // container (an AG Grid cell). Re-tracking the trigger on scroll lets the
    // menu drift past the container's edges and float over the header /
    // pagination. Closing on scroll (the behavior of AG Grid's own popups)
    // keeps it from ever leaving the table.
    const closeOnScroll = () => close();

    // Listen on window in CAPTURE phase. Scroll events do NOT bubble, but a
    // capture listener on window sees them as the event travels DOWN to the
    // scrolling element — this covers most cases (incl. Storybook).
    window.addEventListener('scroll', closeOnScroll, true);

    // ALSO bind directly to every scrollable ancestor of the trigger. In some
    // host layouts (e.g. OnCare) the grid scrolls inside an element whose scroll
    // events do not reach the window capture listener; binding to the element
    // itself is reliable regardless of the host's DOM/scroll structure. Walk up
    // from the trigger collecting elements whose computed overflow can scroll.
    const scrollParents: (HTMLElement | Document)[] = [];
    let el: HTMLElement | null = triggerRef.current?.parentElement ?? null;
    while (el) {
      const style = window.getComputedStyle(el);
      if (/(auto|scroll|overlay)/.test(style.overflowY + style.overflowX)) {
        scrollParents.push(el);
      }
      el = el.parentElement;
    }
    scrollParents.forEach((p) => p.addEventListener('scroll', closeOnScroll, { passive: true }));

    window.addEventListener('resize', measure);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', closeOnScroll, true);
      scrollParents.forEach((p) => p.removeEventListener('scroll', closeOnScroll));
      window.removeEventListener('resize', measure);
    };
  }, [portal, open, align, close, menuGap, verticalAnchorSelector]);

  // Close on outside click
  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      const target = e.target as Node;
      if (!surfaceRef.current?.contains(target) && !triggerRef.current?.contains(target)) {
        close();
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open, close]);

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        close();
      }
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [open, close]);

  // Focus first item on open. `preventScroll` is essential for the portaled variant:
  // the surface is position:fixed on document.body, so a normal focus() makes the
  // browser scroll the page to "reveal" it — which looks like the page jumping to the
  // top on every ⋮ click. preventScroll keeps focus accessible without moving the page.
  useEffect(() => {
    if (open && itemRefs.current[0]) {
      itemRefs.current[0].focus({ preventScroll: true });
    }
  }, [open]);

  // Keyboard navigation inside menu
  const handleKeyDown = (e: React.KeyboardEvent, index: number) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const next = itemRefs.current[index + 1];
      next?.focus({ preventScroll: true });
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (index === 0) {
        close();
      } else {
        itemRefs.current[index - 1]?.focus({ preventScroll: true });
      }
    } else if (e.key === 'Home') {
      e.preventDefault();
      itemRefs.current[0]?.focus({ preventScroll: true });
    } else if (e.key === 'End') {
      e.preventDefault();
      itemRefs.current[itemRefs.current.length - 1]?.focus({ preventScroll: true });
    }
  };

  const handleTriggerKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' && !open) {
      e.preventDefault();
      setOpen(true);
    }
  };

  // Build trigger
  let triggerContent: React.ReactNode;
  if (triggerType === 'icon') {
    // Three evenly-spaced square dots (vertical kebab), matching the design-system
    // row-actions trigger. Rendered as real elements (not a font glyph) so spacing,
    // size and color are controllable via tokens.
    triggerContent = (
      <span className="lp-dropdown-menu__trigger-dots" aria-hidden="true">
        <span className="lp-dropdown-menu__trigger-dot" />
        <span className="lp-dropdown-menu__trigger-dot" />
        <span className="lp-dropdown-menu__trigger-dot" />
      </span>
    );
  } else if (triggerType === 'button') {
    triggerContent = (
      <>
        <span className="lp-dropdown-menu__trigger-label">{triggerLabel}</span>
        <span className="lp-dropdown-menu__trigger-chevron">{FA_ICONS['chevron-down']}</span>
      </>
    );
  } else {
    triggerContent = children;
  }

  let refIndex = 0;

  const renderedItems = (() => {
    let sepCount = 0;
    return items.map((entry) => {
          if (isSeparator(entry)) {
            return <hr key={`sep-${++sepCount}`} className="lp-dropdown-menu__separator" />;
          }

          const item = entry;
          const currentIndex = refIndex++;
          const classes = [
            'lp-dropdown-menu__item',
            item.destructive ? 'lp-dropdown-menu__item--destructive' : '',
            item.disabled ? 'lp-dropdown-menu__item--disabled' : '',
          ].filter(Boolean).join(' ');

          const isCheckbox = isCheckboxItem(item);
          const itemInner = (
            <>
              {isCheckbox && (
                <span
                  className={`lp-dropdown-menu__item-checkbox${item.checked ? ' lp-dropdown-menu__item-checkbox--checked' : ''}`}
                  aria-hidden="true"
                >
                  {item.checked ? FA_ICONS.check : ''}
                </span>
              )}
              {!isCheckbox && item.icon && (
                // Decorative: the glyph is a private-use character a screen reader would read out.
                <span className="lp-dropdown-menu__item-icon" aria-hidden="true">
                  {FA_ICONS[item.icon] ?? ''}
                </span>
              )}
              {item.description ? (
                <span className="lp-dropdown-menu__item-copy">
                  <span className="lp-dropdown-menu__item-label">{item.label}</span>
                  <span className="lp-dropdown-menu__item-description">{item.description}</span>
                </span>
              ) : (
                item.label
              )}
            </>
          );

          // Anchor variant — renders a real link so native navigation (open in new
          // tab, copy link, middle-click) works. `handleSelect` still runs for the
          // consumer's side effects; it does not call preventDefault, so the browser
          // follows the href on a plain click. A disabled item never navigates.
          if (item.href && !item.disabled && !isCheckbox) {
            return (
              <a
                key={item.id}
                ref={(el) => { itemRefs.current[currentIndex] = el as unknown as HTMLButtonElement | null; }}
                role="menuitem"
                className={classes}
                href={item.href}
                target={item.target}
                rel={item.target === '_blank' ? 'noopener noreferrer' : undefined}
                onClick={() => handleSelect(item)}
                onKeyDown={(e) => handleKeyDown(e, currentIndex)}
                tabIndex={open ? 0 : -1}
              >
                {itemInner}
              </a>
            );
          }

          return (
            <button
              key={item.id}
              ref={(el) => { itemRefs.current[currentIndex] = el; }}
              type="button"
              role={isCheckbox ? 'menuitemcheckbox' : 'menuitem'}
              aria-checked={isCheckbox ? item.checked : undefined}
              className={classes}
              onClick={() => handleSelect(item)}
              onKeyDown={(e) => handleKeyDown(e, currentIndex)}
              tabIndex={open ? 0 : -1}
              disabled={item.disabled}
            >
              {itemInner}
            </button>
          );
      });
  })();

  // When portaled, the surface uses fixed positioning (from `portalPos`) instead of
  // the absolute offset classes, so overflow containers (AG Grid cells) cannot clip it.
  const surfaceStyle: React.CSSProperties | undefined = (() => {
    const style: React.CSSProperties = {};
    if (portal && portalPos) {
      style.position = 'fixed';
      style.top = portalPos.top;
      style.left = portalPos.left;
    }
    if (itemHeight != null) {
      (style as Record<string, string | number>)['--lp-dropdown-item-height'] = `${itemHeight}px`;
    }
    return Object.keys(style).length > 0 ? style : undefined;
  })();

  const surface = (
    <div
      ref={surfaceRef}
      role="menu"
      className={`lp-dropdown-menu__surface lp-dropdown-menu__surface--${align}${open ? ' lp-dropdown-menu__surface--open' : ''}${portal ? ' lp-dropdown-menu__surface--portal' : ''}`}
      style={surfaceStyle}
      aria-hidden={!open}
    >
      {renderedItems}
    </div>
  );

  // How the surface is rendered:
  // - Non-portal: the surface sits inline in the wrapper.
  // - Portal: while open, the surface renders at document.body (its <style> rides along so
  //   the CSS applies at body level) so no overflow container clips it; closed = nothing.
  let surfaceSlot: React.ReactNode = surface;
  if (portal) {
    const canPortal = open && typeof document !== 'undefined';
    surfaceSlot = canPortal
      ? createPortal(
          <div className="lp-dropdown-menu lp-dropdown-menu--portal-root">
            <style>{DROPDOWN_MENU_STYLES}</style>
            {surface}
          </div>,
          document.body,
        )
      : null;
  }

  return (
    <div className={`lp-dropdown-menu ${className}`.trim()}>
      <style>{DROPDOWN_MENU_STYLES}</style>

      <button
        ref={triggerRef}
        type="button"
        className={`lp-dropdown-menu__trigger${triggerType === 'icon' ? ' lp-dropdown-menu__trigger--icon' : ''}${disabled ? ' lp-dropdown-menu__trigger--disabled' : ''}`}
        style={
          triggerType === 'icon' && triggerHeight != null
            ? // Inline height beats the stylesheet rule's 39px without !important,
              // so the box height always reflects triggerHeight. min-height is
              // also pinned so the base rule's min-height:39px can't re-inflate it.
              { height: `${triggerHeight}px`, minHeight: `${triggerHeight}px` }
            : undefined
        }
        onClick={toggle}
        onKeyDown={handleTriggerKeyDown}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={ariaLabel}
        disabled={disabled}
      >
        {triggerContent}
      </button>

      {surfaceSlot}
    </div>
  );
};

PopoverDropdownMenu.displayName = 'LPPopoverDropdownMenu';
