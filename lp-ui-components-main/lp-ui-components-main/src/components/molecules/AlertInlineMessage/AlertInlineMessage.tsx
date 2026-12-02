import React from 'react';
import type { AlertInlineMessageProps, AlertVariant } from './types';
import { Icon } from '../../atoms/Icon';
import type { IconName } from '../../atoms/Icon';


const VARIANT_ICONS: Record<AlertVariant, IconName> = {
  info: 'circle-info',
  success: 'circle-check',
  warning: 'triangle-exclamation',
  danger: 'circle-exclamation',
  neutral: 'circle-info',
};

const ALERT_STYLES = `
.lp-alert {
  display: grid;
  grid-template-columns: 18px 1fr auto;
  gap: 10px;
  padding: 16px 20px;
  border: 1px solid var(--lp-alert-border);
  border-radius: var(--lp-radius, 6px);
  background-color: var(--lp-alert-bg);
  font-family: var(--lp-font-family, "Nunito Sans", "Open Sans", Arial, sans-serif);
  font-size: 13px;
  line-height: 1.49;
  color: var(--lp-color-text, #31374a);
}
.lp-alert--info { --lp-alert-bg: #eef7fc; --lp-alert-border: #005390; --lp-alert-accent: #005390; }
.lp-alert--success { --lp-alert-bg: #effaf5; --lp-alert-border: #0f7b4f; --lp-alert-accent: #0f7b4f; }
.lp-alert--warning { --lp-alert-bg: #fff7e6; --lp-alert-border: #b54708; --lp-alert-accent: #b54708; }
.lp-alert--danger { --lp-alert-bg: #fff1f0; --lp-alert-border: #b42318; --lp-alert-accent: #b42318; }
.lp-alert--neutral { --lp-alert-bg: #f8fafc; --lp-alert-border: #e3e6ed; --lp-alert-accent: #525b75; }

.lp-alert__icon {
  flex-shrink: 0;
  margin-top: 1px;
}
.lp-alert__content {
  display: grid;
  gap: 4px;
}
.lp-alert__title {
  font-weight: 700;
  color: var(--lp-alert-accent);
}
.lp-alert__body {
  font-weight: 400;
  color: var(--lp-color-text-muted, #525b75);
}
.lp-alert__action {
  margin-top: 8px;
  justify-self: start;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--lp-alert-accent);
  font-family: var(--lp-font-family, "Nunito Sans", "Open Sans", Arial, sans-serif);
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
  text-decoration: underline;
  text-underline-offset: 2px;
}
.lp-alert__dismiss {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: var(--lp-alert-accent);
  cursor: pointer;
}

`;

/**
 * AlertInlineMessage – Page, section, or form-level feedback.
 * @since 0.5.0
 */
export const AlertInlineMessage: React.FC<AlertInlineMessageProps> = ({
  variant = 'info',
  title,
  body,
  actionLabel,
  onAction,
  dismissible = false,
  onDismiss,
  className = '',
  id,
}) => {
  const role = variant === 'danger' ? 'alert' : 'status';

  return (
    <>
      <style>{ALERT_STYLES}</style>
      <div
        id={id}
        className={`lp-alert lp-alert--${variant} ${className}`.trim()}
        role={role}
        aria-live={variant === 'danger' ? undefined : 'polite'}
      >
        <span className="lp-alert__icon">
          <Icon
            name={VARIANT_ICONS[variant]}
            size="lg"
            color="var(--lp-alert-accent)"
            style={{ flexShrink: 0, marginTop: '1px' }}
          />
        </span>
        <div className="lp-alert__content">
          <span className="lp-alert__title">{title}</span>
          {body && <span className="lp-alert__body">{body}</span>}
          {actionLabel && (
            <button type="button" onClick={onAction} className="lp-alert__action">
              {actionLabel}
            </button>
          )}
        </div>
        {dismissible && (
          <button type="button" onClick={onDismiss} aria-label="Dismiss message" className="lp-alert__dismiss">
            <Icon name="xmark" size="sm" />
          </button>
        )}
      </div>
    </>
  );
};

AlertInlineMessage.displayName = 'LPAlertInlineMessage';
