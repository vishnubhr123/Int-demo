using System.Text;
using Engine.Api.Auth;
using Engine.Core;
using Engine.Data;
using Engine.Runtime.Connectors;
using Engine.Runtime.Engine;
namespace Engine.Api.Endpoints;
/// <summary>
/// AS2: POST /as2/{channel id} receives a partner's message (AS2 Listener source) and answers with a receipt;
/// POST /as2/{channel id}/mdn receives an asynchronous receipt for a message an AS2 Sender destination of that channel sent;
/// GET /api/as2/receipts lists messages and receipts.
/// </summary>
public static class As2Endpoints
{
    public static void Map(WebApplication app)
    {
        app.MapPost("/as2/{channelId:guid}", async (Guid channelId, HttpRequest req, EngineManager engine, EngineOptions opts, IAs2ReceiptStore store, As2ReceiptRepo repo, ILoggerFactory lf, CancellationToken ct) =>
        {
            var rt = engine.Get(channelId);
            if (rt?.Source is not HttpSource src || !rt.Config.Source.Type.Equals("as2", StringComparison.OrdinalIgnoreCase)) return Results.NotFound();
            if (await ClientCertGate.ProblemAsync(req.HttpContext, src, channelId) is { } mtls) return Results.Json(new { error = "Client certificate refused: " + mtls }, statusCode: 403);
            var cfg = rt.Config.Source;
            if (req.ContentLength > opts.MaxMessageBytes) return Results.StatusCode(StatusCodes.Status413PayloadTooLarge);
            if (req.HttpContext.Features.Get<Microsoft.AspNetCore.Http.Features.IHttpMaxRequestBodySizeFeature>() is { IsReadOnly: false } limit) limit.MaxRequestBodySize = opts.MaxMessageBytes;
            var from = As2.UnquoteId(req.Headers["AS2-From"].FirstOrDefault());
            var to = As2.UnquoteId(req.Headers["AS2-To"].FirstOrDefault());
            var messageId = (req.Headers["Message-ID"].FirstOrDefault() ?? "").Trim();
            if (messageId.Length == 0 || from.Length == 0 || to.Length == 0) return Results.Text("Missing AS2-From, AS2-To or Message-ID.", statusCode: 400);
            if (!to.Equals(cfg.Get("as2Id"), StringComparison.Ordinal)) return Results.Text("Unknown AS2-To.", statusCode: 403);
            if (!from.Equals(cfg.Get("partnerAs2Id"), StringComparison.Ordinal)) return Results.Text("Unknown AS2-From.", statusCode: 403);
            using var ms = new MemoryStream();
            await req.Body.CopyToAsync(ms, ct);
            if (ms.Length > opts.MaxMessageBytes) return Results.StatusCode(StatusCodes.Status413PayloadTooLarge);

            var log = lf.CreateLogger("AS2");
            var (own, partner) = As2Http.Certificates(cfg);
            var (signedReceipt, micAlg) = As2.ReceiptOptions(req.Headers["Disposition-Notification-Options"].FirstOrDefault());
            var opened = As2.Open(req.ContentType ?? "application/octet-stream", ms.ToArray(), own, partner, cfg.GetBool("requireSigned", true), cfg.GetBool("requireEncrypted", true), micAlg, req.Headers["Content-Disposition"].FirstOrDefault());
            string? error = opened.Error, errorText = opened.ErrorText;
            Guid? nexId = null;
            if (error is null)
            {
                var earlier = await repo.FindAsync(rt.TenantId, "in", messageId, ct);
                if (earlier is { Status: "accepted" }) nexId = earlier.MessageId;   // the partner sent it again: answer again, do not process twice
                else
                {
                    var text = cfg.Get("contentMode", "text") == "base64" ? Convert.ToBase64String(opened.Content) : Encoding.UTF8.GetString(opened.Content);
                    var map = new Dictionary<string, string>
                    {
                        ["source"] = "as2", ["as2From"] = from, ["as2To"] = to, ["as2MessageId"] = messageId, ["filename"] = opened.FileName ?? "",
                        ["contentType"] = opened.ContentType, ["signed"] = opened.Signed ? "true" : "false", ["encrypted"] = opened.Encrypted ? "true" : "false",
                        ["remoteAddress"] = req.HttpContext.Connection.RemoteIpAddress?.ToString() ?? ""
                    };
                    try
                    {
                        var res = await src.ReceiveAsync(new InboundMessage(text, map, messageId), ct);
                        nexId = res.MessageId;
                        if (res.Failed) { error = "unexpected-processing-error"; errorText = res.Error ?? "The message could not be processed."; }
                    }
                    catch (Exception ex) when (ex is not OperationCanceledException)
                    {
                        log.LogError(ex, "AS2 message {Id} could not be stored", messageId);
                        error = "unexpected-processing-error"; errorText = "The message could not be stored.";
                    }
                }
            }
            await store.SaveAsync(new As2ReceiptRecord(rt.TenantId, channelId, "in", nexId, messageId, from, opened.Mic, opened.MicAlg,
                error is null ? "accepted" : "refused", error is null ? $"Accepted ({(opened.Encrypted ? "encrypted" : "not encrypted")}, {(opened.Signed ? "signed" : "not signed")}{(opened.Compressed ? ", compressed" : "")})." : $"{error}: {errorText}", null), ct);
            if (error is not null) log.LogWarning("AS2 message {Id} from {From} refused: {Error} {Text}", messageId, from, error, errorText);

            if (string.IsNullOrWhiteSpace(req.Headers["Disposition-Notification-To"].FirstOrDefault()))
                return error is null ? Results.Ok() : Results.Text(errorText ?? error, statusCode: 400);
            var mdn = As2.BuildMdn(to, messageId, opened.Mic, opened.MicAlg, error, errorText, signedReceipt, own);
            var headers = new Dictionary<string, string>
            {
                ["AS2-Version"] = As2.Version, ["AS2-From"] = As2.QuoteId(to), ["AS2-To"] = As2.QuoteId(from), ["MIME-Version"] = "1.0",
                ["Message-ID"] = $"<NEXBRIDGE-MDN-{Guid.NewGuid():N}@{Environment.MachineName.ToLowerInvariant()}>", ["Subject"] = "AS2 receipt",
            };
            var asyncUrl = req.Headers["Receipt-Delivery-Option"].FirstOrDefault();
            if (!string.IsNullOrWhiteSpace(asyncUrl))
            {
                // asynchronous receipt: answer now, post the receipt to the partner's URL (only to addresses the network guard allows)
                _ = Task.Run(() => PostAsyncMdn(asyncUrl.Trim(), headers, mdn, opts, log));
                return Results.Ok();
            }
            foreach (var (k, v) in headers) req.HttpContext.Response.Headers[k] = v;
            return Results.Bytes(mdn.Body, mdn.ContentType);
        }).AllowAnonymous().RequireRateLimiting("ingest");

        app.MapPost("/as2/{channelId:guid}/mdn", async (Guid channelId, HttpRequest req, EngineManager engine, EngineOptions opts, IAs2ReceiptStore store, CancellationToken ct) =>
        {
            var rt = engine.Get(channelId);
            if (rt is null) return Results.NotFound();
            var from = As2.UnquoteId(req.Headers["AS2-From"].FirstOrDefault());
            var dest = rt.Config.Destinations.FirstOrDefault(d => d.Type.Equals("as2", StringComparison.OrdinalIgnoreCase) && d.Get("as2To").Equals(from, StringComparison.Ordinal));
            if (dest is null) return Results.NotFound();
            if (req.ContentLength > 1_000_000) return Results.StatusCode(StatusCodes.Status413PayloadTooLarge);
            using var ms = new MemoryStream();
            await req.Body.CopyToAsync(ms, ct);
            var (_, partner) = As2Http.Certificates(dest);
            var result = As2.ReadMdn(req.ContentType ?? "", ms.ToArray(), partner, dest.GetBool("signedMdn", true), null);
            if (string.IsNullOrEmpty(result.OriginalMessageId)) return Results.Text("Not a valid AS2 receipt: " + result.Detail, statusCode: 400);
            var rec = await store.FindOutgoingAsync(rt.TenantId, result.OriginalMessageId, ct);
            if (rec is null || rec.ChannelId != channelId) return Results.Text("Unknown Original-Message-ID.", statusCode: 404);
            var ok = result.Ok && (result.Mic is null || rec.Mic is null || result.Mic == rec.Mic);
            var detail = !result.Ok ? result.Detail : ok ? result.Detail : "The partner's receipt has a different MIC: the content changed on the way or was read differently.";
            await store.SaveAsync(rec with { Status = ok ? "ok" : "failed", Detail = detail, Mdn = Encoding.UTF8.GetString(ms.ToArray()) }, ct);
            return Results.Ok();
        }).AllowAnonymous().RequireRateLimiting("ingest");

        app.MapGet("/api/as2/receipts", async (Guid? channelId, int? limit, HttpContext http, As2ReceiptRepo repo, ChannelAccessRepo access, CancellationToken ct) =>
        {
            var denied = await access.DeniedAsync(http);
            var rows = (await repo.ListAsync(http.TenantId(), channelId, limit ?? 100, ct)).Where(r => denied.CanView(r.ChannelId))
                .Select(r => new { r.Id, r.ChannelId, r.Direction, r.MessageId, r.As2MessageId, r.Partner, r.Mic, r.MicAlg, r.Status, r.Detail, r.CreatedAt, r.UpdatedAt });
            return Results.Ok(rows);
        }).RequireAuthorization(Policies.Viewer);
    }

    /// <summary>997 / 999 reconciliation: X12 groups we sent and the partner's acknowledgment for each.</summary>
    public static void MapAcks(WebApplication app)
    {
        app.MapGet("/api/x12/acks", async (string? state, int? hours, int? limit, HttpContext http, X12AckRepo repo, ChannelAccessRepo access, CancellationToken ct) =>
        {
            var h = Math.Clamp(hours ?? 24, 1, 24 * 60);
            var denied = await access.DeniedAsync(http);
            var rows = (await repo.ListAsync(http.TenantId(), state ?? "all", h, limit ?? 300, ct)).Where(r => denied.CanView(r.ChannelId)).ToList();
            var counts = await repo.CountsAsync(http.TenantId(), h, ct);
            return Results.Ok(new { hours = h, counts, items = rows });
        }).RequireAuthorization(Policies.Viewer);
        // TA1: interchanges sent with ISA14 = 1 and the partner's interchange acknowledgment
        app.MapGet("/api/x12/interchanges", async (string? state, int? hours, int? limit, HttpContext http, X12InterchangeRepo repo, ChannelAccessRepo access, CancellationToken ct) =>
        {
            var h = Math.Clamp(hours ?? 24, 1, 24 * 60);
            var denied = await access.DeniedAsync(http);
            var all = (await repo.ListAsync(http.TenantId(), "all", h, 1000, ct)).Where(r => denied.CanView(r.ChannelId)).ToList();
            var rows = (state ?? "all") switch
            {
                "waiting" => all.Where(r => r.Ta1Status is null),
                "overdue" => all.Where(r => r.Ta1Status is null && r.SentAt < DateTime.UtcNow.AddHours(-h)),
                "accepted" => all.Where(r => r.Ta1Status is "A" or "E"),
                "rejected" => all.Where(r => r.Ta1Status == "R"),
                _ => all
            };
            var counts = new Dictionary<string, int>
            {
                ["waiting"] = all.Count(r => r.Ta1Status is null), ["overdue"] = all.Count(r => r.Ta1Status is null && r.SentAt < DateTime.UtcNow.AddHours(-h)),
                ["accepted"] = all.Count(r => r.Ta1Status is "A" or "E"), ["rejected"] = all.Count(r => r.Ta1Status == "R")
            };
            return Results.Ok(new { hours = h, counts, items = rows.Take(Math.Clamp(limit ?? 300, 1, 1000)) });
        }).RequireAuthorization(Policies.Viewer);
    }

    private static async Task PostAsyncMdn(string url, Dictionary<string, string> headers, As2.Mdn mdn, EngineOptions opts, ILogger log)
    {
        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri) || (uri.Scheme != "http" && uri.Scheme != "https"))
        {
            log.LogWarning("AS2 asynchronous receipt URL {Url} is not an http(s) URL; receipt not sent", url);
            return;
        }
        using var http = As2Http.Create(opts, null, 60);
        for (var attempt = 1; attempt <= 3; attempt++)
        {
            try
            {
                using var req = new HttpRequestMessage(HttpMethod.Post, uri) { Content = new ByteArrayContent(mdn.Body) };
                req.Content.Headers.TryAddWithoutValidation("Content-Type", mdn.ContentType);
                foreach (var (k, v) in headers) req.Headers.TryAddWithoutValidation(k, v);
                using var resp = await http.SendAsync(req);
                if (resp.IsSuccessStatusCode) return;
                log.LogWarning("AS2 asynchronous receipt to {Url} answered {Status}", url, (int)resp.StatusCode);
            }
            catch (Exception ex) { log.LogWarning(ex, "AS2 asynchronous receipt to {Url} failed (attempt {Attempt})", url, attempt); }
            await Task.Delay(TimeSpan.FromSeconds(5 * attempt));
        }
    }
}
