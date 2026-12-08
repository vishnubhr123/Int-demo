# Design: Developer experience

## Overview

- **Releases:** `releases` and `release_items` tables; items stored as canonical JSON (secrets removed by the existing `SecretMasker`). Promotion calls the target's `/api/releases/import` with a scoped API token (feature 6), which returns a diff; apply runs in one database transaction on the target; previous versions come from the existing revision history.
- **Git export:** a deterministic serializer (sorted keys, LF endings, one file per item under `channels/`, `mappings/`, `code-library/`, `alerts/`). Commits through LibGit2Sharp (MIT) to a configured remote with a deploy key from the secret store. Drift check compares hashes.
- **Debugger:** `ChannelRuntime` gains a `DryRun` mode that runs the pipeline with a recording hook per step and a destination stub; exposed as `/api/channels/{id}/debug` and a Debug tab in the channel editor.
- **CLI:** `tools/nbx` (.NET global tool, System.CommandLine). **Terraform provider:** `tools/terraform-provider-nexbridge` (Go, Terraform Plugin Framework) in this repository or a separate one (decision D2).
- **DICOM Q/R:** fo-dicom (already used) C-FIND/C-MOVE/C-GET client; source with schedule and de-duplication by Study Instance UID.
- **Mapping diff:** reuse the line diff used for vendor profiles; per-version test results already stored.

## Decisions

| # | Question | Recommendation |
|---|---|---|
| D1 | Promotion between installations or between tenants | Both: a target is a URL plus token; a tenant on the same installation uses the same path. |
| D2 | Terraform provider location | Separate repository (Go toolchain, its own releases); this repository keeps the API contract tests. |

## Testing

- Promotion between two local servers with diff, approval, apply and rollback; secrets never in payloads.
- Git export round trip (export, import, no diff); drift detection.
- Debugger: every step recorded; destinations never called (stub asserts).
- CLI end-to-end against a local server; provider acceptance tests in its repository.
- DICOM Q/R against Orthanc in Docker.
- Browser: release page, Debug tab, mapping diff; layout audit.
