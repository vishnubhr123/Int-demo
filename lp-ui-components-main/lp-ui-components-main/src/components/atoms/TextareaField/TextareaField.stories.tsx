import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import { TextareaField } from './TextareaField';

const meta: Meta<typeof TextareaField> = {
  title: 'Atoms/TextareaField/React',
  component: TextareaField,
  parameters: { layout: 'centered' },
  tags: ['autodocs'],
  argTypes: {
    state: { control: 'select', options: ['default', 'error', 'disabled'] },
    resize: { control: 'select', options: ['none', 'vertical', 'horizontal', 'both'] },
  },
};

export default meta;
type Story = StoryObj<typeof TextareaField>;

export const Default: Story = {
  args: {
    label: 'Notes',
    placeholder: 'Enter your notes...',
  },
};

export const WithValue: Story = {
  args: {
    label: 'Description',
    value:
      'This is an existing description that spans multiple lines.\n\nIt demonstrates the textarea with pre-filled content.',
  },
};

export const WithHelperText: Story = {
  args: {
    label: 'Comments',
    placeholder: 'Add a comment...',
    helperText: 'Markdown is supported.',
  },
};

export const WithCharacterCount: Story = {
  render: () => {
    const CharCountStory = () => {
      const [value, setValue] = useState('');
      return (
        <div style={{ width: '400px' }}>
          <TextareaField
            label="Bio"
            placeholder="Tell us about yourself..."
            value={value}
            onChange={setValue}
            maxLength={200}
            helperText="Keep it brief."
          />
        </div>
      );
    };
    return <CharCountStory />;
  },
};

export const Error: Story = {
  args: {
    label: 'Reason',
    placeholder: 'Explain the rejection...',
    errorText: 'A reason is required when rejecting.',
  },
};

export const Disabled: Story = {
  args: {
    label: 'System Notes',
    value: 'Auto-generated content that cannot be edited.',
    disabled: true,
  },
};

export const ReadOnly: Story = {
  args: {
    label: 'Terms & Conditions',
    value:
      'By using this service you agree to the following terms and conditions. These terms are non-negotiable and apply to all users of the platform.',
    readOnly: true,
    rows: 3,
  },
};

export const Required: Story = {
  args: {
    label: 'Feedback',
    placeholder: 'Your feedback is important...',
    required: true,
  },
};

export const NoResize: Story = {
  args: {
    label: 'Fixed Size',
    placeholder: 'This textarea cannot be resized.',
    resize: 'none',
    rows: 3,
  },
};
