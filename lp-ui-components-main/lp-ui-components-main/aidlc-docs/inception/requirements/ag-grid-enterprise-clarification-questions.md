# AG Grid Enterprise Migration — Clarification Questions

I detected one ambiguity in your responses that needs clarification:

## Ambiguity 1: Server-Side Filtering Scope (Q1 vs Q6)

In Q1, you said the immediate need is "manage columns" (Column Tool Panel). In Q6, you introduced server-side filtering: "if we have server side filter, inside table, datagrid should not filter the data."

This clarification helps me understand the full scope.

### Clarification Question 1
Is server-side filtering a feature you need implemented NOW (in this migration), or is it a future consideration you're mentioning for awareness?

A) Implement now — add a `serverSideFiltering` prop that suppresses client-side filter logic and delegates to `onFilterChanged` callback
B) Future — just mentioning it for context; focus this migration on package swap + Column Tool Panel only
C) Other (please describe after [Answer]: tag below)

[Answer]: A

### Clarification Question 2
For the "manage columns" feature — is this the AG Grid Column Tool Panel (a side panel with checkboxes to show/hide columns), or the simpler column menu with a "Columns" tab?

A) Column Tool Panel — a dedicated side panel opened via toolbar button, with drag-to-reorder and group sections
B) Column Menu tab — the built-in column header menu gets a "Columns" tab to toggle visibility (lighter, no side panel)
C) Both — support both approaches, let consumer choose
D) Other (please describe after [Answer]: tag below)

[Answer]: C

