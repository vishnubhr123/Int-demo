import React from 'react';
import type { BreadcrumbProps, BreadcrumbItem } from './types';
import { Icon } from '../../atoms/Icon';


const BREADCRUMB_STYLES = `
.lp-breadcrumb {
  display: flex;
  align-items: center;
  gap: 7px;
  font-family: var(--lp-font-family, "Nunito Sans", "Open Sans", Arial, sans-serif);
  font-size: 12px;
  line-height: 1.49;
  letter-spacing: 0;
}
.lp-breadcrumb__link {
  color: var(--lp-color-primary, #005390);
  font-weight: 700;
  text-decoration: none;
  cursor: pointer;
}
.lp-breadcrumb__link:hover {
  text-decoration: underline;
}
.lp-breadcrumb__link--home {
  font-size: 14px;
}
.lp-breadcrumb__current {
  color: var(--lp-color-control-off, #3e465b);
  font-weight: 400;
}
.lp-breadcrumb__divider {
  color: var(--lp-color-control-off, #3e465b);
  font-weight: 400;
  user-select: none;
}

`;

/**
 * Breadcrumb – Compact page location trail.
 * @since 0.3.0
 */
export const Breadcrumb: React.FC<BreadcrumbProps> = ({ items, className = '', id }) => {
  const renderItem = (item: BreadcrumbItem, index: number, isLast: boolean) => {
    const key = item.href ?? item.label ?? `crumb-${index}`;

    if (isLast) {
      return (
        <span key={key} className="lp-breadcrumb__current" aria-current="page">
          {item.isHome ? <Icon name="house" size="sm" decorative /> : item.label}
        </span>
      );
    }

    if (item.isHome) {
      return (
        <a
          key={key}
          href={item.href ?? '#'}
          onClick={
            item.onClick
              ? (e) => {
                  e.preventDefault();
                  item.onClick!();
                }
              : undefined
          }
          className="lp-breadcrumb__link lp-breadcrumb__link--home"
          aria-label="Home"
        >
          <Icon name="house" size="sm" decorative />
        </a>
      );
    }

    return (
      <a
        key={key}
        href={item.href ?? '#'}
        onClick={
          item.onClick
            ? (e) => {
                e.preventDefault();
                item.onClick!();
              }
            : undefined
        }
        className="lp-breadcrumb__link"
      >
        {item.label}
      </a>
    );
  };

  return (
    <>
      <style>{BREADCRUMB_STYLES}</style>
      <nav id={id} className={`lp-breadcrumb ${className}`.trim()} aria-label="Breadcrumb">
        {items.map((item, index) => {
          const isLast = index === items.length - 1;
          const key = item.href ?? item.label ?? `crumb-${index}`;
          return (
            <React.Fragment key={key}>
              {renderItem(item, index, isLast)}
              {!isLast && (
                <span className="lp-breadcrumb__divider" aria-hidden="true">
                  /
                </span>
              )}
            </React.Fragment>
          );
        })}
      </nav>
    </>
  );
};

Breadcrumb.displayName = 'LPBreadcrumb';
