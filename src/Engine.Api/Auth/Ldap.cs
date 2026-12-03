using System.DirectoryServices.Protocols;
using System.Net;
using System.Security.Cryptography;
using Engine.Core;
using Engine.Data;

namespace Engine.Api.Auth;

/// <summary>Sign-in against a company directory (Active Directory, OpenLDAP). The password is checked by the directory; NexBridge never stores it.</summary>
public sealed class LdapOptions
{
    public bool Enabled { get; set; }
    public string Host { get; set; } = "";
    public int Port { get; set; } = 389;
    /// <summary>LDAPS (usually port 636).</summary>
    public bool UseSsl { get; set; }
    public bool StartTls { get; set; }
    /// <summary>Service account used to find the user's entry, for example cn=svc-nexbridge,ou=service,dc=example,dc=org. Empty = anonymous search.</summary>
    public string BindDn { get; set; } = "";
    public string BindPassword { get; set; } = "";
    public string BaseDn { get; set; } = "";
    /// <summary>{0} is the e-mail or user name typed on the sign-in page (escaped). Active Directory: (|(mail={0})(userPrincipalName={0})(sAMAccountName={0})).</summary>
    public string UserFilter { get; set; } = "(|(mail={0})(uid={0}))";
    public string EmailAttribute { get; set; } = "mail";
    public string NameAttribute { get; set; } = "cn";
    /// <summary>Groups are read from memberOf and also searched with this filter; {0} is the user's DN.</summary>
    public string GroupFilter { get; set; } = "(|(member={0})(uniqueMember={0}))";
    public string GroupBaseDn { get; set; } = "";
    /// <summary>Group name (cn) mapped to a role, for example { "nexbridge-admins": "TenantAdmin" }.</summary>
    public Dictionary<string, string> GroupRoles { get; set; } = new();
    /// <summary>Create the user on first sign-in in this company (tenant slug).</summary>
    public bool AutoProvision { get; set; }
    public string TenantSlug { get; set; } = "";
    public string DefaultRole { get; set; } = Roles.Viewer;
    /// <summary>Only directory users in one of the mapped groups may sign in.</summary>
    public bool RequireGroup { get; set; }
    public int TimeoutSeconds { get; set; } = 10;
}

public sealed record LdapIdentity(string Dn, string Email, string Name, List<string> Groups);

public sealed class LdapService(LdapOptions o, UserRepo users, TenantRepo tenants, AuditRepo audit, ILogger<LdapService> log)
{
    public bool Enabled => o.Enabled && o.Host.Length > 0 && o.BaseDn.Length > 0;

    private LdapConnection Connect()
    {
        var c = new LdapConnection(new LdapDirectoryIdentifier(o.Host, o.Port)) { AuthType = AuthType.Basic, Timeout = TimeSpan.FromSeconds(o.TimeoutSeconds) };
        c.SessionOptions.ProtocolVersion = 3;
        c.SessionOptions.ReferralChasing = ReferralChasingOptions.None;
        if (o.UseSsl) c.SessionOptions.SecureSocketLayer = true;
        if (o.StartTls) c.SessionOptions.StartTransportLayerSecurity(null);
        return c;
    }

    /// <summary>RFC 4515 escaping so typed text cannot change the search filter.</summary>
    public static string Escape(string s)
    {
        var sb = new System.Text.StringBuilder();
        foreach (var ch in s)
            sb.Append(ch switch { '\\' => @"\5c", '*' => @"\2a", '(' => @"\28", ')' => @"\29", '\0' => @"\00", _ => ch.ToString() });
        return sb.ToString();
    }

    /// <summary>Finds the entry, then binds as it with the password. Returns null when the directory says no.</summary>
    public LdapIdentity? Authenticate(string login, string password)
    {
        // an empty password would be an "unauthenticated bind", which many servers accept: never allow it
        if (string.IsNullOrEmpty(password) || string.IsNullOrWhiteSpace(login)) return null;
        using var c = Connect();
        if (o.BindDn.Length > 0) c.Bind(new NetworkCredential(o.BindDn, o.BindPassword));
        else c.Bind(new NetworkCredential("", ""));
        var filter = string.Format(o.UserFilter, Escape(login.Trim()));
        var res = (SearchResponse)c.SendRequest(new SearchRequest(o.BaseDn, filter, SearchScope.Subtree, o.EmailAttribute, o.NameAttribute, "memberOf"));
        if (res.Entries.Count != 1) return null; // none, or ambiguous
        var e = res.Entries[0];
        string? Attr(string n) => e.Attributes.Contains(n) && e.Attributes[n].Count > 0 ? e.Attributes[n][0]?.ToString() : null;
        try
        {
            using var uc = Connect();
            uc.Bind(new NetworkCredential(e.DistinguishedName, password));
        }
        catch (LdapException ex) when (ex.ErrorCode == 49) { return null; } // invalid credentials
        var groups = new List<string>();
        if (e.Attributes.Contains("memberOf"))
            foreach (var g in e.Attributes["memberOf"].GetValues(typeof(string)).Cast<string>()) groups.Add(Cn(g));
        if (o.GroupFilter.Length > 0)
        {
            var gr = (SearchResponse)c.SendRequest(new SearchRequest(o.GroupBaseDn.Length > 0 ? o.GroupBaseDn : o.BaseDn, string.Format(o.GroupFilter, Escape(e.DistinguishedName)), SearchScope.Subtree, "cn"));
            foreach (SearchResultEntry g in gr.Entries) groups.Add(g.Attributes.Contains("cn") ? g.Attributes["cn"][0]!.ToString()! : Cn(g.DistinguishedName));
        }
        var email = Attr(o.EmailAttribute) ?? (login.Contains('@') ? login.Trim() : "");
        return new LdapIdentity(e.DistinguishedName, email, Attr(o.NameAttribute) ?? email, groups.Distinct(StringComparer.OrdinalIgnoreCase).ToList());
    }

    private static string Cn(string dn)
    {
        var first = dn.Split(',')[0];
        return first.StartsWith("cn=", StringComparison.OrdinalIgnoreCase) ? first[3..] : first;
    }

    public sealed record Outcome(UserRow? User, TenantRow? Tenant);

    /// <summary>Signs in a directory user, creating the NexBridge account on first use when allowed. Platform admins never sign in this way.</summary>
    public async Task<Outcome> SignInAsync(string login, string password, string ip, CancellationToken ct)
    {
        LdapIdentity? id;
        try { id = await Task.Run(() => Authenticate(login, password), ct); }
        catch (Exception ex) when (ex is LdapException or DirectoryOperationException)
        {
            log.LogWarning(ex, "Directory sign-in is not available");
            return new(null, null);
        }
        if (id is null || !id.Email.Contains('@')) return new(null, null);
        var mapped = id.Groups.Select(g => o.GroupRoles.FirstOrDefault(kv => kv.Key.Equals(g, StringComparison.OrdinalIgnoreCase)).Value).FirstOrDefault(r => r is not null && Roles.All.Contains(r) && r != Roles.SuperAdmin);
        if (o.RequireGroup && mapped is null) return new(null, null);
        var user = await users.FindByEmailAsync(id.Email, ct);
        if (user is null)
        {
            if (!o.AutoProvision) return new(null, null);
            var tenant = await tenants.GetBySlugAsync(o.TenantSlug, ct);
            if (tenant is null) { log.LogWarning("Directory sign-in: tenant '{Slug}' does not exist", o.TenantSlug); return new(null, null); }
            var role = mapped ?? (Roles.All.Contains(o.DefaultRole) && o.DefaultRole != Roles.SuperAdmin ? o.DefaultRole : Roles.Viewer);
            // the local password is random and unknown: this account can only sign in through the directory
            user = await users.CreateAsync(tenant.Id, id.Email, id.Name, PasswordHasher.Hash(Convert.ToBase64String(RandomNumberGenerator.GetBytes(33)) + "Aa1!"), role, false, ct);
            await audit.WriteAsync(tenant.Id, user.Id, id.Email, "user.ldap_provisioned", "user", user.Id.ToString(), new { role, groups = id.Groups }, ip, ct);
        }
        if (user.Role == Roles.SuperAdmin) return new(null, null);
        var tn = await tenants.GetAsync(user.TenantId, ct);
        return new(user, tn);
    }
}
