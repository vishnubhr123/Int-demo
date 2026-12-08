# Requirements: Developer experience

## Introduction

NexBridge has channel revision history, JSON export/import of one channel, Integration Portal flows with test-to-production promotion, and mapping versions. This feature makes change management and debugging match enterprise tools: environment promotion for any channel set with diff, approval and rollback; Git-backed channel definitions; a step-by-step channel debugger; a command-line tool and a Terraform provider; DICOM query/retrieve; and mapping version diff.

## Requirements

### Requirement 1: Environment promotion

1. THE System SHALL let an Editor create a release from a set of channels, mappings, code library entries and configuration keys (names only, not secret values) in one environment.
2. WHEN a release is promoted to another environment (another NexBridge installation or tenant), THE System SHALL show a diff per item against the target, SHALL require approval by a second person, and SHALL apply all items or none.
3. THE System SHALL keep the previous state of every promoted item and SHALL roll a release back in one action.
4. THE System SHALL never transfer secret values; missing configuration values in the target SHALL block the promotion with a list.

### Requirement 2: Git-backed channel export

1. THE System SHALL export a tenant's channels, mappings, code library and alert rules as a folder of JSON files with stable ordering (one file per item), without secrets.
2. THE System SHALL import such a folder with a dry-run diff before applying.
3. WHERE a Git remote is configured, THE System SHALL commit each saved change with the author and message, and SHALL show drift when the running configuration differs from the repository.

### Requirement 3: Channel debugger

1. THE System SHALL let a user run a stored or pasted message through a channel step by step (preprocessor, filter, transformer, mapping, each destination's filter and transformer), without delivering it.
2. THE debugger SHALL show, after each step, the message, channel map, source map and logs, and SHALL let the user change the input and re-run.
3. THE debugger SHALL run with the same sandbox limits as production and SHALL never call destinations.

### Requirement 4: CLI and Terraform provider

1. THE repository SHALL provide a CLI (`nbx`) using scoped API tokens: list, export, import, deploy, undeploy, send a message, tail messages, promote a release.
2. THE repository SHALL provide a Terraform provider for channels, mappings, schedules, alert rules, certificates (metadata) and configuration keys.
3. THE CLI and provider SHALL never print secrets.

### Requirement 5: DICOM query/retrieve

1. THE System SHALL provide a DICOM source that queries a PACS with C-FIND on a schedule and retrieves matching studies with C-MOVE or C-GET.
2. THE System SHALL provide a destination or script helper for C-FIND queries with results as JSON.

### Requirement 6: Mapping version diff

1. THE Mapping Studio SHALL show the difference between any two versions of a mapping: added, removed and changed lines and steps, and test case results per version.

### Requirement 7: Safety

1. WHILE this feature is built, THE System SHALL keep tenant isolation, existing tests, browser checks, layout audit, 375/375 dry run and real-channel harness passing.
