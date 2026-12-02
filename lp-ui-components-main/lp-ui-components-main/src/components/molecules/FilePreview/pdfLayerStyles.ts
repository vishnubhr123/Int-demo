/**
 * react-pdf text-layer + annotation-layer CSS, imported as STRINGS (Vite `?inline`)
 * so components can render them in their own `<style>` block.
 *
 * Why not `import 'react-pdf/dist/Page/TextLayer.css'`? A side-effect CSS import is
 * extracted into the library's CSS bundle, which is NOT exported from package.json
 * and is not injected at runtime — so consuming apps never load it. Without it the
 * text layer's `color: transparent; position: absolute` rules are missing and the
 * PDF's text renders as visible, unpositioned plain text below the canvas. It only
 * looked fine in Storybook because Vite's dev server injects CSS.
 *
 * Rendering the CSS inside the component keeps the library self-contained (no
 * consumer stylesheet import) and works the same in light DOM and Shadow DOM.
 *
 * @since 0.3.5
 */
import textLayerCss from 'react-pdf/dist/Page/TextLayer.css?inline';
import annotationLayerCss from 'react-pdf/dist/Page/AnnotationLayer.css?inline';

/** Combined pdf.js text + annotation layer styles, ready for a `<style>` block. */
export const PDF_LAYER_STYLES: string = `${textLayerCss}\n${annotationLayerCss}`;
