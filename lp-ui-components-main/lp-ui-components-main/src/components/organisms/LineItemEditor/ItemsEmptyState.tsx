/**
 * ItemsEmptyState — the empty-grid message shown with the Add-line affordance.
 *
 * Rendered by {@link LineItemEditor} when there are no display rows. In review mode
 * it offers an "Add line" button; in read-only mode it shows only the message.
 *
 * @since 0.3.0
 */
import React from 'react';
import { Button } from '../../atoms/Button';
import { Icon } from '../../atoms/Icon';

/** Props for {@link ItemsEmptyState}. */
export interface ItemsEmptyStateProps {
  /** Message shown in the empty grid. */
  message?: string;
  /** When provided, renders an Add-line affordance that invokes this. */
  onAddLine?: () => void;
  /** Add-line button label. */
  addLineLabel?: string;
}

const EMPTY_STATE_STYLES = `
.lp-items-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: 40px 16px;
  text-align: center;
  color: var(--lp-color-text-muted, #525b75);
  font-family: var(--lp-font-family, "Nunito Sans", "Open Sans", Arial, sans-serif);
}
.lp-items-empty__icon {
  color: var(--lp-color-border-input, #9fa6bc);
}
.lp-items-empty__message {
  font-size: 14px;
  margin: 0;
}
`;

/**
 * Empty-state panel for the items grid.
 * @since 0.3.0
 */
export const ItemsEmptyState: React.FC<ItemsEmptyStateProps> = ({
  message = 'No line items to review.',
  onAddLine,
  addLineLabel = 'Add line',
}) => {
  return (
    <>
      <style>{EMPTY_STATE_STYLES}</style>
      <div className="lp-items-empty" data-testid="lp-items-empty">
        <span className="lp-items-empty__icon" aria-hidden="true">
          <Icon name="table-list" size="xl" />
        </span>
        <p className="lp-items-empty__message">{message}</p>
        {onAddLine && (
          <Button
            variant="secondary"
            size="sm"
            onClick={onAddLine}
            icon="fa-classic fa-solid fa-plus"
          >
            {addLineLabel}
          </Button>
        )}
      </div>
    </>
  );
};

ItemsEmptyState.displayName = 'LPItemsEmptyState';
