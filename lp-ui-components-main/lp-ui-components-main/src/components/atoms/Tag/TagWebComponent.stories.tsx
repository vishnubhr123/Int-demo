import { useEffect, useRef } from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import { registerTagElement, LPTagElement } from './TagWebComponent';

registerTagElement();

function WebComponentDemo() {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!containerRef.current) return;
    containerRef.current.innerHTML = '';

    const wrapper = document.createElement('div');
    wrapper.style.display = 'flex';
    wrapper.style.gap = '8px';
    wrapper.style.flexWrap = 'wrap';
    wrapper.style.alignItems = 'center';

    const tags = [
      { label: 'Pending', color: '#ea580c', variant: 'outlined' },
      { label: 'Active', color: '#16a34a', variant: 'filled' },
      { label: 'John Doe', color: '#7c3aed', variant: 'soft' },
      {
        label: 'Exception',
        color: '#b42318',
        variant: 'filled',
        importance: 'action-required',
        tooltip: 'Requires attention',
      },
      {
        label: 'Ready',
        color: '#0f7b4f',
        variant: 'outlined',
        importance: 'info-only',
        tooltip: 'Processing complete',
      },
    ];

    tags.forEach((t) => {
      const tag = document.createElement('lp-tag') as LPTagElement;
      tag.setAttribute('label', t.label);
      tag.setAttribute('color', t.color);
      tag.setAttribute('variant', t.variant);
      if (t.importance) tag.setAttribute('importance', t.importance);
      if (t.tooltip) tag.setAttribute('tooltip', t.tooltip);
      wrapper.appendChild(tag);
    });

    containerRef.current.appendChild(wrapper);
  }, []);

  return (
    <div style={{ padding: '20px' }}>
      <h3 style={{ fontFamily: 'sans-serif', marginBottom: '12px' }}>{'<lp-tag>'} Web Component</h3>
      <p style={{ fontFamily: 'sans-serif', fontSize: '13px', color: '#525b75', marginBottom: '16px' }}>
        Tags/badges as Custom Elements. Set attributes for label, color, variant, importance, tooltip.
      </p>
      <div ref={containerRef} />
    </div>
  );
}

const meta: Meta = {
  title: 'Atoms/Tag/Web Component',
  parameters: { layout: 'fullscreen' },
  tags: ['autodocs'],
};
export default meta;
type Story = StoryObj;
export const Default: Story = { render: () => <WebComponentDemo /> };
