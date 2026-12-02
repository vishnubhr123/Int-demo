/**
 * Global entry point for plain-HTML consumers.
 *
 * This file auto-registers all Web Components so they work
 * immediately after loading the IIFE bundle:
 *
 *   <script src="dist/lp-ui-common.global.js"></script>
 *   <lp-button variant="primary">Save</lp-button>
 *
 * NOTE: React is bundled inside this build. Do NOT use this entry
 * in a React app — use the ES module imports instead to avoid
 * duplicate React instances.
 */

// Register all Web Components
export { registerBreadcrumbElement } from './components/molecules/Breadcrumb';
export { registerButtonElement } from './components/atoms/Button';
export { registerChartElement } from './components/molecules/Chart';
export { registerCheckboxFieldElement } from './components/atoms/CheckboxField';
export { registerCheckboxTreeElement } from './components/molecules/CheckboxTree';
export { registerDataGridElement } from './components/molecules/DataGrid';
export { registerPopoverDropdownMenuElement } from './components/molecules/PopoverDropdownMenu';
export { registerDrawerElement } from './components/molecules/Drawer';
export { registerFileUploadElement } from './components/molecules/FileUpload';
export { registerIconElement } from './components/atoms/Icon';
export { registerLargeDataSelectElement } from './components/molecules/LargeDataSelect';
export { registerLineItemEditorElement } from './components/organisms/LineItemEditor';
export { registerInputFieldElement } from './components/atoms/InputField';
export { registerModalElement } from './components/molecules/Modal';
export { registerRadioFieldElement } from './components/atoms/RadioField';
export { registerSingleSelectElement } from './components/atoms/SingleSelect';
export { registerSwitchFieldElement } from './components/atoms/SwitchField';
export { registerTabsElement } from './components/molecules/Tabs';
export { registerTagElement } from './components/atoms/Tag';
export { registerTextareaFieldElement } from './components/atoms/TextareaField';
export { registerTooltipElement } from './components/molecules/Tooltip';

// Auto-register on load
import { registerBreadcrumbElement } from './components/molecules/Breadcrumb';
import { registerButtonElement } from './components/atoms/Button';
import { registerChartElement } from './components/molecules/Chart';
import { registerCheckboxFieldElement } from './components/atoms/CheckboxField';
import { registerCheckboxTreeElement } from './components/molecules/CheckboxTree';
import { registerDataGridElement } from './components/molecules/DataGrid';
import { registerPopoverDropdownMenuElement } from './components/molecules/PopoverDropdownMenu';
import { registerDrawerElement } from './components/molecules/Drawer';
import { registerFileUploadElement } from './components/molecules/FileUpload';
import { registerIconElement } from './components/atoms/Icon';
import { registerInputFieldElement } from './components/atoms/InputField';
import { registerLargeDataSelectElement } from './components/molecules/LargeDataSelect';
import { registerLineItemEditorElement } from './components/organisms/LineItemEditor';
import { registerModalElement } from './components/molecules/Modal';
import { registerRadioFieldElement } from './components/atoms/RadioField';
import { registerSingleSelectElement } from './components/atoms/SingleSelect';
import { registerSplitActionButtonElement } from './components/atoms/SplitActionButton';
import { registerSwitchFieldElement } from './components/atoms/SwitchField';
import { registerTabsElement } from './components/molecules/Tabs';
import { registerTagElement } from './components/atoms/Tag';
import { registerTextareaFieldElement } from './components/atoms/TextareaField';
import { registerTooltipElement } from './components/molecules/Tooltip';

registerBreadcrumbElement();
registerButtonElement();
registerChartElement();
registerCheckboxFieldElement();
registerCheckboxTreeElement();
registerDataGridElement();
registerPopoverDropdownMenuElement();
registerDrawerElement();
registerFileUploadElement();
registerIconElement();
registerInputFieldElement();
registerLargeDataSelectElement();
registerLineItemEditorElement();
registerModalElement();
registerRadioFieldElement();
registerSingleSelectElement();
registerSplitActionButtonElement();
registerSwitchFieldElement();
registerTabsElement();
registerTagElement();
registerTextareaFieldElement();
registerTooltipElement();
