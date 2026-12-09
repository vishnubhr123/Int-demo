using System.Diagnostics;
using System.Globalization;
using System.Text.RegularExpressions;

namespace Engine.Formats.X12.Guides;

/// <summary>
/// Checks a transaction against an implementation guide: which loop each segment belongs to (trigger segment and qualifiers),
/// HL hierarchy, repeats, usage (required, situational, not used), code lists, X12 syntax notes, NPI check digits and
/// situational rules. Runs after <see cref="X12Validator"/> and adds issues; it never removes or changes the base issues.
/// </summary>
public static class IgValidator
{
    /// <summary>Most issues reported per transaction; a final issue says how many more there were.</summary>
    public const int MaxIssues = 1000;

    public static void Validate(X12Interchange ic, X12ValidationResult result, Func<X12Group, X12Transaction, CompiledGuide?> guideFor, Func<string, bool>? codeListInstalled = null)
    {
        foreach (var g in ic.Groups)
            foreach (var t in g.Transactions)
                if (guideFor(g, t) is { } guide)
                    foreach (var i in Validate(t, guide, codeListInstalled, ic.Delimiters.SubElement))
                    {
                        i.GroupControl = g.Gs.E(6); i.TransactionControl = t.ControlNumber; i.SetId = t.SetId;
                        result.Issues.Add(i);
                    }
    }

    public static List<X12Issue> Validate(X12Transaction t, CompiledGuide guide, Func<string, bool>? codeListInstalled = null, char subElement = ':')
        => new Walker(guide, codeListInstalled ?? (_ => false), subElement).Run(t);

    // ------------------------------------------------------------------ the walk

    private sealed class Frame(Node loop, int startPosition, Frame? parent)
    {
        public Node Loop { get; } = loop;
        public Frame? Parent { get; } = parent;
        public int Pos;
        public readonly int[] Counts = new int[loop.Children.Count];
        public int StartPosition { get; } = startPosition;
        /// <summary>Segments of this loop iteration (not of child loops), for conditions.</summary>
        public readonly List<(X12Segment Seg, Node Node)> Segments = [];
        /// <summary>Iterations of each child loop key in this iteration.</summary>
        public readonly Dictionary<string, int> ChildLoops = new(StringComparer.Ordinal);
        public string Path => Parent is null ? "" : (Parent.Path.Length == 0 ? Loop.Key : Parent.Path + "/" + Loop.Key);
    }

    private sealed class Walker(CompiledGuide guide, Func<string, bool> installed, char sub)
    {
        private readonly char _sub = sub;
        private readonly List<X12Issue> _issues = [];
        private int _dropped;
        private string? _business;
        private readonly Dictionary<string, (string Level, string Parent, X12Segment Seg, int Children)> _hl = new(StringComparer.Ordinal);
        private int _lastHl;

        public List<X12Issue> Run(X12Transaction t)
        {
            var root = new Frame(guide.Root, 1, null);
            var stack = root;
            foreach (var s in t.Body)
            {
                if (s.Id is "SE") continue;
                if (s.Id == "CLM") _business = "CLM01:" + s.E(1);
                if (!Place(ref stack, s))
                {
                    var inPack = guide.KnownSegments.Contains(s.Id);
                    var known = inPack || guide.Pack.SegmentDefs.ContainsKey(s.Id) || X12Schemas.Default.Segment(s.Id) is not null;
                    Add(new X12Issue
                    {
                        Level = IssueLevel.Segment, Code = known ? 2 : 1, ImplementationCode = known ? "I4" : "1", SegmentId = s.Id, SegmentPosition = s.Position,
                        Message = inPack ? $"Segment {s.Id} is not expected here in this guide{(stack.Path.Length > 0 ? " (in loop " + stack.Loop.Key + ")" : "")}."
                                : known ? $"Segment {s.Id} is not used in this guide." : $"Segment ID {s.Id} is not recognised."
                    }, stack);
                }
            }
            while (stack.Parent is not null) { Close(stack); stack = stack.Parent; }
            Close(root);
            CheckHlChildren();
            if (_dropped > 0) _issues.Add(new X12Issue { Level = IssueLevel.Transaction, Code = 5, IsError = false, Message = $"{_dropped} more issue(s) were found and not listed." });
            return _issues;
        }

        /// <summary>Finds where the segment belongs: in the current loop or a child loop it starts, else in an outer loop.</summary>
        private bool Place(ref Frame stack, X12Segment s)
        {
            for (var f = stack; f is not null; f = f.Parent)
            {
                var hit = Find(f, s);
                if (hit < 0) continue;
                // leave the loops below f
                while (stack != f) { Close(stack); stack = stack.Parent!; }
                var node = f.Loop.Children[hit];
                MissingBetween(f, hit, s.Position);
                f.Pos = hit;
                f.Counts[hit]++;
                if (node.IsLoop)
                {
                    f.ChildLoops[node.Key] = f.ChildLoops.GetValueOrDefault(node.Key) + 1;
                    if (f.Counts[hit] > node.Item.Max)
                        Add(new X12Issue { Level = IssueLevel.Segment, Code = 4, ImplementationCode = "4", SegmentId = s.Id, SegmentPosition = s.Position, Message = $"Loop {node.Key} ({node.Item.Name}) repeats more than {node.Item.Max} time(s)." }, f, node.Key);
                    var child = new Frame(node, s.Position, f);
                    stack = child;
                    Accept(child, 0, s);
                }
                else Accept(f, hit, s);
                return true;
            }
            return false;
        }

        /// <summary>Index of the child of f that takes s: the current item (a repeat) or a later one; -1 when none.</summary>
        private static int Find(Frame f, X12Segment s)
        {
            var kids = f.Loop.Children;
            // inside a loop iteration the trigger (index 0) cannot repeat: a new trigger starts a new iteration one level up
            var from = f.Parent is null ? f.Pos : Math.Max(f.Pos, 1);
            for (var i = from; i < kids.Count; i++)
            {
                if (!kids[i].Matches(s)) continue;
                if (kids[i].IsLoop) return i;
                // several slots for the same segment next to each other (REF*EI, REF*0B, other REF): prefer the slot whose
                // qualifier matches, then one that is not full yet, in the block around i (also slightly before the current position)
                int lo = i, hi = i;
                while (lo - 1 >= (f.Parent is null ? 0 : 1) && !kids[lo - 1].IsLoop && kids[lo - 1].Item.Seg == s.Id) lo--;
                while (hi + 1 < kids.Count && !kids[hi + 1].IsLoop && kids[hi + 1].Item.Seg == s.Id) hi++;
                int Pick(bool variantOnly)
                {
                    for (var j = lo; j <= hi; j++)
                        if ((!variantOnly || kids[j].Item.Variant is not null) && kids[j].Matches(s) && f.Counts[j] < kids[j].Item.Max) return j;
                    return -1;
                }
                var best = Pick(true);
                if (best < 0) best = Pick(false);
                return best >= 0 ? best : i;
            }
            return -1;
        }

        private void Accept(Frame f, int index, X12Segment s)
        {
            var node = f.Loop.Children[index];
            var item = node.Item;
            var loopStart = index == 0 && f.Parent is not null;
            if (loopStart) f.Counts[0] = 1;
            f.Segments.Add((s, node));
            if (f.Counts[index] > item.Max)
                Add(new X12Issue { Level = IssueLevel.Segment, Code = 5, ImplementationCode = "5", SegmentId = s.Id, SegmentPosition = s.Position, Message = $"Segment {s.Id} ({item.Name}) repeats more than {item.Max} time(s) here." }, f);
            if (loopStart && f.Loop.Item.Usage == "N")
                Add(new X12Issue { Level = IssueLevel.Segment, Code = 2, ImplementationCode = "I4", SegmentId = s.Id, SegmentPosition = s.Position, Message = $"Loop {f.Loop.Key} ({f.Loop.Item.Name}) is not used in this guide." }, f);
            else if (item.Usage == "N")
                Add(new X12Issue { Level = IssueLevel.Segment, Code = 2, ImplementationCode = "I4", SegmentId = s.Id, SegmentPosition = s.Position, Message = $"Segment {s.Id} ({item.Name}) is not used in this guide here." }, f);
            if (loopStart && f.Loop.Item.Hl is { } hl) CheckHl(s, hl, f);
            CheckElements(s, item, f);
            CheckSyntax(s, item, f);
        }

        /// <summary>Required items skipped between the current position and the next match.</summary>
        private void MissingBetween(Frame f, int upTo, int atPosition)
        {
            for (var i = Math.Max(f.Pos, 0); i < upTo; i++)
            {
                if (i == f.Pos && f.Counts[i] > 0) continue;
                ReportMissing(f, i, atPosition);
            }
        }

        private void ReportMissing(Frame f, int i, int atPosition)
        {
            var k = f.Loop.Children[i];
            if (f.Counts[i] >= Math.Max(1, k.Item.Min) || k.Item.Usage != "R") return;
            if (f.Parent is not null && i == 0) return; // the trigger is always there
            var lateIssue = k.IsLoop
                ? new X12Issue { Level = IssueLevel.Segment, Code = 3, ImplementationCode = "I7", SegmentId = k.Children[0].Item.Seg!, SegmentPosition = atPosition, Message = $"Required loop {k.Key} ({k.Item.Name}) is missing." }
                : new X12Issue { Level = IssueLevel.Segment, Code = 3, ImplementationCode = "3", SegmentId = k.Item.Seg!, SegmentPosition = atPosition, Message = $"Required segment {k.Item.Seg} ({k.Item.Name}) is missing." };
            Add(lateIssue, f, k.IsLoop ? k.Key : null);
        }

        private void Close(Frame f)
        {
            for (var i = f.Pos; i < f.Loop.Children.Count; i++)
                if (!(i == f.Pos && f.Counts[i] > 0)) ReportMissing(f, i, f.Segments.Count > 0 ? f.Segments[^1].Seg.Position : f.StartPosition);
            // too few repeats of items that were seen
            for (var i = 0; i < f.Loop.Children.Count; i++)
            {
                var k = f.Loop.Children[i];
                if (f.Counts[i] > 0 && f.Counts[i] < k.Item.Min)
                    Add(new X12Issue { Level = IssueLevel.Segment, Code = 3, ImplementationCode = k.IsLoop ? "I7" : "I8", SegmentId = k.IsLoop ? k.Children[0].Item.Seg! : k.Item.Seg!, SegmentPosition = f.StartPosition, Message = $"{(k.IsLoop ? "Loop" : "Segment")} {k.Key} occurs {f.Counts[i]} time(s); at least {k.Item.Min} needed." }, f);
            }
            foreach (var rule in guide.RulesByLoop.GetValueOrDefault(f.Loop.Key) ?? []) ApplyRule(rule, f);
        }

        // ------------------------------------------------------------------ situational rules

        private void ApplyRule(CompiledRule r, Frame f)
        {
            bool holds;
            (X12Segment Seg, string Loop)? trigger = null;
            var sw = Stopwatch.StartNew();
            try { holds = Eval(r.Rule.When, f, sw, 0, ref trigger); }
            catch (TimeoutException)
            {
                Add(new X12Issue { Level = IssueLevel.Transaction, Code = 5, IsError = false, RuleId = r.Rule.Id, Message = $"Rule {r.Rule.Id} could not be evaluated within 50 ms." }, f);
                return;
            }
            if (!holds) return;
            var why = r.Rule.Text.Length > 0 ? r.Rule.Text : $"rule {r.Rule.Id}";
            X12Issue Mk(IssueLevel level, int code, string impl, string seg, int pos, int el, string msg) => new()
            {
                Level = level, Code = code, ImplementationCode = impl, SegmentId = seg, SegmentPosition = pos, ElementPosition = el, RuleId = r.Rule.Id, Message = msg,
                TriggerSegmentId = trigger?.Seg.Id, TriggerSegmentPosition = trigger?.Seg.Position ?? 0, TriggerLoopId = trigger?.Loop
            };
            switch (r.Kind)
            {
                case RuleTarget.Loop:
                    {
                        var n = f.ChildLoops.GetValueOrDefault(r.Target);
                        var trig = r.TargetNode!.Children[0].Item.Seg!;
                        if (r.Rule.Usage == "R" && n == 0) Add(Mk(IssueLevel.Segment, 3, "I7", trig, f.Segments.LastOrDefault().Seg?.Position ?? f.StartPosition, 0, $"Loop {r.Target} is required: {why}"), f, r.Target);
                        if (r.Rule.Usage == "N" && n > 0) Add(Mk(IssueLevel.Segment, 2, "I9", trig, f.StartPosition, 0, $"Loop {r.Target} must not be sent: {why}"), f, r.Target);
                        break;
                    }
                case RuleTarget.Segment:
                    {
                        var segs = f.Segments.Where(x => Targets(x, r)).ToList();
                        if (r.Rule.Usage == "R" && segs.Count == 0) Add(Mk(IssueLevel.Segment, 3, "I6", r.TargetNode!.Item.Seg!, f.Segments.LastOrDefault().Seg?.Position ?? f.StartPosition, 0, $"Segment {r.TargetNode.Item.Seg} is required: {why}"), f);
                        if (r.Rule.Usage == "N") foreach (var x in segs) Add(Mk(IssueLevel.Segment, 2, "I9", x.Seg.Id, x.Seg.Position, 0, $"Segment {x.Seg.Id} must not be sent: {why}"), f);
                        break;
                    }
                case RuleTarget.Element:
                    foreach (var x in f.Segments.Where(x => Targets(x, r)))
                    {
                        var v = Value(x.Seg, r.ElementPos, r.ElementSub, _sub);
                        if (r.Rule.Usage == "R" && v.Length == 0) Add(Mk(IssueLevel.Element, 1, "I13", x.Seg.Id, x.Seg.Position, r.ElementPos, $"{x.Seg.Id}{r.ElementPos:00} is required: {why}"), f);
                        if (r.Rule.Usage == "N" && v.Length > 0) Add(Bad(Mk(IssueLevel.Element, 10, "I9", x.Seg.Id, x.Seg.Position, r.ElementPos, $"{x.Seg.Id}{r.ElementPos:00} must not be sent: {why}"), v), f);
                    }
                    break;
            }
        }

        private static bool Targets((X12Segment Seg, Node Node) x, CompiledRule r)
            => r.Qualifier is { } q ? x.Seg.Id == r.TargetNode!.Item.Seg && x.Seg.E(1).Trim() == q : SameSlot(x.Node.Item, r.TargetNode!.Item);
        private static X12Issue Bad(X12Issue i, string v) { i.BadValue = v.Length > 99 ? v[..99] : v; return i; }

        /// <summary>The same slot of a loop that is used in two places (the claim loop under the subscriber or the patient).</summary>
        private static bool SameSlot(PackItem a, PackItem b) => ReferenceEquals(a, b) || a.Seg == b.Seg && a.Name == b.Name && VariantKey(a) == VariantKey(b);
        private static string VariantKey(PackItem i) => i.Variant is null ? "" : string.Join(";", i.Variant.OrderBy(k => k.Key, StringComparer.Ordinal).Select(k => k.Key + "=" + string.Join(",", k.Value.OrderBy(v => v, StringComparer.Ordinal))));

        /// <summary>Segments seen in this iteration and its parents, nearest first.</summary>
        private static IEnumerable<(X12Segment Seg, string Loop)> Visible(Frame f, string id)
        {
            for (var x = f; x is not null; x = x.Parent)
                foreach (var s in x.Segments)
                    if (s.Seg.Id == id) yield return (s.Seg, x.Loop.Key);
        }

        private bool Eval(PackCondition c, Frame f, Stopwatch sw, int depth, ref (X12Segment Seg, string Loop)? trigger)
        {
            if (sw.ElapsedMilliseconds > 50 || depth > 8) throw new TimeoutException();
            if (c.Not is not null) { (X12Segment, string)? ignore = null; return !Eval(c.Not, f, sw, depth + 1, ref ignore); }
            if (c.And is not null)
            {
                foreach (var x in c.And) if (!Eval(x, f, sw, depth + 1, ref trigger)) return false;
                if (c.Or is null && c.SegmentPresent is null && c.SegmentAbsent is null && c.Element is null) return true;
            }
            if (c.Or is not null)
            {
                var any = false;
                foreach (var x in c.Or) if (Eval(x, f, sw, depth + 1, ref trigger)) { any = true; break; }
                if (!any) return false;
                if (c.SegmentPresent is null && c.SegmentAbsent is null && c.Element is null) return true;
            }
            if (c.SegmentPresent is not null)
            {
                var s = Visible(f, c.SegmentPresent).FirstOrDefault();
                if (s.Seg is null) return false;
                trigger ??= s;
            }
            if (c.SegmentAbsent is not null && Visible(f, c.SegmentAbsent).Any()) return false;
            if (c.Element is not null)
            {
                var (seg, pos, sub) = ParseRef(c.Element);
                var s = Visible(f, seg).FirstOrDefault();
                var v = s.Seg is null ? "" : Value(s.Seg, pos, sub, _sub);
                bool ok = c.Present ? v.Length > 0 : c.Absent ? v.Length == 0 : c.Eq is not null ? v == c.Eq : c.In is not null && c.In.Contains(v);
                if (!ok) return false;
                if (s.Seg is not null) trigger ??= s;
            }
            return true;
        }

        private static (string Seg, int Pos, int Sub) ParseRef(string r)
        {
            var m = Regex.Match(r, @"^([A-Z][A-Z0-9]{1,2})(\d{2})(?:-(\d{1,2}))?$");
            return (m.Groups[1].Value, int.Parse(m.Groups[2].Value, CultureInfo.InvariantCulture), m.Groups[3].Success ? int.Parse(m.Groups[3].Value, CultureInfo.InvariantCulture) : 0);
        }

        // ------------------------------------------------------------------ elements

        private static string Value(X12Segment s, int pos, int sub, char subSep = ':')
        {
            var v = s.E(pos).TrimEnd();
            if (sub <= 0) return v;
            var parts = v.Split(subSep);
            return sub <= parts.Length ? parts[sub - 1].Trim() : "";
        }

        private void CheckElements(X12Segment s, PackItem item, Frame f)
        {
            foreach (var e in item.Elements)
            {
                var v = Value(s, e.Pos, e.Sub, _sub);
                var label = $"{s.Id}{e.Pos:00}{(e.Sub > 0 ? "-" + e.Sub : "")}{(e.Name.Length > 0 ? " " + e.Name : "")}";
                X12Issue Mk(int code, string impl, string msg) => new()
                {
                    Level = IssueLevel.Element, Code = code, ImplementationCode = impl, SegmentId = s.Id, SegmentPosition = s.Position, ElementPosition = e.Pos,
                    ComponentPosition = e.Sub, ElementRef = e.Ref, BadValue = v.Length > 99 ? v[..99] : v, RuleId = e.RuleId,
                    Message = $"{label}: {msg}" + (e.Text is { Length: > 0 } why ? " " + why : "")
                };
                if (v.Length == 0)
                {
                    if (e.Usage == "R") Add(Mk(1, "1", "a value is required in this guide."), f);
                    continue;
                }
                if (e.Usage == "N") { Add(Mk(10, "I10", "must not be sent in this guide."), f); continue; }
                if (e.MinLength is { } mn && v.Length < mn) Add(Mk(4, "4", $"is too short for this guide (minimum {mn})."), f);
                if (e.MaxLength is { } mx && v.Length > mx) Add(Mk(5, "5", $"is too long for this guide (maximum {mx})."), f);
                if (e.Codes is { } codes && !codes.Contains(v))
                    Add(Mk(7, "I6", $"code '{v}' is not used in this guide here. Allowed: {string.Join(", ", codes.Take(20))}{(codes.Count > 20 ? " …" : "")}."), f);
                if (e.CodeList is { } list)
                {
                    if (guide.Pack.CodeLists.TryGetValue(list, out var lc))
                    {
                        if (!lc.Contains(v)) Add(Mk(7, "I6", $"code '{v}' is not in the code list {list}."), f);
                    }
                    else if (!installed(list))
                        Add(new X12Issue { Level = IssueLevel.Element, Code = 7, IsError = false, SegmentId = s.Id, SegmentPosition = s.Position, ElementPosition = e.Pos, Message = $"{label}: not checked: code list {list} is not installed." }, f);
                }
                switch (e.Check)
                {
                    case "npi" when !IsNpi(v): Add(Mk(6, "I12", "is not a valid NPI (10 digits with a correct check digit)."), f); break;
                    case "date" when !(v.Length == 8 && DateTime.TryParseExact(v, "yyyyMMdd", CultureInfo.InvariantCulture, DateTimeStyles.None, out _)): Add(Mk(8, "I12", "must be a date as CCYYMMDD."), f); break;
                    case "amount" when !Regex.IsMatch(v, @"^-?\d{1,15}(\.\d{1,2})?$"): Add(Mk(6, "I12", "must be an amount with at most 2 decimals."), f); break;
                }
                if (e.Pattern is { } rx)
                {
                    bool ok;
                    try { ok = rx.IsMatch(v); } catch (RegexMatchTimeoutException) { ok = true; }
                    if (!ok) Add(Mk(6, "I12", "does not have the form this guide asks for."), f);
                }
            }
        }

        /// <summary>X12 syntax notes: P paired, R at least one, E at most one, C if first then all, L if first then at least one.</summary>
        private void CheckSyntax(X12Segment s, PackItem item, Frame f)
        {
            foreach (var note in item.Syntax)
            {
                var kind = note[0];
                var pos = Enumerable.Range(0, (note.Length - 1) / 2).Select(i => int.Parse(note.Substring(1 + i * 2, 2), CultureInfo.InvariantCulture)).ToList();
                var present = pos.Where(p => s.E(p).Trim().Length > 0).ToList();
                var missing = pos.Except(present).ToList();
                void Err(int code, int at, string msg) => Add(new X12Issue
                {
                    Level = IssueLevel.Element, Code = code, ImplementationCode = code.ToString(CultureInfo.InvariantCulture), SegmentId = s.Id, SegmentPosition = s.Position, ElementPosition = at,
                    Message = $"{s.Id} syntax rule {note}: {msg}"
                }, f);
                switch (kind)
                {
                    case 'P' when present.Count > 0 && missing.Count > 0: Err(2, missing[0], $"{string.Join(" and ", pos.Select(p => $"{s.Id}{p:00}"))} must be sent together."); break;
                    case 'R' when present.Count == 0: Err(2, pos[0], $"at least one of {string.Join(", ", pos.Select(p => $"{s.Id}{p:00}"))} is required."); break;
                    case 'E' when present.Count > 1: Err(10, present[1], $"only one of {string.Join(", ", pos.Select(p => $"{s.Id}{p:00}"))} may be sent."); break;
                    case 'C' when present.Contains(pos[0]) && pos.Skip(1).Any(p => !present.Contains(p)): Err(2, pos.Skip(1).First(p => !present.Contains(p)), $"when {s.Id}{pos[0]:00} is sent, {string.Join(", ", pos.Skip(1).Select(p => $"{s.Id}{p:00}"))} are required."); break;
                    case 'L' when present.Contains(pos[0]) && !pos.Skip(1).Any(present.Contains): Err(2, pos[1], $"when {s.Id}{pos[0]:00} is sent, at least one of {string.Join(", ", pos.Skip(1).Select(p => $"{s.Id}{p:00}"))} is required."); break;
                }
            }
        }

        /// <summary>NPI: 10 digits, Luhn check digit over the prefix 80840 and the first 9 digits.</summary>
        public static bool IsNpi(string v)
        {
            if (v.Length != 10 || !v.All(char.IsAsciiDigit)) return false;
            var digits = "80840" + v[..9];
            var sum = 0;
            var alt = true;
            for (var i = digits.Length - 1; i >= 0; i--, alt = !alt)
            {
                var d = digits[i] - '0';
                if (alt) { d *= 2; if (d > 9) d -= 9; }
                sum += d;
            }
            return (10 - sum % 10) % 10 == v[9] - '0';
        }

        // ------------------------------------------------------------------ HL hierarchy

        private void CheckHl(X12Segment s, PackHl hl, Frame f)
        {
            var id = s.E(1).Trim(); var parent = s.E(2).Trim(); var level = s.E(3).Trim();
            X12Issue Mk(int el, string msg) => new() { Level = IssueLevel.Element, Code = 6, ImplementationCode = "I12", SegmentId = "HL", SegmentPosition = s.Position, ElementPosition = el, BadValue = s.E(el), Message = msg };
            if (!int.TryParse(id, out var n) || n != _lastHl + 1) Add(Mk(1, $"HL01 should be {_lastHl + 1} (HL numbers count up by one)."), f);
            if (int.TryParse(id, out var n2)) _lastHl = n2;
            if (hl.Parents.Count == 0 && parent.Length > 0) Add(Mk(2, $"HL02 must be empty for a level {level} (top of the hierarchy)."), f);
            if (hl.Parents.Count > 0)
            {
                if (!_hl.TryGetValue(parent, out var p)) Add(Mk(2, $"HL02 {parent} does not refer to an earlier HL."), f);
                else
                {
                    if (!hl.Parents.Contains(p.Level)) Add(Mk(2, $"A level {level} HL cannot be under a level {p.Level} HL; allowed parents: {string.Join(", ", hl.Parents)}."), f);
                    _hl[parent] = p with { Children = p.Children + 1 };
                }
            }
            if (id.Length > 0) _hl[id] = (level, parent, s, 0);
        }

        private void CheckHlChildren()
        {
            foreach (var (_, h) in _hl)
            {
                var code = h.Seg.E(4).Trim();
                if (code == "1" && h.Children == 0 || code == "0" && h.Children > 0)
                    _issues.Add(new X12Issue { Level = IssueLevel.Element, Code = 6, ImplementationCode = "I12", SegmentId = "HL", SegmentPosition = h.Seg.Position, ElementPosition = 4, BadValue = code, Message = $"HL04 says {(code == "1" ? "it has" : "it has no")} child levels, but {h.Children} follow.", Pack = guide.Pack.Id, Source = guide.SourceOf(null) });
            }
        }

        // ------------------------------------------------------------------ output

        private void Add(X12Issue i, Frame f, string? loopOverride = null)
        {
            if (_issues.Count >= MaxIssues) { _dropped++; return; }
            var path = f.Path;
            i.LoopId ??= loopOverride ?? (path.Length == 0 ? null : f.Loop.Key);
            i.LoopPath ??= (loopOverride is not null && path != loopOverride && !path.EndsWith(loopOverride, StringComparison.Ordinal) ? (path.Length == 0 ? loopOverride : path + "/" + loopOverride) : path)
                           + (i.SegmentId.Length > 0 ? "/" + i.SegmentId : "");
            i.LoopPath = i.LoopPath.TrimStart('/');
            i.Pack = guide.Pack.Id;
            i.Source = guide.SourceOf(i.RuleId);
            i.BusinessUnit ??= _business;
            _issues.Add(i);
        }
    }
}

public enum RuleTarget { Loop, Segment, Element }

public sealed class CompiledRule(PackRule rule, string loop, RuleTarget kind, string target, Node? node, int pos, int sub, string? qualifier = null)
{
    /// <summary>From a path like 2300/REF*G1: the rule is about the segments whose first element is this value, whatever slot they fill.</summary>
    public string? Qualifier { get; } = qualifier;
    public PackRule Rule { get; } = rule;
    /// <summary>The loop whose iteration the rule is checked in (the target's parent for a loop target).</summary>
    public string Loop { get; } = loop;
    public RuleTarget Kind { get; } = kind;
    public string Target { get; } = target;
    public Node? TargetNode { get; } = node;
    public int ElementPos { get; } = pos;
    public int ElementSub { get; } = sub;
}

/// <summary>A pack item in the compiled tree.</summary>
public sealed class Node(PackItem item, string key)
{
    public PackItem Item { get; } = item;
    public string Key { get; } = key;
    public List<Node> Children { get; } = [];
    public bool IsLoop => Item.IsLoop || Key == CompiledGuide.RootKey;

    /// <summary>A segment node takes a segment with its id and variant qualifiers; a loop takes its trigger segment.</summary>
    public bool Matches(X12Segment s)
    {
        if (IsLoop) return Children.Count > 0 && Children[0].Matches(s);
        if (Item.Seg != s.Id) return false;
        if (Item.Variant is null) return true;
        foreach (var (k, allowed) in Item.Variant)
        {
            var pos = int.Parse(k.AsSpan(k.Length - 2), CultureInfo.InvariantCulture);
            if (!allowed.Contains(s.E(pos).Trim())) return false;
        }
        return true;
    }
}

/// <summary>A pack, optionally with a partner overlay, compiled for fast validation. Immutable; build once and cache.</summary>
public sealed class CompiledGuide
{
    public const string RootKey = "(transaction)";
    public RulePack Pack { get; }
    public RulePack? Overlay { get; }
    public Node Root { get; }
    public HashSet<string> KnownSegments { get; } = new(StringComparer.Ordinal);
    public Dictionary<string, List<CompiledRule>> RulesByLoop { get; } = new(StringComparer.Ordinal);
    private readonly HashSet<string> _overlayRules = new(StringComparer.Ordinal);

    public CompiledGuide(RulePack pack, RulePack? overlay = null)
    {
        Pack = pack;
        Overlay = overlay;
        Root = new Node(new PackItem { Name = "transaction", Items = pack.Items }, RootKey);
        var index = new Dictionary<string, Node>(StringComparer.Ordinal);
        Build(Root, pack.Items, "", index);
        var rules = pack.Rules.ToList();
        if (overlay is not null)
        {
            foreach (var r in overlay.Rules) { rules.Add(r); _overlayRules.Add(r.Id); }
        }
        foreach (var r in rules) AddRule(r, index);
    }

    public string SourceOf(string? ruleId) => ruleId is not null && (_overlayRules.Contains(ruleId) || ruleId.StartsWith(GuideOverlays.ElementRulePrefix, StringComparison.Ordinal)) ? "overlay" : "pack";

    private void Build(Node parent, List<PackItem> items, string prefix, Dictionary<string, Node> index)
    {
        foreach (var it in items)
        {
            var node = new Node(it, it.Key);
            parent.Children.Add(node);
            if (it.IsLoop)
            {
                var path = prefix + it.Loop;
                index[path] = node;
                Build(node, it.Items, path + "/", index);
            }
            else
            {
                KnownSegments.Add(it.Seg!);
                index.TryAdd(prefix + it.Seg, node);
            }
        }
    }

    private void AddRule(PackRule r, Dictionary<string, Node> index)
    {
        var path = r.Path;
        // a qualifier on the segment (REF*G1) picks segments by their first element
        string? qualifier = null;
        var qm = Regex.Match(path, @"^(?<head>(?:.+/)?[A-Z][A-Z0-9]{1,2})\*(?<q>[A-Z0-9]{1,3})(?<tail>/\d{2}(-\d{1,2})?)?$");
        if (qm.Success) { qualifier = qm.Groups["q"].Value; path = qm.Groups["head"].Value + qm.Groups["tail"].Value; }
        // the loop whose iteration holds the target: the last loop id before the final part of the path
        static string LastLoop(string p) => p.Contains('/') ? p[..p.LastIndexOf('/')].Split('/')[^1] : RootKey;
        if (index.TryGetValue(path, out var n))
        {
            var kind = n.IsLoop ? RuleTarget.Loop : RuleTarget.Segment;
            var loop = LastLoop(path);
            if (qualifier is not null && kind == RuleTarget.Loop) throw new ArgumentException($"Rule {r.Id}: a qualifier (*{qualifier}) only fits a segment.");
            Add(loop, new CompiledRule(r, loop, kind, n.Key, n, 0, 0, qualifier));
            return;
        }
        var m = Regex.Match(path, @"^(?<seg>.+)/(?<pos>\d{2})(-(?<sub>\d{1,2}))?$");
        if (m.Success && index.TryGetValue(m.Groups["seg"].Value, out var sn) && !sn.IsLoop)
        {
            var loop = LastLoop(m.Groups["seg"].Value);
            Add(loop, new CompiledRule(r, loop, RuleTarget.Element, sn.Key, sn, int.Parse(m.Groups["pos"].Value, CultureInfo.InvariantCulture), m.Groups["sub"].Success ? int.Parse(m.Groups["sub"].Value, CultureInfo.InvariantCulture) : 0, qualifier));
            return;
        }
        throw new ArgumentException($"Rule {r.Id}: '{path}' is not a loop, segment or element of {Pack.Id}.");
    }

    private void Add(string loop, CompiledRule r)
    {
        if (!RulesByLoop.TryGetValue(loop, out var list)) RulesByLoop[loop] = list = [];
        list.Add(r);
    }
}
