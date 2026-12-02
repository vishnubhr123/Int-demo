# Application Design — Components (SplitActionButton)

> Depth: minimal–standard (single atom composed from two governed components).
> Feature-scoped filename to match repo convention (the generic `components.md` belongs
> to the DataGrid Design System Alignment feature and is not touched here).

## Component Inventory

| Component | Tier | New? | Responsibility |
|-----------|------|------|----------------|
| `SplitActionButton` (React) | atom | **New** | Compose primary `Button` + chevron `DropdownMenu` into one fused control; map `SplitActionEntry[]` → DropdownMenu entries; own the fused CSS. |
| `LPSplitActionButtonElement` (`<lp-split-action-button>`) | atom | **New** | Shadow-DOM Custom Element wrapper; bridge attributes/properties → React props; emit `primary-click` / `menu-select` events. |
| `Button` | atom | Reused | Primary segment chrome; variant + size source of truth. |
| `DropdownMenu` | molecule | Reused | Chevron trigger (`triggerType: 'custom'`), menu surface, keyboard nav, outside-click dismissal, focus management. Used **non-portal** inside the WC. |

## Composition

```
SplitActionButton (React)
├── <style> fused-control CSS (var(--lp-*) tokens)
└── div.lp-split-action [role=group]
    ├── Button.lp-split-action__primary   (variant, size, icon, disabled, loading, onClick)
    └── span.lp-split-action__menu
        └── DropdownMenu (items, onSelect, triggerType=custom, align, disabled)
            └── chevron glyph (re-skinned trigger button per variant)

LPSplitActionButtonElement  (<lp-split-action-button>, shadow root)
└── React root → SplitActionButton
    - attributes → props  (variant, primary-label, primary-icon, menu-*, size, disabled, loading)
    - menuItems property OR menu-items JSON attribute → menuItems
    - onPrimaryClick → dispatch 'primary-click'
    - onMenuSelect  → dispatch 'menu-select' {itemId}
```

## Public Contract (React props)

| Prop | Type | Notes |
|------|------|-------|
| `primaryLabel` | `React.ReactNode` | Left-segment label |
| `menuItems` | `SplitActionEntry[]` | Items + separators |
| `onPrimaryClick` | `() => void` | Primary action |
| `onMenuSelect` | `(itemId: string) => void` | Fires immediately on selection |
| `primaryIcon` | `string` | FA class string (optional) |
| `variant` | `ButtonVariant` | Shared with `Button`; default `primary` |
| `size` | `ComponentSize` | `sm \| md \| lg`; default `md` |
| `disabled` / `loading` | `boolean` | Apply to both segments |
| `menuAlign` | `'bottom-start' \| 'bottom-end' \| 'top-start' \| 'top-end'` | default `bottom-end` |
| `menuAriaLabel` | `string` | default `More actions` |
| `className` / `id` | `string` | Passthrough |

## Seam Note (per `.kiro/steering/seam-contract.md`)
The only internal seam is the `SplitActionEntry[] → DropdownMenuEntry[]` mapping
(`toMenuEntries`). Field names agree on both sides (`id`, `label`, `icon`, `destructive`,
`disabled`; separators via `{ type: 'separator' }`). The WC event `detail` shape
`{ itemId: string }` is the documented consumer contract for `menu-select`.

## Design Decisions
- **Reuse over reimplementation**: menu behaviour/a11y come from `DropdownMenu`; variant/
  size come from `Button`. No duplicate logic.
- **Non-portal in WC**: avoids a body-level portal escaping the shadow root (styling rule).
- **Fail loud**: malformed `menu-items` JSON throws rather than rendering an empty menu.
