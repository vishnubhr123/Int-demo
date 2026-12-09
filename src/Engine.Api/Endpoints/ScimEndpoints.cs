using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Engine.Api.Auth;
using Engine.Core;
using Engine.Data;
namespace Engine.Api.Endpoints;

/// <summary>
/// SCIM 2.0 provisioning (RFC 7643/7644) per tenant: /scim/v2/Users and /scim/v2/Groups with the tenant's SCIM token.
/// Deactivating or deleting a user switches the account off and ends its sessions; group membership sets the role with the same
/// group-to-role rules as OIDC sign-in (Sso:GroupRoles), for users SCIM created.
/// </summary>
public static class ScimEndpoints
{
    private const string UserSchema = "urn:ietf:params:scim:schemas:core:2.0:User";
    private const string GroupSchema = "urn:ietf:params:scim:schemas:core:2.0:Group";
    private const string ListSchema = "urn:ietf:params:scim:api:messages:2.0:ListResponse";
    private const string ErrorSchema = "urn:ietf:params:scim:api:messages:2.0:Error";
    private const string PatchSchema = "urn:ietf:params:scim:api:messages:2.0:PatchOp";
    private const string TokenPrefix = "nbs_";

    public static void Map(WebApplication app)
    {
        // ---- the tenant's SCIM token (administrators) ----
        var admin = app.MapGroup("/api/scim").RequireAuthorization(Policies.Admin);
        admin.MapGet("/token", async (HttpContext http, ScimRepo repo, CancellationToken ct) =>
        {
            var t = await repo.TokenInfoAsync(http.TenantId(), ct);
            return Results.Ok(new { configured = t is not null, prefix = t is null ? null : TokenPrefix + t.Prefix, createdBy = t?.CreatedBy, createdAt = t?.CreatedAt, endpoint = "/scim/v2" });
        });
        admin.MapPost("/token", async (HttpContext http, ScimRepo repo, AuditRepo audit, CancellationToken ct) =>
        {
            var prefix = Convert.ToHexString(RandomNumberGenerator.GetBytes(5)).ToLowerInvariant();
            var token = $"{TokenPrefix}{prefix}_{Convert.ToBase64String(RandomNumberGenerator.GetBytes(32)).TrimEnd('=').Replace('+', '-').Replace('/', '_')}";
            await repo.SetTokenAsync(http.TenantId(), prefix, ApiTokens.Hash(token), http.Email(), ct);
            await audit.WriteAsync(http.TenantId(), http.UserId(), http.Email(), "scim.token_created", "tenant", http.TenantId().ToString(), new { prefix }, http.Ip());
            return Results.Ok(new { token, endpoint = "/scim/v2" });   // shown once; it replaces any earlier token
        });
        admin.MapDelete("/token", async (HttpContext http, ScimRepo repo, AuditRepo audit, CancellationToken ct) =>
        {
            if (!await repo.DeleteTokenAsync(http.TenantId(), ct)) return Results.NotFound();
            await audit.WriteAsync(http.TenantId(), http.UserId(), http.Email(), "scim.token_deleted", "tenant", http.TenantId().ToString(), null, http.Ip());
            return Results.NoContent();
        });

        // ---- SCIM itself: the identity provider calls these with the tenant's SCIM token ----
        var g = app.MapGroup("/scim/v2").AllowAnonymous();
        g.AddEndpointFilter(async (ctx, next) =>
        {
            var http = ctx.HttpContext;
            var tid = await TenantOfAsync(http);
            if (tid is null) return Error(401, "A valid SCIM token is required (Authorization: Bearer nbs_…).");
            http.Items["scim.tenant"] = tid.Value;
            return await next(ctx);
        });

        g.MapGet("/ServiceProviderConfig", () => Scim(new JsonObject
        {
            ["schemas"] = new JsonArray("urn:ietf:params:scim:schemas:core:2.0:ServiceProviderConfig"),
            ["patch"] = new JsonObject { ["supported"] = true }, ["bulk"] = new JsonObject { ["supported"] = false, ["maxOperations"] = 0, ["maxPayloadSize"] = 0 },
            ["filter"] = new JsonObject { ["supported"] = true, ["maxResults"] = 200 }, ["changePassword"] = new JsonObject { ["supported"] = false },
            ["sort"] = new JsonObject { ["supported"] = false }, ["etag"] = new JsonObject { ["supported"] = false },
            ["authenticationSchemes"] = new JsonArray(new JsonObject { ["type"] = "oauthbearertoken", ["name"] = "Bearer token", ["description"] = "The tenant's SCIM token" })
        }));
        g.MapGet("/ResourceTypes", () => Scim(new JsonObject
        {
            ["schemas"] = new JsonArray(ListSchema), ["totalResults"] = 2,
            ["Resources"] = new JsonArray(
                new JsonObject { ["id"] = "User", ["name"] = "User", ["endpoint"] = "/Users", ["schema"] = UserSchema },
                new JsonObject { ["id"] = "Group", ["name"] = "Group", ["endpoint"] = "/Groups", ["schema"] = GroupSchema })
        }));

        // users
        g.MapGet("/Users", async (HttpContext http, ScimRepo repo, string? filter, int? startIndex, int? count, CancellationToken ct) =>
        {
            var tid = Tid(http);
            string? userName = null, externalId = null;
            if (!string.IsNullOrWhiteSpace(filter))
            {
                var m = Regex.Match(filter, "^\\s*(userName|externalId|emails\\.value|emails)\\s+eq\\s+\"([^\"]*)\"\\s*$", RegexOptions.IgnoreCase);
                if (!m.Success) return Error(400, "Only filters of the form userName eq \"…\" or externalId eq \"…\" are supported.", "invalidFilter");
                if (m.Groups[1].Value.Equals("externalId", StringComparison.OrdinalIgnoreCase)) externalId = m.Groups[2].Value; else userName = m.Groups[2].Value;
            }
            var (rows, total) = await repo.UsersAsync(tid, userName, externalId, Math.Max(1, startIndex ?? 1), Math.Clamp(count ?? 100, 0, 200), ct);
            var list = new JsonArray();
            foreach (var r in rows) list.Add(await UserJson(repo, tid, r, ct));
            return Scim(new JsonObject { ["schemas"] = new JsonArray(ListSchema), ["totalResults"] = total, ["startIndex"] = Math.Max(1, startIndex ?? 1), ["itemsPerPage"] = rows.Count, ["Resources"] = list });
        });
        g.MapGet("/Users/{id}", async (string id, HttpContext http, ScimRepo repo, CancellationToken ct) =>
            Guid.TryParse(id, out var uid) && await repo.UserAsync(Tid(http), uid, ct) is { } u ? Scim(await UserJson(repo, Tid(http), u, ct)) : NotFound());

        g.MapPost("/Users", async (HttpContext http, ScimRepo repo, UserRepo users, SsoOptions sso, AuditRepo audit, CancellationToken ct) =>
        {
            var tid = Tid(http);
            var body = await Read(http);
            if (body is null) return Error(400, "The body is not a SCIM user.", "invalidSyntax");
            var email = ((string?)body["userName"] ?? (string?)body["emails"]?[0]?["value"] ?? "").Trim();
            if (!email.Contains('@') || email.Length > 200) return Error(400, "userName must be an e-mail address.", "invalidValue");
            if (await users.FindByEmailAsync(email, ct) is not null) return Error(409, $"A user {email} already exists.", "uniqueness");
            var display = (string?)body["displayName"] ?? (string?)body["name"]?["formatted"] ?? email;
            var u = await users.CreateAsync(tid, email, display, PasswordHasher.Hash(Convert.ToBase64String(RandomNumberGenerator.GetBytes(33)) + "Aa1!"), SsoService.DefaultRoleOf(sso), false, ct);
            await repo.MarkManagedAsync(tid, u.Id, (string?)body["externalId"], ct);
            var row = (await repo.UserAsync(tid, u.Id, ct))!;
            row.FirstName = (string?)body["name"]?["givenName"] ?? ""; row.LastName = (string?)body["name"]?["familyName"] ?? "";
            row.Enabled = (bool?)body["active"] ?? true;
            await repo.UpdateUserAsync(tid, row, ct);
            await audit.WriteAsync(tid, null, "scim", "scim.user_created", "user", u.Id.ToString(), new { email, row.Enabled }, http.Ip());
            return Scim(await UserJson(repo, tid, (await repo.UserAsync(tid, u.Id, ct))!, ct), 201);
        });

        g.MapPut("/Users/{id}", async (string id, HttpContext http, ScimRepo repo, UserRepo users, AuditRepo audit, CancellationToken ct) =>
        {
            var tid = Tid(http);
            if (!Guid.TryParse(id, out var uid) || await repo.UserAsync(tid, uid, ct) is not { } u) return NotFound();
            var body = await Read(http);
            if (body is null) return Error(400, "The body is not a SCIM user.", "invalidSyntax");
            if (await ApplyUser(users, u, body, ct) is { } bad) return bad;
            return await SaveUser(repo, audit, http, tid, u, ct);
        });

        g.MapMethods("/Users/{id}", ["PATCH"], async (string id, HttpContext http, ScimRepo repo, UserRepo users, AuditRepo audit, CancellationToken ct) =>
        {
            var tid = Tid(http);
            if (!Guid.TryParse(id, out var uid) || await repo.UserAsync(tid, uid, ct) is not { } u) return NotFound();
            var body = await Read(http);
            if (body?["Operations"] is not JsonArray ops) return Error(400, "A PATCH needs Operations.", "invalidSyntax");
            foreach (var op in ops)
            {
                var kind = ((string?)op?["op"] ?? "").ToLowerInvariant();
                var path = (string?)op?["path"];
                var value = op?["value"];
                if (kind is not ("add" or "replace" or "remove")) return Error(400, $"Unknown operation '{kind}'.", "invalidSyntax");
                var change = path is null ? value as JsonObject ?? new JsonObject() : Nest(path, kind == "remove" ? null : value?.DeepClone());
                if (await ApplyUser(users, u, change, ct) is { } bad) return bad;
            }
            return await SaveUser(repo, audit, http, tid, u, ct);
        });

        g.MapDelete("/Users/{id}", async (string id, HttpContext http, ScimRepo repo, AuditRepo audit, CancellationToken ct) =>
        {
            var tid = Tid(http);
            if (!Guid.TryParse(id, out var uid) || !await repo.DeleteUserAsync(tid, uid, ct)) return NotFound();
            SessionGate.Forget(uid);
            await audit.WriteAsync(tid, null, "scim", "scim.user_deleted", "user", uid.ToString(), null, http.Ip());
            return Results.NoContent();
        });

        // groups
        g.MapGet("/Groups", async (HttpContext http, ScimRepo repo, string? filter, int? startIndex, int? count, CancellationToken ct) =>
        {
            var tid = Tid(http);
            string? name = null;
            if (!string.IsNullOrWhiteSpace(filter))
            {
                var m = Regex.Match(filter, "^\\s*displayName\\s+eq\\s+\"([^\"]*)\"\\s*$", RegexOptions.IgnoreCase);
                if (!m.Success) return Error(400, "Only filters of the form displayName eq \"…\" are supported.", "invalidFilter");
                name = m.Groups[1].Value;
            }
            var (rows, total) = await repo.GroupsAsync(tid, name, Math.Max(1, startIndex ?? 1), Math.Clamp(count ?? 100, 0, 200), ct);
            var list = new JsonArray();
            foreach (var r in rows) list.Add(await GroupJson(repo, tid, r, ct));
            return Scim(new JsonObject { ["schemas"] = new JsonArray(ListSchema), ["totalResults"] = total, ["startIndex"] = Math.Max(1, startIndex ?? 1), ["itemsPerPage"] = rows.Count, ["Resources"] = list });
        });
        g.MapGet("/Groups/{id}", async (string id, HttpContext http, ScimRepo repo, CancellationToken ct) =>
            Guid.TryParse(id, out var gid) && await repo.GroupAsync(Tid(http), gid, ct) is { } gr ? Scim(await GroupJson(repo, Tid(http), gr, ct)) : NotFound());

        g.MapPost("/Groups", async (HttpContext http, ScimRepo repo, SsoOptions sso, AuditRepo audit, CancellationToken ct) =>
        {
            var tid = Tid(http);
            var body = await Read(http);
            var name = ((string?)body?["displayName"] ?? "").Trim();
            if (name.Length is 0 or > 200) return Error(400, "displayName is required.", "invalidValue");
            if ((await repo.GroupsAsync(tid, name, 1, 1, ct)).Total > 0) return Error(409, $"A group {name} already exists.", "uniqueness");
            var gr = await repo.CreateGroupAsync(tid, name, (string?)body?["externalId"], ct);
            var changed = await repo.ChangeMembersAsync(tid, gr.Id, MemberIds(body?["members"]), [], false, ct);
            await SyncRolesAsync(repo, sso, tid, changed, ct);
            await audit.WriteAsync(tid, null, "scim", "scim.group_created", "scim_group", gr.Id.ToString(), new { name, members = changed.Count }, http.Ip());
            return Scim(await GroupJson(repo, tid, gr, ct), 201);
        });

        g.MapPut("/Groups/{id}", async (string id, HttpContext http, ScimRepo repo, SsoOptions sso, CancellationToken ct) =>
        {
            var tid = Tid(http);
            if (!Guid.TryParse(id, out var gid) || await repo.GroupAsync(tid, gid, ct) is not { } gr) return NotFound();
            var body = await Read(http);
            var name = ((string?)body?["displayName"] ?? gr.DisplayName).Trim();
            await repo.RenameGroupAsync(tid, gid, name, (string?)body?["externalId"], ct);
            var changed = await repo.ChangeMembersAsync(tid, gid, MemberIds(body?["members"]), [], true, ct);
            // a rename can change the role of every member
            await SyncRolesAsync(repo, sso, tid, changed.Union((await repo.MembersAsync(tid, gid, ct)).Select(m => m.Id)).ToList(), ct);
            return Scim(await GroupJson(repo, tid, (await repo.GroupAsync(tid, gid, ct))!, ct));
        });

        g.MapMethods("/Groups/{id}", ["PATCH"], async (string id, HttpContext http, ScimRepo repo, SsoOptions sso, AuditRepo audit, CancellationToken ct) =>
        {
            var tid = Tid(http);
            if (!Guid.TryParse(id, out var gid) || await repo.GroupAsync(tid, gid, ct) is not { } gr) return NotFound();
            var body = await Read(http);
            if (body?["Operations"] is not JsonArray ops) return Error(400, "A PATCH needs Operations.", "invalidSyntax");
            var touched = new List<Guid>();
            foreach (var op in ops)
            {
                var kind = ((string?)op?["op"] ?? "").ToLowerInvariant();
                var path = (string?)op?["path"] ?? "";
                var value = op?["value"];
                if (path.Equals("displayName", StringComparison.OrdinalIgnoreCase) || (path.Length == 0 && value?["displayName"] is not null))
                {
                    await repo.RenameGroupAsync(tid, gid, ((string?)(path.Length == 0 ? value!["displayName"] : value) ?? gr.DisplayName).Trim(), null, ct);
                    touched.AddRange((await repo.MembersAsync(tid, gid, ct)).Select(m => m.Id));
                }
                var memberFilter = Regex.Match(path, "^members\\[\\s*value\\s+eq\\s+\"([^\"]+)\"\\s*\\]$", RegexOptions.IgnoreCase);
                if (memberFilter.Success && kind == "remove" && Guid.TryParse(memberFilter.Groups[1].Value, out var one))
                    touched.AddRange(await repo.ChangeMembersAsync(tid, gid, [], [one], false, ct));
                else if (path.Equals("members", StringComparison.OrdinalIgnoreCase) || (path.Length == 0 && value?["members"] is not null))
                {
                    var ids = MemberIds(path.Length == 0 ? value!["members"] : value);
                    touched.AddRange(kind switch
                    {
                        "add" => await repo.ChangeMembersAsync(tid, gid, ids, [], false, ct),
                        "remove" => await repo.ChangeMembersAsync(tid, gid, [], value is null ? (await repo.MembersAsync(tid, gid, ct)).Select(m => m.Id) : ids, false, ct),
                        _ => await repo.ChangeMembersAsync(tid, gid, ids, [], true, ct)
                    });
                }
            }
            await SyncRolesAsync(repo, sso, tid, touched.Distinct().ToList(), ct);
            await audit.WriteAsync(tid, null, "scim", "scim.group_changed", "scim_group", gid.ToString(), new { members = touched.Distinct().Count() }, http.Ip());
            return Scim(await GroupJson(repo, tid, (await repo.GroupAsync(tid, gid, ct))!, ct));
        });

        g.MapDelete("/Groups/{id}", async (string id, HttpContext http, ScimRepo repo, SsoOptions sso, AuditRepo audit, CancellationToken ct) =>
        {
            var tid = Tid(http);
            if (!Guid.TryParse(id, out var gid) || await repo.GroupAsync(tid, gid, ct) is null) return NotFound();
            var members = await repo.DeleteGroupAsync(tid, gid, ct);
            await SyncRolesAsync(repo, sso, tid, members, ct);
            await audit.WriteAsync(tid, null, "scim", "scim.group_deleted", "scim_group", gid.ToString(), null, http.Ip());
            return Results.NoContent();
        });
    }

    // ---------------- helpers ----------------

    private static Guid Tid(HttpContext http) => (Guid)http.Items["scim.tenant"]!;

    private static async Task<Guid?> TenantOfAsync(HttpContext http)
    {
        var h = http.Request.Headers.Authorization.ToString();
        if (!h.StartsWith("Bearer " + TokenPrefix, StringComparison.Ordinal)) return null;
        var token = h["Bearer ".Length..].Trim();
        var rest = token[TokenPrefix.Length..];
        var i = rest.IndexOf('_');
        if (i != 10) return null;
        var hit = await http.RequestServices.GetRequiredService<ScimRepo>().FindTokenAsync(rest[..10], http.RequestAborted);
        if (hit is null) return null;
        return CryptographicOperations.FixedTimeEquals(Encoding.ASCII.GetBytes(ApiTokens.Hash(token)), Encoding.ASCII.GetBytes(hit.Hash)) ? hit.TenantId : null;
    }

    private static IResult Scim(JsonNode body, int status = 200) => Results.Text(body.ToJsonString(), "application/scim+json", Encoding.UTF8, status);
    private static IResult NotFound() => Error(404, "Not found.");
    private static IResult Error(int status, string detail, string? scimType = null)
    {
        var o = new JsonObject { ["schemas"] = new JsonArray(ErrorSchema), ["status"] = status.ToString(), ["detail"] = detail };
        if (scimType is not null) o["scimType"] = scimType;
        return Scim(o, status);
    }

    private static async Task<JsonObject?> Read(HttpContext http)
    {
        try { return (await JsonNode.ParseAsync(http.Request.Body, cancellationToken: http.RequestAborted)) as JsonObject; }
        catch (JsonException) { return null; }
    }

    /// <summary>A PATCH path such as name.givenName turned into the object it changes.</summary>
    private static JsonObject Nest(string path, JsonNode? value)
    {
        var parts = path.Split('.');
        var root = new JsonObject();
        var cur = root;
        for (var i = 0; i < parts.Length - 1; i++) { var n = new JsonObject(); cur[parts[i]] = n; cur = n; }
        cur[parts[^1]] = value;
        return root;
    }

    private static async Task<IResult?> ApplyUser(UserRepo users, ScimUserRow u, JsonObject change, CancellationToken ct)
    {
        foreach (var (k, v) in change)
        {
            switch (k.ToLowerInvariant())
            {
                case "active":
                    u.Enabled = v is JsonValue jv && (jv.TryGetValue<bool>(out var b) ? b : jv.TryGetValue<string>(out var s) && s.Equals("true", StringComparison.OrdinalIgnoreCase));
                    break;
                case "displayname": u.DisplayName = (string?)v ?? u.Email; break;
                case "externalid": u.ScimExternalId = (string?)v; break;
                case "name":
                    if (v is JsonObject n)
                    {
                        if (n.ContainsKey("givenName")) u.FirstName = (string?)n["givenName"] ?? "";
                        if (n.ContainsKey("familyName")) u.LastName = (string?)n["familyName"] ?? "";
                        if (n["formatted"] is { } f && string.IsNullOrEmpty(u.DisplayName)) u.DisplayName = (string?)f ?? "";
                    }
                    break;
                case "username":
                    var email = ((string?)v ?? "").Trim();
                    if (!email.Contains('@')) return Error(400, "userName must be an e-mail address.", "invalidValue");
                    if (!email.Equals(u.Email, StringComparison.OrdinalIgnoreCase))
                    {
                        if (await users.FindByEmailAsync(email, ct) is not null) return Error(409, $"A user {email} already exists.", "uniqueness");
                        u.Email = email;
                    }
                    break;
            }
        }
        return null;
    }

    private static async Task<IResult> SaveUser(ScimRepo repo, AuditRepo audit, HttpContext http, Guid tid, ScimUserRow u, CancellationToken ct)
    {
        var was = await repo.UserAsync(tid, u.Id, ct);
        await repo.UpdateUserAsync(tid, u, ct);
        SessionGate.Forget(u.Id);
        if (was is { Enabled: true } && !u.Enabled)
            await audit.WriteAsync(tid, null, "scim", "scim.user_deactivated", "user", u.Id.ToString(), new { u.Email }, http.Ip());
        else
            await audit.WriteAsync(tid, null, "scim", "scim.user_updated", "user", u.Id.ToString(), new { u.Email, u.Enabled }, http.Ip());
        return Scim(await UserJson(repo, tid, (await repo.UserAsync(tid, u.Id, ct))!, ct));
    }

    private static IEnumerable<Guid> MemberIds(JsonNode? members) =>
        (members as JsonArray ?? []).Select(m => (string?)m?["value"]).Where(v => Guid.TryParse(v, out _)).Select(v => Guid.Parse(v!)).ToList();

    /// <summary>The role of each SCIM-managed user follows its groups (Sso:GroupRoles), or the default role without a mapped group.</summary>
    private static async Task SyncRolesAsync(ScimRepo repo, SsoOptions sso, Guid tid, List<Guid> users, CancellationToken ct)
    {
        foreach (var uid in users.Distinct())
        {
            if (await repo.UserAsync(tid, uid, ct) is not { ScimManaged: true } u) continue;
            var role = SsoService.RoleFromGroups(sso, (await repo.GroupsOfAsync(tid, uid, ct)).Select(g => g.Name)) ?? SsoService.DefaultRoleOf(sso);
            if (role != u.Role) { await repo.SetRoleAsync(tid, uid, role, ct); SessionGate.Forget(uid); }
        }
    }

    private static async Task<JsonObject> UserJson(ScimRepo repo, Guid tid, ScimUserRow u, CancellationToken ct) => new()
    {
        ["schemas"] = new JsonArray(UserSchema), ["id"] = u.Id.ToString(), ["externalId"] = u.ScimExternalId, ["userName"] = u.Email,
        ["name"] = new JsonObject { ["givenName"] = u.FirstName, ["familyName"] = u.LastName, ["formatted"] = u.DisplayName },
        ["displayName"] = u.DisplayName, ["active"] = u.Enabled,
        ["emails"] = new JsonArray(new JsonObject { ["value"] = u.Email, ["type"] = "work", ["primary"] = true }),
        ["groups"] = new JsonArray((await repo.GroupsOfAsync(tid, u.Id, ct)).Select(g => (JsonNode)new JsonObject { ["value"] = g.Id.ToString(), ["display"] = g.Name }).ToArray()),
        ["roles"] = new JsonArray(new JsonObject { ["value"] = u.Role }),
        ["meta"] = new JsonObject { ["resourceType"] = "User", ["created"] = u.CreatedAt.ToString("o"), ["location"] = $"/scim/v2/Users/{u.Id}" }
    };

    private static async Task<JsonObject> GroupJson(ScimRepo repo, Guid tid, ScimGroupRow g, CancellationToken ct) => new()
    {
        ["schemas"] = new JsonArray(GroupSchema), ["id"] = g.Id.ToString(), ["externalId"] = g.ExternalId, ["displayName"] = g.DisplayName,
        ["members"] = new JsonArray((await repo.MembersAsync(tid, g.Id, ct)).Select(m => (JsonNode)new JsonObject { ["value"] = m.Id.ToString(), ["display"] = m.Email }).ToArray()),
        ["meta"] = new JsonObject { ["resourceType"] = "Group", ["created"] = g.CreatedAt.ToString("o"), ["location"] = $"/scim/v2/Groups/{g.Id}" }
    };
}
