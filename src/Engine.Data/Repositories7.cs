using Dapper;

namespace Engine.Data;

public sealed class AttachmentRow
{
    public Guid Id { get; set; }
    public Guid MessageId { get; set; }
    public string MimeType { get; set; } = "";
    public int Size { get; set; }
    public DateTime CreatedAt { get; set; }
}

/// <summary>Attachments taken out of messages by the attachment handler. Removed with their message.</summary>
public sealed class AttachmentRepo(Db db, IBlobStore? blobs = null, BlobOptions? blobOptions = null)
{
    public async Task AddAsync(Guid tenantId, Guid messageId, IEnumerable<(Guid Id, string MimeType, string Content)> items, CancellationToken ct = default)
    {
        var list = items.ToList();
        if (list.Count == 0) return;
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        foreach (var a in list)
        {
            var packed = await Blob.PackAsync(blobs, blobOptions, tenantId, a.Content, ct);
            await c.ExecuteAsync("insert into message_attachments(id, tenant_id, message_id, mime_type, size, content) values (@Id, @tenantId, @messageId, @MimeType, @size, @packed)",
                new { a.Id, tenantId, messageId, a.MimeType, size = a.Content.Length, packed });
        }
    }

    public async Task<List<AttachmentRow>> ListAsync(Guid tenantId, Guid messageId, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return (await c.QueryAsync<AttachmentRow>("select id, message_id, mime_type, size, created_at from message_attachments where message_id=@messageId order by created_at", new { messageId })).ToList();
    }

    /// <summary>One attachment with its content and the channel of its message (for the access check).</summary>
    public async Task<(AttachmentRow Row, Guid ChannelId, string Content)?> GetAsync(Guid tenantId, Guid id, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        var r = await c.QuerySingleOrDefaultAsync<(Guid Id, Guid MessageId, string MimeType, int Size, DateTime CreatedAt, Guid ChannelId, string Content)?>(
            "select a.id, a.message_id, a.mime_type, a.size, a.created_at, m.channel_id, a.content from message_attachments a join messages m on m.id = a.message_id where a.id=@id", new { id });
        if (r is not { } x) return null;
        return (new AttachmentRow { Id = x.Id, MessageId = x.MessageId, MimeType = x.MimeType, Size = x.Size, CreatedAt = x.CreatedAt }, x.ChannelId, await Blob.UnpackAsync(blobs, tenantId, x.Content, ct));
    }

    /// <summary>
    /// Content of the given attachments (for putting them back before sending). Looked up by id within the tenant, so a message
    /// reprocessed from the console (a new message whose content still holds the tokens) finds the original's attachments.
    /// </summary>
    public async Task<Dictionary<Guid, string>> ContentsAsync(Guid tenantId, Guid messageId, Guid[] ids, CancellationToken ct = default)
    {
        var map = new Dictionary<Guid, string>();
        if (ids.Length == 0) return map;
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        foreach (var (id, content) in await c.QueryAsync<(Guid, string)>("select id, content from message_attachments where id = any(@ids)", new { ids }))
            map[id] = await Blob.UnpackAsync(blobs, tenantId, content, ct);
        return map;
    }
}

public sealed class CertificateRow
{
    public Guid Id { get; set; }
    public Guid TenantId { get; set; }
    public string Name { get; set; } = "";
    /// <summary>client (PFX with private key, for mutual TLS) or ca (PEM, a certificate authority to trust).</summary>
    public string Kind { get; set; } = "";
    public string Content { get; set; } = "";
    public string Password { get; set; } = "";
    public string Subject { get; set; } = "";
    public string Issuer { get; set; } = "";
    public string Thumbprint { get; set; } = "";
    public DateTime? NotBefore { get; set; }
    public DateTime? NotAfter { get; set; }
    public bool HasPrivateKey { get; set; }
    public string Description { get; set; } = "";
    public string UpdatedBy { get; set; } = "";
    public DateTime UpdatedAt { get; set; }
}

/// <summary>Certificate store (Mirth SSL Manager): certificates kept once per tenant and used by name in connectors.</summary>
public sealed class CertificateRepo(Db db)
{
    private const string Cols = "id, tenant_id, name, kind, content, password, subject, issuer, thumbprint, not_before, not_after, has_private_key, description, updated_by, updated_at";
    public async Task<List<CertificateRow>> ListAsync(Guid tenantId, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return (await c.QueryAsync<CertificateRow>($"select {Cols} from certificates order by name")).Select(Opened).ToList();
    }
    // the private key (PFX) and its password are sealed at rest when encryption of stored secrets is on
    private static CertificateRow Opened(CertificateRow r) { r.Content = Engine.Core.SecretBox.Open(r.Content); r.Password = Engine.Core.SecretBox.Open(r.Password); return r; }
    public async Task<CertificateRow?> GetByNameAsync(Guid tenantId, string name, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        var r = await c.QuerySingleOrDefaultAsync<CertificateRow>($"select {Cols} from certificates where lower(name)=lower(@name)", new { name });
        return r is null ? null : Opened(r);
    }
    public async Task<CertificateRow> SaveAsync(Guid tenantId, CertificateRow r, string by, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        var p = new { tenantId, r.Id, r.Name, r.Kind, Content = r.HasPrivateKey ? Engine.Core.SecretBox.Seal(r.Content) : r.Content, Password = Engine.Core.SecretBox.Seal(r.Password), r.Subject, r.Issuer, r.Thumbprint, r.NotBefore, r.NotAfter, r.HasPrivateKey, r.Description, by };
        if (r.Id == Guid.Empty)
            return Opened(await c.QuerySingleAsync<CertificateRow>(
                $"""
                insert into certificates(tenant_id, name, kind, content, password, subject, issuer, thumbprint, not_before, not_after, has_private_key, description, updated_by)
                values (@tenantId, @Name, @Kind, @Content, @Password, @Subject, @Issuer, @Thumbprint, @NotBefore, @NotAfter, @HasPrivateKey, @Description, @by) returning {Cols}
                """, p));
        return Opened(await c.QuerySingleAsync<CertificateRow>(
            $"""
            update certificates set name=@Name, kind=@Kind, content=@Content, password=@Password, subject=@Subject, issuer=@Issuer, thumbprint=@Thumbprint,
              not_before=@NotBefore, not_after=@NotAfter, has_private_key=@HasPrivateKey, description=@Description, updated_by=@by, updated_at=now()
            where id=@Id returning {Cols}
            """, p));
    }
    public async Task<bool> DeleteAsync(Guid tenantId, Guid id, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.ExecuteAsync("delete from certificates where id=@id", new { id }) > 0;
    }
    /// <summary>Stamp that changes whenever a certificate changes, so running channels pick up a renewed certificate.</summary>
    public async Task<Dictionary<Guid, string>> AllStampsAsync(CancellationToken ct = default)
    {
        await using var c = await db.OpenSystemAsync(ct);
        return (await c.QueryAsync<(Guid TenantId, string Stamp)>("select tenant_id, count(*)::text || ':' || extract(epoch from max(updated_at))::text from certificates group by tenant_id"))
            .ToDictionary(x => x.TenantId, x => x.Stamp);
    }
}

public sealed class FhirResourceRow
{
    public string ResourceType { get; set; } = "";
    public string Id { get; set; } = "";
    public int Version { get; set; }
    public bool Deleted { get; set; }
    public string Content { get; set; } = "{}";
    public DateTime UpdatedAt { get; set; }
}

/// <summary>Resources received by a FHIR Listener, kept with their versions so clients can read, search and see history.</summary>
public sealed class FhirRepo(Db db)
{
    private const string Cols = "resource_type, id, version, deleted, content::text as content, updated_at";

    /// <summary>Stores a new version and returns its number. The previous version stops being current.</summary>
    public async Task<int> SaveAsync(Guid tenantId, Guid channelId, string type, string id, string json, Guid? messageId, bool deleted = false, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        await using var tx = await c.BeginTransactionAsync(ct);
        // one writer per resource at a time
        await c.ExecuteAsync("select pg_advisory_xact_lock(hashtext(@k))", new { k = $"{channelId}/{type}/{id}" }, tx);
        var version = await c.ExecuteScalarAsync<int>("select coalesce(max(version), 0) + 1 from fhir_resources where channel_id=@channelId and resource_type=@type and id=@id", new { channelId, type, id }, tx);
        await c.ExecuteAsync("update fhir_resources set current=false where channel_id=@channelId and resource_type=@type and id=@id and current", new { channelId, type, id }, tx);
        await c.ExecuteAsync(
            "insert into fhir_resources(tenant_id, channel_id, resource_type, id, version, current, deleted, content, message_id) values (@tenantId, @channelId, @type, @id, @version, true, @deleted, @json::jsonb, @messageId)",
            new { tenantId, channelId, type, id, version, deleted, json, messageId }, tx);
        await tx.CommitAsync(ct);
        return version;
    }

    public async Task<FhirResourceRow?> ReadAsync(Guid tenantId, Guid channelId, string type, string id, int? version = null, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.QuerySingleOrDefaultAsync<FhirResourceRow>(
            version is null
                ? $"select {Cols} from fhir_resources where channel_id=@channelId and resource_type=@type and id=@id and current"
                : $"select {Cols} from fhir_resources where channel_id=@channelId and resource_type=@type and id=@id and version=@version",
            new { channelId, type, id, version });
    }

    public async Task<List<FhirResourceRow>> HistoryAsync(Guid tenantId, Guid channelId, string type, string id, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return (await c.QueryAsync<FhirResourceRow>($"select {Cols} from fhir_resources where channel_id=@channelId and resource_type=@type and id=@id order by version desc limit 100", new { channelId, type, id })).ToList();
    }

    /// <summary>
    /// Search over current, not deleted resources. Each filter is (JSON path, value, exact): the value must equal, or start with
    /// (case-insensitive) the text found at that path; arrays anywhere on the path are searched.
    /// </summary>
    public async Task SaveContentAsync(Guid tenantId, Guid channelId, string type, string id, int version, string json, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        await c.ExecuteAsync("update fhir_resources set content=@json::jsonb where channel_id=@channelId and resource_type=@type and id=@id and version=@version", new { channelId, type, id, version, json });
    }

    public async Task<(List<FhirResourceRow> Items, long Total)> SearchAsync(Guid tenantId, Guid channelId, string type, IReadOnlyList<(string[][] Paths, string Value, bool Exact)> filters,
        string? id, DateTime? updatedFrom, DateTime? updatedTo, int count, int offset, CancellationToken ct = default)
    {
        var where = new List<string> { "channel_id=@channelId", "resource_type=@type", "current", "not deleted" };
        var p = new DynamicParameters();
        p.Add("channelId", channelId); p.Add("type", type);
        if (id is not null) { where.Add("id = any(@ids)"); p.Add("ids", id.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)); }
        if (updatedFrom is { } f) { where.Add("updated_at >= @uf"); p.Add("uf", f); }
        if (updatedTo is { } t) { where.Add("updated_at <= @ut"); p.Add("ut", t); }
        for (var i = 0; i < filters.Count; i++)
        {
            var (paths, value, exact) = filters[i];
            // a search value can be several, comma separated (OR); a parameter can look in several places (OR)
            var values = value.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).Take(20).ToArray();
            p.Add($"v{i}", exact ? values : values.Select(v => v.ToLowerInvariant().Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_") + "%").ToArray());
            var alts = new List<string>();
            for (var j = 0; j < paths.Length; j++)
            {
                // "[*]" after every step: matches whether the step is an object or an array
                var jp = "strict $" + string.Concat(paths[j].Select(s => ".\"" + s.Replace("\\", "").Replace("\"", "") + "\"[*]"));
                p.Add($"jp{i}_{j}", jp.Replace("strict ", "lax "));
                alts.Add(exact
                    ? $"exists (select 1 from jsonb_path_query(content, @jp{i}_{j}::jsonpath) v where v #>> '{{}}' = any(@v{i}))"
                    : $"exists (select 1 from jsonb_path_query(content, @jp{i}_{j}::jsonpath) v where lower(v #>> '{{}}') like any(@v{i}))");
            }
            where.Add("(" + string.Join(" or ", alts) + ")");
        }
        p.Add("count", Math.Clamp(count, 1, 200)); p.Add("offset", Math.Max(0, offset));
        var w = string.Join(" and ", where);
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        var total = await c.ExecuteScalarAsync<long>($"select count(*) from fhir_resources where {w}", p);
        var items = (await c.QueryAsync<FhirResourceRow>($"select {Cols} from fhir_resources where {w} order by updated_at desc, id limit @count offset @offset", p)).ToList();
        return (items, total);
    }
}

/// <summary>Per-user background colour of the console (Mirth: per-user background colour, used to tell test and production apart).</summary>
public sealed class UserColorRepo(Db db)
{
    public async Task<string> GetAsync(Guid tenantId, Guid userId, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.ExecuteScalarAsync<string>("select ui_color from users where id=@userId", new { userId }) ?? "";
    }
    public async Task SetAsync(Guid tenantId, Guid userId, string color, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        await c.ExecuteAsync("update users set ui_color=@color where id=@userId", new { userId, color });
    }
}
