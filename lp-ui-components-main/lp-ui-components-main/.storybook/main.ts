import type { StorybookConfig } from '@storybook/react-vite';

const config: StorybookConfig = {
  stories: ['../src/**/*.mdx', '../src/**/*.stories.@(js|jsx|mjs|ts|tsx)'],
  addons: [
    '@storybook/addon-docs',
  ],
  framework: {
    name: '@storybook/react-vite',
    options: {},
  },
  staticDirs: [
    {
      from: '../node_modules/@fortawesome/fontawesome-pro/webfonts',
      to: 'fonts',
    },
    // Nunito Sans webfonts (the --lp-font-family stack). Served at the root so
    // the @font-face rules in preview-head.html resolve, matching how the
    // design-system Storybook loads them. Without this, text falls back to
    // Open Sans/Arial and renders lighter/narrower than the design-system.
    {
      from: './assets',
      to: '/',
    },
    // Local sample files for dev-only stories that need a real document to render
    // (DocumentReviewViewer / FilePreview). Served at /sample-files/<name>.
    // Not published — Storybook static dir only.
    {
      from: './sample-files',
      to: '/sample-files',
    },
  ],
  docs: {},
};

export default config;
