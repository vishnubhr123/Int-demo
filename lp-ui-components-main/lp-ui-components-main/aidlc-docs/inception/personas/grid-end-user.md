---
id: persona:grid-end-user
display-name: Grid End User
---

# Grid End User

The person operating a paginated data list in a Procurement Partners product — reviewing an audit log, working an
invoice queue, or managing users and roles. They interact with pagination, page-size selection, sorting, filtering
and scrolling, and never see the grid configuration behind it.

## goals

- Scan and locate records quickly across large data sets
- Choose how many rows to see at once and have that choice respected on return to the screen
- Move between pages and scroll within a page without waiting on repeated loading states
- Trust that what is displayed reflects current data

## success-measures

- Changing page size takes effect in a single, visible load — not several
- Scrolling up and down within a page is immediate, with no loading placeholders for rows already seen
- A previously chosen page size is still in effect after navigating away and back
- Page navigation feels consistent regardless of the page size selected

## pain-points

- Rows already visible flicker back into a loading state when scrolling within the same page
- Larger page sizes make the screen feel slower rather than faster, because more requests are issued per page
- Returning to a list re-triggers loading even when the retained page size suggests nothing changed
- No visibility into why a list feels slow, and no way to work around it

## decision-authority

- Selects page size, current page, sort column and filter values for their own session
- Cannot influence how those selections are translated into API requests
- No authority over grid configuration, caching strategy, or data retention

## environment

- Desktop browser, business-hours use, typically over corporate network or VPN
- Frequently works through long lists in a single sitting (audit review, queue processing)
- Latency and request volume are felt directly as perceived slowness
- Often has several product screens open at once

## knowledge-level

- Domain expert in their operational area (accounts payable, procurement, administration)
- Non-technical with respect to grids, APIs, pagination internals, or caching
- Judges the system purely on responsiveness and correctness of what is on screen
