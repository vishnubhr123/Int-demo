# Terraform provider: contract

The provider is planned as its own repository (`terraform-provider-nexbridge`, Go, Terraform Plugin Framework), with its own releases (decision D2 of the developer-experience spec). **It is not built yet**: this machine has no Go toolchain. This repository keeps the API contract the provider must follow, checked by `tests/Engine.Tests/ContractTests.cs` on every test run.

## Authentication

An API token (`Authorization: Bearer nbt_…`) with `channels:read` and `channels:write`. The token owner's role applies (certificates need an administrator).

## Resources

| Resource | Create | Read | Update | Delete | Notes |
|---|---|---|---|---|---|
| `nexbridge_channel` | `POST /api/channels` → 201 `{id, revision, …}` | `GET /api/channels/{id}` | `PUT /api/channels/{id}` → `{channel: {revision}}` | `DELETE /api/channels/{id}` → 204, then read 404 | Passwords read back as `********`; sending the mask back keeps the stored value |
| `nexbridge_mapping` | `POST /api/mappings` → 201, status DRAFT | `GET /api/mappings/{id}` | `PUT /api/mappings/{id}` (back to DRAFT) | `DELETE /api/mappings/{id}` | Publishing is `POST /api/mappings/{id}/publish` (administrator; saved tests must pass) |
| `nexbridge_schedule` | `POST /api/schedules` | `GET /api/schedules` (list, find by id) | `PUT /api/schedules/{id}` | `DELETE /api/schedules/{id}` | |
| `nexbridge_alert_rule` | `POST /api/alerts` → 201 | `GET /api/alerts` | `PUT /api/alerts/{id}` | `DELETE /api/alerts/{id}` | |
| `nexbridge_certificate` | `POST /api/certificates` (kind `ca` PEM or `client` PFX + password) | `GET /api/certificates` (metadata only) | `PUT /api/certificates/{id}` | `DELETE /api/certificates/{id}` (409 while a channel uses it) | Private keys are never read back |
| `nexbridge_config_key` | `PUT /api/config` `{key, value, secret, description}` | `GET /api/config` (secret values masked) | same as create | `DELETE /api/config/{key}` | Store secrets with `secret = true` |

A provider should treat masked values (`********`) as "unknown, keep" and mark the corresponding attributes sensitive.

## Plan / apply alternative

For whole-tenant configuration, `GET /api/workspace/export`, `POST /api/workspace/plan` and `POST /api/workspace/apply` (all or nothing, with `planHash` to refuse a stale plan) give a plan-and-apply cycle without a provider; see `docs/NBX.md`.
