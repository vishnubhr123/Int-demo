using System.Net;
using System.Text.RegularExpressions;

namespace Engine.Tests;

public partial class ApiIntegrationTests
{
    [Fact]
    public async Task Metrics_are_exposed_to_platform_admins_with_bounded_labels()
    {
        var t = await NewTenantAsync();
        var channel = UniqueName("metrics");
        var id = await CreateAndDeploy(t, new
        {
            name = channel,
            config = new
            {
                source = new { type = "channel", settings = new Dictionary<string, string>() },
                destinations = new[] { new { name = "out", type = "file", settings = new Dictionary<string, string> { ["directory"] = "metrics-out", ["fileName"] = "{{messageId}}.txt" } } }
            }
        });
        // 30 messages with 30 different file names and message ids
        for (var i = 0; i < 30; i++)
            await Post(t.Http, $"/api/channels/{id}/send", new { content = $"hello {i}", sourceMap = new Dictionary<string, string> { ["originalFilename"] = $"file-{Guid.NewGuid():N}.txt" } });
        Assert.Equal(HttpStatusCode.NotFound, (await t.Http.GetAsync("/metrics")).StatusCode);        // tenant users do not see metrics
        Assert.Equal(HttpStatusCode.NotFound, (await NewClient().GetAsync("/metrics")).StatusCode);   // nor does anyone without a sign-in
        var super = await SuperAsync();
        string text = "";
        await Eventually(async () =>
        {
            text = await super.GetStringAsync("/metrics");
            return text.Contains("nexbridge_deliveries_sent_total") && Regex.IsMatch(text, $"nexbridge_messages_received_total\\{{[^}}]*channel=\"{Regex.Escape(channel)}\"[^}}]*\\}} 30") ? "ok" : null;
        });
        foreach (var name in new[] { "nexbridge_messages_received_total", "nexbridge_deliveries_sent_total", "nexbridge_delivery_duration_seconds_bucket", "http_server_request_duration_seconds" })
            Assert.Contains(name, text);
        // bounded labels: one series for this channel however many messages and files; no ids or file names as labels
        var mine = text.Split('\n').Where(l => l.StartsWith("nexbridge_messages_received_total{") && l.Contains($"channel=\"{channel}\"")).ToList();
        Assert.Single(mine);
        Assert.DoesNotContain("file-", text);
        var labels = Regex.Matches(text, @"^nexbridge_[a-z_]+\{(?<l>[^}]*)\}", RegexOptions.Multiline).SelectMany(m => Regex.Matches(m.Groups["l"].Value, "(?<k>[a-z_]+)=\"").Select(k => k.Groups["k"].Value)).ToHashSet();
        var allowed = new HashSet<string> { "tenant", "channel", "destination", "node", "kind", "result", "final", "name", "le", "otel_scope_name", "otel_scope_version", "otel_scope_schema_url" };
        Assert.True(labels.IsSubsetOf(allowed), "unexpected labels: " + string.Join(", ", labels.Except(allowed)));
    }

    /// <summary>The exported name of each NexBridge instrument (Prometheus convention: dots to underscores, unit seconds, counters _total).</summary>
    private static HashSet<string> ExportedNames()
    {
        var names = new HashSet<string>();
        using var listener = new System.Diagnostics.Metrics.MeterListener();
        listener.InstrumentPublished = (i, l) =>
        {
            if (i.Meter.Name != Engine.Runtime.Cluster.NbTelemetry.Name) return;
            var n = i.Name.Replace('.', '_') + (i.Unit == "s" ? "_seconds" : "");
            var counter = i.GetType().Name.StartsWith("Counter", StringComparison.Ordinal);
            names.Add(counter ? n + "_total" : n);
        };
        _ = Engine.Runtime.Cluster.NbTelemetry.Received;   // make sure the instruments exist
        listener.Start();
        return names;
    }

    [Fact]
    public void Dashboards_and_alert_rules_use_only_metrics_that_exist()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !Directory.Exists(Path.Combine(dir.FullName, "infra", "grafana"))) dir = dir.Parent;
        var root = dir!.FullName;
        var exported = ExportedNames();
        Assert.Contains("nexbridge_messages_received_total", exported);
        Assert.Contains("nexbridge_delivery_duration_seconds", exported);
        var files = Directory.GetFiles(Path.Combine(root, "infra", "grafana"), "*.json").Append(Path.Combine(root, "infra", "prometheus", "alerts.yml")).ToList();
        Assert.Equal(5, files.Count);
        foreach (var f in files)
        {
            var text = File.ReadAllText(f);
            if (f.EndsWith(".json")) System.Text.Json.JsonDocument.Parse(text).Dispose();
            foreach (Match m in Regex.Matches(text, @"nexbridge_[a-z_]+"))
            {
                var n = Regex.Replace(m.Value, "_(bucket|count|sum)$", "");
                Assert.True(exported.Contains(n), $"{Path.GetFileName(f)} uses {m.Value}, which NexBridge does not export");
            }
        }
    }
}
