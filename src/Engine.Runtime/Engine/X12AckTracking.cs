using Engine.Data;
using Microsoft.Extensions.Logging;

namespace Engine.Runtime.Engine;

/// <summary>
/// 997 / 999 reconciliation (as Sterling, Cleo and webMethods do): every X12 functional group a destination sends is recorded,
/// and when the partner's 997 or 999 arrives on any channel it is matched by sender, receiver, functional id and group control number.
/// Groups still without an acknowledgment after the expected time are overdue.
/// </summary>
public static class X12AckTracking
{
    public sealed record Group(string FunctionalId, string Sender, string Receiver, string Control, int TransactionCount);
    public sealed record Ack(string AckSender, string AckReceiver, string FunctionalId, string Control, string Status, string Kind, string Detail);

    private static (char El, char Seg, string Text)? Separators(string text)
    {
        var t = text.TrimStart();
        if (!t.StartsWith("ISA", StringComparison.Ordinal) || t.Length < 106) return null;
        var el = t[3];
        var seg = t[105];
        if (seg == '\r' || seg == '\n' || char.IsLetterOrDigit(seg) || seg == el)
        {
            // terminator not at 105: take the character before the first GS
            var gs = t.IndexOf("GS" + el, StringComparison.Ordinal);
            if (gs <= 0) return null;
            seg = t[gs - 1];
            if (seg is '\n' or '\r') seg = '\n';
        }
        return (el, seg, t);
    }

    private static IEnumerable<string[]> Segments(string text)
    {
        if (Separators(text) is not { } s) yield break;
        foreach (var raw in s.Text.Split(s.Seg))
        {
            var seg = raw.Trim('\r', '\n', ' ');
            if (seg.Length > 0) yield return seg.Split(s.El);
        }
    }

    private static string E(string[] f, int i) => i < f.Length ? f[i].Trim() : "";

    /// <summary>The functional groups of an outgoing X12 file, except acknowledgments themselves (GS01 = FA).</summary>
    public static List<Group> Groups(string text)
    {
        var res = new List<Group>();
        string[]? gs = null; var st = 0;
        foreach (var f in Segments(text))
        {
            switch (f[0])
            {
                case "GS": gs = f; st = 0; break;
                case "ST": st++; break;
                case "GE":
                    if (gs is not null && E(gs, 1) != "FA" && E(gs, 6).Length > 0) res.Add(new Group(E(gs, 1), E(gs, 2), E(gs, 3), E(gs, 6), st));
                    gs = null; break;
            }
        }
        return res;
    }

    /// <summary>The groups a 997 or 999 acknowledges, with A (accepted), E (accepted with errors), P (partly accepted) or R (rejected).</summary>
    public static List<Ack> Acks(string text)
    {
        var res = new List<Ack>();
        string[]? gs = null; string kind = ""; string[]? ak1 = null; var rejected = 0; var notes = new List<string>();
        foreach (var f in Segments(text))
        {
            switch (f[0])
            {
                case "GS": gs = f; break;
                case "ST": kind = E(f, 1); ak1 = null; rejected = 0; notes.Clear(); break;
                case "AK1": ak1 = f; break;
                case "AK5" or "IK5": if (E(f, 1) is "R" or "M" or "W" or "X") rejected++; break;
                case "AK3" or "IK3": if (notes.Count < 5) notes.Add($"segment {E(f, 1)} at position {E(f, 2)}" + (E(f, 4).Length > 0 ? $" (error {E(f, 4)})" : "")); break;
                case "AK9":
                    if (gs is not null && ak1 is not null && kind is "997" or "999")
                    {
                        var status = E(f, 1) switch { "A" => "A", "E" => "E", "P" => "P", "R" or "M" or "W" or "X" => "R", var o => o };
                        var detail = $"{E(f, 4)} of {E(f, 2)} transaction set(s) accepted" + (rejected > 0 ? $", {rejected} rejected" : "") + (notes.Count > 0 ? ": " + string.Join("; ", notes) : "");
                        res.Add(new Ack(E(gs, 2), E(gs, 3), E(ak1, 1), E(ak1, 2), status, kind, detail));
                    }
                    break;
            }
        }
        return res;
    }

    public sealed record Interchange(string Sender, string Receiver, string Control, bool Ta1Requested);
    public sealed record Ta1(string Ta1Sender, string Ta1Receiver, string Control, string Status, string Note);
    /// <summary>The interchanges of an outgoing file (ISA06, ISA08, ISA13, ISA14 = 1).</summary>
    public static List<Interchange> Interchanges(string text)
        => Segments(text).Where(f => f[0] == "ISA" && f.Length > 14).Select(f => new Interchange(E(f, 6), E(f, 8), E(f, 13), E(f, 14) == "1")).ToList();
    /// <summary>TA1 segments of an incoming file, with the ISA sender and receiver of the interchange that carries them.</summary>
    public static List<Ta1> Ta1s(string text)
    {
        var res = new List<Ta1>();
        string[]? isa = null;
        foreach (var f in Segments(text))
        {
            if (f[0] == "ISA") isa = f;
            else if (f[0] == "TA1" && isa is not null)
            {
                var note = E(f, 5);
                res.Add(new Ta1(E(isa, 6), E(isa, 8), E(f, 1), E(f, 4), note.Length > 0 ? $"{note} {Ta1Notes.Meaning(note)}".Trim() : ""));
            }
        }
        return res;
    }
    public static IX12AckStore? Store { get; set; }
}
/// <summary>TA105 interchange note codes (X12 envelope standard; public code values).</summary>
public static class Ta1Notes
{
    private static readonly Dictionary<string, string> Codes = new(StringComparer.Ordinal)
    {
        ["000"] = "No error", ["001"] = "The interchange control number in the header and trailer do not match", ["002"] = "This standard as noted in the control standards identifier is not supported",
        ["003"] = "This version of the controls is not supported", ["004"] = "The segment terminator is invalid", ["005"] = "Invalid interchange ID qualifier for sender",
        ["006"] = "Invalid interchange sender ID", ["007"] = "Invalid interchange ID qualifier for receiver", ["008"] = "Invalid interchange receiver ID", ["009"] = "Unknown interchange receiver ID",
        ["010"] = "Invalid authorization information qualifier value", ["011"] = "Invalid authorization information value", ["012"] = "Invalid security information qualifier value",
        ["013"] = "Invalid security information value", ["014"] = "Invalid interchange date value", ["015"] = "Invalid interchange time value", ["016"] = "Invalid interchange standards identifier value",
        ["017"] = "Invalid interchange version ID value", ["018"] = "Invalid interchange control number value", ["019"] = "Invalid acknowledgment requested value", ["020"] = "Invalid test indicator value",
        ["021"] = "Invalid number of included groups value", ["022"] = "Invalid control structure", ["023"] = "Improper (premature) end-of-file (transmission)", ["024"] = "Invalid interchange content (for example an invalid GS segment)",
        ["025"] = "Duplicate interchange control number", ["026"] = "Invalid data element separator", ["027"] = "Invalid component element separator", ["028"] = "Invalid delivery date in deferred delivery request",
        ["029"] = "Invalid delivery time in deferred delivery request", ["030"] = "Invalid delivery time code in deferred delivery request", ["031"] = "Invalid grade of service code"
    };
    public static string Meaning(string code) => Codes.GetValueOrDefault(code.PadLeft(3, '0'), "");
}

public interface IX12AckStore
{
    Task RecordSentAsync(Guid tenantId, Guid channelId, Guid messageId, string destination, string payload, CancellationToken ct);
    Task RecordAckAsync(Guid tenantId, Guid channelId, Guid messageId, string content, CancellationToken ct);
}

public sealed class X12AckStore(X12AckRepo repo, ILogger<X12AckStore> log, X12InterchangeRepo? interchanges = null) : IX12AckStore
{
    public async Task RecordSentAsync(Guid tenantId, Guid channelId, Guid messageId, string destination, string payload, CancellationToken ct)
    {
        try
        {
            // interchanges that ask for a TA1 (ISA14 = 1) wait for it
            if (interchanges is not null)
                foreach (var i in X12AckTracking.Interchanges(payload).Where(i => i.Ta1Requested))
                    await interchanges.AddSentAsync(new X12InterchangeRow { TenantId = tenantId, ChannelId = channelId, MessageId = messageId, Destination = destination, Sender = i.Sender, Receiver = i.Receiver, Control = i.Control }, ct);
            foreach (var g in X12AckTracking.Groups(payload))
                await repo.AddSentAsync(new X12AckRow
                {
                    TenantId = tenantId, ChannelId = channelId, MessageId = messageId, Destination = destination,
                    FunctionalId = g.FunctionalId, Sender = g.Sender, Receiver = g.Receiver, Control = g.Control, TransactionCount = g.TransactionCount
                }, ct);
        }
        catch (Exception ex) when (ex is not OperationCanceledException) { log.LogWarning(ex, "Could not record the X12 groups sent by message {Id}", messageId); }
    }

    public async Task RecordAckAsync(Guid tenantId, Guid channelId, Guid messageId, string content, CancellationToken ct)
    {
        try
        {
            if (interchanges is not null)
                foreach (var t in X12AckTracking.Ta1s(content))
                {
                    // the TA1 comes back the other way: its ISA sender is the receiver of our interchange
                    var n = await interchanges.MatchTa1Async(tenantId, t.Ta1Receiver, t.Ta1Sender, t.Control, t.Status, t.Note, messageId, ct);
                    if (n == 0) log.LogInformation("TA1 for interchange {Control} from {From} matched no sent interchange", t.Control, t.Ta1Sender);
                }
            foreach (var a in X12AckTracking.Acks(content))
            {
                // the partner's acknowledgment goes back the other way: its sender is our receiver
                var n = await repo.MatchAckAsync(tenantId, a.AckReceiver, a.AckSender, a.FunctionalId, a.Control, a.Status, a.Kind, a.Detail, messageId, ct);
                if (n == 0) log.LogInformation("{Kind} for group {Fid} {Control} from {From} matched no sent group", a.Kind, a.FunctionalId, a.Control, a.AckSender);
            }
        }
        catch (Exception ex) when (ex is not OperationCanceledException) { log.LogWarning(ex, "Could not match the acknowledgment in message {Id}", messageId); }
    }
}

/// <summary>Sets the store when the server starts.</summary>
public sealed class X12AckInit(IX12AckStore store) : Microsoft.Extensions.Hosting.IHostedService
{
    public Task StartAsync(CancellationToken ct) { X12AckTracking.Store = store; return Task.CompletedTask; }
    public Task StopAsync(CancellationToken ct) => Task.CompletedTask;
}
