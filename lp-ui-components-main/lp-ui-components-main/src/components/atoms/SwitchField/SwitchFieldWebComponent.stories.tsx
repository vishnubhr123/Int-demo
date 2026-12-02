import { useEffect, useRef } from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import { registerSwitchFieldElement, LPSwitchFieldElement } from './SwitchFieldWebComponent';

registerSwitchFieldElement();

function WebComponentDemo() {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!containerRef.current) return;
    containerRef.current.innerHTML = '';

    const wrapper = document.createElement('div');
    wrapper.style.display = 'grid';
    wrapper.style.gap = '8px';
    wrapper.style.maxWidth = '300px';

    const sw1 = document.createElement('lp-switch-field') as LPSwitchFieldElement;
    sw1.setAttribute('label', 'Email notifications');
    sw1.checked = true;
    sw1.addEventListener('switch-change', (e) => console.log('Email:', (e as CustomEvent).detail.checked));
    wrapper.appendChild(sw1);

    const sw2 = document.createElement('lp-switch-field') as LPSwitchFieldElement;
    sw2.setAttribute('label', 'Push notifications');
    sw2.addEventListener('switch-change', (e) => console.log('Push:', (e as CustomEvent).detail.checked));
    wrapper.appendChild(sw2);

    const sw3 = document.createElement('lp-switch-field') as LPSwitchFieldElement;
    sw3.setAttribute('label', 'SMS');
    sw3.setAttribute('explainer', 'Standard rates may apply');
    sw3.setAttribute('disabled', 'true');
    wrapper.appendChild(sw3);

    containerRef.current.appendChild(wrapper);
  }, []);

  return (
    <div style={{ padding: '20px' }}>
      <h3 style={{ fontFamily: 'sans-serif', marginBottom: '12px' }}>{'<lp-switch-field>'} Web Component</h3>
      <p style={{ fontFamily: 'sans-serif', fontSize: '13px', color: '#525b75', marginBottom: '16px' }}>
        Toggle switches as Custom Elements. Emits switch-change event.
      </p>
      <div ref={containerRef} />
    </div>
  );
}

const meta: Meta = {
  title: 'Atoms/SwitchField/Web Component',
  parameters: { layout: 'fullscreen' },
  tags: ['autodocs'],
};
export default meta;
type Story = StoryObj;
export const Default: Story = { render: () => <WebComponentDemo /> };
