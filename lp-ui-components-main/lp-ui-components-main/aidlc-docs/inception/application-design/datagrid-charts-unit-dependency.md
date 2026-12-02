# Unit Dependencies — DataGrid Integrated Charts

| From | To | Type | Reason |
|---|---|---|---|
| `datagrid-charts-extras` | `datagrid-charts-core` | Build-time, same repo | Extras extend the resolver, lazy loader and `charts` config created in Core |

```
datagrid-charts-core  -->  datagrid-charts-extras  -->  release 0.3.0  -->  GRID-122 / GRID-123 (out of scope)
```

- Single edge, no cycles. Units run sequentially, one developer (Q5 = A).
- One release, `0.3.0`, after both units (Q3 = A).
- **Shared state**: none. No database schemas, queues or event topics. No Integration_Spec or Interface_Registry entry
  required (Step 9.6).
- **Coordination point**: the `DataGridChartsConfig` type created in Core is extended additively in Extras; no field
  created in Core changes meaning in Extras.
- **Consumers**: Hybrent (Angular 6, `<lp-data-grid>`) and Oncare adopt `0.3.0` with configuration only.
