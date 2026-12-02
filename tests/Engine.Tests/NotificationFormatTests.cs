using System.Text.Json;
using Engine.Runtime.Engine;
namespace Engine.Tests;
public class NotificationFormatTests
{
    [Fact]
    public void Teams_workflow_webhook_gets_an_adaptive_card()
    {
        var url = "https://prod-12.westus.logic.azure.com:443/workflows/abc/triggers/manual/paths/invoke?api-version=2016-06-01";
        Assert.True(NotificationFormat.IsTeams(url));
        var j = JsonDocument.Parse(NotificationFormat.Build(url, "Errors", "errors", "3 messages failed", new DateTime(2026, 1, 2, 3, 4, 0))).RootElement;
        Assert.Equal("message", j.GetProperty("type").GetString());
        var card = j.GetProperty("attachments")[0];
        Assert.Equal("application/vnd.microsoft.card.adaptive", card.GetProperty("contentType").GetString());
        Assert.Equal("AdaptiveCard", card.GetProperty("content").GetProperty("type").GetString());
        Assert.Contains("3 messages failed", card.GetProperty("content").GetProperty("body").ToString());
    }
    [Fact]
    public void Classic_teams_connector_gets_a_message_card_and_slack_gets_text()
    {
        var teams = JsonDocument.Parse(NotificationFormat.Build("https://contoso.webhook.office.com/webhookb2/x", "Down", "connection-down", "SFTP refused", DateTime.UtcNow)).RootElement;
        Assert.Equal("MessageCard", teams.GetProperty("@type").GetString());
        Assert.Equal("SFTP refused", teams.GetProperty("text").GetString());
        var slack = JsonDocument.Parse(NotificationFormat.Build("https://hooks.slack.com/services/x", "Down", "k", "m", DateTime.UtcNow)).RootElement;
        Assert.Equal("[NexBridge] Down: m", slack.GetProperty("text").GetString());
        Assert.False(NotificationFormat.IsTeams("https://hooks.slack.com/services/x"));
    }
}
