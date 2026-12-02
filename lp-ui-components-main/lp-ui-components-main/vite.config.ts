import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import dts from 'vite-plugin-dts';
import { resolve } from 'node:path';

/**
 * lp-ui-components — Dual build configuration.
 *
 * Produces two output types:
 * 1. ES/CJS modules (React externalized) — for bundled app consumers
 * 2. IIFE global bundle (React inlined) — for plain HTML <script> consumers
 *
 * NOTE: To revert to single-bundle mode, remove the `build.rollupOptions.output`
 * array and the `vite.config.iife.ts` file, then restore `formats: ['es', 'cjs']`
 * with a single `fileName` function.
 *
 * Code splitting:
 * - Per-component entry points allow cherry-picking (e.g. 'lp-ui-components/Button')
 * - Full barrel entry still works (e.g. 'lp-ui-components')
 * - AG Grid (~500KB) only ships when DataGrid is imported
 */
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');

  return {
  define: {
    '__AG_GRID_LICENSE_KEY__': JSON.stringify(
      env.VITE_AG_GRID_LICENSE_KEY ?? ''
    ),
  },
  plugins: [
    react(),
    dts({
      tsconfigPath: './tsconfig.build.json',
    }),
  ],
  resolve: {
    alias: {
      'lp-ui-components': resolve(__dirname, 'src'),
    },
  },
  build: {
    lib: {
      entry: {
        index: resolve(__dirname, 'src/index.ts'),
        // Atoms
        Button: resolve(__dirname, 'src/components/atoms/Button/index.ts'),
        CheckboxField: resolve(__dirname, 'src/components/atoms/CheckboxField/index.ts'),
        Icon: resolve(__dirname, 'src/components/atoms/Icon/index.ts'),
        InputField: resolve(__dirname, 'src/components/atoms/InputField/index.ts'),
        RadioField: resolve(__dirname, 'src/components/atoms/RadioField/index.ts'),
        SingleSelect: resolve(__dirname, 'src/components/atoms/SingleSelect/index.ts'),
        SplitActionButton: resolve(__dirname, 'src/components/atoms/SplitActionButton/index.ts'),
        SwitchField: resolve(__dirname, 'src/components/atoms/SwitchField/index.ts'),
        Tag: resolve(__dirname, 'src/components/atoms/Tag/index.ts'),
        TextareaField: resolve(__dirname, 'src/components/atoms/TextareaField/index.ts'),
        // Molecules
        AlertInlineMessage: resolve(__dirname, 'src/components/molecules/AlertInlineMessage/index.ts'),
        Breadcrumb: resolve(__dirname, 'src/components/molecules/Breadcrumb/index.ts'),
        Chart: resolve(__dirname, 'src/components/molecules/Chart/index.ts'),
        CheckboxGroup: resolve(__dirname, 'src/components/molecules/CheckboxGroup/index.ts'),
        CheckboxTree: resolve(__dirname, 'src/components/molecules/CheckboxTree/index.ts'),
        DataGrid: resolve(__dirname, 'src/components/molecules/DataGrid/index.ts'),
        DateRangePicker: resolve(__dirname, 'src/components/molecules/DateRangePicker/index.ts'),
        PopoverDropdownMenu: resolve(__dirname, 'src/components/molecules/PopoverDropdownMenu/index.ts'),
        Drawer: resolve(__dirname, 'src/components/molecules/Drawer/index.ts'),
        FilePreview: resolve(__dirname, 'src/components/molecules/FilePreview/index.ts'),
        FileUpload: resolve(__dirname, 'src/components/molecules/FileUpload/index.ts'),
        LargeDataSelect: resolve(__dirname, 'src/components/molecules/LargeDataSelect/index.ts'),
        MixedReadWriteDataRow: resolve(__dirname, 'src/components/molecules/MixedReadWriteDataRow/index.ts'),
        Modal: resolve(__dirname, 'src/components/molecules/Modal/index.ts'),
        MultiSelect: resolve(__dirname, 'src/components/molecules/MultiSelect/index.ts'),
        PageHeader: resolve(__dirname, 'src/components/molecules/PageHeader/index.ts'),
        RadioGroup: resolve(__dirname, 'src/components/molecules/RadioGroup/index.ts'),
        Tabs: resolve(__dirname, 'src/components/molecules/Tabs/index.ts'),
        Toast: resolve(__dirname, 'src/components/molecules/Toast/index.ts'),
        Tooltip: resolve(__dirname, 'src/components/molecules/Tooltip/index.ts'),
        GridCellEditors: resolve(__dirname, 'src/components/molecules/GridCellEditors/index.ts'),
        // Organisms
        LineItemEditor: resolve(__dirname, 'src/components/organisms/LineItemEditor/index.ts'),
        PdfViewerWithBoundingBoxes: resolve(__dirname, 'src/components/organisms/PdfViewerWithBoundingBoxes/index.ts'),
        // Side-effect entries — auto-register Web Components on import
        'breadcrumb.register': resolve(__dirname, 'src/components/molecules/Breadcrumb/register.ts'),
        'button.register': resolve(__dirname, 'src/components/atoms/Button/register.ts'),
        'chart.register': resolve(__dirname, 'src/components/molecules/Chart/register.ts'),
        'checkbox-field.register': resolve(__dirname, 'src/components/atoms/CheckboxField/register.ts'),
        'checkbox-tree.register': resolve(__dirname, 'src/components/molecules/CheckboxTree/register.ts'),
        'data-grid.register': resolve(__dirname, 'src/components/molecules/DataGrid/register.ts'),
        'popover-dropdown-menu.register': resolve(__dirname, 'src/components/molecules/PopoverDropdownMenu/register.ts'),
        'drawer.register': resolve(__dirname, 'src/components/molecules/Drawer/register.ts'),
        'file-upload.register': resolve(__dirname, 'src/components/molecules/FileUpload/register.ts'),
        'icon.register': resolve(__dirname, 'src/components/atoms/Icon/register.ts'),
        'large-data-select.register': resolve(__dirname, 'src/components/molecules/LargeDataSelect/register.ts'),
        'line-item-editor.register': resolve(__dirname, 'src/components/organisms/LineItemEditor/register.ts'),
        'input-field.register': resolve(__dirname, 'src/components/atoms/InputField/register.ts'),
        'modal.register': resolve(__dirname, 'src/components/molecules/Modal/register.ts'),
        'radio-field.register': resolve(__dirname, 'src/components/atoms/RadioField/register.ts'),
        'single-select.register': resolve(__dirname, 'src/components/atoms/SingleSelect/register.ts'),
        'split-action-button.register': resolve(__dirname, 'src/components/atoms/SplitActionButton/register.ts'),
        'switch-field.register': resolve(__dirname, 'src/components/atoms/SwitchField/register.ts'),
        'tabs.register': resolve(__dirname, 'src/components/molecules/Tabs/register.ts'),
        'tag.register': resolve(__dirname, 'src/components/atoms/Tag/register.ts'),
        'textarea-field.register': resolve(__dirname, 'src/components/atoms/TextareaField/register.ts'),
        'tooltip.register': resolve(__dirname, 'src/components/molecules/Tooltip/register.ts'),
      },
      formats: ['es', 'cjs'],
    },
    rollupOptions: {
      external: ['react', 'react-dom', 'react-dom/client', 'react/jsx-runtime'],
      output: {
        globals: {
          react: 'React',
          'react-dom': 'ReactDOM',
          'react-dom/client': 'ReactDOM',
        },
      },
    },
    outDir: 'dist',
    emptyOutDir: false,
  },
  };
});
