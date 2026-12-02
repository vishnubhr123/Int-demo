import { useEffect, useRef } from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import { registerModalElement, LPModalElement } from './ModalWebComponent';

registerModalElement();

function WebComponentDemo() {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!containerRef.current) return;
    containerRef.current.innerHTML = '';

    const btn = document.createElement('button');
    btn.textContent = 'Open Modal (Web Component)';
    btn.style.cssText =
      'padding:8px 14px;border:1px solid #005390;border-radius:6px;background:#005390;color:#fff;font-size:13px;font-weight:700;cursor:pointer;';

    const modal = document.createElement('lp-modal') as LPModalElement;
    modal.setAttribute('title', 'Confirm Action');
    modal.setAttribute('primary-action', 'Save Changes');
    modal.bodyContent = '<p style="margin:0">Are you sure you want to save?</p>';

    modal.addEventListener('modal-close', () => {
      modal.open = false;
    });
    modal.addEventListener('primary-action', () => {
      alert('Saved!');
      modal.open = false;
    });
    btn.addEventListener('click', () => {
      modal.open = true;
    });

    containerRef.current.appendChild(btn);
    containerRef.current.appendChild(modal);
  }, []);

  return (
    <div style={{ padding: '20px' }}>
      <h3 style={{ fontFamily: 'sans-serif', marginBottom: '12px' }}>{'<lp-modal>'} Web Component</h3>
      <p style={{ fontFamily: 'sans-serif', fontSize: '13px', color: '#525b75', marginBottom: '16px' }}>
        Control open state and body via JS. Listens to modal-close and primary-action events.
      </p>
      <div ref={containerRef} />
    </div>
  );
}

const meta: Meta = {
  title: 'Molecules/Modal/Web Component',
  parameters: { layout: 'fullscreen' },
  tags: ['autodocs'],
};
export default meta;
type Story = StoryObj;
export const Default: Story = { render: () => <WebComponentDemo /> };
