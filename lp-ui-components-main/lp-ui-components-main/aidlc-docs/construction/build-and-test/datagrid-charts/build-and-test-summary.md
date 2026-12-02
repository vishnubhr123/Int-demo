# Build and Test Summary — DataGrid Integrated Charts (`0.3.0`)

**Date**: 2026-10-08 · **Units**: `datagrid-charts-core`, `datagrid-charts-extras`

## Build
| Item | Result |
|---|---|
| Tool | Vite 8 + TypeScript 6 (`npm run build`) |
| Type check | `npx tsc --noEmit` — clean |
| Build | Success (ES, CJS, `.d.ts`, IIFE) |
| Charts chunk lazy | Yes — no static importers, one dynamic importer |
| Version | `0.3.0` |

## Automated tests
| Suite | Result |
|---|---|
| Unit + property + integration (`npm test`) | **233 / 233 passed**, 19 files (after the Shadow DOM drag fix; 231/231 on two runs before it) |
| Chart-specific | 4 unit files (48 tests incl. properties P1–P10) + 2 integration files (26 tests) |
| Pre-existing flakiness | Documented; not chart-related |

## Security
| Check | Result |
|---|---|
| `npm audit --omit=dev` | 0 vulnerabilities |
| `npm audit` (dev tooling) | 10 pre-existing, not shipped; tracked separately |

## Performance
DataGrid chunk ≈ +100 kB gzip; charts chunk 693 kB gzip, lazy. Runtime checks: manual (see performance instructions).

## Manual / release gates — status

| Gate | Scenario | Status |
|---|---|---|
| G-1 Chart window styled in Shadow DOM | M12 | **PASS in headless Chrome (2026-10-09)** after fixing drag selection in Shadow DOM: 12-cell range, menu inside shadow root, chart dialog styled, LP colours. Confirm in a real browser |
| G-2 No licence warning / watermark | M11 | **UNVERIFIED** |
| Angular 6 loads the lazy chunk | M14 | **UNVERIFIED** |
| FR-09 panels, FR-12 download, FR-13 theme, NFR-05 keyboard | M7, M8, M9, M13 | **UNVERIFIED** (manual) |
| Remaining manual scenarios | M1–M6, M10 | **UNVERIFIED** (manual; automated equivalents pass) |

## Extension compliance
| Rule | Status |
|---|---|
| PBT-02, 03, 07, 09 | Compliant |
| **PBT-08** CI integration | **Documented exception (user decision 2026-10-08: "leave ci as it is for now").** Tests, including property tests, are not run in CI (`dev-storybook-pipeline.yml` builds Storybook only; `prepublishOnly` = build only). Mitigation: run `npm test` locally before every publish. Seed reporting is compliant (fast-check default). Revisit: add `npm test` to the workflow (+ `pull_request` trigger) and `prepublishOnly` |
| SECURITY-05, 10, 15 | Compliant |
| Other SECURITY rules | N/A (client-side library) |

## Overall
- Build: **Success**
- Automated tests: **Pass**
- Ready to release `0.3.0`: **No** — the manual gates above are open (PBT-08 accepted as a documented exception).
- Before publishing: run `npm test` locally (CI does not).
