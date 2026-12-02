# Retrospective Entry

- **spec**: `split-action-button`
- **task**: retroactive AI-DLC inception documentation for the shipped SplitActionButton feature
- **cause**: `other`
- **timestamp**: 2026-10-21T00:10:30Z
- **missed-threshold**: N/A

## description

While creating AI-DLC inception artifacts for the already-shipped SplitActionButton
component, I initially wrote them with generic filenames (`requirements.md`,
`unit-of-work.md`, `components.md`, `stories.md`, `personas.md`) and used full-file
writes for the shared trackers `aidlc-docs/aidlc-state.md` and `aidlc-docs/audit.md`.
An early `fileSearch` had wrongly reported `aidlc-docs/` as absent (it is present but
not surfaced by that search), so I did not realise the directory already held a populated
multi-feature workspace. The full-file writes overwrote four tracked files — most
seriously the 1936-line append-only `audit.md`, reduced to 62 lines — and the generic
names collided with the DataGrid Design System Alignment feature, which owns the generic
`requirements.md` / `unit-of-work.md` / `components.md` slots.

Resolution: detected the collision when a persona grep surfaced unrelated existing
features, confirmed the damage with `git status` (4 tracked files modified) and
`git show HEAD:<file> | wc -l`, then restored all four originals with
`git checkout HEAD -- <files>` (audit.md back to 1936 lines, state to 128). Re-authored
the SplitActionButton artifacts under feature-scoped filenames (`split-action-button-*.md`),
reused the existing canonical `persona:ui-consumer-developer` instead of a redundant
net-new persona, matched the existing YAML-front-matter persona schema for the one added
persona (`app-end-user`), and updated the shared trackers by appending only. Root cause:
trusting a negative `fileSearch` result instead of verifying with `git status` / a
directory listing before writing to shared, append-only artifacts. Preventive note for
future passes: never full-file-write `audit.md` or `aidlc-state.md`, and confirm whether
an `aidlc-docs/` artifact is shared vs feature-scoped (via directory listing + git) before
choosing a filename.
