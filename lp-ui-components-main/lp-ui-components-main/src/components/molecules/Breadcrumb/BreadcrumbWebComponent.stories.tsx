import { useEffect, useRef } from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import { registerBreadcrumbElement, LPBreadcrumbElement } from './BreadcrumbWebComponent';

registerBreadcrumbElement();

function WebComponentDemo() {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!containerRef.current) return;
    containerRef.current.innerHTML = '';

    const bc = document.createElement('lp-breadcrumb') as LPBreadcrumbElement;
    bc.items = [
      { label: '', isHome: true, href: '/' },
      { label: 'Procurement', href: '/procurement' },
      { label: 'Invoices', href: '/procurement/invoices' },
      { label: 'INV-2026-0042' },
    ];
    containerRef.current.appendChild(bc);
  }, []);

  return (
    <div style={{ padding: '20px' }}>
      <h3 style={{ fontFamily: 'sans-serif', marginBottom: '12px' }}>{'<lp-breadcrumb>'} Web Component</h3>
      <p style={{ fontFamily: 'sans-serif', fontSize: '13px', color: '#525b75', marginBottom: '16px' }}>
        Set items via JS property. Each item can have href or onClick.
      </p>
      <div ref={containerRef} />
    </div>
  );
}

const meta: Meta = {
  title: 'Molecules/Breadcrumb/Web Component',
  parameters: { layout: 'fullscreen' },
  tags: ['autodocs'],
};
export default meta;
type Story = StoryObj;
export const Default: Story = { render: () => <WebComponentDemo /> };
