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

        // no pooling: the advisory lock below belongs to the database session, which must really end with this method
        await using var conn = new NpgsqlConnection(new NpgsqlConnectionStringBuilder(options.Owner) { Pooling = false }.ConnectionString);
        await conn.OpenAsync(ct);
        // several pods may start at once; only one migrates this database at a time
        await conn.ExecuteAsync("select pg_advisory_lock(hashtext('nexbridge-migrate:' || current_database()))");
        try { await MigrateLockedAsync(conn, app, ct); }
        finally { await conn.ExecuteAsync("select pg_advisory_unlock(hashtext('nexbridge-migrate:' || current_database()))"); }
    }

    private static async Task MigrateLockedAsync(NpgsqlConnection conn, NpgsqlConnectionStringBuilder app, CancellationToken ct)
    {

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
        create index if not exists ix_dest_sent on message_destinations (tenant_id, sent_at) where sent_at is not null;
        alter table messages add column if not exists dedup_key text null;
        alter table channels add column if not exists group_name text not null default '';
        alter table channels add column if not exists tags text[] not null default '{}';
        alter table channels add column if not exists paused boolean not null default false;
        alter table channels add column if not exists stats_reset_at timestamptz null;
        alter table users add column if not exists first_name text not null default '';
        alter table users add column if not exists last_name text not null default '';
        alter table users add column if not exists phone text not null default '';
        alter table users add column if not exists organization text not null default '';
        alter table users add column if not exists description text not null default '';
        create table if not exists server_settings (id int primary key default 1 check (id = 1), settings jsonb not null default '{}'::jsonb, updated_at timestamptz not null default now());
        create table if not exists tenant_settings (tenant_id uuid primary key references tenants(id) on delete cascade, settings jsonb not null default '{}'::jsonb, updated_at timestamptz not null default now());
        create unique index if not exists ux_messages_dedup on messages (channel_id, dedup_key) where dedup_key is not null;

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

        create table if not exists mappings (
            id uuid primary key default gen_random_uuid(),
            tenant_id uuid not null references tenants(id),
            name text not null,
            description text not null default '',
            status text not null default 'DRAFT',
            definition jsonb not null,
            revision int not null default 1,
            published_revision int null,
            published_definition jsonb null,
            review_note text null,
            created_by text not null default '',
            updated_by text not null default '',
            created_at timestamptz not null default now(),
            updated_at timestamptz not null default now(),
            unique (tenant_id, name)
        );

        create table if not exists mapping_versions (
            id bigserial primary key,
            tenant_id uuid not null,
            mapping_id uuid not null references mappings(id) on delete cascade,
            revision int not null,
            definition jsonb not null,
            changed_by text not null default '',
            note text not null default '',
            changed_at timestamptz not null default now()
        );
        create index if not exists ix_mapping_versions on mapping_versions (mapping_id, revision desc);

        create table if not exists mapping_tests (
            id uuid primary key default gen_random_uuid(),
            tenant_id uuid not null,
            mapping_id uuid not null references mappings(id) on delete cascade,
            name text not null,
            input text not null,
            expected text null,
            created_at timestamptz not null default now()
        );

        create table if not exists control_numbers (
            tenant_id uuid not null,
            key text not null,
            value bigint not null default 0,
            primary key (tenant_id, key)
        );

        create table if not exists alert_rules (
            id uuid primary key default gen_random_uuid(),
            tenant_id uuid not null,
            name text not null,
            kind text not null,
            channel_id uuid null references channels(id) on delete cascade,
            threshold int not null default 1,
            window_minutes int not null default 60,
            cooldown_minutes int not null default 60,
            check_cron text null,
            timezone text not null default 'UTC',
            webhook_url text null,
            emails text null,
            enabled boolean not null default true,
            last_fired_at timestamptz null,
            created_at timestamptz not null default now()
        );

        create table if not exists alert_events (
            id bigserial primary key,
            tenant_id uuid not null,
            rule_id uuid null,
            rule_name text not null,
            at timestamptz not null default now(),
            message text not null,
            delivered text not null default ''
        );
        create index if not exists ix_alert_events on alert_events (tenant_id, at desc);

        create table if not exists schedules (
            id uuid primary key default gen_random_uuid(),
            tenant_id uuid not null,
            name text not null,
            channel_id uuid not null references channels(id) on delete cascade,
            cron text not null,
            timezone text not null default 'UTC',
            enabled boolean not null default true,
            last_run_at timestamptz null,
            last_status text null,
            created_at timestamptz not null default now()
        );

        create table if not exists code_templates (
            id uuid primary key default gen_random_uuid(),
            tenant_id uuid not null,
            name text not null,
            description text not null default '',
            code text not null,
            enabled boolean not null default true,
            updated_by text not null default '',
            updated_at timestamptz not null default now(),
            unique (tenant_id, name)
        );

        create table if not exists channel_access (
            tenant_id uuid not null,
            channel_id uuid not null references channels(id) on delete cascade,
            user_id uuid not null,
            level text not null default 'view',
            primary key (channel_id, user_id)
        );

        create table if not exists source_leases (
            channel_id uuid primary key references channels(id) on delete cascade,
            node text not null,
            expires_at timestamptz not null
        );

        create table if not exists sso_pending (
            state text primary key,
            verifier text not null,
            nonce text not null,
            created_at timestamptz not null default now()
        );

        create table if not exists config_values (
            tenant_id uuid not null,
            key text not null,
            value text not null default '',
            secret boolean not null default false,
            description text not null default '',
            updated_by text not null default '',
            updated_at timestamptz not null default now(),
            primary key (tenant_id, key)
        );

        create table if not exists partner_profiles (
            id uuid primary key default gen_random_uuid(),
            tenant_id uuid not null,
            name text not null,
            format text not null,
            options text not null default '{}',
            identify_path text not null default '',
            identify_value text not null default '',
            fields text not null default '[]',
            sample text not null default '',
            updated_by text not null default '',
            updated_at timestamptz not null default now(),
            unique (tenant_id, name)
        );

        create table if not exists kb_documents (
            id uuid primary key default gen_random_uuid(),
            tenant_id uuid null,
            title text not null,
            source text not null default '',
            content text not null,
            tsv tsvector generated always as (to_tsvector('english', title || ' ' || content)) stored,
            created_at timestamptz not null default now()
        );
        create index if not exists ix_kb_tsv on kb_documents using gin (tsv);

        create table if not exists vendor_profiles (
            id uuid primary key default gen_random_uuid(),
            tenant_id uuid not null references tenants(id),
            name text not null,
            vendor text not null default '',
            document text not null default 'invoice',
            status text not null default 'DRAFT',
            draft text not null,
            draft_version int not null default 1,
            approved_version int null,
            submitted_by text null,
            submitted_at timestamptz null,
            review_note text not null default '',
            golive text not null default '{}',
            updated_by text not null default '',
            updated_at timestamptz not null default now(),
            unique (tenant_id, name)
        );
        create table if not exists vendor_profile_versions (
            id uuid primary key default gen_random_uuid(),
            tenant_id uuid not null,
            profile_id uuid not null references vendor_profiles(id) on delete cascade,
            version int not null,
            definition text not null,
            author text not null,
            approved_by text not null,
            approved_at timestamptz not null default now(),
            note text not null default '',
            unique (profile_id, version)
        );
        create table if not exists golden_files (
            id uuid primary key default gen_random_uuid(),
            tenant_id uuid not null,
            profile_id uuid not null references vendor_profiles(id) on delete cascade,
            name text not null,
            input text not null,
            expected text not null,
            source text not null default 'manual',
            explained text not null default '{}',
            created_by text not null default '',
            created_at timestamptz not null default now()
        );
        create table if not exists documents (
            id uuid primary key default gen_random_uuid(),
            tenant_id uuid not null,
            message_id uuid not null references messages(id) on delete cascade,
            channel_id uuid not null,
            profile_id uuid null,
            vendor text not null default '',
            doc_type text not null default '',
            invoice_number text not null default '',
            po_number text not null default '',
            transaction_id text not null default '',
            customer_code text not null default '',
            total numeric null,
            status text not null,
            hold_codes text not null default '',
            created_at timestamptz not null default now()
        );
        create index if not exists ix_documents_invoice on documents (tenant_id, invoice_number);
        create index if not exists ix_documents_po on documents (tenant_id, po_number);
        create index if not exists ix_documents_tx on documents (tenant_id, transaction_id);
        create index if not exists ix_documents_customer on documents (tenant_id, customer_code, created_at desc);
        create index if not exists ix_documents_message on documents (message_id);
        alter table messages add column if not exists metadata jsonb not null default '{}'::jsonb;
        create index if not exists ix_messages_metadata on messages using gin (metadata jsonb_path_ops);
        alter table message_destinations add column if not exists seq int not null default 0;
        alter table users add column if not exists totp_secret text null;
        alter table users add column if not exists totp_enabled boolean not null default false;
        alter table users add column if not exists totp_last_step bigint null;
        create table if not exists flows (
            id uuid primary key default gen_random_uuid(),
            tenant_id uuid not null references tenants(id),
            name text not null,
            partner text not null,
            document text not null default 'invoice',
            profile_id uuid null references vendor_profiles(id) on delete set null,
            test_channel_id uuid null references channels(id) on delete set null,
            prod_channel_id uuid null references channels(id) on delete set null,
            stage text not null default 'ONBOARDING',
            owner text not null default '',
            slo text not null default '{}',
            prod_overrides text not null default '{}',
            previous_prod_config text null,
            created_by text not null default '',
            updated_at timestamptz not null default now(),
            unique (tenant_id, name)
        );
        create table if not exists flow_promotions (
            id uuid primary key default gen_random_uuid(),
            tenant_id uuid not null,
            flow_id uuid not null references flows(id) on delete cascade,
            requested_by text not null,
            requested_at timestamptz not null default now(),
            status text not null default 'PENDING',
            decided_by text null,
            decided_at timestamptz null,
            note text not null default '',
            snapshot text not null,
            profile_version int null
        );
        alter table message_destinations add column if not exists response text null;
        create table if not exists message_attachments (
            id uuid primary key,
            tenant_id uuid not null,
            message_id uuid not null references messages(id) on delete cascade,
            mime_type text not null default 'application/octet-stream',
            size int not null default 0,
            content text not null,
            created_at timestamptz not null default now()
        );
        create index if not exists ix_attachments_message on message_attachments (message_id);
        create table if not exists alert_groups (
            id uuid primary key default gen_random_uuid(),
            tenant_id uuid not null references tenants(id),
            name text not null,
            description text not null default '',
            emails text not null default '',
            webhook_url text not null default '',
            updated_at timestamptz not null default now(),
            unique (tenant_id, name)
        );
        alter table alert_rules add column if not exists group_ids uuid[] not null default '{}';
        alter table alert_rules add column if not exists escalate_minutes int null;
        alter table alert_rules add column if not exists escalate_group_ids uuid[] not null default '{}';
        alter table alert_events add column if not exists acked_by text null;
        alter table alert_events add column if not exists acked_at timestamptz null;
        alter table alert_events add column if not exists ack_note text not null default '';
        alter table alert_events add column if not exists escalated_at timestamptz null;
        create table if not exists certificates (
            id uuid primary key default gen_random_uuid(),
            tenant_id uuid not null references tenants(id),
            name text not null,
            kind text not null,
            content text not null,
            password text not null default '',
            subject text not null default '',
            issuer text not null default '',
            thumbprint text not null default '',
            not_before timestamptz null,
            not_after timestamptz null,
            has_private_key boolean not null default false,
            description text not null default '',
            updated_by text not null default '',
            updated_at timestamptz not null default now(),
            unique (tenant_id, name)
        );
        create table if not exists fhir_resources (
            tenant_id uuid not null,
            channel_id uuid not null references channels(id) on delete cascade,
            resource_type text not null,
            id text not null,
            version int not null,
            current boolean not null default true,
            deleted boolean not null default false,
            content jsonb not null,
            message_id uuid null,
            updated_at timestamptz not null default now(),
            primary key (channel_id, resource_type, id, version)
        );
        create index if not exists ix_fhir_current on fhir_resources (channel_id, resource_type, updated_at desc) where current;
        create index if not exists ix_fhir_content on fhir_resources using gin (content jsonb_path_ops) where current;
        create table if not exists as2_receipts (
            id uuid primary key default gen_random_uuid(),
            tenant_id uuid not null references tenants(id),
            channel_id uuid not null,
            direction text not null,
            message_id uuid null,
            as2_message_id text not null,
            partner text not null default '',
            mic text null,
            mic_alg text not null default '',
            status text not null,
            detail text not null default '',
            mdn text null,
            created_at timestamptz not null default now(),
            updated_at timestamptz not null default now(),
            unique (tenant_id, direction, as2_message_id)
        );
        create index if not exists ix_as2_receipts_channel on as2_receipts (tenant_id, channel_id, created_at desc);
        create table if not exists x12_acks (
            id uuid primary key default gen_random_uuid(),
            tenant_id uuid not null references tenants(id),
            channel_id uuid not null,
            message_id uuid not null,
            destination text not null,
            functional_id text not null,
            sender text not null,
            receiver text not null,
            control text not null,
            transaction_count int not null default 0,
            sent_at timestamptz not null default now(),
            ack_status text null,
            ack_kind text null,
            ack_at timestamptz null,
            ack_message_id uuid null,
            ack_detail text not null default '',
            unique (tenant_id, message_id, destination, sender, receiver, functional_id, control)
        );
        create index if not exists ix_x12_acks_match on x12_acks (tenant_id, sender, receiver, functional_id, control);
        create index if not exists ix_x12_acks_waiting on x12_acks (tenant_id, sent_at) where ack_status is null;
        alter table schedules add column if not exists catch_up boolean not null default false;
        alter table schedules add column if not exists last_due_at timestamptz null;
        create table if not exists schedule_runs (
            id uuid primary key default gen_random_uuid(),
            tenant_id uuid not null references tenants(id),
            schedule_id uuid not null references schedules(id) on delete cascade,
            due_at timestamptz not null,
            started_at timestamptz not null default now(),
            node text not null default '',
            kind text not null default 'scheduled',
            result text not null default '',
            late_ms bigint not null default 0,
            unique (schedule_id, due_at)
        );
        create index if not exists ix_schedule_runs on schedule_runs (schedule_id, due_at desc);
        alter table users add column if not exists ui_color text not null default '';
        create or replace function app_tenant() returns uuid language sql stable as
            $$ select nullif(current_setting('app.tenant_id', true), '')::uuid $$;
        create or replace function app_bypass() returns boolean language sql stable as
            $$ select coalesce(current_setting('app.bypass', true), '') = 'on' $$;

        do $$
        declare t text;
        begin
            foreach t in array array['users','channels','channel_versions','messages','message_content','message_destinations','audit_log','mappings','mapping_versions','mapping_tests','control_numbers','alert_rules','alert_events','schedules','code_templates','channel_access','partner_profiles','config_values','vendor_profiles','vendor_profile_versions','golden_files','documents','flows','flow_promotions','message_attachments','alert_groups','certificates','fhir_resources','as2_receipts','x12_acks','schedule_runs'] loop
                execute format('alter table %I enable row level security', t);
                execute format('alter table %I force row level security', t);
                execute format('drop policy if exists tenant_isolation on %I', t);
                execute format('create policy tenant_isolation on %I using (app_bypass() or tenant_id = app_tenant()) with check (app_bypass() or tenant_id = app_tenant())', t);
            end loop;
            alter table kb_documents enable row level security;
            alter table kb_documents force row level security;
            drop policy if exists kb_read on kb_documents;
            drop policy if exists kb_write on kb_documents;
            create policy kb_read on kb_documents for select using (app_bypass() or tenant_id is null or tenant_id = app_tenant());
            create policy kb_write on kb_documents for all using (app_bypass() or tenant_id = app_tenant()) with check (app_bypass() or tenant_id = app_tenant());
            alter table tenants enable row level security;
            alter table tenants force row level security;
            drop policy if exists tenant_isolation on tenants;
            create policy tenant_isolation on tenants using (app_bypass() or id = app_tenant()) with check (app_bypass());
        end $$;
        """;
}
