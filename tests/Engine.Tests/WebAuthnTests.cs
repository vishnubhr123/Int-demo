using System.Net;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace Engine.Tests;

/// <summary>A software authenticator (P-256, "none" attestation) that answers WebAuthn ceremonies like a passkey would.</summary>
public sealed class SoftAuthenticator(string rpId = "localhost", string origin = "https://localhost")
{
    private readonly ECDsa _key = ECDsa.Create(ECCurve.NamedCurves.nistP256);
    public byte[] CredentialId { get; } = RandomNumberGenerator.GetBytes(16);
    private byte[] _userHandle = [];
    private uint _count;

    public static string B64(byte[] b) => Convert.ToBase64String(b).TrimEnd('=').Replace('+', '-').Replace('/', '_');
    private static byte[] FromB64(string s) { s = s.Replace('-', '+').Replace('_', '/'); return Convert.FromBase64String(s.PadRight(s.Length + (4 - s.Length % 4) % 4, '=')); }

    // ---- minimal CBOR ----
    private static void Head(List<byte> o, int major, long v)
    {
        var m = (byte)(major << 5);
        if (v < 24) o.Add((byte)(m | v));
        else if (v < 256) { o.Add((byte)(m | 24)); o.Add((byte)v); }
        else if (v < 65536) { o.Add((byte)(m | 25)); o.Add((byte)(v >> 8)); o.Add((byte)v); }
        else { o.Add((byte)(m | 26)); o.AddRange(BitConverter.GetBytes((uint)v).Reverse()); }
    }
    private static void Int(List<byte> o, long v) { if (v >= 0) Head(o, 0, v); else Head(o, 1, -1 - v); }
    private static void Bytes(List<byte> o, byte[] b) { Head(o, 2, b.Length); o.AddRange(b); }
    private static void Text(List<byte> o, string s) { var b = Encoding.UTF8.GetBytes(s); Head(o, 3, b.Length); o.AddRange(b); }

    private byte[] RpHash => SHA256.HashData(Encoding.UTF8.GetBytes(rpId));
    private static byte[] Counter(uint c) => BitConverter.GetBytes(c).Reverse().ToArray();

    public JsonObject Create(JsonNode options)
    {
        _userHandle = FromB64((string)options["user"]!["id"]!);
        var clientData = Encoding.UTF8.GetBytes(new JsonObject { ["type"] = "webauthn.create", ["challenge"] = (string)options["challenge"]!, ["origin"] = origin, ["crossOrigin"] = false }.ToJsonString());
        var p = _key.ExportParameters(false);
        var cose = new List<byte>();
        Head(cose, 5, 5); Int(cose, 1); Int(cose, 2); Int(cose, 3); Int(cose, -7); Int(cose, -1); Int(cose, 1); Int(cose, -2); Bytes(cose, p.Q.X!); Int(cose, -3); Bytes(cose, p.Q.Y!);
        var auth = new List<byte>(RpHash) { 0x45 };   // user present, user verified, attested credential data
        auth.AddRange(Counter(0)); auth.AddRange(new byte[16]); auth.Add(0); auth.Add((byte)CredentialId.Length); auth.AddRange(CredentialId); auth.AddRange(cose);
        var att = new List<byte>();
        Head(att, 5, 3); Text(att, "fmt"); Text(att, "none"); Text(att, "attStmt"); Head(att, 5, 0); Text(att, "authData"); Bytes(att, auth.ToArray());
        return new JsonObject
        {
            ["id"] = B64(CredentialId), ["rawId"] = B64(CredentialId), ["type"] = "public-key", ["clientExtensionResults"] = new JsonObject(),
            ["response"] = new JsonObject { ["clientDataJSON"] = B64(clientData), ["attestationObject"] = B64(att.ToArray()) }
        };
    }

    public JsonObject Get(JsonNode options, bool userVerified = true)
    {
        var clientData = Encoding.UTF8.GetBytes(new JsonObject { ["type"] = "webauthn.get", ["challenge"] = (string)options["challenge"]!, ["origin"] = origin, ["crossOrigin"] = false }.ToJsonString());
        var auth = new List<byte>(RpHash) { (byte)(userVerified ? 0x05 : 0x01) };
        auth.AddRange(Counter(++_count));
        var signed = auth.Concat(SHA256.HashData(clientData)).ToArray();
        var sig = _key.SignData(signed, HashAlgorithmName.SHA256, DSASignatureFormat.Rfc3279DerSequence);
        return new JsonObject
        {
            ["id"] = B64(CredentialId), ["rawId"] = B64(CredentialId), ["type"] = "public-key", ["clientExtensionResults"] = new JsonObject(),
            ["response"] = new JsonObject { ["authenticatorData"] = B64(auth.ToArray()), ["clientDataJSON"] = B64(clientData), ["signature"] = B64(sig), ["userHandle"] = B64(_userHandle) }
        };
    }
}

public partial class ApiIntegrationTests
{
    [Fact]
    public async Task Passkeys_register_sign_in_as_second_step_or_without_password_and_the_tenant_can_refuse_totp()
    {
        var t = await NewTenantAsync();
        var key = new SoftAuthenticator();
        var opts = await Post(t.Http, "/api/auth/webauthn/register/options", new { });
        var reg = await t.Http.PostAsJsonAsync("/api/auth/webauthn/register", new { name = "YubiKey", credential = JsonDocument.Parse(key.Create(JsonNode.Parse(opts.GetRawText())!).ToJsonString()).RootElement });
        Assert.True(reg.IsSuccessStatusCode, await reg.Content.ReadAsStringAsync());
        Assert.Contains("YubiKey", await t.Http.GetStringAsync("/api/auth/webauthn"));

        // the password alone is not enough any more: the key must answer
        var c = NewClient();
        var first = await c.PostAsJsonAsync("/api/auth/login", new { email = t.Email, password = Pw });
        Assert.Equal(HttpStatusCode.Unauthorized, first.StatusCode);
        var challenge = await Body(first);
        Assert.Equal("webauthn_required", challenge.GetProperty("code").GetString());
        var assertion = key.Get(JsonNode.Parse(challenge.GetProperty("options").GetRawText())!);
        var ok = await c.PostAsJsonAsync("/api/auth/login", new { email = t.Email, password = Pw, assertion = JsonDocument.Parse(assertion.ToJsonString()).RootElement });
        Assert.True(ok.IsSuccessStatusCode, await ok.Content.ReadAsStringAsync());
        // an answer for an old challenge, or from another key, is refused
        Assert.Equal(HttpStatusCode.Unauthorized, (await c.PostAsJsonAsync("/api/auth/login", new { email = t.Email, password = Pw, assertion = JsonDocument.Parse(assertion.ToJsonString()).RootElement })).StatusCode);
        var again = await Body(await c.PostAsJsonAsync("/api/auth/login", new { email = t.Email, password = Pw }));
        var forged = new SoftAuthenticator().Get(JsonNode.Parse(again.GetProperty("options").GetRawText())!);
        forged["id"] = SoftAuthenticator.B64(key.CredentialId); forged["rawId"] = SoftAuthenticator.B64(key.CredentialId);
        Assert.Equal(HttpStatusCode.Unauthorized, (await c.PostAsJsonAsync("/api/auth/login", new { email = t.Email, password = Pw, assertion = JsonDocument.Parse(forged.ToJsonString()).RootElement })).StatusCode);

        // passwordless: refused until the company allows it
        async Task<HttpResponseMessage> Passkey(bool uv = true)
        {
            var o = await Post(NewClient(), "/api/auth/passkey/options", new { });
            var a = key.Get(JsonNode.Parse(o.GetProperty("options").GetRawText())!, uv);
            return await NewClient().PostAsJsonAsync("/api/auth/passkey", new { key = o.GetProperty("key").GetString(), assertion = JsonDocument.Parse(a.ToJsonString()).RootElement });
        }
        Assert.Equal(HttpStatusCode.Unauthorized, (await Passkey()).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await t.Http.PutAsJsonAsync("/api/security/settings", new { allowPasswordless = true })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await Passkey()).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await Passkey(uv: false)).StatusCode);   // the key must verify the user (PIN, fingerprint)

        // phishing-resistant MFA only: users without a key cannot sign in with a password (or an app code)
        var editorEmail = $"ed-{Guid.NewGuid():N}"[..12] + "@x.test";
        await Post(t.Http, "/api/users", new { email = editorEmail, displayName = "E", role = "Editor", password = "Tmp!Passw0rd12" }, HttpStatusCode.Created);
        await LoginAsync(editorEmail, "Tmp!Passw0rd12");   // sets the editor's own password
        var other = await NewTenantAsync();
        Assert.Equal(HttpStatusCode.Conflict, (await other.Http.PutAsJsonAsync("/api/security/settings", new { requirePhishingResistantMfa = true })).StatusCode);   // would lock its admin out
        Assert.Equal(HttpStatusCode.OK, (await t.Http.PutAsJsonAsync("/api/security/settings", new { requirePhishingResistantMfa = true })).StatusCode);
        var refused = await NewClient().PostAsJsonAsync("/api/auth/login", new { email = editorEmail, password = Pw });
        Assert.Equal("passkey_required", (await Body(refused)).GetProperty("code").GetString());

        // removing and resetting keys is audited
        var id = (await Body(await t.Http.GetAsync("/api/auth/webauthn")))[0].GetProperty("id").GetGuid();
        Assert.Equal(HttpStatusCode.NoContent, (await t.Http.DeleteAsync($"/api/auth/webauthn/{id}")).StatusCode);
        var audit = await t.Http.GetStringAsync("/api/audit");
        Assert.Contains("webauthn.registered", audit); Assert.Contains("webauthn.removed", audit); Assert.Contains("login.webauthn", audit); Assert.Contains("login.refused_policy", audit);
    }
}
