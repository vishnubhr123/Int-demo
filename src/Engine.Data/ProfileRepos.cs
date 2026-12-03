using Dapper;
namespace Engine.Data;

public sealed class VendorProfileRow
{
    public Guid Id { get; set; }
    public Guid TenantId { get; set; }
    public string Name { get; set; } = "";
    public string Vendor { get; set; } = "";
    public string Document { get; set; } = "";
    /// <summary>DRAFT, IN_REVIEW or APPROVED (the draft equals the approved version).</summary>
    public string Status { get; set; } = "DRAFT";
    public string Draft { get; set; } = "{}";
    public int DraftVersion { get; set; }
    public int? ApprovedVersion { get; set; }
    public string? SubmittedBy { get; set; }
    public DateTime? SubmittedAt { get; set; }
    public string ReviewNote { get; set; } = "";
    /// <summary>Go/no-go checklist (JSON): shadow start, business owner sign-off, rollback.</summary>
    public string Golive { get; set; } = "{}";
    public string UpdatedBy { get; set; } = "";
    public DateTime UpdatedAt { get; set; }
}

public sealed class ProfileVersionRow
{
    public Guid Id { get; set; }
    public Guid ProfileId { get; set; }
    public int Version { get; set; }
    public string Definition { get; set; } = "";
    public string Author { get; set; } = "";
    public string ApprovedBy { get; set; } = "";
    public DateTime ApprovedAt { get; set; }
    public string Note { get; set; } = "";
}

public sealed class GoldenFileRow
{
    public Guid Id { get; set; }
    public Guid ProfileId { get; set; }
    public string Name { get; set; } = "";
    public string Input { get; set; } = "";
    public string Expected { get; set; } = "[]";
    public string Source { get; set; } = "manual";
    public string Explained { get; set; } = "{}";
    public string CreatedBy { get; set; } = "";
    public DateTime CreatedAt { get; set; }
}

public sealed class DocumentRow
{
    public Guid Id { get; set; }
    public Guid MessageId { get; set; }
    public Guid ChannelId { get; set; }
    public string ChannelName { get; set; } = "";
    public Guid? ProfileId { get; set; }
    public string Vendor { get; set; } = "";
    public string DocType { get; set; } = "";
    public string InvoiceNumber { get; set; } = "";
    public string PoNumber { get; set; } = "";
    public string TransactionId { get; set; } = "";
    public string CustomerCode { get; set; } = "";
    public decimal? Total { get; set; }
    public string Status { get; set; } = "";
    public string HoldCodes { get; set; } = "";
    public string MessageStatus { get; set; } = "";
    public DateTime CreatedAt { get; set; }
}

/// <summary>
/// Vendor profiles with four-eyes review: the author saves a draft and submits it; a different person approves exactly that draft
/// (approval cannot change a parameter) and it becomes a numbered version. Channels only ever run approved versions.
/// </summary>
public sealed class VendorProfileRepo(Db db)
{
    private const string Cols = "id, tenant_id, name, vendor, document, status, draft, draft_version, approved_version, submitted_by, submitted_at, review_note, golive, updated_by, updated_at";

    public async Task<List<VendorProfileRow>> ListAsync(Guid tenantId, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return (await c.QueryAsync<VendorProfileRow>($"select {Cols} from vendor_profiles order by name")).ToList();
    }

    public async Task<VendorProfileRow?> GetAsync(Guid tenantId, Guid id, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.QuerySingleOrDefaultAsync<VendorProfileRow>($"select {Cols} from vendor_profiles where id=@id", new { id });
    }

    public async Task<VendorProfileRow> CreateAsync(Guid tenantId, string name, string vendor, string document, string draft, string by, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.QuerySingleAsync<VendorProfileRow>(
            $"insert into vendor_profiles(tenant_id, name, vendor, document, draft, updated_by) values (@tenantId, @name, @vendor, @document, @draft, @by) returning {Cols}",
            new { tenantId, name, vendor, document, draft, by });
    }

    /// <summary>Saving changes the draft; a profile in review goes back to draft (the reviewer must look again).</summary>
    public async Task<VendorProfileRow?> SaveDraftAsync(Guid tenantId, Guid id, string name, string vendor, string draft, string by, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.QuerySingleOrDefaultAsync<VendorProfileRow>(
            $"""
            update vendor_profiles set name=@name, vendor=@vendor,
              draft_version = case when draft = @draft then draft_version else draft_version + 1 end,
              status = case when draft = @draft then status else 'DRAFT' end,
              submitted_by = case when draft = @draft then submitted_by else null end,
              draft=@draft, updated_by=@by, updated_at=now()
            where id=@id returning {Cols}
            """, new { id, name, vendor, draft, by });
    }

    public async Task<VendorProfileRow?> SubmitAsync(Guid tenantId, Guid id, string by, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.QuerySingleOrDefaultAsync<VendorProfileRow>(
            $"update vendor_profiles set status='IN_REVIEW', submitted_by=@by, submitted_at=now(), review_note='' where id=@id and status='DRAFT' returning {Cols}", new { id, by });
    }

    /// <summary>Approves the draft the reviewer looked at (by its draft number). Returns the new version, or null when the draft changed meanwhile.</summary>
    public async Task<int?> ApproveAsync(Guid tenantId, Guid id, int draftVersion, string by, string note, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        await using var tx = await c.BeginTransactionAsync(ct);
        var row = await c.QuerySingleOrDefaultAsync<VendorProfileRow>($"select {Cols} from vendor_profiles where id=@id for update", new { id }, tx);
        if (row is null || row.Status != "IN_REVIEW" || row.DraftVersion != draftVersion) return null;
        var version = (await c.ExecuteScalarAsync<int?>("select max(version) from vendor_profile_versions where profile_id=@id", new { id }, tx) ?? 0) + 1;
        await c.ExecuteAsync("insert into vendor_profile_versions(tenant_id, profile_id, version, definition, author, approved_by, note) values (@tenantId, @id, @version, @draft, @author, @by, @note)",
            new { tenantId, id, version, draft = row.Draft, author = row.SubmittedBy ?? row.UpdatedBy, by, note }, tx);
        await c.ExecuteAsync("update vendor_profiles set status='APPROVED', approved_version=@version, review_note=@note where id=@id", new { id, version, note }, tx);
        await tx.CommitAsync(ct);
        return version;
    }

    public async Task<VendorProfileRow?> SendBackAsync(Guid tenantId, Guid id, string note, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.QuerySingleOrDefaultAsync<VendorProfileRow>($"update vendor_profiles set status='DRAFT', review_note=@note, submitted_by=null where id=@id and status='IN_REVIEW' returning {Cols}", new { id, note });
    }

    public async Task<List<ProfileVersionRow>> VersionsAsync(Guid tenantId, Guid id, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return (await c.QueryAsync<ProfileVersionRow>("select id, profile_id, version, definition, author, approved_by, approved_at, note from vendor_profile_versions where profile_id=@id order by version desc", new { id })).ToList();
    }

    /// <summary>The approved definition a channel runs (latest approved version).</summary>
    public async Task<(string Definition, int Version, string Name)?> ApprovedAsync(Guid tenantId, Guid id, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        var r = await c.QuerySingleOrDefaultAsync<(string, int, string)?>(
            "select v.definition, v.version, p.name from vendor_profiles p join vendor_profile_versions v on v.profile_id = p.id and v.version = p.approved_version where p.id=@id", new { id });
        return r;
    }

    public async Task SetGoliveAsync(Guid tenantId, Guid id, string golive, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        await c.ExecuteAsync("update vendor_profiles set golive=@golive where id=@id", new { id, golive });
    }

    public async Task<bool> DeleteAsync(Guid tenantId, Guid id, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.ExecuteAsync("delete from vendor_profiles where id=@id", new { id }) > 0;
    }

    // ---- golden files ----

    public async Task<List<GoldenFileRow>> GoldenAsync(Guid tenantId, Guid profileId, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return (await c.QueryAsync<GoldenFileRow>("select id, profile_id, name, input, expected, source, explained, created_by, created_at from golden_files where profile_id=@profileId order by created_at", new { profileId })).ToList();
    }

    public async Task<GoldenFileRow> AddGoldenAsync(Guid tenantId, Guid profileId, string name, string input, string expected, string source, string by, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.QuerySingleAsync<GoldenFileRow>(
            "insert into golden_files(tenant_id, profile_id, name, input, expected, source, created_by) values (@tenantId, @profileId, @name, @input, @expected, @source, @by) returning id, profile_id, name, input, expected, source, explained, created_by, created_at",
            new { tenantId, profileId, name, input, expected, source, by });
    }

    public async Task<bool> ExplainAsync(Guid tenantId, Guid goldenId, string explained, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.ExecuteAsync("update golden_files set explained=@explained where id=@goldenId", new { goldenId, explained }) > 0;
    }

    public async Task<bool> DeleteGoldenAsync(Guid tenantId, Guid goldenId, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.ExecuteAsync("delete from golden_files where id=@goldenId", new { goldenId }) > 0;
    }
}

/// <summary>Every business document a channel produced, so it can be found by PO, invoice, vendor or customer.</summary>
public sealed class DocumentRepo(Db db)
{
    public async Task AddAsync(Guid tenantId, IEnumerable<DocumentRow> rows, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        await c.ExecuteAsync(
            """
            insert into documents(tenant_id, message_id, channel_id, profile_id, vendor, doc_type, invoice_number, po_number, transaction_id, customer_code, total, status, hold_codes)
            values (@TenantId, @MessageId, @ChannelId, @ProfileId, @Vendor, @DocType, @InvoiceNumber, @PoNumber, @TransactionId, @CustomerCode, @Total, @Status, @HoldCodes)
            """, rows.Select(r => new { TenantId = tenantId, r.MessageId, r.ChannelId, r.ProfileId, r.Vendor, r.DocType, r.InvoiceNumber, r.PoNumber, r.TransactionId, r.CustomerCode, r.Total, r.Status, r.HoldCodes }));
    }

    /// <summary>Documents whose invoice, PO, transaction id, vendor or customer contains the text; newest first.</summary>
    public async Task<List<DocumentRow>> SearchAsync(Guid tenantId, string q, int limit = 100, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        var like = "%" + q.Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_") + "%";
        return (await c.QueryAsync<DocumentRow>(
            """
            select d.id, d.message_id, d.channel_id, ch.name as channel_name, d.profile_id, d.vendor, d.doc_type, d.invoice_number, d.po_number, d.transaction_id,
                   d.customer_code, d.total, d.status, d.hold_codes, m.status as message_status, d.created_at
            from documents d join messages m on m.id = d.message_id join channels ch on ch.id = d.channel_id
            where d.invoice_number ilike @like or d.po_number ilike @like or d.transaction_id ilike @like or d.vendor ilike @like or d.customer_code ilike @like
            order by d.created_at desc limit @limit
            """, new { like, limit })).ToList();
    }

    public async Task<List<DocumentRow>> ForMessageAsync(Guid tenantId, Guid messageId, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return (await c.QueryAsync<DocumentRow>(
            """
            select d.id, d.message_id, d.channel_id, '' as channel_name, d.profile_id, d.vendor, d.doc_type, d.invoice_number, d.po_number, d.transaction_id,
                   d.customer_code, d.total, d.status, d.hold_codes, '' as message_status, d.created_at
            from documents d where d.message_id = @messageId order by d.invoice_number
            """, new { messageId })).ToList();
    }

    /// <summary>Was this vendor's invoice number already delivered (or is it waiting) under this profile?</summary>
    public async Task<bool> SeenAsync(Guid tenantId, Guid profileId, string invoiceNumber, Guid exceptMessage, CancellationToken ct = default)
    {
        await using var c = await db.OpenTenantAsync(tenantId, ct);
        return await c.ExecuteScalarAsync<bool>(
            "select exists(select 1 from documents d join messages m on m.id = d.message_id where d.profile_id=@profileId and d.invoice_number=@invoiceNumber and d.message_id <> @exceptMessage and d.status='READY' and m.status not in ('ERROR','REJECTED'))",
            new { profileId, invoiceNumber, exceptMessage });
    }
}
