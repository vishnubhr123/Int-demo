using Engine.Api.Auth;
using System.Text;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Engine.Core;
using Engine.Data;
using Engine.Runtime.Connectors;
using Engine.Runtime.Engine;

namespace Engine.Api.Endpoints;

/// <summary>
/// FHIR Listener: a FHIR R4 REST endpoint per channel.
/// create (POST /{type}), update (PUT /{type}/{id}), delete (DELETE /{type}/{id}), read (GET /{type}/{id}), vread (GET /{type}/{id}/_history/{v}),
/// history (GET /{type}/{id}/_history), search (GET /{type}?param=value), a Bundle (POST /) and the CapabilityStatement (GET /metadata).
/// Create, update and delete go through the channel like any message; accepted resources are kept with their versions for read and search.
/// </summary>
public static partial class FhirEndpoints
{
    private const string FhirJson = "application/fhir+json";
    [GeneratedRegex("^[A-Z][A-Za-z]{1,63}$")] private static partial Regex TypeName();
    [GeneratedRegex("^[A-Za-z0-9\\-\\.]{1,64}$")] private static partial Regex IdText();

    /// <summary>Search parameters with a known meaning: paths into the resource (any of them may match) and whether the value must match exactly.</summary>
    private static readonly Dictionary<string, (string[][] Paths, bool Exact)> Known = new(StringComparer.Ordinal)
    {
        ["identifier"] = ([["identifier", "value"]], true),
        ["family"] = ([["name", "family"]], false),
        ["given"] = ([["name", "given"]], false),
        ["name"] = ([["name", "family"], ["name", "given"], ["name", "text"], ["name"]], false),
        ["gender"] = ([["gender"]], true),
        ["birthdate"] = ([["birthDate"]], true),
        ["status"] = ([["status"]], true),
        ["code"] = ([["code", "coding", "code"]], true),
        ["subject"] = ([["subject", "reference"]], true),
        ["patient"] = ([["subject", "reference"], ["patient", "reference"]], true),
        ["encounter"] = ([["encounter", "reference"]], true),
        ["date"] = ([["effectiveDateTime"], ["date"], ["period", "start"], ["authoredOn"]], false),
        ["telecom"] = ([["telecom", "value"]], true),
        ["phone"] = ([["telecom", "value"]], true),
        ["email"] = ([["telecom", "value"]], true),
        ["address-city"] = ([["address", "city"]], false),
        ["address-postalcode"] = ([["address", "postalCode"]], false),
        ["category"] = ([["category", "coding", "code"]], true),
    };

    private static IResult Outcome(int status, string severity, string code, string text) => Results.Json(new
    {
        resourceType = "OperationOutcome",
        issue = new[] { new { severity, code, diagnostics = text } }
    }, contentType: FhirJson, statusCode: status);

    private static IResult Resource(FhirResourceRow r, HttpRequest req, Guid channelId, int status = 200)
    {
        var h = req.HttpContext.Response.Headers;
        h.ETag = $"W/\"{r.Version}\"";
        h.LastModified = r.UpdatedAt.ToUniversalTime().ToString("R");
        h.Location = $"{Base(req, channelId)}/{r.ResourceType}/{r.Id}/_history/{r.Version}";
        return Results.Text(r.Content, FhirJson, Encoding.UTF8, status);
    }

    private static string Base(HttpRequest req, Guid channelId) => $"{req.Scheme}://{req.Host}/fhir/{channelId}";

    public static void Map(WebApplication app)
    {
        app.MapMethods("/fhir/{channelId:guid}/{**path}", ["GET", "POST", "PUT", "DELETE"], async (Guid channelId, string? path, HttpRequest req, EngineManager engine, EngineOptions opts, FhirRepo store, CancellationToken ct) =>
        {
            var rt = engine.Get(channelId);
            if (rt?.Source is not HttpSource src || rt.Config.Source.Type != "fhir") return Outcome(404, "error", "not-found", "No FHIR listener at this address.");
            if (await ClientCertGate.ProblemAsync(req.HttpContext, src, channelId) is { } mtls) return Outcome(403, "error", "security", "Client certificate refused: " + mtls);
            var parts = (path ?? "").Split('/', StringSplitOptions.RemoveEmptyEntries);
            var types = rt.Config.Source.Get("resourceTypes").Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
            if (HttpMethods.IsGet(req.Method) && parts is ["metadata"])
                return Results.Json(new
                {
                    resourceType = "CapabilityStatement", status = "active", date = DateTime.UtcNow.ToString("yyyy-MM-dd"), kind = "instance", fhirVersion = "4.0.1",
                    format = new[] { FhirJson },
                    rest = new[]
                    {
                        new
                        {
                            mode = "server",
                            resource = (types.Length > 0 ? types : ["Patient", "Encounter", "Observation", "Bundle"]).Select(t => new
                            {
                                type = t,
                                versioning = "versioned",
                                interaction = new[] { "create", "update", "delete", "read", "vread", "history-instance", "search-type" }.Select(c => new { code = c }),
                                searchParam = Known.Keys.Concat(["_id", "_lastUpdated"]).Select(n => new { name = n, type = n is "_lastUpdated" or "birthdate" or "date" ? "date" : "string" })
                            })
                        }
                    }
                }, contentType: FhirJson);
            if (!src.CheckKey(req.Headers["X-Api-Key"].FirstOrDefault() ?? (req.Headers.Authorization.FirstOrDefault() is { } a && a.StartsWith("Bearer ") ? a[7..] : null)))
                return Outcome(401, "error", "security", "Send the API key in X-Api-Key or as a Bearer token.");
            var tid = rt.TenantId;
            var urlType = parts.ElementAtOrDefault(0);
            if (urlType is not null && !TypeName().IsMatch(urlType)) return Outcome(400, "error", "invalid", $"'{urlType}' is not a FHIR resource type.");
            var id = parts.ElementAtOrDefault(1);
            if (id is not null && !IdText().IsMatch(id)) return Outcome(400, "error", "invalid", "A resource id has 1 to 64 letters, digits, '-' and '.'.");
            if (urlType is not null && types.Length > 0 && !types.Contains(urlType)) return Outcome(422, "error", "not-supported", $"This listener does not accept {urlType}.");

            // ---- read side ----
            if (HttpMethods.IsGet(req.Method))
            {
                if (urlType is null) return Outcome(400, "error", "required", "Say which resource type, for example GET /Patient?name=smith.");
                if (id is null) return await SearchAsync(req, channelId, tid, urlType, store, ct);
                if (parts.Length == 2)
                {
                    var cur = await store.ReadAsync(tid, channelId, urlType, id, null, ct);
                    if (cur is null) return Outcome(404, "error", "not-found", $"{urlType}/{id} is not known.");
                    return cur.Deleted ? Outcome(410, "error", "deleted", $"{urlType}/{id} was deleted.") : Resource(cur, req, channelId);
                }
                if (parts.Length == 3 && parts[2] == "_history") return await HistoryAsync(req, channelId, tid, urlType, id, store, ct);
                if (parts.Length == 4 && parts[2] == "_history" && int.TryParse(parts[3], out var v))
                {
                    var ver = await store.ReadAsync(tid, channelId, urlType, id, v, ct);
                    if (ver is null) return Outcome(404, "error", "not-found", $"{urlType}/{id} has no version {v}.");
                    return ver.Deleted ? Outcome(410, "error", "deleted", $"Version {v} of {urlType}/{id} is a deletion.") : Resource(ver, req, channelId);
                }
                return Outcome(400, "error", "not-supported", "This address is not a FHIR interaction this listener understands.");
            }

            // ---- delete ----
            if (HttpMethods.IsDelete(req.Method))
            {
                if (urlType is null || id is null || parts.Length != 2) return Outcome(400, "error", "required", "Delete needs DELETE /{type}/{id}.");
                var cur = await store.ReadAsync(tid, channelId, urlType, id, null, ct);
                if (cur is null || cur.Deleted) return Results.NoContent();
                var dmap = new Dictionary<string, string> { ["source"] = "fhir", ["resourceType"] = urlType, ["interaction"] = "delete", ["resourceId"] = id, ["remoteAddress"] = req.HttpContext.Connection.RemoteIpAddress?.ToString() ?? "" };
                var dr = await src.ReceiveAsync(new InboundMessage(cur.Content, dmap, req.Headers["X-Correlation-Id"].FirstOrDefault()), ct);
                if (dr.Failed) return Outcome(422, "error", "processing", dr.Error ?? "The deletion could not be processed.");
                await store.SaveAsync(tid, channelId, urlType, id, cur.Content, dr.MessageId, deleted: true, ct);
                return Results.NoContent();
            }

            // ---- create / update / bundle ----
            if (req.ContentLength > opts.MaxMessageBytes) return Outcome(413, "error", "too-costly", "The request is too large.");
            using var sr = new StreamReader(req.Body, Encoding.UTF8);
            var body = await sr.ReadToEndAsync(ct);
            JsonNode? res;
            try { res = JsonNode.Parse(body); } catch (System.Text.Json.JsonException ex) { return Outcome(400, "error", "invalid", "The body is not JSON: " + ex.Message); }
            var rtype = res?["resourceType"]?.ToString() ?? "";
            urlType ??= "Bundle";
            if (rtype.Length == 0) return Outcome(400, "error", "required", "The resource has no resourceType.");
            if (!rtype.Equals(urlType, StringComparison.Ordinal)) return Outcome(400, "error", "invalid", $"The address is for {urlType} but the body is a {rtype}.");
            if (types.Length > 0 && !types.Contains(rtype)) return Outcome(422, "error", "not-supported", $"This listener does not accept {rtype}.");
            if (HttpMethods.IsPut(req.Method) && string.IsNullOrEmpty(id)) return Outcome(400, "error", "required", "Update needs the resource id in the address.");
            if (HttpMethods.IsPost(req.Method) && id is not null) return Outcome(400, "error", "invalid", "Create is POST /{type} without an id; use PUT to update.");
            if (id is not null && res?["id"]?.ToString() is { Length: > 0 } bodyId && bodyId != id) return Outcome(400, "error", "invalid", "The id in the address and in the body differ.");
            var update = HttpMethods.IsPut(req.Method);
            var map = new Dictionary<string, string>
            {
                ["source"] = "fhir", ["resourceType"] = rtype, ["interaction"] = update ? "update" : "create",
                ["resourceId"] = id ?? res?["id"]?.ToString() ?? "", ["remoteAddress"] = req.HttpContext.Connection.RemoteIpAddress?.ToString() ?? ""
            };
            var r = await src.ReceiveAsync(new InboundMessage(body, map, req.Headers["X-Correlation-Id"].FirstOrDefault()), ct);
            if (r.Failed) return Outcome(422, "error", "processing", r.Error ?? "The message could not be processed.");
            var newId = update ? id! : r.MessageId.ToString("N");
            var existed = update && await store.ReadAsync(tid, channelId, rtype, newId, null, ct) is { Deleted: false };
            if (res is JsonObject o) { o["id"] = newId; o["meta"] = new JsonObject { ["lastUpdated"] = DateTime.UtcNow.ToString("o") }; }
            // a Bundle sent to the base address is passed on, but only its entries are resources to keep
            if (rtype == "Bundle" && parts.Length == 0) { if (res is JsonObject b) b["id"] = newId; return Results.Json(res, contentType: FhirJson, statusCode: 200); }
            var version = await store.SaveAsync(tid, channelId, rtype, newId, "{}", r.MessageId, false, ct);
            if (res is JsonObject o2) o2["meta"]!["versionId"] = version.ToString();
            var json = res!.ToJsonString();
            await store.SaveContentAsync(tid, channelId, rtype, newId, version, json, ct);
            var saved = new FhirResourceRow { ResourceType = rtype, Id = newId, Version = version, Content = json, UpdatedAt = DateTime.UtcNow };
            return Resource(saved, req, channelId, existed ? 200 : 201);
        }).AllowAnonymous().RequireRateLimiting("ingest");
    }

    private static async Task<IResult> SearchAsync(HttpRequest req, Guid channelId, Guid tid, string type, FhirRepo store, CancellationToken ct)
    {
        var filters = new List<(string[][] Paths, string Value, bool Exact)>();
        string? ids = null; DateTime? from = null, to = null;
        var count = 50; var offset = 0;
        foreach (var (rawKey, values) in req.Query)
            foreach (var value in values.Where(v => !string.IsNullOrEmpty(v)).Select(v => v!))
            {
                var key = rawKey; var exact = false;
                if (key.EndsWith(":exact", StringComparison.Ordinal)) { key = key[..^6]; exact = true; }
                switch (key)
                {
                    case "_id": ids = value; continue;
                    case "_count": if (int.TryParse(value, out var c)) count = Math.Clamp(c, 1, 200); continue;
                    case "_getpagesoffset": if (int.TryParse(value, out var off)) offset = Math.Max(0, off); continue;
                    case "_lastUpdated":
                    {
                        var (prefix, date) = value.Length > 2 && char.IsLetter(value[0]) ? (value[..2], value[2..]) : ("eq", value);
                        if (!DateTime.TryParse(date, System.Globalization.CultureInfo.InvariantCulture, System.Globalization.DateTimeStyles.AdjustToUniversal | System.Globalization.DateTimeStyles.AssumeUniversal, out var d))
                            return Outcome(400, "error", "invalid", $"_lastUpdated: '{value}' is not a date.");
                        if (prefix is "ge" or "gt" or "eq") from = d;
                        if (prefix is "le" or "lt") to = d;
                        if (prefix == "eq") to = d.Date.AddDays(1);
                        continue;
                    }
                    case "_format" or "_pretty" or "_summary" or "_elements" or "_sort": continue;
                }
                if (key.StartsWith('_')) return Outcome(400, "error", "not-supported", $"The search parameter {key} is not supported.");
                var v = value;
                if (Known.TryGetValue(key, out var k))
                {
                    if (key == "identifier" && v.Contains('|')) v = v[(v.IndexOf('|') + 1)..];
                    if (key is "patient" or "subject" && !v.Contains('/')) v = "Patient/" + v;
                    filters.Add((k.Paths, v, exact || k.Exact));
                }
                else if (Regex.IsMatch(key, @"^[A-Za-z][A-Za-z0-9]*(\.[A-Za-z][A-Za-z0-9]*){0,5}$"))
                    filters.Add(([key.Split('.')], v, exact));
                else return Outcome(400, "error", "not-supported", $"The search parameter {key} is not supported.");
                if (filters.Count > 10) return Outcome(400, "error", "too-costly", "At most 10 search parameters.");
            }
        var (items, total) = await store.SearchAsync(tid, channelId, type, filters, ids, from, to, count, offset, ct);
        var b = Base(req, channelId);
        var self = $"{b}/{type}{req.QueryString}";
        var links = new JsonArray { new JsonObject { ["relation"] = "self", ["url"] = self } };
        if (offset + items.Count < total)
        {
            var q = Microsoft.AspNetCore.WebUtilities.QueryHelpers.ParseQuery(req.QueryString.Value);
            q["_getpagesoffset"] = (offset + items.Count).ToString(); q["_count"] = count.ToString();
            links.Add(new JsonObject { ["relation"] = "next", ["url"] = Microsoft.AspNetCore.WebUtilities.QueryHelpers.AddQueryString($"{b}/{type}", q.SelectMany(x => x.Value.Select(v => new KeyValuePair<string, string?>(x.Key, v)))) });
        }
        var bundle = new JsonObject
        {
            ["resourceType"] = "Bundle", ["type"] = "searchset", ["total"] = total, ["link"] = links,
            ["entry"] = new JsonArray(items.Select(i => (JsonNode)new JsonObject
            {
                ["fullUrl"] = $"{b}/{i.ResourceType}/{i.Id}", ["resource"] = JsonNode.Parse(i.Content), ["search"] = new JsonObject { ["mode"] = "match" }
            }).ToArray())
        };
        return Results.Text(bundle.ToJsonString(), FhirJson, Encoding.UTF8);
    }

    private static async Task<IResult> HistoryAsync(HttpRequest req, Guid channelId, Guid tid, string type, string id, FhirRepo store, CancellationToken ct)
    {
        var versions = await store.HistoryAsync(tid, channelId, type, id, ct);
        if (versions.Count == 0) return Outcome(404, "error", "not-found", $"{type}/{id} is not known.");
        var b = Base(req, channelId);
        var bundle = new JsonObject
        {
            ["resourceType"] = "Bundle", ["type"] = "history", ["total"] = versions.Count,
            ["entry"] = new JsonArray(versions.Select(v => (JsonNode)new JsonObject
            {
                ["fullUrl"] = $"{b}/{type}/{id}",
                ["resource"] = v.Deleted ? null : JsonNode.Parse(v.Content),
                ["request"] = new JsonObject { ["method"] = v.Deleted ? "DELETE" : v.Version == 1 ? "POST" : "PUT", ["url"] = $"{type}/{id}" },
                ["response"] = new JsonObject { ["status"] = v.Deleted ? "204" : v.Version == 1 ? "201" : "200", ["lastModified"] = v.UpdatedAt.ToUniversalTime().ToString("o"), ["etag"] = $"W/\"{v.Version}\"" }
            }).ToArray())
        };
        return Results.Text(bundle.ToJsonString(), FhirJson, Encoding.UTF8);
    }
}
