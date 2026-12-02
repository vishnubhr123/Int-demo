using System.Text;
using System.Text.Json.Nodes;

namespace Engine.Formats.X12;

public sealed class X12EnvelopeOptions
{
    public string SenderQualifier { get; set; } = "ZZ";
    public string SenderId { get; set; } = "";
    public string ReceiverQualifier { get; set; } = "ZZ";
    public string ReceiverId { get; set; } = "";
    public string Version { get; set; } = "00401";      // ISA12
    public string GroupVersion { get; set; } = "004010"; // GS08
    public string Usage { get; set; } = "P";            // ISA15 P or T
    public string AckRequested { get; set; } = "0";
    public X12Delimiters Delimiters { get; set; } = new('*', ':', '~');
    public bool NewLineAfterSegment { get; set; }
    public DateTime? Now { get; set; }
}

public static class X12Json
{
    public static JsonObject ToJson(X12Interchange ic, X12Schemas schemas)
    {
        var d = ic.Delimiters;
        var root = new JsonObject
        {
            ["delimiters"] = new JsonObject { ["element"] = d.Element.ToString(), ["subElement"] = d.SubElement.ToString(), ["segment"] = d.Segment.ToString() },
            ["ISA"] = X12Structure.SegmentToJson(ic.Isa, null, d)
        };
        var groups = new JsonArray();
        foreach (var g in ic.Groups)
        {
            var go = new JsonObject { ["GS"] = X12Structure.SegmentToJson(g.Gs, null, d) };
            var txs = new JsonArray();
            foreach (var t in g.Transactions) txs.Add(TransactionToJson(t, schemas, d));
            go["transactions"] = txs;
            if (g.Ge is not null) go["GE"] = X12Structure.SegmentToJson(g.Ge, null, d);
            groups.Add(go);
        }
        root["groups"] = groups;
        if (ic.Iea is not null) root["IEA"] = X12Structure.SegmentToJson(ic.Iea, null, d);
        return root;
    }

    public static JsonObject TransactionToJson(X12Transaction t, X12Schemas schemas, X12Delimiters d, List<X12Issue>? issues = null)
    {
        var o = new JsonObject
        {
            ["ST"] = X12Structure.SegmentToJson(t.St, null, d),
            ["setId"] = t.SetId,
            ["body"] = X12Structure.Build(schemas.Set(t.SetId), t.Body, d, issues)
        };
        if (t.Se is not null) o["SE"] = X12Structure.SegmentToJson(t.Se, null, d);
        return o;
    }

    /// <summary>One flat document per transaction, with envelope fields alongside the body. This is what mappings read.</summary>
    public static List<JsonObject> Documents(X12Interchange ic, X12Schemas schemas)
    {
        var list = new List<JsonObject>();
        foreach (var g in ic.Groups)
            foreach (var t in g.Transactions)
                list.Add(new JsonObject
                {
                    ["ISA"] = X12Structure.SegmentToJson(ic.Isa, null, ic.Delimiters),
                    ["GS"] = X12Structure.SegmentToJson(g.Gs, null, ic.Delimiters),
                    ["ST"] = X12Structure.SegmentToJson(t.St, null, ic.Delimiters),
                    ["setId"] = t.SetId,
                    ["body"] = X12Structure.Build(schemas.Set(t.SetId), t.Body, ic.Delimiters)
                });
        return list;
    }

    // ---------- JSON -> X12 text ----------

    /// <summary>Writes an X12 file from the full-interchange JSON shape produced by ToJson. Counts are recomputed.</summary>
    public static string FromJson(JsonObject doc, X12Schemas schemas)
    {
        var d = ReadDelimiters(doc);
        var isa = X12Structure.JsonToSegment("ISA", doc["ISA"].Obj(), d);
        var segs = new List<X12Segment>();
        var groupCount = 0;
        foreach (var gn in doc["groups"] as JsonArray ?? [])
        {
            var go = gn.Obj();
            var gs = X12Structure.JsonToSegment("GS", go["GS"].Obj(), d);
            var tx = new List<List<X12Segment>>();
            foreach (var tn in go["transactions"] as JsonArray ?? [])
            {
                var to = tn.Obj();
                var st = X12Structure.JsonToSegment("ST", to["ST"].Obj(), d);
                var setId = to["setId"]?.ToString() ?? st.E(1);
                if (st.Elements.Count == 0 || st.E(1).Length == 0) { st.Elements.Clear(); st.Elements.Add(setId); }
                var body = X12Structure.Flatten(schemas.Set(setId), to["body"].Obj(), d);
                var se = new X12Segment("SE", [(body.Count + 2).ToString(), st.E(2)]);
                var one = new List<X12Segment> { st };
                one.AddRange(body);
                one.Add(se);
                tx.Add(one);
            }
            var ge = new X12Segment("GE", [tx.Count.ToString(), gs.E(6)]);
            segs.Add(gs);
            foreach (var t in tx) segs.AddRange(t);
            segs.Add(ge);
            groupCount++;
        }
        PadIsa(isa, schemas);
        var iea = new X12Segment("IEA", [groupCount.ToString(), isa.E(13)]);
        var all = new List<X12Segment> { isa };
        all.AddRange(segs);
        all.Add(iea);
        return Render(all, d, newline: false);
    }

    public static string Render(IEnumerable<X12Segment> segments, X12Delimiters d, bool newline)
    {
        var sb = new StringBuilder();
        foreach (var s in segments)
        {
            sb.Append(s.Id == "ISA" ? IsaText(s, d) : s.ToX12(d)).Append(d.Segment);
            if (newline) sb.Append('\n');
        }
        return sb.ToString();
    }

    private static string IsaText(X12Segment s, X12Delimiters d)
    {
        var sb = new StringBuilder("ISA");
        foreach (var e in s.Elements) sb.Append(d.Element).Append(e);
        return sb.ToString();
    }

    private static X12Delimiters ReadDelimiters(JsonObject doc)
    {
        var o = doc["delimiters"] as JsonObject;
        char C(string k, char dflt) => o?[k]?.ToString() is { Length: > 0 } s ? s[0] : dflt;
        return new X12Delimiters(C("element", '*'), C("subElement", ':'), C("segment", '~'));
    }

    private static void PadIsa(X12Segment isa, X12Schemas schemas)
    {
        var def = schemas.Segment("ISA");
        if (def is null) return;
        foreach (var e in def.Elements)
        {
            while (isa.Elements.Count < e.Pos) isa.Elements.Add("");
            var v = isa.Elements[e.Pos - 1];
            if (v.Length >= e.Max) continue;
            isa.Elements[e.Pos - 1] = e.Type.StartsWith('N') || e.Type == "DT" || e.Type == "TM" ? v.PadLeft(e.Max, '0') : v.PadRight(e.Max);
        }
    }

    /// <summary>Wraps transaction bodies in a complete interchange. Control numbers come from <paramref name="nextControl"/>.</summary>
    public static string BuildInterchange(IEnumerable<(string SetId, JsonObject Body)> transactions, X12EnvelopeOptions o,
        X12Schemas schemas, Func<int> nextControl)
    {
        var now = o.Now ?? DateTime.UtcNow;
        var d = o.Delimiters;
        var list = transactions.ToList();
        var byFunc = list.GroupBy(t => schemas.Set(t.SetId)?.FunctionalId ?? "XX").ToList();
        var segs = new List<X12Segment>();
        var isaCtl = nextControl();
        var isa = new X12Segment("ISA", [
            "00", "", "00", "", o.SenderQualifier, o.SenderId, o.ReceiverQualifier, o.ReceiverId, now.ToString("yyMMdd"), now.ToString("HHmm"),
            "U", o.Version, isaCtl.ToString(), o.AckRequested, o.Usage, d.SubElement.ToString()]);
        PadIsa(isa, schemas);
        var all = new List<X12Segment> { isa };
        foreach (var grp in byFunc)
        {
            var gctl = nextControl();
            var gs = new X12Segment("GS", [grp.Key, o.SenderId.Trim(), o.ReceiverId.Trim(), now.ToString("yyyyMMdd"), now.ToString("HHmm"), gctl.ToString(), "X", o.GroupVersion]);
            all.Add(gs);
            var n = 0;
            foreach (var (setId, body) in grp)
            {
                n++;
                var ctl = n.ToString("0000");
                var flat = X12Structure.Flatten(schemas.Set(setId), body, d);
                all.Add(new X12Segment("ST", [setId, ctl]));
                all.AddRange(flat);
                all.Add(new X12Segment("SE", [(flat.Count + 2).ToString(), ctl]));
            }
            all.Add(new X12Segment("GE", [n.ToString(), gctl.ToString()]));
        }
        all.Add(new X12Segment("IEA", [byFunc.Count.ToString(), isa.E(13)]));
        return Render(all, d, o.NewLineAfterSegment);
    }
}
