using Engine.Api.Auth;
using Engine.Core;
using Engine.Data;
using Engine.Runtime.Engine;
using Engine.Runtime.Routing;
using Engine.Runtime.Scripting;
namespace Engine.Api.Endpoints;

/// <summary>
/// Document router: one intake for every file; each file goes by its content (810, 855, EDIFACT INVOIC, HL7, cXML, CSV ...) to the
/// channel of its type, is transformed there by one shared library function (or a mapping) and sent on to the vendor's channel.
/// Everything is made of ordinary channels and one Code library entry, so it can be changed later in the usual editors.
/// </summary>
public static class RouterEndpoints
{
    public sealed record ClassifyRequest(string? Content, string? Format);
    public sealed record CreateRouterRequest(RouterRequest Router, bool Deploy);

    public static void Map(WebApplication app)
    {
        var g = app.MapGroup("/api/router").RequireAuthorization(Policies.Viewer);

        g.MapGet("/types", () => Results.Ok(new
        {
            types = Documents.CommonTypes().Select(t => new { key = t.Key, name = t.Name }),
            formats = Documents.Formats
        }));

        // what a file is, and what the common transform makes of it
        g.MapPost("/classify", (ClassifyRequest req) =>
        {
            var text = req.Content ?? "";
            if (text.Length > 20_000_000) return Results.BadRequest(new { error = "The file is larger than 20 MB." });
            var info = Documents.Classify(text);
            string? output = null, error = null;
            if (!string.IsNullOrWhiteSpace(req.Format))
            {
                try { output = Documents.Convert(text, req.Format); }
                catch (Exception ex) when (ex is ArgumentException or FormatException or InvalidOperationException or System.Text.Json.JsonException or System.Xml.XmlException or Engine.Formats.X12.X12ParseException or Engine.Formats.Edifact.EdifactException)
                { error = $"This {info.Name} could not be converted to {req.Format}: {ex.Message}"; }
            }
            return Results.Ok(new { info, output, error });
        });

        // the routers of this tenant, found by the description of their channels
        g.MapGet("", async (HttpContext http, ChannelRepo repo, EngineManager engine) =>
        {
            var rows = await repo.ListAsync(http.TenantId());
            var prefix = RouterBuilder.DescriptionTag + " \"";
            var routers = rows.Where(r => r.Description.StartsWith(prefix, StringComparison.Ordinal))
                .GroupBy(r => r.Description[prefix.Length..Math.Max(prefix.Length, r.Description.IndexOf('"', prefix.Length))])
                .Select(gr => new
                {
                    name = gr.Key,
                    channels = gr.OrderBy(r => r.Name.EndsWith(" - Intake") ? 0 : r.Name.Contains(" - Vendor ") ? 2 : 1).ThenBy(r => r.Name)
                        .Select(r => new { id = r.Id, name = r.Name, description = r.Description, enabled = r.Enabled, state = engine.StateOf(r.Id).State,
                            role = r.Name.EndsWith(" - Intake") ? "intake" : r.Name.Contains(" - Vendor ") ? "vendor" : "type" })
                })
                .OrderBy(x => x.name);
            return Results.Ok(routers);
        });

        // preview: the channels that would be made, nothing is saved
        g.MapPost("/plan", async (RouterRequest req, HttpContext http, ChannelRepo repo, MappingRepo mappings, CodeTemplateRepo templates, CancellationToken ct) =>
        {
            var (errors, plan) = await CheckAsync(req, http, repo, mappings, ct);
            var hasLibrary = (await templates.ListAsync(http.TenantId(), ct)).Any(t => t.Name == RouterBuilder.LibraryName);
            return Results.Ok(new { errors, plan = plan is null ? null : Describe(plan), libraryExists = hasLibrary, libraryCode = RouterBuilder.LibraryCode });
        }).RequireAuthorization(Policies.Editor);

        g.MapPost("", async (CreateRouterRequest body, HttpContext http, ChannelRepo repo, ChannelOpsRepo ops, MappingRepo mappings, CodeTemplateRepo templates,
            TemplateLibrary cache, ScriptRunner runner, EngineManager engine, AuditRepo audit, CancellationToken ct) =>
        {
            var tid = http.TenantId();
            var req = body.Router ?? new RouterRequest();
            var (errors, plan) = await CheckAsync(req, http, repo, mappings, ct);
            if (errors.Count > 0 || plan is null) return Results.Json(new { error = string.Join(" ", errors), errors }, statusCode: 422);

            // the shared transform: added once; an existing entry is never overwritten, so edits made in the Code library stay
            var lib = (await templates.ListAsync(tid, ct)).FirstOrDefault(t => t.Name == RouterBuilder.LibraryName);
            var libraryNote = "";
            if (lib is null)
            {
                if (runner.CheckLibrary(RouterBuilder.LibraryCode) is { } bad) return Results.Json(new { error = "The shared transform does not load: " + bad }, statusCode: 500);
                await templates.SaveAsync(tid, Guid.Empty, RouterBuilder.LibraryName, "Shared transform of the document router channels (nbRouterTransform).", RouterBuilder.LibraryCode, true, http.Email(), ct);
                cache.Invalidate(tid);
                libraryNote = "Added the Code library entry " + RouterBuilder.LibraryName + ".";
            }
            else if (!lib.Enabled) libraryNote = $"The Code library entry {RouterBuilder.LibraryName} is switched off; switch it on, or the document channels fail.";

            // vendors first, then document types, then the intake, so each channel's targets exist
            var order = plan.Channels.OrderBy(c => c.Role switch { "vendor" => 0, "type" => 1, _ => 2 }).ToList();
            var created = new List<ChannelRow>();
            foreach (var c in order)
            {
                var row = await repo.CreateAsync(tid, c.Name, c.Description, c.Config, http.Email(), ct);
                await ops.OrganizeAsync(tid, row.Id, req.Name.Trim(), ["router", c.Role], ct);
                created.Add(row);
            }
            await audit.WriteAsync(tid, http.UserId(), http.Email(), "router.created", "channel", created.Last().Id.ToString(),
                new { router = req.Name.Trim(), channels = created.Select(r => r.Name), deploy = body.Deploy }, http.Ip(), ct);

            var deployErrors = new List<string>();
            if (body.Deploy)
                foreach (var row in created)
                {
                    await repo.SetEnabledAsync(tid, row.Id, true, ct);
                    try { await engine.DeployAsync((await repo.GetAsync(tid, row.Id, ct))!, ct); }
                    catch (Exception ex) { await repo.SetEnabledAsync(tid, row.Id, false, ct); deployErrors.Add($"{row.Name}: {ex.Message}"); }
                }
            return Results.Ok(new
            {
                channels = created.Select(r => new { id = r.Id, name = r.Name, state = engine.StateOf(r.Id).State }),
                notes = plan.Notes.Concat(libraryNote.Length > 0 ? [libraryNote] : Array.Empty<string>()),
                deployErrors
            });
        }).RequireAuthorization(Policies.Editor);
    }

    internal static async Task<(List<string> Errors, RouterPlan? Plan)> CheckAsync(RouterRequest req, HttpContext http, ChannelRepo repo, MappingRepo mappings, CancellationToken ct)
    {
        req.Routes ??= []; req.Vendors ??= []; req.Name ??= ""; req.Format ??= "json"; req.DefaultVendor ??= ""; req.BaseFolder ??= "";
        foreach (var v in req.Vendors) { v.Ids ??= []; v.Delivery ??= new ConnectorConfig { Type = "file" }; v.Delivery.Settings ??= new(); v.Name ??= ""; }
        foreach (var x in req.Routes) { x.Key ??= ""; x.Label ??= ""; x.Format ??= ""; }
        var errors = RouterBuilder.Validate(req);
        if (errors.Count > 0) return (errors, null);
        var tid = http.TenantId();
        foreach (var x in req.Routes.Where(x => x.MappingId is not null))
        {
            var m = await mappings.GetAsync(tid, x.MappingId!.Value, ct);
            if (m is null) errors.Add($"{x.Key}: the chosen mapping does not exist.");
            else if (m.PublishedRevision is null) errors.Add($"{x.Key}: the mapping {m.Name} is not published yet.");
        }
        var plan = RouterBuilder.Build(req);
        var existing = (await repo.ListAsync(tid, ct)).Select(r => r.Name).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var taken = plan.Channels.Where(c => existing.Contains(c.Name)).Select(c => c.Name).ToList();
        if (taken.Count > 0) errors.Add($"These channels already exist: {string.Join(", ", taken)}. Choose another router name.");
        foreach (var c in plan.Channels)
        {
            var (bad, csharp) = EngineEndpoints.CheckChannel(c.Config, http.IsSuper(), null);
            if (csharp) bad.Add(EngineEndpoints.CSharpNotAllowedText);
            errors.AddRange(bad.Select(b => $"{c.Name}: {b}"));
        }
        return (errors, plan);
    }

    private static object Describe(RouterPlan p) => new
    {
        notes = p.Notes,
        channels = p.Channels.Select(c => new
        {
            role = c.Role, name = c.Name, description = c.Description,
            source = c.Config.Source.Type == "channel" ? "Channel Reader" : $"{c.Config.Source.Type} {c.Config.Source.Get("directory")}{c.Config.Source.Get("host")}".Trim(),
            transform = c.Config.Mapping is not null ? "mapping, then nbRouterTransform" : c.Role == "type" ? "nbRouterTransform" : c.Role == "intake" ? "recognise the document" : "",
            ack = c.Config.X12?.Enabled == true,
            destinations = c.Config.Destinations.Select(d => new
            {
                name = d.Name, type = d.Type,
                to = d.Type == "channel" ? d.Get("targetChannel") : d.Type == "file" ? d.Get("directory") : d.Type == "sftp" ? d.Get("host") + d.Get("remoteDirectory") : d.Get("url"),
                when = d.SendsAck ? "the 997/999" : d.Filter?.Rules is { Count: > 0 } rules ? Explain(rules) : "always"
            })
        })
    };

    private static string Explain(List<FilterRule> rules)
    {
        var parts = new List<string>();
        for (var i = 0; i < rules.Count; i++)
        {
            var r = rules[i];
            var field = r.Field.StartsWith("map:") ? r.Field[4..] : r.Field;
            var text = $"{field} {(r.Condition == "equals" ? "is" : r.Condition == "notEquals" ? "is not" : r.Condition)} {string.Join(" or ", r.Values)}";
            parts.Add(i == 0 ? text : $"{r.Operator.ToLowerInvariant()} {text}");
        }
        return string.Join(" ", parts);
    }
}
