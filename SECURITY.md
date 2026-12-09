# Security policy

## Reporting a vulnerability

Please report security problems privately, not in a public issue. Send the details (affected version, steps to reproduce, impact) to the security contact of the organisation that runs this repository. You get an answer within five working days. We fix confirmed problems in the supported versions and tell you when the fix is released; credit is given if you want it.

Do not test against systems you do not own, and do not access data that is not yours.

## Supported versions

Only the latest release on the main branch gets security fixes.

## What is checked automatically

`.github/workflows/security.yml` runs on every pull request, on main and weekly:

| Check | Tool | Fails on |
|---|---|---|
| Static analysis of C# and TypeScript | CodeQL (security-extended queries) | findings reported as alerts |
| New dependencies in a pull request | GitHub dependency review | high or critical advisories |
| NuGet packages | `dotnet list package --vulnerable --include-transitive` | high or critical advisories |
| npm packages of the web console | `npm audit --omit=dev` | high or critical advisories |
| Secrets in the history | gitleaks (`.gitleaks.toml`) | any finding |
| Container images | Trivy | high or critical vulnerabilities that have a fix |
| Third-party licences | `tools/security/licenses.py --check` | `THIRD_PARTY_LICENSES.md` out of date |

## Security features

Tenant isolation by PostgreSQL row-level security on every tenant table; roles and per-channel access lists; lockout and forced password change; TOTP two-step sign-in, OIDC and LDAP sign-in; scoped API tokens (hash stored, scopes, expiry, IP ranges); an append-only audit log; secrets masked in every API answer, export and log; network and path guards on connectors; a script sandbox. See `docs/NEXBRIDGE_GUIDE.md` and `docs/STATUS.md` for what is tested and what is not.
