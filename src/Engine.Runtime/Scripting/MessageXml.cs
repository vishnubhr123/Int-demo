using System.Globalization;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Xml.Linq;
namespace Engine.Runtime.Scripting;

/// <summary>
/// Turns a message into the XML view Mirth scripts work on (msg['PID']['PID.5']['PID.5.1']) and back.
/// Supported data types: xml, hl7 (HL7 v2), x12 (EDI/X12), json, delimited, raw.
/// </summary>
public static class MessageXml
{
    public static string Normalize(string? type) => (type ?? "").Trim().ToLowerInvariant() switch
    {
        "xml" => "xml", "hl7v2" or "hl7" or "hl7 v2.x" => "hl7", "edi/x12" or "x12" or "edi" => "x12",
        "json" => "json", "delimited" or "delimited text" or "csv" => "delimited", "raw" or "" => "raw", var o => o
    };

    // ------------------------------------------------------------------ message -> XML

    /// <summary>Returns a compact JSON tree {n, a, t, c[]} that the script prelude turns into XML objects.</summary>
    public static string ToTreeJson(string? text, string type, string separators = "")
        => Tree(ToXml(text ?? "", type, separators)).ToJsonString();

    public static XElement ToXml(string text, string type, string separators = "")
    {
        switch (Normalize(type))
        {
            case "xml":
                if (string.IsNullOrWhiteSpace(text)) return new XElement("root");
                return StripNamespaces(XElement.Parse(text.Trim()));
            case "hl7": return Segments(text, "HL7Message", hl7: true, separators);
            case "x12": return Segments(text, "X12Message", hl7: false, separators);
            case "json": return JsonToXml(text);
            case "delimited": return Delimited(text, separators);
            default: return new XElement("raw", text);
        }
    }

    private static XElement StripNamespaces(XElement e)
    {
        var n = new XElement(e.Name.LocalName);
        foreach (var a in e.Attributes().Where(a => !a.IsNamespaceDeclaration)) n.SetAttributeValue(a.Name.LocalName, a.Value);
        foreach (var node in e.Nodes())
            if (node is XElement c) n.Add(StripNamespaces(c));
            else if (node is XText t) n.Add(new XText(t.Value));
        return n;
    }

    private static (char Element, char Sub, char Segment) X12Delims(string text, string sep)
    {
        char e = '*', s = ':', t = '~';
        if (sep.Length >= 3) (e, s, t) = (sep[0], sep[1], sep[2]);
        if (text.StartsWith("ISA", StringComparison.Ordinal) && text.Length > 105) (e, s, t) = (text[3], text[104], text[105]);
        return (e, s, t);
    }

    private static XElement Segments(string text, string root, bool hl7, string sep)
    {
        var doc = new XElement(root);
        text = text.TrimStart('\uFEFF', ' ', '\r', '\n');
        char eSep, cSep, rSep = '~', sSep = '&', term;
        if (hl7)
        {
            eSep = text.Length > 3 && text.StartsWith("MSH") ? text[3] : '|';
            var enc = text.Length > 8 && text.StartsWith("MSH") ? text.Substring(4, 4) : "^~\\&";
            cSep = enc[0]; rSep = enc.Length > 1 ? enc[1] : '~'; sSep = enc.Length > 3 ? enc[3] : '&'; term = '\r';
        }
        else (eSep, cSep, term) = X12Delims(text, sep);
        var segments = hl7 ? text.Replace("\r\n", "\r").Replace('\n', '\r').Split('\r') : text.Split(term);
        foreach (var raw in segments)
        {
            var line = raw.Trim('\r', '\n');
            if (line.Length == 0) continue;
            var parts = line.Split(eSep);
            var name = parts[0];
            var seg = new XElement(name);
            var first = 1;
            if (hl7 && name == "MSH")
            {
                seg.Add(new XElement("MSH.1", eSep.ToString()));
                if (parts.Length > 1) seg.Add(new XElement("MSH.2", parts[1]));
                first = 2;
            }
            for (var i = first; i < parts.Length; i++)
            {
                var idx = hl7 && name == "MSH" ? i + 1 : i;
                var fname = $"{name}.{(hl7 ? idx.ToString() : idx.ToString("00"))}";
                var value = parts[i];
                if (!hl7 && name == "ISA" && idx == 16) { seg.Add(new XElement(fname, new XElement(fname + ".1", value))); continue; }
                var reps = hl7 && value.Length > 0 ? value.Split(rSep) : [value];
                foreach (var rep in reps)
                {
                    var el = new XElement(fname);
                    var comps = rep.Split(cSep);
                    for (var c = 0; c < comps.Length; c++)
                    {
                        var cn = $"{fname}.{c + 1}";
                        var ce = new XElement(cn);
                        if (hl7 && comps[c].Contains(sSep))
                        {
                            var subs = comps[c].Split(sSep);
                            for (var k = 0; k < subs.Length; k++) ce.Add(new XElement($"{cn}.{k + 1}", subs[k]));
                        }
                        else ce.Value = comps[c];
                        el.Add(ce);
                    }
                    seg.Add(el);
                }
            }
            doc.Add(seg);
        }
        return doc;
    }

    private static XElement JsonToXml(string text)
    {
        if (string.IsNullOrWhiteSpace(text)) return new XElement("root");
        var node = JsonNode.Parse(text);
        var root = new XElement(node is JsonObject ? "root" : "root");
        Fill(root, node);
        return root;
    }
    private static void Fill(XElement parent, JsonNode? node)
    {
        switch (node)
        {
            case JsonObject o:
                foreach (var (k, v) in o)
                {
                    var name = SafeName(k);
                    if (v is JsonArray a) foreach (var item in a) { var e = new XElement(name); Fill(e, item); parent.Add(e); }
                    else { var e = new XElement(name); Fill(e, v); parent.Add(e); }
                }
                break;
            case JsonArray a:
                foreach (var item in a) { var e = new XElement("item"); Fill(e, item); parent.Add(e); }
                break;
            case null: break;
            default: parent.Value = node.ToString(); break;
        }
    }
    private static string SafeName(string k)
    {
        var s = new string(k.Select(c => char.IsLetterOrDigit(c) || c is '_' or '-' or '.' ? c : '_').ToArray());
        return s.Length == 0 || char.IsDigit(s[0]) ? "_" + s : s;
    }

    private static XElement Delimited(string text, string sep)
    {
        var d = sep.Length > 0 ? sep[0] : ',';
        var root = new XElement("delimited");
        foreach (var line in text.Replace("\r\n", "\n").Split('\n'))
        {
            if (line.Length == 0) continue;
            var row = new XElement("row");
            var cols = line.Split(d);
            for (var i = 0; i < cols.Length; i++) row.Add(new XElement($"column{i + 1}", cols[i].Trim('"')));
            root.Add(row);
        }
        return root;
    }

    private static JsonObject Tree(XElement e)
    {
        var o = new JsonObject { ["n"] = e.Name.LocalName };
        if (e.HasAttributes)
        {
            var a = new JsonObject();
            foreach (var at in e.Attributes()) a[at.Name.LocalName] = at.Value;
            o["a"] = a;
        }
        if (e.HasElements)
        {
            var c = new JsonArray();
            foreach (var k in e.Elements()) c.Add(Tree(k));
            o["c"] = c;
        }
        else if (e.Value.Length > 0) o["t"] = e.Value;
        return o;
    }

    // ------------------------------------------------------------------ XML -> message

    /// <summary>Turns the (possibly changed) tree back into text in the outbound data type.</summary>
    public static string FromTreeJson(string treeJson, string type, string separators = "")
    {
        var el = FromTree(JsonNode.Parse(treeJson)!.AsObject());
        return FromXml(el, type, separators);
    }

    private static XElement FromTree(JsonObject o)
    {
        var e = new XElement(XmlConvert(o["n"]!.GetValue<string>()));
        if (o["a"] is JsonObject a) foreach (var (k, v) in a) e.SetAttributeValue(XmlConvert(k), v!.GetValue<string>());
        if (o["c"] is JsonArray c && c.Count > 0) foreach (var k in c) e.Add(FromTree(k!.AsObject()));
        else if (o["t"] is JsonNode t) e.Value = t.GetValue<string>();
        return e;
    }
    private static string XmlConvert(string n) => System.Xml.XmlConvert.EncodeLocalName(n);

    public static string FromXml(XElement root, string type, string separators = "")
    {
        switch (Normalize(type))
        {
            case "xml": return root.ToString(SaveOptions.DisableFormatting);
            case "hl7": return ToSegments(root, hl7: true, separators);
            case "x12": return ToSegments(root, hl7: false, separators);
            case "json": return XmlToJson(root).ToJsonString(new JsonSerializerOptions { WriteIndented = true });
            case "delimited":
                var d = separators.Length > 0 ? separators[0] : ',';
                return string.Join("\r\n", root.Elements().Select(r => string.Join(d, r.Elements().Select(c => c.Value))));
            default: return root.HasElements ? root.ToString(SaveOptions.DisableFormatting) : root.Value;
        }
    }

    private static string ToSegments(XElement root, bool hl7, string sep)
    {
        char e = hl7 ? '|' : '*', c = hl7 ? '^' : ':', term = hl7 ? '\r' : '~', rep = '~', sub = '&';
        if (!hl7 && sep.Length >= 3) (e, c, term) = (sep[0], sep[1], sep[2]);
        if (!hl7)
        {
            // an ISA in the tree knows its own separators
            var isa16 = root.Element("ISA")?.Element("ISA.16")?.Value;
            if (!string.IsNullOrEmpty(isa16) && sep.Length < 3) c = isa16[0];
        }
        var sb = new StringBuilder();
        foreach (var seg in root.Elements())
        {
            var name = seg.Name.LocalName;
            var byIndex = new SortedDictionary<int, List<XElement>>();
            foreach (var f in seg.Elements())
            {
                var ln = f.Name.LocalName;
                if (!ln.StartsWith(name + ".")) continue;
                if (!int.TryParse(ln[(name.Length + 1)..], NumberStyles.None, CultureInfo.InvariantCulture, out var idx)) continue;
                if (!byIndex.TryGetValue(idx, out var l)) byIndex[idx] = l = [];
                l.Add(f);
            }
            sb.Append(name);
            var isMsh = hl7 && name == "MSH";
            var from = 1;
            var fieldSep = e;
            if (isMsh)
            {
                fieldSep = byIndex.TryGetValue(1, out var f1) && f1[0].Value.Length > 0 ? f1[0].Value[0] : '|';
                sb.Append(fieldSep);
                sb.Append(byIndex.TryGetValue(2, out var f2) ? f2[0].Value : "^~\\&");
                from = 3;
            }
            var max = byIndex.Count == 0 ? 0 : byIndex.Keys.Max();
            for (var i = from; i <= max; i++)
            {
                sb.Append(fieldSep);
                if (!byIndex.TryGetValue(i, out var occ)) continue;
                sb.Append(string.Join(hl7 ? rep : '~', occ.Select(f => ElementText(f, c, sub))));
            }            sb.Append(term);
        }
        return sb.ToString();
    }

    private static string ElementText(XElement f, char comp, char sub)
    {
        if (!f.HasElements) return f.Value;
        var comps = new SortedDictionary<int, string>();
        foreach (var c in f.Elements())
        {
            var last = c.Name.LocalName[(c.Name.LocalName.LastIndexOf('.') + 1)..];
            if (!int.TryParse(last, out var i)) continue;
            comps[i] = c.HasElements ? string.Join(sub, c.Elements().Select(s => s.Value)) : c.Value;
        }
        if (comps.Count == 0) return f.Value;
        return string.Join(comp, Enumerable.Range(1, comps.Keys.Max()).Select(i => comps.TryGetValue(i, out var v) ? v : ""));
    }

    private static JsonNode XmlToJson(XElement e)
    {
        if (!e.HasElements) return JsonValue.Create(e.Value)!;
        var o = new JsonObject();
        foreach (var g in e.Elements().GroupBy(x => x.Name.LocalName))
        {
            var items = g.ToList();
            o[g.Key] = items.Count == 1 ? XmlToJson(items[0]) : new JsonArray(items.Select(XmlToJson).ToArray());
        }
        return o;
    }
}
