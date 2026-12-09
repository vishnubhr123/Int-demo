# nbx: the NexBridge command line

`nbx` talks to the NexBridge API with a scoped API token. Use it in scripts, CI pipelines and Git workflows.

## Install

```
dotnet pack tools/nbx -c Release
dotnet tool install --global nbx --add-source tools/nbx/bin/Release
```

Or run it from the repository: `dotnet run --project tools/nbx -- list`.

## Sign in

1. In the console, open **API tokens** and create a token with the scopes the job needs (see below). Copy it: it is shown once.
2. Set two environment variables:

```
NBX_URL=https://nexbridge.example.com
NBX_TOKEN=nbt_…
```

The token is read only from an environment variable (`--token-env NAME` picks another one), never from the command line, so it stays out of shell history and process lists. `nbx` never prints it.

## Commands

| Command | Scope needed | What it does |
|---|---|---|
| `nbx whoami` | any | The token's user, role and tenant |
| `nbx list` | `channels:read` | Channels with their state and id |
| `nbx deploy <channel>`, `nbx undeploy <channel>` | `channels:read`, `channels:deploy` | By name or id |
| `nbx send <channel> <file>` (or `-` for standard input) `[--map key=value]` | `channels:read`, `send` | Sends one message into a running channel |
| `nbx tail [--channel C] [--status ERROR] [--once] [--interval 2]` | `messages:read` | Prints new messages as they arrive |
| `nbx export <folder>` | `workspace:read` | Writes the configuration as files: `channels/`, `mappings/`, `code-library/`, `alerts/`, `config-keys.json`. The folder mirrors the server: files of removed items are deleted |
| `nbx import <folder> [--apply]` | `workspace:read` (+ `workspace:write` to apply) | Shows every difference; `--apply` applies all or nothing. The owner must be an administrator to apply |
| `nbx release list`, `nbx release promotions` | `releases` | |
| `nbx release create <name> --channel C … [--mapping M] [--code L] [--alert A] [--key K] [--note TEXT]` | `releases` | A channel brings the mapping it uses |
| `nbx release promote <release> --target URL [--target-token-env NAME]` | `releases` | Shows the target's diff and waits for approval. The target token (default variable `NBX_TARGET_TOKEN`) needs `workspace:read` and `workspace:write` on the target |
| `nbx release approve|reject|rollback <promotion id>` | `releases` | Approval must come from someone other than the requester |

Exit codes: 0 done, 1 failed (the server's message is printed), 2 wrong usage, 3 the import or promotion has problems (listed).

## Files

Exports never contain secrets: connector passwords, keys, tokens and webhook addresses are `********`, configuration values are left out (only key names and whether they are secret), mapping sample data stays on the server. Ids are replaced by names, keys are sorted and lines end with LF, so the same configuration always gives the same files. On import, a masked value keeps what the target already has; for a new item the import warns that the secret must be typed in (or use `{{cfg.KEY}}`).

## Example: Git workflow

```
nbx export ./nexbridge            # in a Git working copy
git diff                          # review
nbx import ./nexbridge            # preview against another environment (different NBX_URL / NBX_TOKEN)
nbx import ./nexbridge --apply
```

NexBridge can also commit every saved change itself: Environments page, Git tab.
