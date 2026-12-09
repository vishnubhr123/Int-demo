using System.Text.Json;
using System.Text.Json.Nodes;
using Engine.Data;
using Fido2NetLib;
using Fido2NetLib.Objects;

namespace Engine.Api.Auth;

public sealed class WebAuthnOptions
{
    /// <summary>The relying party id: the host name users sign in on, for example nexbridge.example.com.</summary>
    public string RpId { get; set; } = "localhost";
    public string RpName { get; set; } = "NexBridge";
    /// <summary>Addresses the console is served from (scheme, host and port), for example https://nexbridge.example.com.</summary>
    public List<string> Origins { get; set; } = ["https://localhost", "http://localhost:5229"];
}

/// <summary>
/// WebAuthn (passkeys and security keys) as the second sign-in step or, when the tenant allows it, without a password.
/// Ceremonies use the Fido2 library; challenges are kept in the database for 5 minutes and used once.
/// </summary>
public sealed class WebAuthnService(WebAuthnRepo repo, WebAuthnOptions o)
{
    private readonly Fido2 _fido = new(new Fido2Configuration { ServerDomain = o.RpId, ServerName = o.RpName, Origins = o.Origins.ToHashSet() });

    public async Task<int> CountAsync(Guid tenantId, Guid userId, CancellationToken ct) => (await repo.ListAsync(tenantId, userId, ct)).Count;

    public async Task<JsonNode> RegisterOptionsAsync(UserRow u, CancellationToken ct)
    {
        var existing = await repo.ListAsync(u.TenantId, u.Id, ct);
        var opts = _fido.RequestNewCredential(new RequestNewCredentialParams
        {
            User = new Fido2User { Id = u.Id.ToByteArray(), Name = u.Email, DisplayName = string.IsNullOrEmpty(u.DisplayName) ? u.Email : u.DisplayName },
            ExcludeCredentials = existing.Select(e => new PublicKeyCredentialDescriptor(e.CredentialId)).ToList(),
            AuthenticatorSelection = new AuthenticatorSelection { ResidentKey = ResidentKeyRequirement.Preferred, UserVerification = UserVerificationRequirement.Preferred },
            AttestationPreference = AttestationConveyancePreference.None
        });
        await repo.SaveChallengeAsync("reg:" + u.Id, opts.ToJson(), ct);
        return JsonNode.Parse(opts.ToJson())!;
    }

    /// <summary>Checks the authenticator's answer and stores the credential. Returns the reason when it is refused.</summary>
    public async Task<string?> RegisterAsync(UserRow u, JsonElement credential, string name, CancellationToken ct)
    {
        var json = await repo.TakeChallengeAsync("reg:" + u.Id, ct);
        if (json is null) return "The registration took too long or was not started. Start again.";
        try
        {
            var raw = credential.Deserialize<AuthenticatorAttestationRawResponse>() ?? throw new JsonException("empty");
            var cred = await _fido.MakeNewCredentialAsync(new MakeNewCredentialParams
            {
                AttestationResponse = raw, OriginalOptions = CredentialCreateOptions.FromJson(json),
                IsCredentialIdUniqueToUserCallback = async (args, c) => !await repo.ExistsAsync(args.CredentialId, c)
            }, ct);
            await repo.AddAsync(new WebAuthnCredentialRow { TenantId = u.TenantId, UserId = u.Id, CredentialId = cred.Id, PublicKey = cred.PublicKey, SignCount = cred.SignCount, UserHandle = u.Id.ToByteArray(), Name = name }, ct);
            return null;
        }
        catch (Exception ex) when (ex is Fido2VerificationException or JsonException or FormatException or ArgumentException) { return "The authenticator's answer was not accepted: " + ex.Message; }
    }

    public async Task<JsonNode> LoginOptionsAsync(UserRow u, CancellationToken ct)
    {
        var creds = await repo.ListAsync(u.TenantId, u.Id, ct);
        var opts = _fido.GetAssertionOptions(new GetAssertionOptionsParams { AllowedCredentials = creds.Select(c => new PublicKeyCredentialDescriptor(c.CredentialId)).ToList(), UserVerification = UserVerificationRequirement.Preferred });
        await repo.SaveChallengeAsync("login:" + u.Id, opts.ToJson(), ct);
        return JsonNode.Parse(opts.ToJson())!;
    }

    /// <summary>The second step: null when the assertion is valid for this user.</summary>
    public async Task<string?> VerifyLoginAsync(UserRow u, JsonElement assertion, CancellationToken ct)
    {
        var json = await repo.TakeChallengeAsync("login:" + u.Id, ct);
        if (json is null) return "no open sign-in challenge";
        var (user, why) = await VerifyAsync(json, assertion, false, ct);
        return why ?? (user?.UserId == u.Id ? null : "the key belongs to another user");
    }

    /// <summary>Passwordless: options for any of the user's discoverable passkeys; the key identifies the challenge.</summary>
    public async Task<(string Key, JsonNode Options)> PasswordlessOptionsAsync(CancellationToken ct)
    {
        var opts = _fido.GetAssertionOptions(new GetAssertionOptionsParams { AllowedCredentials = [], UserVerification = UserVerificationRequirement.Required });
        var key = "pl:" + Guid.NewGuid().ToString("N");
        await repo.SaveChallengeAsync(key, opts.ToJson(), ct);
        return (key, JsonNode.Parse(opts.ToJson())!);
    }

    public async Task<(WebAuthnCredentialRow? Credential, string? Error)> VerifyPasswordlessAsync(string key, JsonElement assertion, CancellationToken ct)
    {
        if (!key.StartsWith("pl:")) return (null, "unknown challenge");
        var json = await repo.TakeChallengeAsync(key, ct);
        return json is null ? (null, "the sign-in took too long; start again") : await VerifyAsync(json, assertion, true, ct);
    }

    private async Task<(WebAuthnCredentialRow? Credential, string? Error)> VerifyAsync(string optionsJson, JsonElement assertion, bool requireUserVerification, CancellationToken ct)
    {
        try
        {
            var raw = assertion.Deserialize<AuthenticatorAssertionRawResponse>() ?? throw new JsonException("empty");
            var cred = await repo.FindAsync(raw.RawId, ct);
            if (cred is null) return (null, "unknown key");
            var res = await _fido.MakeAssertionAsync(new MakeAssertionParams
            {
                AssertionResponse = raw, OriginalOptions = AssertionOptions.FromJson(optionsJson), StoredPublicKey = cred.PublicKey, StoredSignatureCounter = (uint)cred.SignCount,
                IsUserHandleOwnerOfCredentialIdCallback = (args, _) => Task.FromResult(args.UserHandle is null || args.UserHandle.Length == 0 || args.UserHandle.AsSpan().SequenceEqual(cred.UserHandle))
            }, ct);
            if (requireUserVerification && raw.Response.AuthenticatorData is { Length: > 32 } ad && (ad[32] & 0x04) == 0) return (null, "the key did not verify the user (PIN or biometrics)");
            await repo.UsedAsync(cred.TenantId, cred.Id, res.SignCount, ct);
            return (cred, null);
        }
        catch (Exception ex) when (ex is Fido2VerificationException or JsonException or FormatException or ArgumentException) { return (null, ex.Message); }
    }
}
