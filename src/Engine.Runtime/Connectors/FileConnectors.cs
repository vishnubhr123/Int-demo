using System.Text;
using Engine.Core;
using FluentFTP;
using Microsoft.Extensions.Logging;
using Renci.SshNet;
using Renci.SshNet.Common;

namespace Engine.Runtime.Connectors;

public sealed class FileSource(ConnectorContext ctx) : PollingSource(ctx)
{
    protected override async Task PollAsync(MessageSink sink, CancellationToken ct)
    {
        var cfg = Ctx.Config;
        var dir = PathGuard.Resolve(Ctx.Options, Ctx.TenantId, cfg.Require("directory"));
        Directory.CreateDirectory(dir);
        var pattern = cfg.Get("pattern", "*");
        var mode = cfg.Get("contentMode", "text");
        var deleteAfter = cfg.Get("afterRead", "move").Equals("delete", StringComparison.OrdinalIgnoreCase);

        foreach (var file in Directory.EnumerateFiles(dir).Where(f => Glob.IsMatch(Path.GetFileName(f), pattern))
                     .OrderBy(File.GetLastWriteTimeUtc).Take(200).ToList())
        {
            ct.ThrowIfCancellationRequested();
            if (DateTime.UtcNow - File.GetLastWriteTimeUtc(file) < TimeSpan.FromSeconds(1)) continue; // still being written
            byte[] bytes;
            try { bytes = await File.ReadAllBytesAsync(file, ct); }
            catch (IOException) { continue; }

            if (bytes.Length > Ctx.Options.MaxMessageBytes)
            {
                MoveTo(dir, file, "error");
                Ctx.Logger.LogWarning("File {File} exceeds max message size and was moved to error", file);
                continue;
            }
            var map = new Dictionary<string, string> { ["filename"] = Path.GetFileName(file), ["source"] = "file" };
            var result = await sink(new InboundMessage(PayloadCodec.Decode(bytes, mode), map), ct);
            if (result.Failed) MoveTo(dir, file, "error");
            else if (deleteAfter) File.Delete(file);
            else MoveTo(dir, file, "processed");
        }
    }

    private static void MoveTo(string dir, string file, string sub)
    {
        var target = Path.Combine(dir, sub);
        Directory.CreateDirectory(target);
        var dest = Path.Combine(target, Path.GetFileName(file));
        if (File.Exists(dest)) dest = Path.Combine(target, $"{DateTime.UtcNow:yyyyMMddHHmmssfff}_{Path.GetFileName(file)}");
        File.Move(file, dest);
    }
}

public sealed class FileDestination(ConnectorContext ctx) : IDestinationConnector
{
    public async Task SendAsync(OutboundMessage m, CancellationToken ct)
    {
        var cfg = ctx.Config;
        var dir = PathGuard.Resolve(ctx.Options, ctx.TenantId, cfg.Require("directory"));
        Directory.CreateDirectory(dir);
        var name = Templates.SafeFileName(Templates.Render(cfg.Get("fileName", "{{messageId}}.dat"), m, ctx.ChannelName));
        var path = Path.Combine(dir, name);
        var bytes = PayloadCodec.Encode(m.Content, cfg.Get("contentMode", "text"));
        if (cfg.GetBool("append", false))
        {
            await using var fs = new FileStream(path, FileMode.Append, FileAccess.Write, FileShare.Read);
            await fs.WriteAsync(bytes, ct);
            return;
        }
        var tmp = path + ".tmp";
        await File.WriteAllBytesAsync(tmp, bytes, ct);
        File.Move(tmp, path, overwrite: true);
    }

    public ValueTask DisposeAsync() => ValueTask.CompletedTask;
}

internal static class SftpFactory
{
    public static async Task<SftpClient> ConnectAsync(ConnectorContext ctx, CancellationToken ct)
    {
        var cfg = ctx.Config;
        var host = cfg.Require("host");
        await NetworkGuard.EnsureAllowedAsync(host, ctx.Options, ct);
        var port = cfg.GetInt("port", 22);
        var user = cfg.Require("username");
        var auth = new List<AuthenticationMethod>();
        var key = cfg.Get("privateKey");
        if (!string.IsNullOrWhiteSpace(key))
        {
            using var ms = new MemoryStream(Encoding.UTF8.GetBytes(key));
            var pass = cfg.Get("passphrase");
            auth.Add(new PrivateKeyAuthenticationMethod(user, string.IsNullOrEmpty(pass) ? new PrivateKeyFile(ms) : new PrivateKeyFile(ms, pass)));
        }
        if (!string.IsNullOrEmpty(cfg.Get("password"))) auth.Add(new PasswordAuthenticationMethod(user, cfg.Get("password")));
        if (auth.Count == 0) throw new ArgumentException("SFTP needs a password or privateKey.");

        var client = new SftpClient(new ConnectionInfo(host, port, user, auth.ToArray()) { Timeout = TimeSpan.FromSeconds(cfg.GetInt("timeoutSeconds", 20)) });
        var expected = cfg.Get("hostKeySha256");
        client.HostKeyReceived += (_, e) =>
        {
            if (string.IsNullOrEmpty(expected)) { e.CanTrust = true; return; }
            e.CanTrust = string.Equals(Convert.ToBase64String(e.FingerPrint), expected.TrimEnd('='), StringComparison.Ordinal)
                         || string.Equals(Convert.ToBase64String(e.FingerPrint).TrimEnd('='), expected.TrimEnd('='), StringComparison.Ordinal)
                         || string.Equals(e.FingerPrintSHA256.TrimEnd('='), expected.TrimEnd('='), StringComparison.Ordinal);
        };
        client.Connect();
        return client;
    }
}

public sealed class SftpSource(ConnectorContext ctx) : PollingSource(ctx)
{
    protected override async Task PollAsync(MessageSink sink, CancellationToken ct)
    {
        var cfg = Ctx.Config;
        using var client = await SftpFactory.ConnectAsync(Ctx, ct);
        var dir = cfg.Get("remoteDirectory", ".");
        var pattern = cfg.Get("pattern", "*");
        var mode = cfg.Get("contentMode", "text");
        var deleteAfter = cfg.Get("afterRead", "move").Equals("delete", StringComparison.OrdinalIgnoreCase);
        foreach (var f in client.ListDirectory(dir).Where(x => x.IsRegularFile && Glob.IsMatch(x.Name, pattern)).OrderBy(x => x.LastWriteTimeUtc).Take(100))
        {
            ct.ThrowIfCancellationRequested();
            if (DateTime.UtcNow - f.LastWriteTimeUtc < TimeSpan.FromSeconds(2)) continue;
            if (f.Length > Ctx.Options.MaxMessageBytes) continue;
            using var ms = new MemoryStream();
            client.DownloadFile(f.FullName, ms);
            var map = new Dictionary<string, string> { ["filename"] = f.Name, ["source"] = "sftp", ["remoteDirectory"] = dir };
            var res = await sink(new InboundMessage(PayloadCodec.Decode(ms.ToArray(), mode), map), ct);
            var sub = res.Failed ? "error" : "processed";
            if (!res.Failed && deleteAfter) { client.DeleteFile(f.FullName); continue; }
            var targetDir = dir.TrimEnd('/') + "/" + sub;
            if (!client.Exists(targetDir)) client.CreateDirectory(targetDir);
            var target = targetDir + "/" + f.Name;
            if (client.Exists(target)) target = targetDir + "/" + DateTime.UtcNow.ToString("yyyyMMddHHmmssfff") + "_" + f.Name;
            client.RenameFile(f.FullName, target);
        }
    }
}

public sealed class SftpDestination(ConnectorContext ctx) : IDestinationConnector
{
    public async Task SendAsync(OutboundMessage m, CancellationToken ct)
    {
        var cfg = ctx.Config;
        using var client = await SftpFactory.ConnectAsync(ctx, ct);
        var dir = cfg.Get("remoteDirectory", ".").TrimEnd('/');
        var name = Templates.SafeFileName(Templates.Render(cfg.Get("fileName", "{{messageId}}.dat"), m, ctx.ChannelName));
        var tmp = $"{dir}/{name}.tmp";
        using var ms = new MemoryStream(PayloadCodec.Encode(m.Content, cfg.Get("contentMode", "text")));
        client.UploadFile(ms, tmp, true);
        var final = $"{dir}/{name}";
        if (client.Exists(final)) client.DeleteFile(final);
        client.RenameFile(tmp, final);
    }

    public ValueTask DisposeAsync() => ValueTask.CompletedTask;
}

internal static class FtpFactory
{
    public static async Task<AsyncFtpClient> ConnectAsync(ConnectorContext ctx, CancellationToken ct)
    {
        var cfg = ctx.Config;
        var host = cfg.Require("host");
        await NetworkGuard.EnsureAllowedAsync(host, ctx.Options, ct);
        var client = new AsyncFtpClient(host, cfg.Get("username", "anonymous"), cfg.Get("password"), cfg.GetInt("port", 21));
        var tls = cfg.Get("encryption", ctx.Config.Type.Equals("ftps", StringComparison.OrdinalIgnoreCase) ? "explicit" : "none").ToLowerInvariant();
        client.Config.EncryptionMode = tls switch { "explicit" => FtpEncryptionMode.Explicit, "implicit" => FtpEncryptionMode.Implicit, _ => FtpEncryptionMode.None };
        client.Config.ValidateAnyCertificate = cfg.GetBool("acceptAnyCertificate", false);
        client.Config.ConnectTimeout = cfg.GetInt("timeoutSeconds", 20) * 1000;
        await client.Connect(ct);
        return client;
    }
}

public sealed class FtpSource(ConnectorContext ctx) : PollingSource(ctx)
{
    protected override async Task PollAsync(MessageSink sink, CancellationToken ct)
    {
        var cfg = Ctx.Config;
        await using var client = await FtpFactory.ConnectAsync(Ctx, ct);
        var dir = cfg.Get("remoteDirectory", "/");
        var pattern = cfg.Get("pattern", "*");
        var mode = cfg.Get("contentMode", "text");
        var deleteAfter = cfg.Get("afterRead", "move").Equals("delete", StringComparison.OrdinalIgnoreCase);
        var items = await client.GetListing(dir, ct);
        foreach (var f in items.Where(i => i.Type == FtpObjectType.File && Glob.IsMatch(i.Name, pattern)).OrderBy(i => i.Modified).Take(100))
        {
            ct.ThrowIfCancellationRequested();
            if (f.Size > Ctx.Options.MaxMessageBytes) continue;
            using var ms = new MemoryStream();
            await client.DownloadStream(ms, f.FullName, token: ct);
            var map = new Dictionary<string, string> { ["filename"] = f.Name, ["source"] = "ftp", ["remoteDirectory"] = dir };
            var res = await sink(new InboundMessage(PayloadCodec.Decode(ms.ToArray(), mode), map), ct);
            if (!res.Failed && deleteAfter) { await client.DeleteFile(f.FullName, ct); continue; }
            var targetDir = dir.TrimEnd('/') + "/" + (res.Failed ? "error" : "processed");
            if (!await client.DirectoryExists(targetDir, ct)) await client.CreateDirectory(targetDir, ct);
            await client.MoveFile(f.FullName, targetDir + "/" + f.Name, FtpRemoteExists.Overwrite, ct);
        }
    }
}

public sealed class FtpDestination(ConnectorContext ctx) : IDestinationConnector
{
    public async Task SendAsync(OutboundMessage m, CancellationToken ct)
    {
        var cfg = ctx.Config;
        await using var client = await FtpFactory.ConnectAsync(ctx, ct);
        var dir = cfg.Get("remoteDirectory", "/").TrimEnd('/');
        var name = Templates.SafeFileName(Templates.Render(cfg.Get("fileName", "{{messageId}}.dat"), m, ctx.ChannelName));
        using var ms = new MemoryStream(PayloadCodec.Encode(m.Content, cfg.Get("contentMode", "text")));
        var status = await client.UploadStream(ms, $"{dir}/{name}", FtpRemoteExists.Overwrite, true, token: ct);
        if (status == FtpStatus.Failed) throw new IOException("FTP upload failed.");
    }

    public ValueTask DisposeAsync() => ValueTask.CompletedTask;
}
