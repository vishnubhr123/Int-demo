# Performance Test Instructions — DataGrid Integrated Charts

No load/throughput targets apply (client-side component library). The performance requirements are NFR-01 and NFR-02:
plain grids must not download the charts library, and the charts chunk is fetched at most once per page.

## Bundle size (measured 2026-10-08, ES build)

| Chunk | Before feature | `0.3.0` | Budget |
|---|---|---|---|
| DataGrid chunk (all DataGrid consumers) | 495.96 kB gzip | 594.83 kB gzip (≈ +100 kB) | Accepted — AG Grid grid-side modules, unsplittable |
| Lazy charts chunk (chart grids only) | — | 693.36 kB gzip | Loaded on demand |

Re-measure with `npm run build` and compare the `DataGridWebComponent-*.js` and `main.esm-*.js` gzip figures.

## Runtime checks (browser)
1. Open **Charts → Plain Grid**, Network tab, hard reload: **no** `main.esm-*.js` request.
2. Open **Charts → All Chart Types**: one `main.esm-*.js` request; the loading state shows briefly, then the grid.
3. Open another chart story without reloading: no second request (shared loader, BR-22).
4. Throttle to "Slow 4G" and repeat step 2: the loading state is the same size as the grid (no layout jump).
