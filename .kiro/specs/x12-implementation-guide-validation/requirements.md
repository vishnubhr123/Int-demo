# Requirements: X12 and EDIFACT implementation-guide validation

## Introduction

NexBridge checks X12 files for envelope, structure and element syntax against base schemas for 11 transaction sets (810, 820, 824, 834, 835, 850, 855, 856, 860, 997, 999). Other sets, including all HIPAA sets, run in generic mode: they parse and are acknowledged, but their content is not checked against an implementation guide (TR3).

This feature adds implementation-guide validation: data-driven, versioned rule packs that describe loops, qualifiers, situational rules and code lists for a specific guide. Errors are reported in the 999 (IK3/IK4/CTX) or the 997 (AK3/AK4). It also adds base schemas for 278, 940, 945 and 214, EDIFACT message guides (ORDERS, INVOIC, DESADV, ORDRSP) with detailed CONTRL reports, and TA1 tracking.

Comparable products: IBM Sterling B2B Integrator (compliance checking with maps per guide), Cleo Integration Cloud, webMethods Module for EDI, Edifecs (HIPAA validation). Mirth Connect has no implementation-guide validation.

## Glossary

- **Implementation guide (IG / TR3):** a document that narrows an X12 standard for one use, for example 005010X222A1 for the professional claim (837P).
- **Rule pack:** NexBridge's machine-readable form of one implementation guide, identified by a guide id (for example `005010X222A1`) and a pack version.
- **Overlay:** a tenant's additions to a rule pack for one trading partner (a companion guide), for example "REF*EI is required for this payer".
- **Situational rule:** a rule that applies only when a condition is true, for example "required when the patient is not the subscriber".
- **Loop context:** the IG loop a segment belongs to, for example 2010AA (billing provider name).
- **Base schema:** the existing structure and element definitions in `Schemas/sets.txt` and `Schemas/segments.txt`.

## Requirements

### Requirement 1: Rule packs are data, versioned and selectable

**User story:** As an integration analyst, I want implementation guides to be data files with versions, so that I can add or update a guide without a code release and know exactly which rules checked a file.

#### Acceptance criteria

1. THE System SHALL load rule packs from JSON files that conform to a published JSON Schema, one file per guide id and pack version.
2. WHEN a rule pack fails JSON Schema validation or references an unknown segment, element or code list, THE System SHALL refuse to load it and SHALL report the file, the path in the file and the reason.
3. THE System SHALL keep every loaded pack version available, and SHALL record the guide id and pack version used with each validation result stored on a message.
4. WHEN a channel's X12 settings name a guide id without a version, THE System SHALL use the newest active version of that guide.
5. WHERE a channel's X12 settings choose "automatic", THE System SHALL pick the guide from GS08 (for example `005010X222A1`) and ST03 when present.
6. IF no rule pack matches the transaction, THEN THE System SHALL validate with the base schema as today and SHALL mark the result "base schema only".
7. WHEN no guide is configured on a channel, THE System SHALL validate exactly as before this feature (same issues, same 997/999 output, byte for byte, for the existing regression samples).

### Requirement 2: Loop structure, qualifiers and hierarchy

**User story:** As an integration analyst, I want a claim checked against its guide's loops, so that a segment in the wrong place or a missing loop is reported with the loop it belongs to.

#### Acceptance criteria

1. THE Validator SHALL identify each segment's loop by its trigger segment and qualifier values (for example NM1 with NM101 = 85 starts loop 2010AA).
2. THE Validator SHALL check HL hierarchies: HL01 numbering, HL02 parent references, HL03 level codes allowed under each parent, and HL04 child indicators.
3. WHEN a required loop or segment is missing in its loop context, THE Validator SHALL report it with the loop id, the expected segment and the position of the enclosing loop's trigger segment.
4. WHEN a loop or segment repeats more than the guide allows in its loop context, THE Validator SHALL report it once per extra occurrence.
5. WHEN a segment is marked "not used" in its loop context and is present, THE Validator SHALL report it as an implementation "not used" error.
6. THE Validator SHALL report every issue with the loop path from the transaction root (for example `2000A/2010AA/NM1`).

### Requirement 3: Element rules, code lists and situational rules

**User story:** As an integration analyst, I want element values checked against the guide's code lists and conditions, so that payers do not reject claims that pass syntax checks.

#### Acceptance criteria

1. THE Validator SHALL check element usage per loop context: required, situational, and not used.
2. THE Validator SHALL check element values against code lists defined inline in the pack or in referenced code-list files.
3. WHERE a code list is external (for example ICD-10, NPI check digit, ZIP codes), THE Validator SHALL apply it only when the code-list data is installed, and otherwise SHALL skip that check and mark it "not checked: code list not installed".
4. THE Validator SHALL evaluate situational rules written in the pack's condition language (element present or absent, equals, in list, segment present in loop) and SHALL apply the rule's usage only when its condition is true.
5. THE Validator SHALL check the X12 syntax notes on a segment: paired (P), required (R), exclusion (E), conditional (C) and list conditional (L).
6. THE Validator SHALL check the NPI check digit (Luhn with prefix 80840) on elements the pack marks as NPI.
7. WHEN an element value matches a code that the guide does not allow in that loop context, THE Validator SHALL report the code, the element reference number, the loop id and the allowed codes (up to 20).

### Requirement 4: Errors in the 999 and 997

**User story:** As a trading partner, I want the acknowledgment to point at the exact segment, loop and element, so that I can fix and resend the claim.

#### Acceptance criteria

1. WHEN the channel answers with a 999, THE System SHALL report implementation errors in IK3 (segment id, position, loop id, error code), IK4 (element position, element reference number, error code, bad value) and CTX segments, using the X12 999 implementation error codes (for example I4, I6, I7, I8, I9 at segment level and I6, I9, I10, I12, I13 at element level).
2. WHEN the channel answers with a 997, THE System SHALL map implementation errors to the nearest standard AK3/AK4 code and SHALL fill AK303 with the loop id.
3. WHEN a transaction has only implementation errors, THE System SHALL set IK501 to R and IK502 to I5 in the 999.
4. WHERE the GS08 version is a HIPAA 005010X guide and the channel's acknowledgment setting is "automatic", THE System SHALL answer with a 999; otherwise THE System SHALL keep the configured 997 or 999.
5. THE System SHALL produce 999 and 997 files that an independent X12 validator (pyx12) reads without errors, for every test file in the regression set.
6. THE System SHALL show each issue in plain words on the message's Validation tab, with the loop path, the rule id and the pack version.

### Requirement 5: Guides delivered with NexBridge

**User story:** As a healthcare logistics team, I want the guides we exchange most to work out of the box, so that we do not author rules before the first test.

#### Acceptance criteria

1. THE System SHALL include rule packs for 837P (005010X222A1), 837I (005010X223A2), 837D (005010X224A2), 270/271 (005010X279A1), 276/277 (005010X212) and 846 (004010).
2. THE System SHALL include base schemas for 278 (005010X217), 940, 945 and 214, and SHALL fix the 835 functional identifier to HP.
3. THE System SHALL ship each pack with synthetic test files (no real patient or member data) that pass, and with at least one failing file per rule type that produces the expected 999.
4. THE System SHALL list, per pack, which parts of the guide are covered and which are not, in the pack's metadata and on the Guides page.

### Requirement 6: Partner overlays (companion guides)

**User story:** As an integration analyst, I want to add a payer's companion-guide rules on top of the standard guide, so that one partner's extra rules do not affect the others.

#### Acceptance criteria

1. THE System SHALL let an Editor create overlays per tenant, guide and partner that add or tighten rules (make an element required, narrow a code list, add a situational rule), and SHALL NOT let an overlay loosen a rule the base pack marks as required.
2. THE System SHALL store overlays with versions, author and time, and SHALL keep them isolated per tenant with row-level security.
3. WHEN a file comes from a partner with an overlay (matched by ISA06/ISA08, GS02/GS03 or AS2 id), THE Validator SHALL apply the base pack and then the overlay, and SHALL report which one produced each issue.
4. WHEN an overlay is saved, THE System SHALL validate it against its base pack and SHALL refuse it with the reason when it references unknown loops, segments or elements.

### Requirement 7: EDIFACT message guides and CONTRL details

**User story:** As a retail EDI analyst, I want EDIFACT orders, invoices and dispatch advices checked, and errors reported in CONTRL, so that EDIFACT partners get the same quality as X12 partners.

#### Acceptance criteria

1. THE System SHALL include message guides for ORDERS, INVOIC, DESADV and ORDRSP in the directory versions chosen in the design (D.96A and D.01B).
2. THE Validator SHALL check segment groups, segment order and repeats, mandatory and conditional data elements, qualifiers and code lists defined in the guide.
3. WHEN errors are found, THE System SHALL report them in CONTRL with UCM (message), UCS (segment position and error code) and UCD (data element position and error code), using the UN/EDIFACT syntax error codes.
4. WHEN no message guide matches, THE System SHALL keep today's EDIFACT behaviour.

### Requirement 8: TA1 interchange acknowledgments

**User story:** As an EDI operator, I want interchange acknowledgments sent and tracked, so that I know when a partner did not get or could not read an interchange.

#### Acceptance criteria

1. WHEN an inbound interchange has ISA14 = 1, THE System SHALL send a TA1 with TA104 A, E or R and the matching TA105 note code.
2. IF an inbound interchange envelope cannot be read, THEN THE System SHALL send a TA1 with TA104 = R when the ISA segment can be read, and SHALL hold the message with the reason.
3. WHEN a destination sends an interchange with ISA14 = 1, THE System SHALL record it as waiting for a TA1.
4. WHEN a TA1 arrives on any channel of the tenant, THE System SHALL match it by sender, receiver and ISA13 and SHALL record accepted, accepted with errors or rejected with the note code.
5. THE System SHALL show TA1 status next to the 997/999 status on the 997 tracking page, and SHALL support an alert for overdue or rejected TA1s.

### Requirement 9: Guides page

**User story:** As an integration analyst, I want to see the installed guides, test a file against one and manage overlays, without writing code.

#### Acceptance criteria

1. THE Guides page SHALL list each pack with guide id, name, version, status (active or retired), coverage and the channels that use it.
2. WHEN a user uploads or pastes a file on the Guides page, THE System SHALL validate it with the chosen pack and overlay and SHALL show each issue with loop path, rule id and plain-language text, and the 999 or CONTRL it would send.
3. THE Guides page SHALL let an Editor create, edit and retire overlays, show the difference between overlay versions, and show which channels and partners each overlay affects.
4. THE Guides page SHALL pass the layout audit on desktop, tablet and phone sizes.

### Requirement 10: Performance and safety

**User story:** As an operator, I want guide validation to keep up with production volume and never change files that pass today.

#### Acceptance criteria

1. THE Validator SHALL validate an 837P file with 5,000 claims (about 5 MB) in less than 10 seconds on one server, measured on the reference laptop and recorded in SCALING.md.
2. THE Validator SHALL use memory linear in the number of segments, and SHALL not use more than 300 MB above baseline for the 5,000-claim file.
3. THE Validator SHALL stop evaluating a situational rule that takes longer than 50 ms and SHALL report it as "rule could not be evaluated".
4. THE System SHALL not log element values from healthcare sets (837, 835, 270, 271, 276, 277, 278, 834) at information level, and SHALL mask them in issue texts shown to users with the Viewer role (feature 6 replaces this with a PHI view permission).
5. WHILE this feature is being built, THE System SHALL keep the existing automated tests, browser checks, layout audit, the 375/375 Mirth dry-run result and the real-channel harness passing after every task.
