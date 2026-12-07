using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Text.RegularExpressions;
using Engine.Api.Auth;
using Engine.Core;
using Engine.Data;
using Engine.Runtime.Connectors;
using Engine.Runtime.Engine;

namespace Engine.Api.Endpoints;

public sealed record CertificateRequest(string Name, string Kind, string? Content, string? Password, string? Description);
public sealed record ColorRequest(string? Color);

/// <summary>Certificate store, message attachments and the per-user background colour.</summary>
public static partial class ExtrasEndpoints
{
    [GeneratedRegex("^(#[0-9a-fA-F]{6})?$")] private static partial Regex Color();

    private static object Dto(CertificateRow c, IEnumerable<string> usedBy) => new
    {
        c.Id, c.Name, c.Kind, c.Subject, c.Issuer, c.Thumbprint, c.NotBefore, c.NotAfter, c.HasPrivateKey, c.Description, c.UpdatedBy, c.UpdatedAt,
        expiresInDays = c.NotAfter is { } na ? (int)Math.Floor((na - DateTime.UtcNow).TotalDays) : (int?)null,
        usedBy
    };

    /// <summary>Channels whose connectors name the certificate.</summary>
    private static List<string> UsedBy(IEnumerable<ChannelRow> channels, string name) => channels
        .Where(ch => { var cfg = ch.ParseConfig(); return new ConnectorConfig[] { cfg.Source }.Concat(cfg.Destinations).Any(c => new[] { "clientCertificateName", "trustedCaName", "as2OwnCertificateName", "as2PartnerCertificateName" }.Any(k => string.Equals(c.Get(k), name, StringComparison.OrdinalIgnoreCase))); })
        .Select(ch => ch.Name).ToList();

    /// <summary>Opens the certificate to check it and to read its subject, issuer and dates.</summary>
    private static (CertificateRow? Row, string? Error) Inspect(string kind, string content, string password)
    {
        try
        {
            X509Certificate2 cert;
            var hasKey = false;
            if (kind == "client")
            {
                cert = Tls.LoadPfx(content, password);
                hasKey = cert.HasPrivateKey;
                if (!hasKey) { cert.Dispose(); return (null, "This file has no private key, so it cannot be used as a client certificate. Export it as PFX with the private key."); }
            }
            else
            {
                var all = Tls.LoadPem(content);
                cert = all[0];
            }
            using (cert)
                return (new CertificateRow
                {
                    Kind = kind, Content = content.Trim(), Password = password, Subject = cert.Subject, Issuer = cert.Issuer, Thumbprint = cert.Thumbprint,
                    NotBefore = cert.NotBefore.ToUniversalTime(), NotAfter = cert.NotAfter.ToUniversalTime(), HasPrivateKey = hasKey
                }, null);
        }
        catch (ArgumentException ex) { return (null, ex.Message); }
        catch (CryptographicException ex) { return (null, "The certificate could not be read: " + ex.Message); }
    }

    public static void Map(WebApplication app)
    {
        // ---- certificate store (Mirth SSL Manager) ----
        var cg = app.MapGroup("/api/certificates").RequireAuthorization(Policies.Viewer);
        cg.MapGet("", async (HttpContext http, CertificateRepo repo, ChannelRepo channels) =>
        {
            var tid = http.TenantId();
            var list = await channels.ListAsync(tid);
            return Results.Ok((await repo.ListAsync(tid)).Select(c => Dto(c, UsedBy(list, c.Name))));
        });
        async Task<IResult> Save(Guid id, CertificateRequest req, HttpContext http, CertificateRepo repo, ChannelRepo channels, AuditRepo audit, EngineManager engine)
        {
            if (string.IsNullOrWhiteSpace(req.Name) || req.Name.Length > 100 || !Regex.IsMatch(req.Name.Trim(), @"^[\w .\-]+$")) return Results.BadRequest(new { error = "Name: letters, digits, spaces, '.', '-' and '_' (max 100)." });
            if (req.Kind is not ("client" or "ca")) return Results.BadRequest(new { error = "Kind is client (PFX with private key) or ca (a CA certificate in PEM)." });
            var tid = http.TenantId();
            var existing = id == Guid.Empty ? null : (await repo.ListAsync(tid)).FirstOrDefault(c => c.Id == id);
            if (id != Guid.Empty && existing is null) return Results.NotFound();
            var content = string.IsNullOrWhiteSpace(req.Content) ? existing?.Content : req.Content;
            if (string.IsNullOrWhiteSpace(content)) return Results.BadRequest(new { error = req.Kind == "client" ? "Upload the PFX file." : "Paste the CA certificate (PEM)." });
            if (content.Length > 200_000) return Results.BadRequest(new { error = "The certificate is too large." });
            var password = req.Password == SecretMasker.Mask || (req.Password is null && existing is not null) ? existing?.Password ?? "" : req.Password ?? "";
            var (row, error) = Inspect(req.Kind, content, password);
            if (row is null) return Results.BadRequest(new { error });
            row.Id = id; row.Name = req.Name.Trim(); row.Description = req.Description?.Trim() ?? "";
            try
            {
                var saved = await repo.SaveAsync(tid, row, http.Email());
                await audit.WriteAsync(tid, http.UserId(), http.Email(), id == Guid.Empty ? "certificate.added" : "certificate.replaced", "certificate", saved.Id.ToString(), new { saved.Name, saved.Subject, saved.Thumbprint, saved.NotAfter }, http.Ip());
                var all = await channels.ListAsync(tid);
                // channels read certificates when they start: restart the running ones that use a replaced certificate
                if (id != Guid.Empty)
                {
                    var users = all.Where(ch => UsedBy([ch], saved.Name).Count > 0 || (existing is not null && UsedBy([ch], existing.Name).Count > 0)).Select(ch => ch.Id);
                    await engine.RestartChannelsAsync(tid, users);
                }
                var dto = Dto(saved, UsedBy(all, saved.Name));
                return id == Guid.Empty ? Results.Created($"/api/certificates/{saved.Id}", dto) : Results.Ok(dto);
            }
            catch (Npgsql.PostgresException ex) when (ex.SqlState == Npgsql.PostgresErrorCodes.UniqueViolation) { return Results.Conflict(new { error = "A certificate with this name already exists." }); }
        }
        cg.MapPost("", (CertificateRequest req, HttpContext http, CertificateRepo repo, ChannelRepo channels, AuditRepo audit, EngineManager engine) => Save(Guid.Empty, req, http, repo, channels, audit, engine)).RequireAuthorization(Policies.Admin);
        cg.MapPut("/{id:guid}", (Guid id, CertificateRequest req, HttpContext http, CertificateRepo repo, ChannelRepo channels, AuditRepo audit, EngineManager engine) => Save(id, req, http, repo, channels, audit, engine)).RequireAuthorization(Policies.Admin);
        cg.MapDelete("/{id:guid}", async (Guid id, HttpContext http, CertificateRepo repo, ChannelRepo channels, AuditRepo audit) =>
        {
            var tid = http.TenantId();
            var cert = (await repo.ListAsync(tid)).FirstOrDefault(c => c.Id == id);
            if (cert is null) return Results.NotFound();
            var used = UsedBy(await channels.ListAsync(tid), cert.Name);
            if (used.Count > 0) return Results.Conflict(new { error = "These channels use this certificate: " + string.Join(", ", used) + ". Change them first.", usedBy = used });
            await repo.DeleteAsync(tid, id);
            await audit.WriteAsync(tid, http.UserId(), http.Email(), "certificate.deleted", "certificate", id.ToString(), new { cert.Name }, http.Ip());
            return Results.NoContent();
        }).RequireAuthorization(Policies.Admin);

        // ---- attachments (attachment handler) ----
        app.MapGet("/api/attachments/{id:guid}", async (Guid id, bool? download, HttpContext http, AttachmentRepo repo, ChannelAccessRepo access, AuditRepo audit) =>
        {
            var tid = http.TenantId();
            var a = await repo.GetAsync(tid, id);
            if (a is null || !(await access.DeniedAsync(http)).CanView(a.Value.ChannelId)) return Results.NotFound();
            await audit.WriteAsync(tid, http.UserId(), http.Email(), "attachment.viewed", "attachment", id.ToString(), new { a.Value.Row.MessageId }, http.Ip());
            var bytes = AttachmentHandler.Bytes(a.Value.Content);
            var ext = a.Value.Row.MimeType switch { "application/pdf" => ".pdf", "image/png" => ".png", "image/jpeg" => ".jpg", "text/plain" => ".txt", _ => ".bin" };
            // shown inline only for types a browser displays safely; anything else is a download
            var inline = download != true && a.Value.Row.MimeType is "application/pdf" or "image/png" or "image/jpeg" or "text/plain";
            http.Response.Headers.XContentTypeOptions = "nosniff";
            http.Response.Headers.ContentSecurityPolicy = "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox";
            return Results.File(bytes, inline ? a.Value.Row.MimeType : "application/octet-stream", inline ? null : $"attachment-{id:N}{ext}");
        }).RequireAuthorization(Policies.Viewer);

        // ---- per-user background colour ----
        app.MapGet("/api/me/color", async (HttpContext http, UserColorRepo repo) => Results.Ok(new { color = await repo.GetAsync(http.TenantId(), http.UserId()) })).RequireAuthorization();
        app.MapPut("/api/me/color", async (ColorRequest req, HttpContext http, UserColorRepo repo) =>
        {
            var c = (req.Color ?? "").Trim();
            if (!Color().IsMatch(c)) return Results.BadRequest(new { error = "Choose a colour like #1f2d4a, or none." });
            await repo.SetAsync(http.TenantId(), http.UserId(), c.ToLowerInvariant());
            return Results.Ok(new { color = c.ToLowerInvariant() });
        }).RequireAuthorization();
    }
}
