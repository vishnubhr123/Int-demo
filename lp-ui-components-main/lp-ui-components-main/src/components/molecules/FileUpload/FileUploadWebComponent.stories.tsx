import { useEffect, useRef } from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import { registerFileUploadElement } from './FileUploadWebComponent';

registerFileUploadElement();

function WebComponentDemo() {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!containerRef.current) return;
    containerRef.current.innerHTML = '';

    const wrapper = document.createElement('div');
    wrapper.style.display = 'flex';
    wrapper.style.flexDirection = 'column';
    wrapper.style.gap = '24px';
    wrapper.style.maxWidth = '500px';

    // Basic single file upload
    const upload1 = document.createElement('lp-file-upload');
    upload1.setAttribute('accept', '.pdf,.csv');
    upload1.setAttribute('helper-text', 'PDF or CSV, max 10MB');
    upload1.addEventListener('file-upload', ((e: CustomEvent) => {
      console.log('Files uploaded:', e.detail);
    }) as EventListener);
    wrapper.appendChild(upload1);

    // Multiple files
    const upload2 = document.createElement('lp-file-upload');
    upload2.setAttribute('multiple', 'true');
    upload2.setAttribute('max-files', '5');
    upload2.setAttribute('label', 'Upload Documents');
    upload2.setAttribute('helper-text', 'Up to 5 files');
    wrapper.appendChild(upload2);

    // Disabled
    const upload3 = document.createElement('lp-file-upload');
    upload3.setAttribute('disabled', 'true');
    upload3.setAttribute('disabled-reason', 'Upload not available until form is saved');
    wrapper.appendChild(upload3);

    containerRef.current.appendChild(wrapper);
  }, []);

  return (
    <div style={{ padding: '20px' }}>
      <h3 style={{ fontFamily: 'sans-serif', marginBottom: '12px' }}>{'<lp-file-upload>'} Web Component</h3>
      <p style={{ fontFamily: 'sans-serif', fontSize: '13px', color: '#525b75', marginBottom: '16px' }}>
        File upload with drag-and-drop rendered as a Custom Element.
      </p>
      <div ref={containerRef} />
    </div>
  );
}

const meta: Meta = {
  title: 'Molecules/FileUpload/Web Component',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: `
## Web Component Usage

The FileUpload is available as \`<lp-file-upload>\`.

### Plain HTML
\`\`\`html
<script src="path/to/lp-ui-common.js"></script>
<lp-file-upload accept=".pdf,.csv" helper-text="PDF or CSV up to 10MB"></lp-file-upload>
<lp-file-upload multiple max-files="5" label="Upload Documents"></lp-file-upload>
<lp-file-upload disabled disabled-reason="Not available yet"></lp-file-upload>
\`\`\`

### Attributes
| Attribute | Values |
|-----------|--------|
| \`accept\` | MIME types or extensions (e.g. \`.pdf,.csv\`) |
| \`multiple\` | \`true\` to allow multiple files |
| \`max-file-size\` | Max bytes per file |
| \`max-files\` | Max number of files |
| \`disabled\` | \`true\` to disable |
| \`disabled-reason\` | Explanation shown when disabled |
| \`label\` | Button label text |
| \`helper-text\` | Help text below dropzone |

### Events
| Event | Detail |
|-------|--------|
| \`file-upload\` | Array of File objects |
| \`file-remove\` | Removed file info |
| \`validation-error\` | Array of { file, error } |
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
