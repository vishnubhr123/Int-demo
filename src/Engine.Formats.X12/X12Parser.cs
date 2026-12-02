namespace Engine.Formats.X12;

public static class X12Parser
{
    /// <summary>Parses every interchange in the text. Delimiters are read from each ISA, so any partner format works.</summary>
    public static List<X12Interchange> Parse(string text)
    {
        var result = new List<X12Interchange>();
        var pos = SkipWhite(text, 0);
        if (pos >= text.Length) throw new X12ParseException("The file is empty.");
        while (pos < text.Length)
        {
            if (string.CompareOrdinal(text, pos, "ISA", 0, 3) != 0)
            {
                if (result.Count == 0) throw new X12ParseException("This does not look like X12: the file does not start with ISA.");
                result[^1].ParseIssues.Add(new X12Issue { Level = IssueLevel.Interchange, Code = 0, Message = "Unexpected data after IEA was ignored." });
                break;
            }
            if (text.Length < pos + 106) throw new X12ParseException("The ISA segment is shorter than 106 characters.");
            var el = text[pos + 3];
            var sub = text[pos + 104];
            var term = text[pos + 105];
            if (text[pos + 6] != el || text[pos + 103] != el)
                throw new X12ParseException("The ISA segment is malformed: element separators are not in the expected positions.");
            var delims = new X12Delimiters(el, sub, term);
            var ic = new X12Interchange { Delimiters = delims };
            pos = ReadInterchange(text, pos, delims, ic);
            result.Add(ic);
            pos = SkipWhite(text, pos);
        }
        return result;
    }

    private static int SkipWhite(string t, int p)
    {
        while (p < t.Length && (char.IsWhiteSpace(t[p]) || t[p] == '\uFEFF')) p++;
        return p;
    }

    private static int ReadInterchange(string text, int start, X12Delimiters d, X12Interchange ic)
    {
        var p = start;
        X12Group? group = null;
        X12Transaction? txn = null;
        var first = true;
        while (p < text.Length)
        {
            var end = text.IndexOf(d.Segment, p);
            var raw = end < 0 ? text[p..] : text[p..end];
            var next = end < 0 ? text.Length : end + 1;
            var trimmed = first ? raw : raw.Trim('\r', '\n', ' ', '\t', '\uFEFF');
            p = next;
            if (trimmed.Length == 0) { if (end < 0) break; continue; }
            if (end < 0) ic.ParseIssues.Add(new X12Issue { Level = IssueLevel.Interchange, Code = 0, Message = "The last segment has no terminator." });

            var parts = trimmed.Split(d.Element);
            var seg = new X12Segment(parts[0], parts.Skip(1).ToList());
            first = false;

            switch (seg.Id)
            {
                case "ISA": ic.Isa = seg; break;
                case "GS":
                    group = new X12Group { Gs = seg };
                    ic.Groups.Add(group);
                    txn = null;
                    break;
                case "ST":
                    if (group is null)
                    {
                        group = new X12Group { Gs = new X12Segment("GS", new()) };
                        ic.Groups.Add(group);
                        ic.ParseIssues.Add(new X12Issue { Level = IssueLevel.Group, Code = 0, Message = "ST found without a GS segment." });
                    }
                    txn = new X12Transaction { St = seg };
                    seg.Position = 1;
                    group.Transactions.Add(txn);
                    break;
                case "SE":
                    if (txn is not null) { txn.Se = seg; seg.Position = txn.Body.Count + 2; txn = null; }
                    else ic.ParseIssues.Add(new X12Issue { Level = IssueLevel.Transaction, Code = 0, Message = "SE found without a matching ST." });
                    break;
                case "GE":
                    if (group is not null) { group.Ge = seg; group = null; txn = null; }
                    else ic.ParseIssues.Add(new X12Issue { Level = IssueLevel.Group, Code = 0, Message = "GE found without a matching GS." });
                    break;
                case "IEA":
                    ic.Iea = seg;
                    return p;
                default:
                    if (txn is null)
                    {
                        ic.ParseIssues.Add(new X12Issue { Level = IssueLevel.Segment, Code = 2, SegmentId = seg.Id, Message = $"Segment {seg.Id} is outside a transaction set." });
                        break;
                    }
                    seg.Position = txn.Body.Count + 2;
                    txn.Body.Add(seg);
                    break;
            }
        }
        if (ic.Iea is null) ic.ParseIssues.Add(new X12Issue { Level = IssueLevel.Interchange, Code = 0, Message = "The IEA trailer is missing." });
        return p;
    }
}
