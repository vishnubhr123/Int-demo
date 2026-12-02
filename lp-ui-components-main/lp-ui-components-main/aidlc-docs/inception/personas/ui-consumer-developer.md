---
id: persona:ui-consumer-developer
display-name: UI Consumer Developer
---

# UI Consumer Developer

The application developer who integrates `@procurementpartners/lp-ui-components` into a product UI. They build list
and grid screens by composing `DataGrid` with their own service layer and state persistence.

## goals

- Ship a paginated, filterable, sortable list screen without becoming an AG Grid expert
- Wire a server-side datasource to an existing paged API and have request counts match what the screen shows
- Persist user preferences (page size, page, sort, filters, column layout) across navigation without fighting the grid
- Upgrade the component library without re-testing every grid screen

## success-measures

- One user action produces one API request — no duplicate or unexplained network calls
- Correct behavior is the default; getting it right does not require reading AG Grid internals
- The library's TypeScript types make invalid configurations hard to express
- Library upgrades are drop-in, with behavior changes flagged in `CHANGELOG.md`

## pain-points

- AG Grid separates block size (`cacheBlockSize`) from page size (`paginationPageSize`) and never validates that they
  agree — a silent mismatch multiplies API calls with no error or warning
- Correct server-side pagination wiring has to be hand-assembled per screen, so the same boilerplate is copy-pasted
  across five pages and each copy can drift or be wrong
- Imperative grid API calls (`setGridOption`, `refreshServerSide`) and declarative props both control the same
  settings, and it is not obvious which wins
- Deriving a page number from `request.startRow` silently produces the wrong page when a block is smaller than a page
- Backend log noise from redundant fetches is hard to trace back to a grid configuration line

## decision-authority

- Chooses row model (client-side vs server-side) and pagination configuration for their screen
- Owns the datasource implementation and the persistence layer for grid preferences
- Cannot change AG Grid internals or the DataGrid contract — must request library changes
- Approves whether a library upgrade is adopted in their application

## environment

- TypeScript + React application, Vite build, consuming the library as an npm package
- Local development with browser devtools and the network tab as the primary diagnostic
- Reviews API request volume via backend logs and browser network inspection
- Works across multiple product repos (`LP.Invoice.UI`, `lp.sharedservice.ui`) that share grid patterns

## knowledge-level

- Strong React and TypeScript proficiency
- Working knowledge of AG Grid's public props, limited knowledge of its internal block/cache model
- Familiar with the product domain (invoices, audit, user and role management)
- Expects the design-system wrapper to encode grid expertise so they do not have to acquire it
