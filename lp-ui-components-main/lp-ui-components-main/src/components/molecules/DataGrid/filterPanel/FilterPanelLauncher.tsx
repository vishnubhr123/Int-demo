/**
 * FilterPanelLauncher - the funnel button (and clear-all button) that opens the floating Filters
 * panel. Ported from the design-system `page-tab-filter-trigger` launcher in ap-prototype
 * `GridShell`.
 *
 * Portaled into a host element the consumer supplies, typically the `Tabs` `activeCompanion`
 * beside the active tab. The funnel is outlined with no active filters and filled with one or
 * more; "Clear all filters" appears only while filters are active.
 *
 * @since 0.2.43
 */
import { forwardRef } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../../../atoms/Icon';
import { FILTER_PANEL_LAUNCHER_STYLES } from './floatingFilterPanel.styles';

export interface FilterPanelLauncherProps {
  host: HTMLElement;
  /** Names the filtered surface in the accessible name, e.g. "Processing Queue". */
  label?: string;
  activeCount: number;
  open: boolean;
  panelId: string;
  onToggle: () => void;
  onClearAll: () => void;
}

export const FilterPanelLauncher = forwardRef<HTMLButtonElement, FilterPanelLauncherProps>(function FilterPanelLauncher(
  { host, label, activeCount, open, panelId, onToggle, onClearAll },
  ref,
) {
  const subject = label ? ` for ${label}` : '';
  const countText = activeCount > 0 ? `, ${activeCount} active` : '';
  return createPortal(
    <span className="lp-datagrid-filter-launcher">
      <style>{FILTER_PANEL_LAUNCHER_STYLES}</style>
      <button
        ref={ref}
        type="button"
        className="lp-datagrid-filter-launcher__button"
        aria-label={`Manage filters${subject}${countText}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={onToggle}
      >
        <Icon name="filter" variant={activeCount > 0 ? 'solid' : 'regular'} decorative />
      </button>
      {activeCount > 0 ? (
        <button
          type="button"
          className="lp-datagrid-filter-launcher__button"
          aria-label="Clear all filters"
          title="Clear all filters"
          onClick={onClearAll}
        >
          <Icon name="circle-xmark" decorative />
        </button>
      ) : null}
    </span>,
    host,
  );
});

FilterPanelLauncher.displayName = 'LPDataGridFilterPanelLauncher';
