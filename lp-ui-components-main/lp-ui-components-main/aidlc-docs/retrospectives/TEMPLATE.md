# Retrospective Entry

> One file per manual intervention during Kiro spec / AI-DLC task execution. See
> `.kiro/steering/retrospective-loop.md` for the capture rule and review cadence.
> Filename: `YYYY-MM-DD-<spec-id>-<seq>.md` (date = calendar date of `timestamp`;
> `<spec-id>` = the spec/feature id; `<seq>` = zero-padded, starts at `01`).

- **spec**: `<spec-or-feature-id>`
- **task**: `<task id from tasks.md, or a short task label if no Kiro spec>`
- **cause**: `<one of: repeated-test-failure | missing-context | rule-contradiction | size-limit-overrun | other | integration-failure | horizontal-slice-detected-late>`
- **timestamp**: `<ISO 8601 UTC, second precision, Z suffix>`
- **missed-threshold**: `<required iff cause = size-limit-overrun; otherwise omit or N/A>`

## description

<One or two paragraphs: what happened, what was tried, and what intervention resolved
it. For `integration-failure` name the failing test path and the owning adjacent unit;
for `horizontal-slice-detected-late` name the unit and the failing test.>
