# Design: X12 and EDIFACT implementation-guide validation

## Overview

Implementation-guide (IG) validation is a second pass after the existing validator. The existing pass (envelopes, base structure, element syntax in `X12Validator`) stays as it is. When a channel selects a guide, an `IgValidator` walks each transaction against a compiled rule pack and adds issues that carry a loop path, a rule id and the pack version. The acknowledgment builder learns to write those issues as 999 IK3/IK4/CTX or as 997 AK3/AK4.

```
file ─► X12Parser ─► X12Validator (today, unchanged) ─┐
                                                       ├─► issues ─► X12Ack (997/999) / Validation tab
                     IgValidator (new, when a guide) ──┘
                        ▲
        RulePackRegistry (embedded packs + tenant overlays, compiled and cached)
```

Nothing changes for a channel that does not select a guide (Requirement 1.7). This is proved by golden tests taken before any code change (task 1).

## Decisions and open questions

These need your decision before or during the tasks. My recommendation is first.

| # | Question | Options | Recommendation |
|---|---|---|---|
| D1 | **Where the guide content comes from.** ASC X12 TR3s are copyrighted and licensed by X12. Copying their tables into NexBridge is not allowed without a licence. | (a) NexBridge ships the engine and **starter packs authored from public sources** (CMS and payer companion guides, which are free; public code lists) covering structure, qualifiers, usage and the most common edits, and states what is not covered. (b) The customer **imports licensed guide data** (for example an export from X12 Glass or from their EDI vendor) through a converter to the pack format. (c) Use the BSD-licensed **pyx12** maps as data. | (a) + (b). Use pyx12 **only as an independent test oracle** (a dev dependency, not shipped), the way pyas2lib was used for AS2, until a lawyer confirms (c). |
| D2 | EDIFACT directory versions | D.96A only; D.96A + D.01B; D.96A + D.01B + D.21A | D.96A and D.01B (the two most used in retail and healthcare logistics). |
| D3 | 999 for HIPAA by default | Automatic (999 for 005010X guides) or keep the channel setting | Automatic, only when the channel's acknowledgment setting is "automatic"; existing channels keep their setting. |
| D4 | External code lists (ICD-10, CPT/HCPCS, CARC/RARC, ZIP) | Ship none; ship free ones; customer installs licensed ones | Ship the free ones that have no licence fee (ICD-10-CM from CMS, ZIP not included); CPT is AMA-licensed and is customer-installed. A missing list is reported as "not checked". |

## Rule pack format

One JSON file per guide and version, embedded in `Engine.Formats.X12` under `Guides/`, validated against `Guides/rule-pack.schema.json`. JSON is chosen over the existing text format because the rules are nested (loops, conditions) and need schema validation and clean diffs.

```json
{
  "guide": "005010X222A1",
  "standard": "X12",
  "version": "2026.1",
  "set": "837",
  "functionalId": "HC",
  "title": "Health Care Claim: Professional",
  "status": "active",
  "source": "Authored from public CMS and payer companion guides; not the X12 TR3 text",
  "coverage": { "covered": ["structure", "qualifiers", "usage", "common code lists", "NPI"], "notCovered": ["CPT codes", "payer-specific edits"] },
  "codeLists": { "ENTITY_ID_2010AA": ["85"], "CLAIM_FREQ": ["1", "7", "8"] },
  "loops": [
    { "id": "1000A", "trigger": { "segment": "NM1", "when": { "NM101": ["41"] } }, "usage": "R", "max": 1,
      "segments": [
        { "id": "NM1", "usage": "R", "max": 1, "elements": [
          { "pos": 1, "ref": 98, "usage": "R", "codes": ["41"] },
          { "pos": 9, "ref": 67, "usage": "R" } ] },
        { "id": "PER", "usage": "R", "max": 2 } ] },
    { "id": "2000A", "trigger": { "segment": "HL", "when": { "HL03": ["20"] } }, "usage": "R", "max": "unbounded",
      "hl": { "level": "20", "parents": [] },
      "loops": [ { "id": "2010AA", "trigger": { "segment": "NM1", "when": { "NM101": ["85"] } }, "usage": "R", "max": 1,
        "segments": [ { "id": "NM1", "elements": [ { "pos": 9, "ref": 67, "usage": "R", "check": "npi" } ] },
                      { "id": "REF", "variant": { "REF01": ["EI", "SY"] }, "usage": "R", "max": 1 } ] } ] }
  ],
  "rules": [
    { "id": "X222.2010BA.N3.usage", "path": "2000B/2010BA/N3", "usage": "S",
      "when": { "segmentPresent": "2000B/SBR", "and": [ { "element": "SBR02", "eq": "18" } ] },
      "text": "Subscriber address is required when the subscriber is the patient." }
  ]
}
```

- **Usage:** `R` required, `S` situational, `N` not used. A situational item with no rule is optional.
- **Variants:** the same segment with different qualifiers (REF*EI and REF*SY) is a separate entry with a `variant` filter, as in the TR3s.
- **Conditions:** a small closed language, `segmentPresent`, `segmentAbsent`, `element` with `eq`, `in`, `present`, `absent`, combined with `and`, `or`, `not`. No scripts, so a pack cannot run code. Each condition is evaluated with a 50 ms budget (Requirement 10.3).
- **Syntax notes:** `"syntax": ["P0304", "C0506"]` on a segment, in X12 notation.
- **Element checks:** `codes` (inline), `codeList` (named list, inline or external), `check` (`npi`, `date`, `amount`), `pattern` (regex with a timeout).
- **Overlays** use the same shape with `"base": "005010X222A1@2026.1"`, `"partner": "<partner id>"` and only additions. The loader refuses an overlay that turns `R` into `S` or `N`, or widens a code list (Requirement 6.1).

## Components

### Engine.Formats.X12

| Type | Purpose |
|---|---|
| `RulePack`, `LoopRule`, `SegmentRule`, `ElementRule`, `Condition` | The model, read with System.Text.Json source generation. |
| `RulePackLoader` | Reads and checks packs (JSON Schema plus references against the segment catalogue). Returns precise errors (Requirement 1.2). |
| `CompiledGuide` | A pack compiled into a loop tree with trigger tables (segment id plus qualifier → loop) and per-loop segment slots with counters. Immutable; built once per pack version and cached. |
| `IgValidator` | Walks a transaction's segments once, keeps a loop stack, matches triggers, counts repeats, evaluates usage, element rules and conditions, checks HL hierarchy. Emits `X12Issue`s. |
| `X12Issue` (extended) | New optional fields: `LoopId`, `LoopPath`, `RuleId`, `PackVersion`, `ElementRef`, `ImplementationCode` (for example `I12`), `Source` (`base`, `pack`, `overlay`). Existing fields and their meaning do not change. |
| `X12Ack` (extended) | 999: IK3/IK4 with implementation codes and CTX (`CTX*SITUATIONAL TRIGGER*...` for situational errors, `CTX*CLM01:<value>` business-unit context). 997: map implementation codes to standard codes (table below), fill AK303 with the loop id. IK5 I5 when only implementation errors. |
| `EdifactGuide`, `EdifactValidator`, `Contrl` (extended) | Same pack format with `"standard": "EDIFACT"`, segment groups instead of loops; CONTRL with UCM/UCS/UCD. |

Implementation-to-997 code mapping (Requirement 4.2):

| 999 code | Meaning | 997 code |
|---|---|---|
| IK304 I4 | Segment not used in implementation present | AK304 2 (unexpected segment) |
| IK304 I6 | Implementation dependent segment missing | AK304 3 (mandatory segment missing) |
| IK304 I7 | Loop occurs under minimum times | AK304 3 |
| IK304 I8 | Segment below minimum use | AK304 3 |
| IK304 I9 | Implementation dependent not used segment present | AK304 2 |
| IK403 I6 | Code value not used in implementation | AK403 7 (invalid code value) |
| IK403 I9 / I10 | Not used element present | AK403 10 (exclusion condition violated) |
| IK403 I12 | Implementation pattern match failure | AK403 6 (invalid character) |
| IK403 I13 | Implementation dependent element missing | AK403 1 (mandatory element missing) |

The exact 999 code list is confirmed against the 005010X231A1 code values during task 5, and the table is corrected there if needed.

### Engine.Runtime

- `X12Options` gains `Guide` (`""` none, `"auto"`, or a guide id with optional `@version`) and `AckKind` gains `"auto"`. Defaults keep today's behaviour.
- `ChannelRuntime` runs `IgValidator` after `X12Validator` when a guide is selected, resolves the partner overlay from the sender ids, and stores `pack@version` and the overlay version with the validation content.
- TA1: `ChannelRuntime` sends a TA1 when ISA14 = 1 (through the same reply path as the 997/999). `X12AckTracking` records outbound ISA13 with ISA14 = 1 and matches inbound TA1.
- PHI: issue `BadValue` for healthcare sets is masked in logs; the API masks it for Viewers (Requirement 10.4).

### Engine.Data (migrations, all tables under the existing row-level security list)

```sql
create table if not exists x12_overlays (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants(id),
  guide text not null, partner_id uuid null, name text not null, status text not null default 'active',
  version int not null, content jsonb not null, created_by text not null, created_at timestamptz not null default now(),
  unique (tenant_id, guide, partner_id, version));
create table if not exists x12_interchanges (            -- TA1 tracking
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null references tenants(id),
  channel_id uuid not null, message_id uuid not null, direction text not null,
  sender text not null, receiver text not null, control text not null, sent_at timestamptz not null default now(),
  ta1_status text null, ta1_note text null, ta1_at timestamptz null, ta1_message_id uuid null,
  unique (tenant_id, message_id, sender, receiver, control));
```

### Engine.Api

| Endpoint | Purpose |
|---|---|
| `GET /api/x12/guides` | Packs with versions, coverage, status, channels using them |
| `GET /api/x12/guides/{guide}/{version}` | Pack content (read-only) |
| `POST /api/x12/guides/validate` | Validate pasted or uploaded content with a pack and overlay; returns issues and the 999/997/CONTRL |
| `GET/POST/PUT /api/x12/overlays` | Overlay versions; Editor to write; audit log entries |
| `GET /api/x12/acks` (extended) | Adds TA1 status |

### Web

- **Guides** page (Design menu): pack list, pack detail with coverage and loop tree, "Test a file", overlays with version diff (reuses the line diff of vendor profiles).
- Channel editor, X12 card: guide select (none / automatic / a guide) and acknowledgment (997 / 999 / automatic).
- Message browser Validation tab: loop path, rule id, pack and overlay version per issue.
- 997 tracking page: TA1 column.

## Error handling

- A pack or overlay that fails to load never stops the server; the channel that needs it fails to start with the reason (as a missing configuration value does today).
- A condition that throws or times out is reported as a warning issue "rule could not be evaluated", never as a pass or a crash.
- Huge files: the walk is streaming over the already-parsed segments; issue lists are capped at 1,000 per transaction with a final "and N more" issue, so a garbage file cannot exhaust memory.

## Testing strategy

| Level | What |
|---|---|
| Golden regression (task 1) | The current validator's issues and 997/999 for every sample in `samples/` and the X12 test project, stored as expected files. Run after every task. |
| Unit (xUnit) | Loader errors, compiler trigger tables, each rule type (usage, codes, conditions, syntax notes, NPI, HL), each 999/997 code, overlays cannot loosen, TA1 build and match, CONTRL UCM/UCS/UCD. |
| Synthetic corpora | Per pack: passing files and one failing file per rule type with the expected 999, generated by a test helper with made-up names and ids (no PHI). |
| Differential (oracle) | pyx12 (dev dependency) validates the same synthetic files and reads our 999 output; differences are listed and either fixed or explained in the test. Not shipped. |
| API integration | Guides and overlay endpoints, RLS isolation between two tenants, Viewer masking. |
| Browser (web/e2e) | Guides page: test a file, create an overlay, see its effect; channel editor guide select; Validation tab shows loop paths. Layout audit covers the new page. |
| Performance | 5,000-claim 837P: time and memory (Requirement 10.1, 10.2), recorded in SCALING.md. |
| Full regression after each task | `dotnet test`, `run.mjs`, `browser.mjs`, `layout.mjs`, the 375-channel dry run, and the real-channel harness. |

## Not tested against real systems (to be marked so in STATUS.md)

- Real payer or clearinghouse acceptance of the 999s and claims (needs a sandbox; see feature 5).
- Licensed TR3 data imported through the converter (needs the customer's licensed files).
