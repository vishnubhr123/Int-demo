import type { Meta, StoryObj } from '@storybook/react';
import { AlertInlineMessage } from './AlertInlineMessage';

const meta: Meta<typeof AlertInlineMessage> = {
  title: 'Molecules/AlertInlineMessage/React',
  component: AlertInlineMessage,
  parameters: { layout: 'padded' },
  tags: ['autodocs'],
  argTypes: {
    variant: { control: 'select', options: ['info', 'success', 'warning', 'danger', 'neutral'] },
  },
};

export default meta;
type Story = StoryObj<typeof AlertInlineMessage>;

export const Info: Story = {
  args: {
    variant: 'info',
    title: 'New data is available.',
    body: 'Refresh the table to see the latest rows.',
    actionLabel: 'Refresh',
  },
};

export const Success: Story = {
  args: {
    variant: 'success',
    title: 'Changes saved.',
    body: 'Your updates are available to the team.',
  },
};

export const Warning: Story = {
  args: {
    variant: 'warning',
    title: 'Review required.',
    body: 'Resolve the highlighted fields before continuing.',
    dismissible: true,
  },
};

export const Danger: Story = {
  args: {
    variant: 'danger',
    title: 'Upload failed.',
    body: 'The file could not be processed. Please try again.',
    actionLabel: 'Retry',
  },
};

export const Neutral: Story = {
  args: {
    variant: 'neutral',
    title: 'System maintenance scheduled.',
    body: 'The platform will be unavailable Saturday 2am–4am UTC.',
    dismissible: true,
  },
};

export const TitleOnly: Story = {
  args: {
    variant: 'success',
    title: 'Invoice approved and sent to vendor.',
  },
};

export const WithActionAndDismiss: Story = {
  args: {
    variant: 'info',
    title: 'A newer version is available.',
    body: 'Update now to get the latest features and fixes.',
    actionLabel: 'Update',
    dismissible: true,
  },
};
