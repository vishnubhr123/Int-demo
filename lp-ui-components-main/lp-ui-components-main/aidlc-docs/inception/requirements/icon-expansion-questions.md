# Icon Expansion — Requirements Questions

Please answer the following questions to help clarify scope and approach.

## Question 1
Which Font Awesome icon styles (font families) should the Icon component support?

A) Sharp Solid only (current) — just expand to ALL Sharp Solid icons (~2,000 icons)
B) All Sharp variants (Sharp Solid, Sharp Regular, Sharp Light, Sharp Thin) — the full Sharp family
C) All Font Awesome families (Classic Solid/Regular/Light/Thin + Sharp Solid/Regular/Light/Thin + Duotone + Brands) — the full 26,000+ catalogue
D) Other (please describe after [Answer]: tag below)

[Answer]: B, icon library might have type which we can use, other use use plain string as type of icon name 

## Question 2
How should the full icon set be exposed to TypeScript consumers?

A) Keep a typed union (generate a complete list of all valid icon names at build time so consumers get autocomplete) — large type definition but best DX
B) Accept any string for `name` — no compile-time checking, but zero maintenance and supports future icons without library updates
C) Hybrid: typed union of common icons (current ~60) + any string accepted (union with `string` fallback via `(string & {})` trick) — autocomplete for popular icons, but no compile error on typos
D) Other (please describe after [Answer]: tag below)

[Answer]: Preferred A otherwise B

## Question 3
How should the icon name → unicode code point resolution work at runtime?

A) Ship a full static map in the bundle (every icon name → unicode) — ~100-200KB uncompressed JSON for the full catalogue
B) Use Font Awesome's CSS class approach (`fa-sharp fa-solid fa-<name>`) where FA's own CSS handles the glyph mapping — requires FA CSS loaded by consumer
C) Keep the current unicode approach but auto-generate the map from Font Awesome's metadata package (`@fortawesome/fontawesome-free` or `@fortawesome/fontawesome-pro` metadata) at build time
D) Other (please describe after [Answer]: tag below)

[Answer]: B, we should import this css in icon component and should also add check if we have already loaded css then we should not load duplicate css file

## Question 4
Should the component support the `style` prop to choose weight/variant (solid, regular, light, thin)?

A) Yes — add a `variant` prop (e.g., `variant="regular"`) that changes the font-weight or font-family
B) No — keep it Sharp Solid only (font-weight 900) as per current design-system mandate
C) Other (please describe after [Answer]: tag below)

[Answer]: A

## Question 5
What about backwards compatibility for the existing `ICON_MAP` aliases (e.g., `"close"` → `"xmark"`, `"refresh"` → `"arrows-rotate"`)?

A) Keep all existing aliases working — the curated map remains for backwards compat and common aliases, plus all FA names are valid
B) Deprecate aliases — only accept canonical Font Awesome icon names going forward
C) Other (please describe after [Answer]: tag below)

[Answer]: C
