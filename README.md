# NexBridge

Multi-tenant integration engine (Mirth replacement). See PLAN.md for the full plan and docs/STATUS.md for progress.

## Run locally
1. `docker compose -f infra/local/docker-compose.yml up -d`  (PostgreSQL, Kafka, SFTP test server)
2. `cd web/admin-console && npm install && npm run build`  (builds the UI into src/Engine.Api/wwwroot)
3. `cd src/Engine.Api && dotnet run --launch-profile http`  then open http://localhost:5229

Development sign-ins (each must change the password at first login):
- Platform admin: `super@nexbridge.local` / `ChangeMe!12345`
- Demo tenant "Acme": `admin@acme.local`, `editor@acme.local`, `viewer@acme.local` / `ChangeMe!12345`

UI hot reload: `npm run dev` in web/admin-console (proxies /api to :5229).

## Test
`dotnet test NexBridge.slnx` (needs the docker stack running; integration tests create a throw-away database).

## Production settings
Set `Jwt__Key` (32+ chars), `ConnectionStrings__App`, `ConnectionStrings__Owner`, `Seed__AdminEmail`, `Seed__AdminPassword` as environment variables or AWS Secrets Manager values. Keep `Engine:AllowAbsolutePaths`, `AllowPrivateNetworkTargets` and `AllowCSharpScripts` false.
