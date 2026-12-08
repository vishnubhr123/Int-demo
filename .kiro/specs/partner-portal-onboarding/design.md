# Design: Partner portal and onboarding workflow

## Overview

Partner users are rows in `users` with a new `partner_id` and role `Partner`. Their sessions set `app.partner_id` next to `app.tenant_id`, and new RLS policies on `messages`, `message_content`, `x12_acks`, `x12_interchanges`, `as2_receipts` and `process_instances` add `and (app_partner() is null or partner_id = app_partner())`. Messages get a `partner_id` column filled at intake from the existing partner recognition (ISA06/GS02, AS2 id, upload channel).

The portal is a separate route tree (`/portal/partner/...`) in the same React app with its own reduced menu; the API exposes a small `/api/partner/*` surface. Staff endpoints refuse the Partner role (404).

## Decisions

| # | Question | Recommendation |
|---|---|---|
| D1 | Same app or a separate portal site | Same deployment and app, separate route tree and API surface; can be served on another host name. |
| D2 | Partner identity recognition | Reuse partner profiles (ISA/GS ids, AS2 id); a message matches at most one partner; unmatched messages have no partner and are invisible in the portal. |
| D3 | Onboarding checklist storage | Extend the existing Integration Portal flows (they already have test → production with approval and rollback) instead of a second workflow. |

## Components

- Data: `users.partner_id`, `messages.partner_id` (indexed), `partner_onboarding` (checklist state), `partner_slos`; RLS policies with `app_partner()`.
- API: `/api/partner/messages`, `/api/partner/messages/{id}`, `/api/partner/upload`, `/api/partner/onboarding`, `/api/partner/slos`; staff `/api/partners/{id}/users`, `/api/partners/{id}/onboarding/approve`.
- Web: partner layout and pages (Home, Files, Upload, Onboarding, Service levels); staff screens on the Partners page.

## Testing

- RLS tests: a partner user cannot read another partner's rows even with raw SQL through the app connection.
- API tests for every partner endpoint; staff endpoints return 404 for partners.
- Browser: invite, first sign-in with MFA, upload, see the 999, request production, approve as another user; layout audit for partner pages.
