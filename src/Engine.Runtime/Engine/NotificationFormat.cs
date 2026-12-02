using System.Text.Json;
namespace Engine.Runtime.Engine;

/// <summary>Builds the JSON a chat webhook accepts. Microsoft Teams needs its own card format; Slack and generic services take {"text": ...}.</summary>
public static class NotificationFormat
{
    public static bool IsTeams(string url)
    {
        if (!Uri.TryCreate(url, UriKind.Absolute, out var u)) return false;
        var h = u.Host.ToLowerInvariant();
        return h.EndsWith(".webhook.office.com") || h.EndsWith(".logic.azure.com") || h.EndsWith(".powerplatform.com") || h.EndsWith(".office.com") && u.AbsolutePath.Contains("/webhook");
    }

    public static string Build(string url, string rule, string kind, string message, DateTime atUtc)
    {
        var title = $"NexBridge alert: {rule}";
        if (IsTeams(url))
        {
            var h = new Uri(url).Host.ToLowerInvariant();
            if (h.EndsWith(".webhook.office.com") || h.EndsWith(".office.com"))
                // classic Office 365 connector
                return JsonSerializer.Serialize(new Dictionary<string, object>
                {
                    ["@type"] = "MessageCard", ["@context"] = "https://schema.org/extensions", ["themeColor"] = "D64545",
                    ["summary"] = title, ["title"] = title, ["text"] = message,
                    ["sections"] = new[] { new { facts = new[] { new { name = "Kind", value = kind }, new { name = "Time (UTC)", value = atUtc.ToString("yyyy-MM-dd HH:mm") } } } }
                });
            // Teams "Workflows" webhook: an Adaptive Card inside a message
            return JsonSerializer.Serialize(new
            {
                type = "message",
                attachments = new[]
                {
                    new
                    {
                        contentType = "application/vnd.microsoft.card.adaptive", contentUrl = (string?)null,
                        content = new Dictionary<string, object>
                        {
                            ["$schema"] = "http://adaptivecards.io/schemas/adaptive-card.json", ["type"] = "AdaptiveCard", ["version"] = "1.4",
                            ["body"] = new object[]
                            {
                                new { type = "TextBlock", text = title, weight = "Bolder", size = "Medium", color = "Attention", wrap = true },
                                new { type = "TextBlock", text = message, wrap = true },
                                new { type = "FactSet", facts = new[] { new { title = "Kind", value = kind }, new { title = "Time (UTC)", value = atUtc.ToString("yyyy-MM-dd HH:mm") } } }
                            }
                        }
                    }
                }
            });
        }
        return JsonSerializer.Serialize(new { text = $"[NexBridge] {rule}: {message}", rule, kind, message, at = atUtc });
    }
}
