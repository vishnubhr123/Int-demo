using Engine.Core;
using Engine.Data;

namespace Engine.Api;

/// <summary>Creates the platform tenant and first super admin. In Development also a demo tenant with sample channels.</summary>
public static class Seeder
{
    public static async Task RunAsync(IServiceProvider sp, IConfiguration cfg, bool development)
    {
        var tenants = sp.GetRequiredService<TenantRepo>();
        var users = sp.GetRequiredService<UserRepo>();
        var channels = sp.GetRequiredService<ChannelRepo>();
        var log = sp.GetRequiredService<ILoggerFactory>().CreateLogger("Seeder");

        var system = await tenants.GetBySlugAsync("system") ?? await tenants.CreateAsync("Platform", "system");
        var adminEmail = cfg["Seed:AdminEmail"];
        var adminPassword = cfg["Seed:AdminPassword"];
        if (!string.IsNullOrWhiteSpace(adminEmail) && !string.IsNullOrWhiteSpace(adminPassword)
            && await users.FindByEmailAsync(adminEmail) is null)
        {
            if (PasswordHasher.Validate(adminPassword) is { } problem) throw new InvalidOperationException("Seed:AdminPassword is weak. " + problem);
            await users.CreateAsync(system.Id, adminEmail, "Platform Admin", PasswordHasher.Hash(adminPassword), Roles.SuperAdmin, true);
            log.LogInformation("Created platform admin {Email}. The password must be changed at first login.", adminEmail);
        }

        if (!development) return;

        var demo = await tenants.GetBySlugAsync("acme") ?? await tenants.CreateAsync("Acme Health Logistics", "acme");
        async Task Ensure(string email, string name, string role)
        {
            if (await users.FindByEmailAsync(email) is null)
                await users.CreateAsync(demo.Id, email, name, PasswordHasher.Hash("ChangeMe!12345"), role, true);
        }
        await Ensure("admin@acme.local", "Acme Admin", Roles.TenantAdmin);
        await Ensure("editor@acme.local", "Acme Support", Roles.Editor);
        await Ensure("viewer@acme.local", "Acme Viewer", Roles.Viewer);

        if ((await channels.ListAsync(demo.Id)).Count == 0)
        {
            var cfg1 = new ChannelConfig
            {
                Source = new ConnectorConfig { Type = "file", Settings = new() { ["directory"] = "inbox/810", ["pattern"] = "*.edi", ["pollSeconds"] = "2" } },
                Transformer = new ScriptConfig
                {
                    Language = "javascript",
                    Code = "// Example: tag the file name and keep the EDI untouched\nchannelMap.put('invoiceFile', sourceMap.get('filename'));\nlogger.info('Invoice file ' + sourceMap.get('filename'));\nreturn msg;"
                },
                Destinations =
                [
                    new DestinationConfig { Name = "Archive", Type = "file", Settings = new() { ["directory"] = "outbox/810", ["fileName"] = "{{source.filename}}" } }
                ]
            };
            await channels.CreateAsync(demo.Id, "810 Invoice passthrough (demo)", "Copies 810 files from inbox/810 to outbox/810.", cfg1, "seed");
        }
    }
}
