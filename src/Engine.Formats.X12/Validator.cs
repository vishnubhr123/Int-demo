using System.Globalization;
using System.Text.RegularExpressions;

namespace Engine.Formats.X12;

/// <summary>Checks envelopes, structure, and element syntax. Codes follow the X12 997 code lists.</summary>
public static class X12Validator
{
    public static X12ValidationResult Validate(IEnumerable<X12Interchange> interchanges, X12Schemas schemas)
    {
        var r = new X12ValidationResult();
        foreach (var ic in interchanges) Validate(ic, schemas, r);
        return r;
    }

    public static X12ValidationResult Validate(X12Interchange ic, X12Schemas schemas)
    {
        var r = new X12ValidationResult();
        Validate(ic, schemas, r);
        return r;
    }

    private static void Validate(X12Interchange ic, X12Schemas schemas, X12ValidationResult r)
    {
        foreach (var p in ic.ParseIssues) r.Issues.Add(p);
        var isaDef = schemas.Segment("ISA");
        if (isaDef is not null) CheckElements(ic.Isa, isaDef, ic.Delimiters, r, null, null, null, 0, trim: false);

        if (ic.Iea is not null)
        {
            if (ic.Iea.E(1) != ic.Groups.Count.ToString())
                r.Issues.Add(new X12Issue { Level = IssueLevel.Interchange, Code = 5, SegmentId = "IEA", ElementPosition = 1, Message = $"IEA01 says {ic.Iea.E(1)} group(s) but {ic.Groups.Count} found." });
            if (ic.Iea.E(2) != ic.Isa.E(13))
                r.Issues.Add(new X12Issue { Level = IssueLevel.Interchange, Code = 5, SegmentId = "IEA", ElementPosition = 2, Message = "IEA02 does not match the ISA13 control number." });
        }

        foreach (var g in ic.Groups)
        {
            var gctl = g.Gs.E(6);
            var gsDef = schemas.Segment("GS");
            if (gsDef is not null && g.Gs.Elements.Count > 0) CheckElements(g.Gs, gsDef, ic.Delimiters, r, gctl, null, null, 0);
            if (g.Ge is null)
                r.Issues.Add(new X12Issue { Level = IssueLevel.Group, Code = 3, GroupControl = gctl, SegmentId = "GE", Message = "The GE trailer is missing." });
            else
            {
                if (g.Ge.E(1) != g.Transactions.Count.ToString())
                    r.Issues.Add(new X12Issue { Level = IssueLevel.Group, Code = 4, GroupControl = gctl, SegmentId = "GE", ElementPosition = 1, Message = $"GE01 says {g.Ge.E(1)} transaction(s) but {g.Transactions.Count} found." });
                if (g.Ge.E(2) != gctl)
                    r.Issues.Add(new X12Issue { Level = IssueLevel.Group, Code = 5, GroupControl = gctl, SegmentId = "GE", ElementPosition = 2, Message = "GE02 does not match the GS06 group control number." });
            }
            foreach (var t in g.Transactions) ValidateTransaction(t, g, ic, schemas, r);
        }
    }

    private static void ValidateTransaction(X12Transaction t, X12Group g, X12Interchange ic, X12Schemas schemas, X12ValidationResult r)
    {
        var gctl = g.Gs.E(6);
        var tctl = t.ControlNumber;
        X12Issue Mk(IssueLevel l, int code, string msg, string seg = "", int pos = 0, int el = 0, bool err = true) => new()
        {
            Level = l, Code = code, Message = msg, SegmentId = seg, SegmentPosition = pos, ElementPosition = el, IsError = err,
            GroupControl = gctl, TransactionControl = tctl, SetId = t.SetId
        };

        if (t.Se is null) r.Issues.Add(Mk(IssueLevel.Transaction, 2, "The SE trailer is missing.", "SE"));
        else
        {
            var actual = t.Body.Count + 2;
            if (t.Se.E(1) != actual.ToString())
                r.Issues.Add(Mk(IssueLevel.Transaction, 4, $"SE01 says {t.Se.E(1)} segments but {actual} found.", "SE", actual, 1));
            if (t.Se.E(2) != tctl)
                r.Issues.Add(Mk(IssueLevel.Transaction, 3, "SE02 does not match the ST02 control number.", "SE", actual, 2));
        }
        if (t.SetId.Length != 3) r.Issues.Add(Mk(IssueLevel.Transaction, 6, "Missing or invalid transaction set identifier.", "ST", 1, 1));

        var def = schemas.Set(t.SetId);
        if (def is null)
        {
            // generic mode: syntax only for segments we know
            foreach (var s in t.Body)
                if (schemas.Segment(s.Id) is { } sd) CheckElements(s, sd, ic.Delimiters, r, gctl, tctl, t.SetId, s.Position);
            return;
        }

        var local = new List<X12Issue>();
        var pos = 0;
        var json = X12Structure.Build(def, t.Body, ic.Delimiters, local);
        foreach (var i in local) { i.GroupControl = gctl; i.TransactionControl = tctl; i.SetId = t.SetId; r.Issues.Add(i); }
        if (json[X12Structure.Extra] is System.Text.Json.Nodes.JsonArray extra)
            foreach (var e in extra)
            {
                var id = e?["id"]?.ToString() ?? "";
                var seg = t.Body.FirstOrDefault(b => b.Id == id);
                var known = schemas.Segments.ContainsKey(id);
                r.Issues.Add(Mk(IssueLevel.Segment, known ? 2 : 1, known ? $"Segment {id} is not expected here in a {t.SetId}." : $"Segment ID {id} is not recognised.", id, seg?.Position ?? 0));
            }
        _ = pos;

        foreach (var s in t.Body)
            if (schemas.Segment(s.Id) is { } sd) CheckElements(s, sd, ic.Delimiters, r, gctl, tctl, t.SetId, s.Position);

        foreach (var c in def.Checks)
        {
            var seg = t.Body.FirstOrDefault(b => c.TotalElement.StartsWith(b.Id, StringComparison.Ordinal));
            if (seg is null) continue;
            var el = int.Parse(c.TotalElement[seg.Id.Length..]);
            var counted = t.Body.Count(b => b.Id == c.CountedSegment);
            if (seg.E(el).Length > 0 && seg.E(el) != counted.ToString())
                r.Issues.Add(Mk(IssueLevel.Element, 7, $"{c.TotalElement} says {seg.E(el)} but there are {counted} {c.CountedSegment} segment(s).", seg.Id, seg.Position, el, err: false));
        }
    }

    private static readonly Regex Num = new(@"^-?\d+$", RegexOptions.Compiled);
    private static readonly Regex Dec = new(@"^-?(\d+\.?\d*|\.\d+)$", RegexOptions.Compiled);

    private static void CheckElements(X12Segment s, SegmentDef def, X12Delimiters d, X12ValidationResult r,
        string? gctl, string? tctl, string? setId, int pos, bool trim = true)
    {
        foreach (var e in def.Elements)
        {
            var raw = s.E(e.Pos);
            var v = trim ? raw.TrimEnd() : raw;
            void Add(int code, string msg) => r.Issues.Add(new X12Issue
            {
                Level = IssueLevel.Element, Code = code, SegmentId = s.Id, SegmentPosition = pos, ElementPosition = e.Pos,
                BadValue = raw.Length > 99 ? raw[..99] : raw, Message = $"{e.Code} {e.Name}: {msg}",
                GroupControl = gctl, TransactionControl = tctl, SetId = setId
            });
            if (v.Length == 0)
            {
                if (e.Required) Add(1, "a required value is missing.");
                continue;
            }
            if (v.Contains(d.SubElement)) continue; // composite
            if (v.Length < e.Min) Add(4, $"value is too short (minimum {e.Min}).");
            else if (v.Length > e.Max) Add(5, $"value is too long (maximum {e.Max}).");
            switch (e.Type)
            {
                case var t when t.Length == 2 && t[0] == 'N' && char.IsDigit(t[1]):
                    if (!Num.IsMatch(v)) Add(6, "must be a whole number (no decimal point).");
                    break;
                case "R":
                    if (!Dec.IsMatch(v)) Add(6, "must be a number.");
                    break;
                case "DT":
                    if (v.Length is not (6 or 8) || !v.All(char.IsDigit)) Add(8, "must be a date as YYYYMMDD.");
                    else if (v.Length == 8 && !DateTime.TryParseExact(v, "yyyyMMdd", CultureInfo.InvariantCulture, DateTimeStyles.None, out _)) Add(8, "is not a real calendar date.");
                    break;
                case "TM":
                    if (v.Length is not (4 or 6 or 7 or 8) || !v.All(char.IsDigit)) Add(9, "must be a time as HHMM or HHMMSS.");
                    break;
            }
        }
    }
}
