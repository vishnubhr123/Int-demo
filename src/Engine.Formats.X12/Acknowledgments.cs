namespace Engine.Formats.X12;

public sealed class AckOptions
{
    /// <summary>"997" (default) or "999".</summary>
    public string Kind { get; set; } = "997";
    public DateTime? Now { get; set; }
    public bool NewLineAfterSegment { get; set; }
}

public static class X12Ack
{
    /// <summary>
    /// Builds one acknowledgment interchange (997 or 999) for every functional group in the received interchange,
    /// with sender and receiver swapped. Accepted/rejected status comes from the validation result.
    /// </summary>
    public static string Build(X12Interchange ic, X12ValidationResult validation, X12Schemas schemas, Func<int> nextControl, AckOptions? opts = null)
    {
        opts ??= new AckOptions();
        var is999 = opts.Kind == "999";
        var d = ic.Delimiters;
        var now = opts.Now ?? DateTime.UtcNow;
        var isaCtl = nextControl();
        // a 999 only exists in version 5010: its envelope is 00501 even when it answers a 4010 file (ISA11 is then the repetition separator)
        var inbound5010 = string.CompareOrdinal(ic.Isa.E(12), "00501") >= 0;
        var isaVersion = is999 && !inbound5010 ? "00501" : ic.Isa.E(12);
        var isa11 = is999 && !inbound5010 ? (ic.Isa.E(11) is { Length: 1 } r && r != "U" ? r : "^") : ic.Isa.E(11);
        var isa = new X12Segment("ISA", [
            ic.Isa.E(1), ic.Isa.E(2), ic.Isa.E(3), ic.Isa.E(4),
            ic.Isa.E(7), ic.Isa.E(8), ic.Isa.E(5), ic.Isa.E(6),
            now.ToString("yyMMdd"), now.ToString("HHmm"), isa11, isaVersion,
            isaCtl.ToString().PadLeft(9, '0'), "0", ic.Isa.E(15), ic.Isa.E(16)]);
        // a 997 is written in the version family of the file it answers
        var gs08 = is999 ? "005010X231A1" : inbound5010 ? "005010" : "004010";
        var all = new List<X12Segment> { isa };

        foreach (var g in ic.Groups)
        {
            var gctl = nextControl();
            var gs = new X12Segment("GS", ["FA", g.Gs.E(3), g.Gs.E(2), now.ToString("yyyyMMdd"), now.ToString("HHmm"), gctl.ToString(), "X", gs08]);
            all.Add(gs);
            var body = new List<X12Segment>();
            var ak1 = new List<string> { g.Gs.E(1), g.Gs.E(6) };
            if (is999) ak1.Add(g.Gs.E(8));
            body.Add(new X12Segment("AK1", ak1));
            var accepted = 0;
            var groupIssues = validation.Issues.Where(i => i.GroupControl == g.Gs.E(6) && i.TransactionControl is null && i.Level == IssueLevel.Group && i.IsError).ToList();

            foreach (var t in g.Transactions)
            {
                var issues = validation.Issues.Where(i => i.GroupControl == g.Gs.E(6) && i.TransactionControl == t.ControlNumber && i.SetId == t.SetId).ToList();
                var errors = issues.Where(i => i.IsError).ToList();
                body.Add(new X12Segment("AK2", [t.SetId, t.ControlNumber]));
                var segErrors = errors.Where(i => i.Level == IssueLevel.Segment || i.Level == IssueLevel.Element).GroupBy(i => (i.SegmentId, i.SegmentPosition)).OrderBy(x => x.Key.SegmentPosition);
                // the 999 uses implementation codes (I4, I6, I12 ...) where a guide found the error; the 997 keeps the standard codes
                string CodeOf(X12Issue i) => is999 && !string.IsNullOrEmpty(i.ImplementationCode) ? i.ImplementationCode! : i.Code.ToString();
                foreach (var grp in segErrors)
                {
                    var segLevel = grp.FirstOrDefault(i => i.Level == IssueLevel.Segment);
                    // AK303 / IK303 (element 447) holds at most 4 characters: 2010AA is sent as 2010
                    var loop = Loop4(grp.Select(i => i.LoopId).FirstOrDefault(l => !string.IsNullOrEmpty(l)));
                    body.Add(new X12Segment(is999 ? "IK3" : "AK3", [grp.Key.SegmentId, grp.Key.SegmentPosition.ToString(), loop, segLevel is null ? "8" : CodeOf(segLevel)]));
                    if (is999)
                    {
                        // CTX: the claim (business unit) and the segment that made a situational rule apply
                        if (grp.Select(i => i.BusinessUnit).FirstOrDefault(b => !string.IsNullOrEmpty(b)) is { } bu) body.Add(new X12Segment("CTX", [bu.Replace(":", d.SubElement.ToString())]));
                        foreach (var trig in grp.Where(i => !string.IsNullOrEmpty(i.TriggerSegmentId)).Select(i => (i.TriggerSegmentId, i.TriggerSegmentPosition, i.TriggerLoopId)).Distinct().Take(3))
                            body.Add(new X12Segment("CTX", ["SITUATIONAL TRIGGER", trig.TriggerSegmentId!, trig.TriggerSegmentPosition.ToString(), Loop4(trig.TriggerLoopId)]));
                    }
                    foreach (var el in grp.Where(i => i.Level == IssueLevel.Element))
                    {
                        var position = is999 && el.ComponentPosition > 0 ? $"{el.ElementPosition}{d.SubElement}{el.ComponentPosition}" : el.ElementPosition.ToString();
                        body.Add(new X12Segment(is999 ? "IK4" : "AK4", [position, el.ElementRef > 0 ? el.ElementRef.ToString() : "", CodeOf(el), el.BadValue ?? ""]));
                    }
                }
                var txnLevel = errors.Where(i => i.Level == IssueLevel.Transaction).Select(i => i.Code.ToString()).Distinct().Take(5).ToList();
                var ok = errors.Count == 0;
                if (ok) accepted++;
                var codes = new List<string>(txnLevel);
                var segOrEl = errors.Where(i => i.Level is IssueLevel.Segment or IssueLevel.Element).ToList();
                // 999: I5 when every segment error comes from the implementation guide, else 5
                var segCode = is999 && segOrEl.Count > 0 && segOrEl.All(i => i.Source is "pack" or "overlay") ? "I5" : "5";
                if (segOrEl.Count > 0 && !codes.Contains(segCode)) codes.Add(segCode);
                var ak5 = new List<string> { ok ? "A" : "R" };
                ak5.AddRange(codes.Take(5));
                body.Add(new X12Segment(is999 ? "IK5" : "AK5", ak5));
            }
            var total = g.Transactions.Count;
            var status = groupIssues.Count > 0 ? "R" : accepted == total ? "A" : accepted == 0 ? "R" : "P";
            var ak9 = new List<string> { status, total.ToString(), total.ToString(), accepted.ToString() };
            foreach (var gi in groupIssues.Select(i => i.Code.ToString()).Distinct().Take(5)) ak9.Add(gi);
            body.Add(new X12Segment("AK9", ak9));

            var ctl = "0001";
            all.Add(new X12Segment("ST", is999 ? ["999", ctl, "005010X231A1"] : ["997", ctl]));
            all.AddRange(body);
            all.Add(new X12Segment("SE", [(body.Count + 2).ToString(), ctl]));
            all.Add(new X12Segment("GE", ["1", gctl.ToString()]));
        }
        all.Add(new X12Segment("IEA", [ic.Groups.Count.ToString(), isa.E(13)]));
        return X12Json.Render(all, d, opts.NewLineAfterSegment);
    }

    private static string Loop4(string? loop) => string.IsNullOrEmpty(loop) || loop.StartsWith('(') ? "" : loop.Length <= 4 ? loop : loop[..4];

    /// <summary>TA1 interchange acknowledgment. Use when the envelope itself is unreadable or rejected.</summary>
    public static string BuildTa1(X12Interchange ic, bool accepted, string noteCode, Func<int> nextControl, DateTime? nowOverride = null)
    {
        var now = nowOverride ?? DateTime.UtcNow;
        var d = ic.Delimiters;
        var isaCtl = nextControl();
        var isa = new X12Segment("ISA", [
            ic.Isa.E(1), ic.Isa.E(2), ic.Isa.E(3), ic.Isa.E(4), ic.Isa.E(7), ic.Isa.E(8), ic.Isa.E(5), ic.Isa.E(6),
            now.ToString("yyMMdd"), now.ToString("HHmm"), ic.Isa.E(11), ic.Isa.E(12), isaCtl.ToString().PadLeft(9, '0'), "0", ic.Isa.E(15), ic.Isa.E(16)]);
        var ta1 = new X12Segment("TA1", [ic.Isa.E(13), ic.Isa.E(9), ic.Isa.E(10), accepted ? "A" : "R", accepted ? "000" : noteCode.PadLeft(3, '0')]);
        return X12Json.Render([isa, ta1, new X12Segment("IEA", ["0", isa.E(13)])], d, false);
    }

    /// <summary>Plain-language list of what is wrong, for support staff.</summary>
    public static List<string> Describe(X12ValidationResult v)
        => v.Issues.Select(i => $"{(i.IsError ? "Error" : "Warning")}{(i.SetId is null ? "" : $" in {i.SetId} {i.TransactionControl}")}: {i.Message}"
                                + (i.SegmentPosition > 0 ? $" (segment #{i.SegmentPosition}{(i.SegmentId.Length > 0 ? " " + i.SegmentId : "")})" : "")
                                + (string.IsNullOrEmpty(i.LoopPath) ? "" : $" [loop {i.LoopPath}{(i.RuleId is null ? "" : ", rule " + i.RuleId)}{(i.Source == "overlay" ? ", partner overlay" : "")}]")).ToList();
}
