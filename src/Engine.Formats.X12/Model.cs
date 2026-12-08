using System.Text.Json.Nodes;

namespace Engine.Formats.X12;

public sealed record X12Delimiters(char Element, char SubElement, char Segment)
{
    public static readonly X12Delimiters Default = new('*', ':', '~');
}

public sealed class X12Segment(string id, List<string> elements)
{
    public string Id { get; } = id;
    /// <summary>Elements[0] is element 01.</summary>
    public List<string> Elements { get; } = elements;
    /// <summary>1-based position inside the transaction (ST = 1).</summary>
    public int Position { get; set; }

    public string E(int n) => n >= 1 && n <= Elements.Count ? Elements[n - 1] : "";

    public string ToX12(X12Delimiters d)
    {
        var last = Elements.Count;
        while (last > 0 && Elements[last - 1].Length == 0) last--;
        var sb = new System.Text.StringBuilder(Id);
        for (var i = 0; i < last; i++) sb.Append(d.Element).Append(Elements[i]);
        return sb.ToString();
    }
}

public sealed class X12Transaction
{
    public X12Segment St { get; set; } = null!;
    public X12Segment? Se { get; set; }
    /// <summary>Segments between ST and SE.</summary>
    public List<X12Segment> Body { get; } = new();
    public string SetId => St.E(1);
    public string ControlNumber => St.E(2);
}

public sealed class X12Group
{
    public X12Segment Gs { get; set; } = null!;
    public X12Segment? Ge { get; set; }
    public List<X12Transaction> Transactions { get; } = new();
}

public sealed class X12Interchange
{
    public X12Segment Isa { get; set; } = null!;
    public X12Segment? Iea { get; set; }
    public List<X12Group> Groups { get; } = new();
    public X12Delimiters Delimiters { get; set; } = X12Delimiters.Default;
    /// <summary>Structural problems found while reading (missing trailers, stray segments).</summary>
    public List<X12Issue> ParseIssues { get; } = new();
}

public enum IssueLevel { Interchange, Group, Transaction, Segment, Element }

/// <summary>A validation finding. Code follows the X12 997 code lists for its level.</summary>
public sealed class X12Issue
{
    public IssueLevel Level { get; set; }
    public int Code { get; set; }
    public bool IsError { get; set; } = true;
    public string SegmentId { get; set; } = "";
    public int SegmentPosition { get; set; }
    public int ElementPosition { get; set; }
    public string? BadValue { get; set; }
    public string Message { get; set; } = "";
    public string? GroupControl { get; set; }
    public string? TransactionControl { get; set; }
    public string? SetId { get; set; }
    // ---- implementation-guide validation (all optional; empty for the base validator) ----
    /// <summary>Innermost implementation-guide loop, for example 2010AA (AK303 / IK303).</summary>
    public string? LoopId { get; set; }
    /// <summary>Loop path from the transaction root, for example 2000A/2010AA/NM1.</summary>
    public string? LoopPath { get; set; }
    public string? RuleId { get; set; }
    /// <summary>guide@version that produced the issue.</summary>
    public string? Pack { get; set; }
    /// <summary>base (the X12 standard), pack (the implementation guide) or overlay (a partner's companion guide).</summary>
    public string? Source { get; set; }
    /// <summary>Data element reference number, for example 98 (IK402).</summary>
    public int ElementRef { get; set; }
    public int ComponentPosition { get; set; }
    /// <summary>999 implementation code such as I4, I6, I12; Code keeps the nearest 997 code.</summary>
    public string? ImplementationCode { get; set; }
    /// <summary>Situational trigger for CTX: the segment that made the rule apply.</summary>
    public string? TriggerSegmentId { get; set; }
    public int TriggerSegmentPosition { get; set; }
    public string? TriggerLoopId { get; set; }
    /// <summary>Business unit for CTX, for example CLM01:PCN1.</summary>
    public string? BusinessUnit { get; set; }
}

public sealed class X12ParseException(string message) : Exception(message);

public sealed class X12ValidationResult
{
    public List<X12Issue> Issues { get; } = new();
    public bool HasErrors => Issues.Any(i => i.IsError);
    public IEnumerable<X12Issue> For(string? group, string? txn) =>
        Issues.Where(i => i.TransactionControl == txn && i.GroupControl == group);
}

public static class JsonExt
{
    public static JsonObject Obj(this JsonNode? n) => n as JsonObject ?? new JsonObject();
}
