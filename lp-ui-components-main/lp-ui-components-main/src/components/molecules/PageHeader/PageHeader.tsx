import React from 'react';
import type { PageHeaderProps } from './types';

const PAGE_HEADER_STYLES = `
.lp-page-header {
  display: block;
  align-content: center;
  /* A minimum, not a fixed height, so a wrapped title row grows the header instead of spilling out of
     it. 70px is the long-standing default, so existing consumers look the same. */
  min-height: 70px;
  box-sizing: border-box;
  width: 100%;
  padding: 10px 20px;
  border-bottom: 1px solid var(--lp-color-border, #e3e6ed);
  background-color: var(--lp-color-surface, #ffffff);
  font-family: var(--lp-font-family, "Nunito Sans", "Open Sans", Arial, sans-serif);
}
/* Opt-in design-system height: DS .page-header-inner is min-height var(--lf-shell-header-height) = 56px
   with the same 10px vertical padding. Applied only when a consumer passes the compact prop. */
.lp-page-header--compact {
  min-height: 56px;
}
.lp-page-header__lockup {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.lp-page-header__title {
  margin: 0;
  min-width: 0;
  flex: 1 1 auto;
  font-size: 24px;
  font-weight: 700;
  line-height: 1.2;
  color: var(--lp-color-primary, #005390);
}
.lp-page-header__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 10px;
}
`;

/**
 * PageHeader – Reusable page-level header with a title on the left and an
 * optional group of header-level actions on the right, above a divider.
 *
 * @see design-system/components/molecules/page-header-actions.yaml
 * @since 0.6.0
 */
export const PageHeader: React.FC<PageHeaderProps> = ({
  title,
  actions,
  className = '',
  id,
  compact = false,
}) => {
  return (
    <>
      <style>{PAGE_HEADER_STYLES}</style>
      <header
        id={id}
        className={`lp-page-header${compact ? ' lp-page-header--compact' : ''} ${className}`.trim()}
      >
        <div className="lp-page-header__lockup">
          <h1 className="lp-page-header__title">{title}</h1>
          {actions && <div className="lp-page-header__actions">{actions}</div>}
        </div>
      </header>
    </>
  );
};

PageHeader.displayName = 'LPPageHeader';
