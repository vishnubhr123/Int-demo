import type { Meta, StoryObj } from '@storybook/react';
import { ToastContainer } from './ToastContainer';
import { toast } from './toastStore';

const meta: Meta<typeof ToastContainer> = {
  title: 'Molecules/Toast/React',
  component: ToastContainer,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: `
## Toast Notification

Transient system or workflow feedback without taking over the page.

### Setup
\`\`\`tsx
// Place ONE ToastContainer at your app root:
import { ToastContainer } from '@procurementpartners/lp-ui-components';

function App() {
  return (
    <>
      <YourApp />
      <ToastContainer position="top-right" />
    </>
  );
}
\`\`\`

### Usage — anywhere in your app:
\`\`\`tsx
import { toast } from '@procurementpartners/lp-ui-components';

// Success (auto-dismiss 5s)
toast.success('Invoice saved');

// With body text (auto-dismiss 7s)
toast.success('Export started', { body: 'You can keep working while the file is prepared.' });

// Danger (auto-dismiss 7s with body, 5s without)
toast.danger('Upload failed', { body: 'Try again or choose a different file.' });

// Danger that requires manual dismiss (opt in)
toast.danger('Payment rejected', { duration: 0 });

// Warning
toast.warning('Connection unstable', { body: 'Changes may not save.' });

// Info
toast.info('New version available');

// Custom duration
toast.success('Copied!', { duration: 3000 });

// Non-dismissible (e.g. persistent loading)
toast.info('Syncing...', { dismissible: false, duration: 0 });

// Dismiss one programmatically
const id = toast.info('Processing...');
toast.dismiss(id);

// Dismiss ALL toasts
toast.dismissAll();
\`\`\`

### ToastContainer Props
| Prop | Type | Default | Description |
|------|------|---------|-------------|
| position | ToastPosition | 'top-right' | Stack placement on viewport |
| maxVisible | number | 5 | Max toasts visible before collapsing |
| dismissOnClick | boolean | false | Click toast body to dismiss |
| showDismissButton | boolean | true | Show/hide the × button |

### toast API
| Method | Description |
|--------|-------------|
| \`toast.info(title, opts?)\` | Info toast (auto-dismiss 5s) |
| \`toast.success(title, opts?)\` | Success toast (auto-dismiss 5s) |
| \`toast.warning(title, opts?)\` | Warning toast (auto-dismiss 5s) |
| \`toast.danger(title, opts?)\` | Danger toast (auto-dismiss 5s) |
| \`toast.dismiss(id)\` | Remove one toast by ID |
| \`toast.dismissAll()\` | Remove all toasts instantly |

### Toast Options
| Option | Type | Default | Description |
|--------|------|---------|-------------|
| body | string | — | Supporting text |
| duration | number \\| false | 5000 (7000 with body) | Auto-dismiss ms (0 or false = manual) |
| dismissible | boolean | true | Whether toast can be dismissed |
| id | string | auto | Deduplication key |

### Tones
| Tone | Auto-dismiss | ARIA role | Use for |
|------|:------------:|-----------|---------|
| info | ✅ 5s | status | Neutral system feedback |
| success | ✅ 5s | status | Completed actions |
| warning | ✅ 5s | status | Temporary caution |
| danger | ✅ 5s | alert | Failed actions, errors |

### Behavior
- **Pause on hover/focus** — timer pauses while interacting
- **Escape** — dismisses focused toast
- **Deduplication** — same \`id\` updates existing toast
- **Stacking** — newest at top, max visible (default 5)
- **Smooth animations** — slide-in on show, fade-out on dismiss
        `,
      },
    },
  },
  tags: ['autodocs'],
};

export default meta;
type Story = StoryObj<typeof ToastContainer>;

/**
 * All tone variants — click buttons to trigger
 */
export const AllTones: Story = {
  name: 'All Tones',
  render: () => (
    <div style={{ padding: '20px' }}>
      <ToastContainer position="top-right" />
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
        <button
          onClick={() => toast.info('New version available')}
          style={{ padding: '8px 12px', borderRadius: '4px', border: '1px solid #e3e6ed', cursor: 'pointer' }}
        >
          Info
        </button>
        <button
          onClick={() => toast.success('Invoice saved successfully')}
          style={{ padding: '8px 12px', borderRadius: '4px', border: '1px solid #e3e6ed', cursor: 'pointer' }}
        >
          Success
        </button>
        <button
          onClick={() => toast.warning('Connection unstable')}
          style={{ padding: '8px 12px', borderRadius: '4px', border: '1px solid #e3e6ed', cursor: 'pointer' }}
        >
          Warning
        </button>
        <button
          onClick={() =>
            toast.danger('Upload failed', { body: 'The file exceeded the maximum size. Try a smaller file.' })
          }
          style={{ padding: '8px 12px', borderRadius: '4px', border: '1px solid #e3e6ed', cursor: 'pointer' }}
        >
          Danger
        </button>
      </div>
    </div>
  ),
};

/**
 * With body text (longer auto-dismiss)
 */
export const WithBody: Story = {
  name: 'With Body Text',
  render: () => (
    <div style={{ padding: '20px' }}>
      <ToastContainer position="top-right" />
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
        <button
          onClick={() => toast.success('Export started', { body: 'You can keep working while the file is prepared.' })}
          style={{ padding: '8px 12px', borderRadius: '4px', border: '1px solid #e3e6ed', cursor: 'pointer' }}
        >
          Success + Body (7s)
        </button>
        <button
          onClick={() => toast.info('Sync complete', { body: '142 records updated from the upstream system.' })}
          style={{ padding: '8px 12px', borderRadius: '4px', border: '1px solid #e3e6ed', cursor: 'pointer' }}
        >
          Info + Body (7s)
        </button>
      </div>
    </div>
  ),
};

/**
 * Stacking multiple toasts
 */
export const Stacking: Story = {
  render: () => {
    let count = 0;
    return (
      <div style={{ padding: '20px' }}>
        <ToastContainer position="top-right" />
        <button
          onClick={() => {
            count++;
            const tones = ['info', 'success', 'warning', 'danger'] as const;
            const tone = tones[count % 4];
            toast[tone](`Notification #${count}`);
          }}
          style={{ padding: '8px 12px', borderRadius: '4px', border: '1px solid #e3e6ed', cursor: 'pointer' }}
        >
          Add toast (click multiple times)
        </button>
      </div>
    );
  },
};

/**
 * Custom duration
 */
export const CustomDuration: Story = {
  name: 'Custom Duration',
  render: () => (
    <div style={{ padding: '20px' }}>
      <ToastContainer position="top-right" />
      <div style={{ display: 'flex', gap: '8px' }}>
        <button
          onClick={() => toast.success('Copied!', { duration: 2000 })}
          style={{ padding: '8px 12px', borderRadius: '4px', border: '1px solid #e3e6ed', cursor: 'pointer' }}
        >
          Quick (2s)
        </button>
        <button
          onClick={() => toast.info('Processing...', { duration: 10000 })}
          style={{ padding: '8px 12px', borderRadius: '4px', border: '1px solid #e3e6ed', cursor: 'pointer' }}
        >
          Long (10s)
        </button>
        <button
          onClick={() => toast.warning('Persistent', { duration: 0 })}
          style={{ padding: '8px 12px', borderRadius: '4px', border: '1px solid #e3e6ed', cursor: 'pointer' }}
        >
          No auto-dismiss
        </button>
      </div>
    </div>
  ),
};

/**
 * Dismiss all — clear entire stack before showing new
 */
export const DismissAll: Story = {
  name: 'Dismiss All',
  render: () => (
    <div style={{ padding: '20px' }}>
      <ToastContainer position="top-right" />
      <div style={{ display: 'flex', gap: '8px' }}>
        <button
          onClick={() => {
            toast.info('Toast 1');
            toast.success('Toast 2');
            toast.warning('Toast 3');
          }}
          style={{ padding: '8px 12px', borderRadius: '4px', border: '1px solid #e3e6ed', cursor: 'pointer' }}
        >
          Add 3 toasts
        </button>
        <button
          onClick={() => toast.dismissAll()}
          style={{
            padding: '8px 12px',
            borderRadius: '4px',
            border: '1px solid #e3e6ed',
            cursor: 'pointer',
            color: '#b81800',
          }}
        >
          Dismiss All
        </button>
        <button
          onClick={() => {
            toast.dismissAll();
            toast.success('Fresh start!');
          }}
          style={{ padding: '8px 12px', borderRadius: '4px', border: '1px solid #e3e6ed', cursor: 'pointer' }}
        >
          Clear + Show New
        </button>
      </div>
    </div>
  ),
};

/**
 * Click to dismiss (no × button)
 */
export const ClickToDismiss: Story = {
  name: 'Click to Dismiss (no × button)',
  render: () => (
    <div style={{ padding: '20px' }}>
      <ToastContainer position="top-right" dismissOnClick={true} showDismissButton={false} />
      <div style={{ display: 'flex', gap: '8px' }}>
        <button
          onClick={() => toast.success('Click anywhere on the toast to dismiss it')}
          style={{ padding: '8px 12px', borderRadius: '4px', border: '1px solid #e3e6ed', cursor: 'pointer' }}
        >
          Show toast (click to dismiss)
        </button>
      </div>
      <p style={{ marginTop: '12px', fontSize: '12px', color: '#525b75' }}>
        Toast has no × button. Click anywhere on the toast body to dismiss.
      </p>
    </div>
  ),
};
