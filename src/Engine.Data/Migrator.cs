using Dapper;
using Npgsql;

namespace Engine.Data;

public static class Migrator
{
    public static async Task MigrateAsync(DbOptions options, CancellationToken ct = default)
    {
        var app = new NpgsqlConnectionStringBuilder(options.App);
        if (string.IsNullOrEmpty(app.Username) || string.IsNullOrEmpty(app.Password))
            throw new InvalidOperationException("App connection string needs Username and Password.");

        await using var conn = new NpgsqlConnection(options.Owner);
        await conn.OpenAsync(ct);

        var exists = await conn.ExecuteScalarAsync<bool>("select exists(select 1 from pg_roles where rolname = @n)", new { n = app.Username });
        var roleSql = await conn.ExecuteScalarAsync<string>(
            exists ? "select format('alter role %I login password %L', @n::text, @p::text)"
                   : "select format('create role %I login password %L', @n::text, @p::text)",
            new { n = app.Username, p = app.Password });
        await conn.ExecuteAsync(roleSql!);

        await conn.ExecuteAsync(Schema);

        var role = '"' + app.Username!.Replace("\"", "\"\"") + '"';
        await conn.ExecuteAsync($"""
            grant usage on schema public to {role};
            grant select, insert, update, delete on all tables in schema public to {role};
            grant usage, select on all sequences in schema public to {role};
            revoke update, delete on audit_log from {role};
            """);
    }

    private const string Schema = """
        create extension if not exists pgcrypto;

        create table if not exists tenants (
            id uuid primary key default gen_random_uuid(),
            name text not null,
            slug text not null unique,
            enabled boolean not null default true,
            created_at timestamptz not null default now()
        );

        create table if not exists users (
            id uuid primary key default gen_random_uuid(),
            tenant_id uuid not null references tenants(id),
            email text not null,
            display_name text not null default '',
            password_hash text not null,
            role text not null,
            enabled boolean not null default true,
            must_change_password boolean not null default false,
            failed_attempts int not null default 0,
            locked_until timestamptz null,
            last_login_at timestamptz null,
            created_at timestamptz not null default now()
        );
        create unique index if not exists ux_users_email on users (lower(email));

        create table if not exists channels (
            id uuid primary key default gen_random_uuid(),
            tenant_id uuid not null references tenants(id),
            name text not null,
            description text not null default '',
            enabled boolean not null default false,
            config jsonb not null,
            revision int not null default 1,
            created_at timestamptz not null default now(),
            updated_at timestamptz not null default now(),
            unique (tenant_id, name)
        );

        create table if not exists channel_versions (
            id bigserial primary key,
            tenant_id uuid not null,
            channel_id uuid not null references channels(id) on delete cascade,
            revision int not null,
            config jsonb not null,
            changed_by text not null default '',
            changed_at timestamptz not null default now()
        );
        create index if not exists ix_channel_versions on channel_versions (channel_id, revision desc);

        create table if not exists messages (
            id uuid primary key,
            tenant_id uuid not null,
            channel_id uuid not null references channels(id) on delete cascade,
            received_at timestamptz not null default now(),
            processed_at timestamptz null,
            status text not null,
            correlation_id text null,
            source_map jsonb not null default '{}'::jsonb,
            error text null,
            original_message_id uuid null
        );
        create index if not exists ix_messages_channel on messages (tenant_id, channel_id, received_at desc);
        create index if not exists ix_messages_status on messages (tenant_id, status, received_at desc);
        create index if not exists ix_messages_received on messages (received_at);

        create table if not exists message_content (
            message_id uuid not null references messages(id) on delete cascade,
            tenant_id uuid not null,
            kind text not null,
            content text not null,
            primary key (message_id, kind)
        );

        create table if not exists message_destinations (
            id uuid primary key default gen_random_uuid(),
            tenant_id uuid not null,
            message_id uuid not null references messages(id) on delete cascade,
            destination_name text not null,
            status text not null,
            attempts int not null default 0,
            next_attempt_at timestamptz not null default now(),
            locked_until timestamptz null,
            last_error text null,
            payload text not null default '',
            map jsonb not null default '{}'::jsonb,
            sent_at timestamptz null,
            created_at timestamptz not null default now()
        );
        create index if not exists ix_dest_due on message_destinations (status, next_attempt_at);
        create index if not exists ix_dest_message on message_destinations (message_id);

        create table if not exists audit_log (
            id bigserial primary key,
            tenant_id uuid not null,
            user_id uuid null,
            user_email text not null default '',
            action text not null,
            entity_type text not null default '',
            entity_id text not null default '',
            detail jsonb not null default '{}'::jsonb,
            ip text not null default '',
            at timestamptz not null default now()
        );
        create index if not exists ix_audit_tenant on audit_log (tenant_id, at desc);

        create or replace function app_tenant() returns uuid language sql stable as
            $$ select nullif(current_setting('app.tenant_id', true), '')::uuid $$;
        create or replace function app_bypass() returns boolean language sql stable as
            $$ select coalesce(current_setting('app.bypass', true), '') = 'on' $$;

        do $$
        declare t text;
        begin
            foreach t in array array['users','channels','channel_versions','messages','message_content','message_destinations','audit_log'] loop
                execute format('alter table %I enable row level security', t);
                execute format('alter table %I force row level security', t);
                execute format('drop policy if exists tenant_isolation on %I', t);
                execute format('create policy tenant_isolation on %I using (app_bypass() or tenant_id = app_tenant()) with check (app_bypass() or tenant_id = app_tenant())', t);
            end loop;
            alter table tenants enable row level security;
            alter table tenants force row level security;
            drop policy if exists tenant_isolation on tenants;
            create policy tenant_isolation on tenants using (app_bypass() or id = app_tenant()) with check (app_bypass());
        end $$;
        """;
}
