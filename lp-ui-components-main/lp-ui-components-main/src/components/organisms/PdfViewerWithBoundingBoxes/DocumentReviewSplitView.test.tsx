import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import React from 'react';
import { DocumentReviewSplitView } from './DocumentReviewSplitView';

afterEach(cleanup);

const renderSplit = (props: Partial<React.ComponentProps<typeof DocumentReviewSplitView>> = {}) =>
  render(
    <DocumentReviewSplitView label="Review" viewer={<div>doc</div>} defaultPaneWidth={40} {...props}>
      <div>work</div>
    </DocumentReviewSplitView>,
  );

describe('DocumentReviewSplitView divider reset', () => {
  it('double-click restores the default width after a resize', () => {
    const onPaneResize = vi.fn();
    renderSplit({ onPaneResize });
    const divider = screen.getByRole('slider', { name: 'Resize document pane' });

    fireEvent.keyDown(divider, { key: 'End' });
    expect(divider.getAttribute('aria-valuenow')).toBe('75');

    fireEvent.doubleClick(divider);
    expect(divider.getAttribute('aria-valuenow')).toBe('40');
    expect(onPaneResize).toHaveBeenLastCalledWith(40);
  });

  it('Enter restores the default width for keyboard users', () => {
    renderSplit();
    const divider = screen.getByRole('slider', { name: 'Resize document pane' });
    fireEvent.keyDown(divider, { key: 'Home' });
    expect(divider.getAttribute('aria-valuenow')).toBe('25');
    fireEvent.keyDown(divider, { key: 'Enter' });
    expect(divider.getAttribute('aria-valuenow')).toBe('40');
  });

  it('tells the user how to reset', () => {
    renderSplit();
    expect(screen.getByRole('slider').getAttribute('title')).toContain('double-click to reset');
  });
});
