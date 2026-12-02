import { useEffect, useRef } from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import { registerDrawerElement, LPDrawerElement } from './DrawerWebComponent';

registerDrawerElement();

const meta: Meta = {
  title: 'Molecules/Drawer/Web Component',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: `
## Web Component Usage

Available as \`<lp-drawer>\`.

### Plain HTML
\`\`\`html
<lp-drawer title="Manage Filters" primary-action="Apply" secondary-action="Clear"></lp-drawer>
<script>
  const drawer = document.querySelector('lp-drawer');
  drawer.open = true;
  drawer.bodyContent = '<p>Filter controls</p>';
  drawer.addEventListener('drawer-close', () => drawer.open = false);
  drawer.addEventListener('primary-action', () => applyFilters());
</script>
\`\`\`

### Register
\`\`\`ts
import { registerDrawerElement } from 'lp-ui-components';
registerDrawerElement();
\`\`\`

### Attributes
| Attribute | Values | Description |
|-----------|--------|-------------|
| open | boolean attr | Whether the drawer is visible |
| title | string | Header title |
| variant | 'panel' \\| 'resizable' | Panel variant |
| side | 'left' \\| 'right' | Attachment edge |
| modal | 'true' \\| 'false' | Modal behavior |
| dismissible | 'true' \\| 'false' | Close button + Escape |
| close-on-backdrop-click | 'true' \\| 'false' | Scrim click to close |
| width | CSS value | Panel width |
| min-width | CSS value | Min resize width |
| max-width | CSS value | Max resize width |
| description | string | Instructional copy |
| primary-action | string | Primary button label |
| secondary-action | string | Secondary button label |
| loading | 'true' \\| 'false' | Primary button loading |
| primary-disabled | 'true' \\| 'false' | Primary button disabled |

### Events
| Event | Description |
|-------|-------------|
| drawer-close | Fired when close is requested |
| primary-action | Fired when primary button clicked |
| secondary-action | Fired when secondary button clicked |

### Properties
| Property | Type | Description |
|----------|------|-------------|
| open | boolean | Get/set open state |
| bodyContent | string | HTML content for the drawer body |
        `,
      },
    },
  },
  tags: ['autodocs'],
};

export default meta;
type Story = StoryObj;

/** Basic Web Component drawer with attributes and events. */
export const Default: Story = {
  render: () => {
    const containerRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
      const container = containerRef.current;
      if (!container) return;

      const drawer = document.createElement('lp-drawer') as LPDrawerElement;
      drawer.setAttribute('title', 'Manage Columns');
      drawer.setAttribute('description', 'Toggle column visibility and reorder.');
      drawer.setAttribute('primary-action', 'Save');
      drawer.setAttribute('secondary-action', 'Reset');

      drawer.bodyContent = `
        <div style="display: flex; flex-direction: column; gap: 12px;">
          <label style="display: flex; align-items: center; gap: 8px;">
            <input type="checkbox" checked /> Name
          </label>
          <label style="display: flex; align-items: center; gap: 8px;">
            <input type="checkbox" checked /> Status
          </label>
          <label style="display: flex; align-items: center; gap: 8px;">
            <input type="checkbox" /> Created Date
          </label>
          <label style="display: flex; align-items: center; gap: 8px;">
            <input type="checkbox" checked /> Assignee
          </label>
        </div>
      `;

      drawer.addEventListener('drawer-close', () => {
        drawer.open = false;
      });
      drawer.addEventListener('primary-action', () => {
        alert('Columns saved');
        drawer.open = false;
      });
      drawer.addEventListener('secondary-action', () => {
        alert('Columns reset');
      });

      container.appendChild(drawer);

      // Open after mount
      requestAnimationFrame(() => {
        drawer.open = true;
      });

      return () => {
        container.removeChild(drawer);
      };
    }, []);

    return (
      <div ref={containerRef} style={{ minHeight: '400px', padding: '20px' }}>
        <p>The <code>&lt;lp-drawer&gt;</code> Web Component renders inside this container.</p>
      </div>
    );
  },
};
