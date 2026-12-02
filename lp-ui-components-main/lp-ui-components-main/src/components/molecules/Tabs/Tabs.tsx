import React, { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { TabsProps } from './types';

const TABS_STYLES = `
.lp-tabs {
  display: flex;
  align-items: stretch;
  gap: 0;
  background: var(--lp-color-surface, #ffffff);
}
.lp-tabs--standard {
  min-height: 69px;
  overflow: hidden;
  border: 1px solid var(--lp-color-border, #e3e6ed);
  border-radius: var(--lp-radius, 6px);
}
.lp-tabs--listing {
  min-height: 56px;
  border-bottom: 1px solid var(--lp-color-border, #e3e6ed);
}

/* ─── Tab ─── */
.lp-tabs__tab {
  position: relative;
  appearance: none;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  border: 0;
  padding: 0 12px;
  color: var(--lp-color-control-off, #3e465b);
  cursor: pointer;
  font-family: var(--lp-font-family, "Nunito Sans", "Open Sans", Arial, sans-serif);
  font-size: 14px;
  font-weight: 500;
  line-height: 1.2;
  text-decoration: none;
  white-space: nowrap;
  background: var(--lp-color-surface, #ffffff);
  outline: none;
  box-sizing: border-box;
}
.lp-tabs--standard .lp-tabs__tab { min-height: 69px; }
.lp-tabs--listing .lp-tabs__tab { min-height: 56px; font-size: 13px; }

.lp-tabs__tab--active {
  color: var(--lp-color-primary, #005390);
  font-weight: 800;
}
.lp-tabs__tab--disabled {
  color: var(--lp-color-input-disabled-text, #8a94ad);
  cursor: not-allowed;
}
.lp-tabs__tab:hover:not(:disabled):not(.lp-tabs__tab--disabled) {
  background: var(--lp-color-hover, #f3f8fc);
}
.lp-tabs__tab:focus-visible {
  z-index: 1;
  box-shadow: inset 0 0 0 2px var(--lp-color-primary, #005390), 0 0 0 4px var(--lp-color-input-focus-ring, rgba(0, 83, 144, 0.24));
  outline: none;
}
.lp-tabs__tab:focus:not(:focus-visible) {
  box-shadow: none;
  outline: none;
}

/* ─── Count badge ─── */
.lp-tabs__count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 20px;
  padding: 0 6px;
  height: 20px;
  border-radius: var(--lp-radius, 6px);
  font-size: 11px;
  font-weight: 700;
  font-family: var(--lp-font-family-numeric, "Nunito Sans", "Open Sans", Arial, sans-serif);
  line-height: 1;
  background: var(--lp-color-hover, #f3f8fc);
  color: var(--lp-color-text-muted, #5a6376);
}
.lp-tabs__tab--active .lp-tabs__count {
  background: var(--lp-color-primary, #005390);
  color: var(--lp-color-text-inverse, #ffffff);
}
.lp-tabs__tab--disabled .lp-tabs__count {
  background: var(--lp-color-disabled-bg, #f0f2f5);
  color: var(--lp-color-input-disabled-text, #8a94ad);
}

/* ─── Active indicator ─── */
.lp-tabs__indicator {
  position: absolute;
  bottom: 0;
  left: 12px;
  right: 12px;
  height: 3px;
  background: var(--lp-color-caution, #f79352);
  border-radius: 2px 2px 0 0;
}
.lp-tabs--listing .lp-tabs__indicator {
  left: 0;
  right: 0;
}
/* --- Active companion (design-system page-tab-active-companion) --- */
/* With a companion the tablist moves into an inner list (only tabs are owned by it, as ARIA
   requires) and the companion is placed over the gap reserved after the active tab. */
.lp-tabs--with-companion {
  position: relative;
}
.lp-tabs__list {
  display: flex;
  align-items: stretch;
  gap: 0;
  min-width: 0;
}
.lp-tabs__companion {
  position: absolute;
  top: 0;
  bottom: 0;
  display: flex;
  flex-shrink: 0;
  align-items: center;
  padding: 0 8px 0 0;
  box-sizing: border-box;
  background: var(--lp-color-surface, #ffffff);
}
/* The tab's underline runs into the companion so they read as one unit. */
.lp-tabs__tab--has-companion .lp-tabs__indicator {
  right: 0;
  border-top-right-radius: 0;
}
/* Continues the tab's underline: square on the joining side and 1px under the tab, so the two
   bars always overlap. The doubled class beats ".lp-tabs--listing .lp-tabs__indicator", which
   otherwise reset left to 0 in the listing variant and left a seam on some tabs. */
.lp-tabs .lp-tabs__indicator.lp-tabs__indicator--companion {
  left: -1px;
  right: 12px;
  border-radius: 0 2px 0 0;
}
.lp-tabs--listing .lp-tabs__indicator.lp-tabs__indicator--companion {
  right: 0;
}

`;

/**
 * Tabs – Page-level section switcher.
 * @since 0.3.0
 */
export const Tabs: React.FC<TabsProps> = ({
  items,
  activeKey,
  onChange,
  variant = 'standard',
  ariaLabel,
  className = '',
  id,
  activeCompanion,
}) => {
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const companionRef = useRef<HTMLSpanElement | null>(null);
  const hasCompanion = activeCompanion != null && activeCompanion !== false;
  const activeIndex = items.findIndex((item) => item.key === activeKey);
  const showCompanion = hasCompanion && activeIndex >= 0;
  // Where the companion sits (right edge of the active tab) and how much space the active tab
  // reserves for it. Measured, because tab widths depend on labels, counts and fonts.
  const [companionBox, setCompanionBox] = useState({ left: 0, width: 0 });
  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent, currentIndex: number) => {
      const enabledItems = items.map((item, i) => ({ ...item, index: i })).filter((item) => !item.disabled);
      const currentEnabledIdx = enabledItems.findIndex((item) => item.index === currentIndex);
      let nextIndex = -1;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
        e.preventDefault();
        const next = currentEnabledIdx < enabledItems.length - 1 ? currentEnabledIdx + 1 : 0;
        nextIndex = enabledItems[next].index;
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
        e.preventDefault();
        const prev = currentEnabledIdx > 0 ? currentEnabledIdx - 1 : enabledItems.length - 1;
        nextIndex = enabledItems[prev].index;
      } else if (e.key === 'Home') {
        e.preventDefault();
        nextIndex = enabledItems[0].index;
      } else if (e.key === 'End') {
        e.preventDefault();
        nextIndex = enabledItems[enabledItems.length - 1].index;
      }
      if (nextIndex >= 0) {
        tabRefs.current[nextIndex]?.focus();
      }
    },
    [items],
  );

  // Re-measure whenever the companion, the active tab or the strip changes size. ResizeObserver
  // delivers before paint, so the companion never visibly jumps; without it (old browsers,
  // jsdom) a single frame is used.
  useLayoutEffect(() => {
    if (!showCompanion) return undefined;
    const measure = () => {
      const tab = tabRefs.current[activeIndex];
      const companion = companionRef.current;
      if (!tab || !companion) return;
      // Sub-pixel geometry: whole-pixel offsetLeft/offsetWidth rounding varies with each label's
      // width and could open a seam on some tabs.
      const origin = (companion.offsetParent as HTMLElement | null)?.getBoundingClientRect().left ?? 0;
      const next = {
        left: tab.getBoundingClientRect().right - origin,
        width: companion.getBoundingClientRect().width,
      };
      setCompanionBox((prev) => (prev.left === next.left && prev.width === next.width ? prev : next));
    };
    if (typeof ResizeObserver === 'undefined') {
      const frame = requestAnimationFrame(measure);
      return () => cancelAnimationFrame(frame);
    }
    const observer = new ResizeObserver(measure);
    const tab = tabRefs.current[activeIndex];
    if (tab) observer.observe(tab);
    if (companionRef.current) observer.observe(companionRef.current);
    if (tab?.parentElement) observer.observe(tab.parentElement);
    return () => observer.disconnect();
  }, [showCompanion, activeIndex, items]);

  const containerClasses = ['lp-tabs', `lp-tabs--${variant}`, showCompanion ? 'lp-tabs--with-companion' : '', className]
    .filter(Boolean)
    .join(' ');

  const tabs = items.map((item, index) => {
    const isActive = item.key === activeKey;
    const withCompanion = isActive && showCompanion;
    const tabClasses = [
      'lp-tabs__tab',
      isActive ? 'lp-tabs__tab--active' : '',
      item.disabled ? 'lp-tabs__tab--disabled' : '',
      withCompanion ? 'lp-tabs__tab--has-companion' : '',
    ]
      .filter(Boolean)
      .join(' ');
    return (
      <button
        key={item.key}
        ref={(el) => {
          tabRefs.current[index] = el;
        }}
        type="button"
        role="tab"
        id={`tab-${item.key}`}
        aria-selected={isActive}
        aria-controls={`tabpanel-${item.key}`}
        aria-disabled={item.disabled || undefined}
        tabIndex={isActive ? 0 : -1}
        disabled={item.disabled}
        className={tabClasses}
        // Reserve the companion's width after the active tab so the next tab is pushed past it.
        style={withCompanion ? { marginRight: companionBox.width } : undefined}
        onClick={() => !item.disabled && onChange?.(item.key)}
        onKeyDown={(e) => handleKeyDown(e, index)}
      >
        {item.label}
        {item.count != null && (
          <span className="lp-tabs__count" aria-label={`${item.count} items`}>
            {item.count}
          </span>
        )}
        {isActive && <span aria-hidden="true" className="lp-tabs__indicator" />}
      </button>
    );
  });

  if (!showCompanion) {
    // Without a companion the markup is unchanged: the container itself is the tablist.
    return (
      <>
        <style>{TABS_STYLES}</style>
        <div id={id} className={containerClasses} role="tablist" aria-label={ariaLabel}>
          {tabs}
        </div>
      </>
    );
  }

  return (
    <>
      <style>{TABS_STYLES}</style>
      <div id={id} className={containerClasses}>
        <div className="lp-tabs__list" role="tablist" aria-label={ariaLabel}>
          {tabs}
        </div>
        {/* Outside the tablist (it may only own tabs), placed right after the active tab and
            next in the Tab order after it. */}
        <span ref={companionRef} className="lp-tabs__companion" data-tab-companion style={{ left: companionBox.left }}>
          {activeCompanion}
          <span aria-hidden="true" className="lp-tabs__indicator lp-tabs__indicator--companion" />
        </span>
      </div>
    </>
  );
};
Tabs.displayName = 'LPTabs';
