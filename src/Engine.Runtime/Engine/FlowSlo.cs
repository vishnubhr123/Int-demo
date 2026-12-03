using System.Text.Json;
using Engine.Data;

namespace Engine.Runtime.Engine;

/// <summary>Service levels a flow promises. Measured on the production channel (or the test channel before go-live).</summary>
public sealed class FlowSloSettings
{
    /// <summary>A document counts as on time when it is delivered within this many minutes of arriving.</summary>
    public int DeliverWithinMinutes { get; set; } = 60;
    /// <summary>Share of delivered documents that must be on time (percent).</summary>
    public double OnTimeTargetPct { get; set; } = 99;
    /// <summary>Largest share of failed messages allowed (percent).</summary>
    public double MaxErrorPct { get; set; } = 2;
    /// <summary>Held documents must be resolved (processed again or rejected) within this many hours.</summary>
    public int HeldResolveHours { get; set; } = 24;
    /// <summary>Measured over the last this many days.</summary>
    public int WindowDays { get; set; } = 7;

    private static readonly JsonSerializerOptions J = new(JsonSerializerDefaults.Web);
    public static FlowSloSettings Parse(string? json) { try { return JsonSerializer.Deserialize<FlowSloSettings>(json ?? "{}", J) ?? new(); } catch (JsonException) { return new(); } }
    public string ToJson() => JsonSerializer.Serialize(this, J);
    public List<string> Validate()
    {
        var e = new List<string>();
        if (DeliverWithinMinutes is < 1 or > 10080) e.Add("Delivery time must be 1 minute to 7 days.");
        if (OnTimeTargetPct is < 0 or > 100) e.Add("The on-time target is a percentage (0-100).");
        if (MaxErrorPct is < 0 or > 100) e.Add("The error limit is a percentage (0-100).");
        if (HeldResolveHours is < 1 or > 720) e.Add("Held documents must be resolved within 1 to 720 hours.");
        if (WindowDays is < 1 or > 90) e.Add("Measure over 1 to 90 days.");
        return e;
    }
}

public sealed record SloObjective(string Key, string Name, string Target, string Actual, string State);
public sealed record SloReport(string Channel, SloStats Stats, List<SloObjective> Objectives)
{
    public bool Breached => Objectives.Any(o => o.State == "breached");
}

public static class FlowSlo
{
    public static async Task<SloReport?> MeasureAsync(FlowRepo repo, FlowRow f, CancellationToken ct)
    {
        var channelId = f.ProdChannelId ?? f.TestChannelId;
        if (channelId is null) return null;
        var s = FlowSloSettings.Parse(f.Slo);
        var st = await repo.StatsAsync(f.TenantId, channelId.Value, s.WindowDays, s.DeliverWithinMinutes, s.HeldResolveHours, ct);
        var list = new List<SloObjective>();
        var onTime = st.Delivered == 0 ? (double?)null : 100.0 * st.DeliveredInTime / st.Delivered;
        list.Add(new("on-time", $"Delivered within {s.DeliverWithinMinutes} min", $"{s.OnTimeTargetPct:0.#}%", onTime is null ? "no deliveries" : $"{onTime:0.#}%",
            onTime is null ? "no-data" : onTime >= s.OnTimeTargetPct ? "met" : "breached"));
        var err = st.Received == 0 ? (double?)null : 100.0 * st.Failed / st.Received;
        list.Add(new("errors", "Failed messages", $"at most {s.MaxErrorPct:0.#}%", err is null ? "no messages" : $"{err:0.#}% ({st.Failed} of {st.Received})",
            err is null ? "no-data" : err <= s.MaxErrorPct ? "met" : "breached"));
        list.Add(new("held", $"Held documents resolved within {s.HeldResolveHours} h", "0 overdue", $"{st.HeldOverdue} overdue, {st.Held} waiting",
            st.HeldOverdue == 0 ? "met" : "breached"));
        return new SloReport(f.ProdChannelId is null ? "test" : "production", st, list);
    }
}
