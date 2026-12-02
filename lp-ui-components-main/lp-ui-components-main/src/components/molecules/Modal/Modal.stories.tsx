import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import { Modal } from './Modal';
import { Button } from '../../atoms/Button';

const meta: Meta<typeof Modal> = {
  title: 'Molecules/Modal/React',
  component: Modal,
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component: `
## Modal / Dialog

A focused overlay surface for bounded decisions or functional tasks.

### Variants
| Variant | Action placement | Use case |
|---------|-----------------|----------|
| \`decision\` | Footer (Cancel left, Primary right) | Confirmations, reviews |
| \`functional\` | Header (Primary left of close) | Focused feature surfaces |
| \`destructive\` | Footer + alertdialog role | Irreversible actions |

### React
\`\`\`tsx
import { Modal } from 'lp-ui-components';

<Modal
  open={isOpen}
  onClose={close}
  title="Confirm Changes"
  primaryAction="Apply"
  onPrimaryAction={handleApply}
>
  <p>Are you sure you want to apply these changes?</p>
</Modal>
\`\`\`

### Keyboard
- **Escape** – Close (when dismissible)
- **Tab / Shift+Tab** – Cycle within dialog
- Focus is trapped while open and restored on close
        `,
      },
    },
  },
  tags: ['autodocs'],
  argTypes: {
    variant: { control: 'select', options: ['decision', 'functional', 'destructive'] },
    dismissible: { control: 'boolean' },
    loading: { control: 'boolean' },
    primaryDisabled: { control: 'boolean' },
  },
};

export default meta;
type Story = StoryObj<typeof Modal>;

/**
 * Decision overlay – footer actions
 */
export const Decision: Story = {
  render: () => {
    const Demo = () => {
      const [open, setOpen] = useState(false);
      return (
        <>
          <Button onClick={() => setOpen(true)}>Open Decision Modal</Button>
          <Modal
            open={open}
            onClose={() => setOpen(false)}
            title="Confirm Changes"
            primaryAction="Save Changes"
            onPrimaryAction={() => {
              alert('Saved!');
              setOpen(false);
            }}
          >
            <p style={{ margin: 0 }}>
              Are you sure you want to save these changes? This will update the record immediately.
            </p>
          </Modal>
        </>
      );
    };
    return <Demo />;
  },
};

/**
 * Functional overlay – header action
 */
export const Functional: Story = {
  render: () => {
    const Demo = () => {
      const [open, setOpen] = useState(false);
      return (
        <>
          <Button variant="secondary" onClick={() => setOpen(true)}>
            Edit Settings
          </Button>
          <Modal
            open={open}
            onClose={() => setOpen(false)}
            title="Edit Settings"
            variant="functional"
            primaryAction="Save"
            onPrimaryAction={() => {
              alert('Settings saved!');
              setOpen(false);
            }}
          >
            <div style={{ display: 'grid', gap: '16px' }}>
              <p style={{ margin: 0, color: '#525b75', fontSize: '14px' }}>Configure your workspace settings below.</p>
              <div
                style={{
                  height: '120px',
                  border: '1px dashed #e3e6ed',
                  borderRadius: '6px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#8a94ad',
                }}
              >
                Form content goes here
              </div>
            </div>
          </Modal>
        </>
      );
    };
    return <Demo />;
  },
};

/**
 * Destructive confirmation – alertdialog
 */
export const Destructive: Story = {
  render: () => {
    const Demo = () => {
      const [open, setOpen] = useState(false);
      return (
        <>
          <Button variant="danger" onClick={() => setOpen(true)}>
            Delete Record
          </Button>
          <Modal
            open={open}
            onClose={() => setOpen(false)}
            title="Delete Record"
            variant="destructive"
            primaryAction="Delete Item"
            onPrimaryAction={() => {
              alert('Deleted!');
              setOpen(false);
            }}
            secondaryAction="Cancel"
          >
            <p style={{ margin: 0 }}>
              This action cannot be undone. The record and all associated data will be permanently removed.
            </p>
          </Modal>
        </>
      );
    };
    return <Demo />;
  },
};

/**
 * Loading state – async action
 */
export const Loading: Story = {
  render: () => {
    const Demo = () => {
      const [open, setOpen] = useState(false);
      const [loading, setLoading] = useState(false);
      const handleSave = () => {
        setLoading(true);
        setTimeout(() => {
          setLoading(false);
          setOpen(false);
        }, 2000);
      };
      return (
        <>
          <Button onClick={() => setOpen(true)}>Open With Async Action</Button>
          <Modal
            open={open}
            onClose={() => setOpen(false)}
            title="Processing"
            primaryAction={loading ? 'Saving...' : 'Save Changes'}
            onPrimaryAction={handleSave}
            loading={loading}
            dismissible={!loading}
          >
            <p style={{ margin: 0 }}>Click save to trigger a 2-second async operation.</p>
          </Modal>
        </>
      );
    };
    return <Demo />;
  },
};

/**
 * Non-dismissible / blocking modal
 */
export const Blocking: Story = {
  render: () => {
    const Demo = () => {
      const [open, setOpen] = useState(false);
      return (
        <>
          <Button onClick={() => setOpen(true)}>Open Blocking Modal</Button>
          <Modal
            open={open}
            onClose={() => setOpen(false)}
            title="Terms & Conditions"
            primaryAction="I Accept"
            onPrimaryAction={() => setOpen(false)}
            dismissible={false}
          >
            <p style={{ margin: 0 }}>
              You must accept the terms before continuing. There is no close button or Escape key.
            </p>
          </Modal>
        </>
      );
    };
    return <Demo />;
  },
};

/**
 * Custom footer — for complex footers like Cancel + Upload with dynamic labels.
 * The `footer` prop replaces the default footer buttons with arbitrary JSX.
 */
export const CustomFooter: Story = {
  render: () => {
    const Demo = () => {
      const [open, setOpen] = useState(false);
      const [files, setFiles] = useState<string[]>([]);
      const addFile = () => setFiles((f) => [...f, `document-${f.length + 1}.pdf`]);
      const hasFiles = files.length > 0;
      return (
        <>
          <Button onClick={() => setOpen(true)}>Open Upload Modal</Button>
          <Modal
            open={open}
            onClose={() => setOpen(false)}
            title="Upload Documents"
            footer={
              <>
                <Button variant="secondary" onClick={() => setOpen(false)}>
                  Cancel
                </Button>
                <Button disabled={!hasFiles} onClick={() => { alert(`Uploading ${files.length} files`); setOpen(false); }}>
                  Upload ({files.length})
                </Button>
              </>
            }
          >
            <div style={{ display: 'grid', gap: '12px' }}>
              <p style={{ margin: 0, color: '#525b75', fontSize: '14px' }}>
                Add files to upload. The Upload button enables when at least one file is added.
              </p>
              <Button variant="secondary" onClick={addFile}>+ Add File</Button>
              {files.length > 0 && (
                <ul style={{ margin: 0, padding: '0 0 0 20px', fontSize: '13px', color: '#31374a' }}>
                  {files.map((f) => <li key={f}>{f}</li>)}
                </ul>
              )}
            </div>
          </Modal>
        </>
      );
    };
    return <Demo />;
  },
};

/**
 * Primary disabled — confirm button disabled until conditions are met.
 */
export const PrimaryDisabled: Story = {
  render: () => {
    const Demo = () => {
      const [open, setOpen] = useState(false);
      const [agreed, setAgreed] = useState(false);
      return (
        <>
          <Button onClick={() => { setOpen(true); setAgreed(false); }}>Open With Disabled Primary</Button>
          <Modal
            open={open}
            onClose={() => setOpen(false)}
            title="Confirm Upload"
            primaryAction="Upload"
            primaryDisabled={!agreed}
            onPrimaryAction={() => { alert('Uploaded!'); setOpen(false); }}
          >
            <div style={{ display: 'grid', gap: '12px' }}>
              <p style={{ margin: 0, fontSize: '14px' }}>
                You must agree to the terms before uploading.
              </p>
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '14px', cursor: 'pointer' }}>
                <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
                I agree to the upload terms
              </label>
            </div>
          </Modal>
        </>
      );
    };
    return <Demo />;
  },
};
