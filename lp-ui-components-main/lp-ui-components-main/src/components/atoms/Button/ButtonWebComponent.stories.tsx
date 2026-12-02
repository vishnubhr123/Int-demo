import { useEffect, useRef } from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import { registerButtonElement, LPButtonElement } from './ButtonWebComponent';

registerButtonElement();

function WebComponentDemo() {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!containerRef.current) return;
    containerRef.current.innerHTML = '';

    const variants = ['primary', 'secondary', 'text', 'danger'] as const;
    const wrapper = document.createElement('div');
    wrapper.style.display = 'flex';
    wrapper.style.gap = '12px';
    wrapper.style.alignItems = 'center';
    wrapper.style.flexWrap = 'wrap';

    variants.forEach((variant) => {
      const btn = document.createElement('lp-button') as LPButtonElement;
      btn.setAttribute('variant', variant);
      const labelMap: Record<string, string> = {
        primary: 'Save Changes',
        secondary: 'Cancel',
        text: 'Reset',
        danger: 'Delete',
      };
      btn.textContent = labelMap[variant] ?? variant;
      btn.addEventListener('button-click', () => alert(`${variant} button clicked!`));
      wrapper.appendChild(btn);
    });

    // Disabled example
    const disabledBtn = document.createElement('lp-button') as LPButtonElement;
    disabledBtn.setAttribute('variant', 'primary');
    disabledBtn.setAttribute('disabled', 'true');
    disabledBtn.textContent = 'Disabled';
    wrapper.appendChild(disabledBtn);

    // Loading example
    const loadingBtn = document.createElement('lp-button') as LPButtonElement;
    loadingBtn.setAttribute('variant', 'primary');
    loadingBtn.setAttribute('loading', 'true');
    loadingBtn.textContent = 'Saving...';
    wrapper.appendChild(loadingBtn);

    // Link-button example (renders as <a>)
    const linkBtn = document.createElement('lp-button') as LPButtonElement;
    linkBtn.setAttribute('variant', 'link-button');
    linkBtn.setAttribute('href', '/records');
    linkBtn.textContent = 'Back to list';
    wrapper.appendChild(linkBtn);

    // Icon + text via attributes (plain HTML)
    const iconTextBtn = document.createElement('lp-button') as LPButtonElement;
    iconTextBtn.setAttribute('variant', 'primary');
    iconTextBtn.setAttribute('icon', 'fa-solid fa-plus');
    iconTextBtn.textContent = 'Add';
    iconTextBtn.addEventListener('button-click', () => alert('Add clicked!'));
    wrapper.appendChild(iconTextBtn);

    // Icon-only ghost button via the JS `config` property (the OnCare Export button)
    const exportBtn = document.createElement('lp-button') as LPButtonElement;
    exportBtn.id = 'facility-export-button';
    exportBtn.config = {
      ariaLabel: 'Export facilities',
      variant: 'ghost',
      iconOnly: true,
      icon: 'fa-solid fa-download',
      onClick: () => alert('Export clicked!'),
    };
    wrapper.appendChild(exportBtn);

    containerRef.current.appendChild(wrapper);
  }, []);

  return (
    <div style={{ padding: '20px' }}>
      <h3 style={{ fontFamily: 'sans-serif', marginBottom: '12px' }}>{'<lp-button>'} Web Component</h3>
      <p style={{ fontFamily: 'sans-serif', fontSize: '13px', color: '#525b75', marginBottom: '16px' }}>
        Buttons rendered as Custom Elements. Can be used in any framework or plain HTML.
      </p>
      <div ref={containerRef} />
    </div>
  );
}

const meta: Meta = {
  title: 'Atoms/Button/Web Component',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: `
## Web Component Usage

The Button is available as \`<lp-button>\`.

### Plain HTML
\`\`\`html
<script src="path/to/lp-ui-common.js"></script>
<lp-button variant="primary">Save Changes</lp-button>
<lp-button variant="secondary">Cancel</lp-button>
<lp-button variant="danger">Delete</lp-button>
<lp-button variant="primary" disabled>Disabled</lp-button>
<lp-button variant="primary" loading>Saving...</lp-button>
<lp-button variant="link-button" href="/records">Back to list</lp-button>

<!-- icon-only ghost button -->
<lp-button variant="ghost" icon-only icon="fa-solid fa-download" aria-label="Export"></lp-button>
<!-- icon + text -->
<lp-button variant="primary" icon="fa-solid fa-plus">Add</lp-button>
\`\`\`

### Register
\`\`\`ts
import { registerButtonElement } from 'lp-ui-components';
registerButtonElement();
\`\`\`

### Attributes
| Attribute | Values | Description |
|-----------|--------|-------------|
| \`variant\` | primary, secondary, text, danger, link-button, ghost | Visual style |
| \`type\` | button, submit, reset | Native button type (default button) |
| \`disabled\` | true/false | Disable button |
| \`loading\` | true/false | Show spinner |
| \`href\` | string | URL for link-button variant |
| \`target\` | _blank, _self, _parent, _top | Link target (link-button only) |
| \`rel\` | string | Link rel (link-button only) |
| \`aria-label\` | string | Accessible name override |
| \`class-name\` | string | Additional CSS class |
| \`icon\` | string | Font Awesome class string (e.g. fa-solid fa-plus) |
| \`icon-only\` | true/false | Render icon-only (needs aria-label) |
| \`icon-position\` | leading, trailing | Icon side (default leading) |
| \`size\` | sm, md, lg | Control height |

### JS \`config\` property
Assign a \`Partial<ButtonProps>\` (exported as \`LPButtonConfig\`) for full control including click
handlers. Assigning a new object replaces the previous config (no deep merge) and re-renders.
**Precedence:** \`config\` overrides the matching attribute, which overrides the default.
\`config.children\` overrides \`textContent\`.

\`\`\`ts
exportBtn.config = {
  ariaLabel: 'Export facilities',
  variant: 'ghost',
  iconOnly: true,
  icon: 'fa-solid fa-download',
  onClick: () => exportCsv(),
};
\`\`\`

### Events
| Event | Description |
|-------|-------------|
| \`button-click\` | Fired on click (bubbles, composed); fires on top of any config.onClick |
        `,
      },
    },
  },
  tags: ['autodocs'],
};

export default meta;
type Story = StoryObj;

export const Default: Story = {
  render: () => <WebComponentDemo />,
};
