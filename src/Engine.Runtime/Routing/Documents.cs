using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using System.Xml.Linq;
using Engine.Formats.Edifact;
using Engine.Formats.X12;
using Engine.Runtime.Scripting;

namespace Engine.Runtime.Routing;

/// <summary>
/// What a document is, read from its content (never its file name): format, document type, parties and control number.
/// Key is what the document router matches on, for example x12:810, x12:855, edifact:INVOIC, hl7:ORM^O01, xml:cXML-OrderRequest, csv.
/// </summary>
public sealed record DocInfo(string Format, string Type, string Key, string Name, string Version, string Sender, string Receiver, string Control, IReadOnlyList<string> Types)
{
    public static readonly DocInfo Empty = new("empty", "", "empty", "Empty file", "", "", "", "", []);
}

public static class Documents
{
    /// <summary>Output formats of <see cref="Convert"/>. "same" keeps the document as it came.</summary>
    public static readonly string[] Formats = ["json", "xml", "csv", "same"];

    private static readonly Dictionary<string, string> EdifactNames = new(StringComparer.OrdinalIgnoreCase)
    {
        ["INVOIC"] = "Invoice", ["ORDERS"] = "Purchase order", ["ORDRSP"] = "Purchase order response", ["DESADV"] = "Despatch advice",
        ["ORDCHG"] = "Purchase order change", ["PRICAT"] = "Price catalogue", ["REMADV"] = "Remittance advice", ["RECADV"] = "Receiving advice",
        ["INVRPT"] = "Inventory report", ["SLSRPT"] = "Sales report", ["CONTRL"] = "Syntax and service report", ["APERAK"] = "Application error and acknowledgement"
    };

    /// <summary>Common document types offered when setting up a router. Any other type can be typed in.</summary>
    public static IReadOnlyList<(string Key, string Name)> CommonTypes()
    {
        var list = new List<(string, string)>();
        foreach (var code in new[] { "810", "850", "855", "856", "860", "865", "820", "832", "846", "997", "999", "837", "835", "277", "270", "271", "214", "204", "210" })
            list.Add(($"x12:{code}", $"X12 {code} {X12Name(code)}".TrimEnd()));
        foreach (var (k, v) in EdifactNames) list.Add(($"edifact:{k}", $"EDIFACT {k} {v}"));
        list.Add(("hl7:ADT^A01", "HL7 ADT^A01 Admit")); list.Add(("hl7:ORM^O01", "HL7 ORM^O01 Order")); list.Add(("hl7:ORU^R01", "HL7 ORU^R01 Result"));
        list.Add(("xml:cXML-OrderRequest", "cXML order")); list.Add(("xml:cXML-InvoiceDetailRequest", "cXML invoice")); list.Add(("xml:cXML-ShipNoticeRequest", "cXML ship notice"));
        list.Add(("json", "Any JSON")); list.Add(("xml", "Any other XML")); list.Add(("csv", "CSV or delimited file"));
        return list;
    }

    private static string X12Name(string code) => X12Schemas.Default.Sets.TryGetValue(code, out var s) ? s.Name : code switch
    {
        "810" => "Invoice", "850" => "Purchase order", "855" => "Purchase order acknowledgment", "856" => "Ship notice", "860" => "Purchase order change",
        "865" => "Purchase order change acknowledgment", "820" => "Payment order", "832" => "Price catalog", "846" => "Inventory inquiry", "997" => "Functional acknowledgment",
        "999" => "Implementation acknowledgment", "837" => "Health care claim", "835" => "Claim payment", "277" => "Claim status", "270" => "Eligibility inquiry",
        "271" => "Eligibility response", "214" => "Shipment status", "204" => "Motor carrier load tender", "210" => "Freight invoice", _ => ""
    };

    public static DocInfo Classify(string? text)
    {
        var t = (text ?? "").TrimStart('\uFEFF', ' ', '\t', '\r', '\n');
        if (t.Length == 0) return DocInfo.Empty;
        try
        {
            if (t.StartsWith("ISA", StringComparison.Ordinal)) return X12(t);
            if (t.StartsWith("UNA", StringComparison.Ordinal) || t.StartsWith("UNB", StringComparison.Ordinal)) return Edifact(t);
            if (t.StartsWith("MSH", StringComparison.Ordinal) || t.StartsWith("FHS", StringComparison.Ordinal) || t.StartsWith("BHS", StringComparison.Ordinal)) return Hl7(t);
            if (t.StartsWith('<')) return Xml(t);
            if (t.StartsWith('{') || t.StartsWith('[')) return Json(t);
        }
        catch (Exception ex) when (ex is X12ParseException or EdifactException or System.Xml.XmlException or JsonException or FormatException or ArgumentException or InvalidOperationException) { }
        return LooksDelimited(t) ? new DocInfo("csv", "csv", "csv", "Delimited file", "", "", "", "", ["csv"]) : new DocInfo("text", "text", "text", "Text file", "", "", "", "", ["text"]);
    }

    private static DocInfo X12(string t)
    {
        try
        {
            var ics = X12Parser.Parse(t);
            var ic = ics[0];
            var g = ic.Groups.FirstOrDefault();
            var types = ics.SelectMany(i => i.Groups).SelectMany(x => x.Transactions).Select(x => x.SetId).Distinct(StringComparer.Ordinal).ToList();
            var first = types.FirstOrDefault() ?? "";
            var type = types.Count > 1 ? "mixed" : first;
            return new DocInfo("x12", type, "x12:" + type, type == "mixed" ? "Several X12 document types: " + string.Join(", ", types) : $"X12 {first} {X12Name(first)}".TrimEnd(),
                g?.Gs.E(8) ?? ic.Isa.E(12), ic.Isa.E(6).Trim(), ic.Isa.E(8).Trim(), ic.Isa.E(13).Trim(), types);
        }
        catch (X12ParseException)
        {
            // a damaged envelope: still read what can be read, so the file is routed and its problem shown where it lands
            var el = t.Length > 3 ? t[3] : '*';
            var isa = t.Split(el);
            var st = Regex.Match(t, $@"ST{Regex.Escape(el.ToString())}(\w{{3}})");
            var type = st.Success ? st.Groups[1].Value : "";
            string F(int i) => isa.Length > i ? isa[i].Trim() : "";
            return new DocInfo("x12", type, "x12:" + type, $"X12 {type} {X12Name(type)}".TrimEnd(), F(12), F(6), F(8), F(13), type.Length > 0 ? [type] : []);
        }
    }

    private static DocInfo Edifact(string t)
    {
        var ic = EdifactParser.Parse(t)[0];
        var types = ic.Messages.Select(m => m.Type).Distinct(StringComparer.Ordinal).ToList();
        var first = types.FirstOrDefault() ?? "";
        var type = types.Count > 1 ? "mixed" : first;
        static string C1(string e) => e.Split(':')[0].Trim();
        var unh2 = ic.Messages.FirstOrDefault()?.Unh.E(2).Split(':') ?? [];
        var version = unh2.Length >= 3 ? unh2[1] + unh2[2] : "";
        return new DocInfo("edifact", type, "edifact:" + type, type == "mixed" ? "Several EDIFACT messages: " + string.Join(", ", types) : $"EDIFACT {first} {EdifactNames.GetValueOrDefault(first, "")}".TrimEnd(),
            version, C1(ic.Unb.E(2)), C1(ic.Unb.E(3)), ic.ControlReference, types);
    }

    private static DocInfo Hl7(string t)
    {
        var msh = t.Split('\r', '\n').FirstOrDefault(l => l.StartsWith("MSH", StringComparison.Ordinal)) ?? "";
        if (msh.Length < 8) return new DocInfo("hl7", "", "hl7:", "HL7 message", "", "", "", "", []);
        var fs = msh[3];
        var comp = msh.Length > 4 ? msh[4] : '^';
        var f = msh.Split(fs);
        // MSH-1 is the separator itself, so MSH-n is f[n-1]
        string M(int n) => f.Length > n - 1 ? f[n - 1] : "";
        var parts = M(9).Split(comp);
        var type = parts.Length > 1 && parts[1].Length > 0 ? parts[0] + "^" + parts[1] : parts[0];
        string First(string v) => v.Split(comp)[0];
        return new DocInfo("hl7", type, "hl7:" + type, "HL7 " + type, M(12).Split(comp)[0], First(M(4)).Length > 0 ? First(M(4)) : First(M(3)), First(M(6)).Length > 0 ? First(M(6)) : First(M(5)), M(10), [type]);
    }

    private static DocInfo Xml(string t)
    {
        var doc = XDocument.Parse(t, LoadOptions.None);
        var root = doc.Root!;
        var name = root.Name.LocalName;
        if (name.Equals("cXML", StringComparison.OrdinalIgnoreCase))
        {
            var body = root.Elements().FirstOrDefault(e => e.Name.LocalName is "Request" or "Message" or "Response");
            var kind = body?.Elements().FirstOrDefault()?.Name.LocalName ?? body?.Name.LocalName ?? "cXML";
            string Party(string side) => root.Descendants().FirstOrDefault(e => e.Name.LocalName == side)?.Descendants().FirstOrDefault(e => e.Name.LocalName == "Identity")?.Value.Trim() ?? "";
            var type = "cXML-" + kind;
            return new DocInfo("xml", type, "xml:" + type, "cXML " + kind, (string?)root.Attribute("version") ?? "", Party("From"), Party("To"), (string?)root.Attribute("payloadID") ?? "", [type]);
        }
        return new DocInfo("xml", name, "xml:" + name, "XML " + name, (string?)root.Attribute("version") ?? "", "", "", "", [name]);
    }

    private static DocInfo Json(string t)
    {
        using var doc = JsonDocument.Parse(t);
        var root = doc.RootElement;
        string P(params string[] names)
        {
            if (root.ValueKind != JsonValueKind.Object) return "";
            foreach (var n in names)
                foreach (var p in root.EnumerateObject())
                    if (p.Name.Equals(n, StringComparison.OrdinalIgnoreCase) && p.Value.ValueKind is JsonValueKind.String or JsonValueKind.Number) return p.Value.ToString();
            return "";
        }
        var type = P("resourceType", "documentType", "docType", "type", "messageType");
        var key = type.Length > 0 ? "json:" + type : "json";
        return new DocInfo("json", type.Length > 0 ? type : "json", key, type.Length > 0 ? "JSON " + type : "JSON document", P("version"), P("sender", "from"), P("receiver", "to"), P("id", "controlNumber"), [type.Length > 0 ? type : "json"]);
    }

    private static bool LooksDelimited(string t)
    {
        var lines = t.Split('\n', StringSplitOptions.RemoveEmptyEntries).Take(5).Select(l => l.TrimEnd('\r')).ToList();
        if (lines.Count == 0) return false;
        foreach (var d in new[] { ',', '\t', '|', ';' })
        {
            var n = lines[0].Count(c => c == d);
            if (n >= 1 && lines.All(l => l.Count(c => c == d) >= 1)) return true;
        }
        return false;
    }

    /// <summary>Converts a document to json, xml, csv or "same" (unchanged). The content decides how it is read.</summary>
    public static string Convert(string? text, string to)
    {
        var t = (text ?? "").TrimStart('\uFEFF');
        var info = Classify(t);
        var target = (to ?? "").Trim().ToLowerInvariant();
        switch (target)
        {
            case "" or "same" or "raw": return t;
            case "json": return ToJson(t, info).ToJsonString(Pretty);
            case "xml":
                if (info.Format == "xml") return t;
                return MessageXml.ToXml(ToJson(t, info).ToJsonString(), "json").ToString(SaveOptions.None);
            case "csv": return ToCsv(t, info);
            default: throw new ArgumentException($"Unknown output format '{to}'. Use json, xml, csv or same.");
        }
    }

    private static readonly JsonSerializerOptions Pretty = new() { WriteIndented = true };

    private static JsonObject Header(DocInfo i) => new()
    {
        ["format"] = i.Format, ["type"] = i.Type, ["name"] = i.Name, ["version"] = i.Version, ["sender"] = i.Sender, ["receiver"] = i.Receiver, ["control"] = i.Control
    };

    private static JsonNode ToJson(string t, DocInfo info)
    {
        switch (info.Format)
        {
            case "x12":
            {
                var o = Header(info);
                var docs = new JsonArray();
                foreach (var ic in X12Parser.Parse(t)) foreach (var d in X12Json.Documents(ic, X12Schemas.Default)) docs.Add(d);
                o["documents"] = docs;
                return o;
            }
            case "edifact":
            {
                var o = Header(info);
                var docs = new JsonArray();
                foreach (var ic in EdifactParser.Parse(t)) foreach (var d in EdifactParser.Documents(ic)) docs.Add(d);
                o["documents"] = docs;
                return o;
            }
            case "json": return JsonNode.Parse(t)!;
            case "hl7" or "xml" or "csv":
            {
                var o = Header(info);
                var type = info.Format == "csv" ? "delimited" : info.Format;
                o["content"] = JsonNode.Parse(MessageXml.FromXml(MessageXml.ToXml(t, type, info.Format == "csv" ? Delimiter(t).ToString() : ""), "json"));
                return o;
            }
            default:
            {
                var o = Header(info);
                o["content"] = t;
                return o;
            }
        }
    }

    private static char Delimiter(string t)
    {
        var first = t.Split('\n')[0];
        return new[] { ',', '\t', '|', ';' }.OrderByDescending(d => first.Count(c => c == d)).First();
    }

    private static string Csv(IEnumerable<string> cells) => string.Join(",", cells.Select(c => c.IndexOfAny([',', '"', '\r', '\n']) >= 0 ? "\"" + c.Replace("\"", "\"\"") + "\"" : c));

    /// <summary>One row per segment (EDI and HL7: segment id, then its elements), or path,value rows for XML and JSON.</summary>
    private static string ToCsv(string t, DocInfo info)
    {
        var sb = new StringBuilder();
        switch (info.Format)
        {
            case "x12":
                foreach (var ic in X12Parser.Parse(t))
                {
                    var d = ic.Delimiters;
                    var segs = new List<X12Segment> { ic.Isa };
                    foreach (var g in ic.Groups)
                    {
                        segs.Add(g.Gs);
                        foreach (var tx in g.Transactions) { segs.Add(tx.St); segs.AddRange(tx.Body); if (tx.Se is not null) segs.Add(tx.Se); }
                        if (g.Ge is not null) segs.Add(g.Ge);
                    }
                    if (ic.Iea is not null) segs.Add(ic.Iea);
                    foreach (var s in segs) sb.Append(Csv(new[] { s.Id }.Concat(s.Elements.Select(e => e.Trim())))).Append("\r\n");
                }
                return sb.ToString();
            case "edifact":
                foreach (var ic in EdifactParser.Parse(t))
                {
                    var rows = new List<EdifactSegment> { ic.Unb };
                    foreach (var m in ic.Messages) { rows.Add(m.Unh); rows.AddRange(m.Body); if (m.Unt is not null) rows.Add(m.Unt); }
                    if (ic.Unz is not null) rows.Add(ic.Unz);
                    foreach (var s in rows) sb.Append(Csv(new[] { s.Id }.Concat(s.Elements.Select(e => EdifactParser.Unescape(e, ic.Delimiters.Release))))).Append("\r\n");
                }
                return sb.ToString();
            case "hl7":
                foreach (var line in t.Split(['\r', '\n'], StringSplitOptions.RemoveEmptyEntries))
                {
                    var fs = line.StartsWith("MSH", StringComparison.Ordinal) && line.Length > 3 ? line[3] : '|';
                    sb.Append(Csv(line.Split(fs))).Append("\r\n");
                }
                return sb.ToString();
            case "csv": return t;
            case "xml" or "json":
                sb.Append("path,value\r\n");
                var node = info.Format == "json" ? JsonNode.Parse(t) : JsonNode.Parse(MessageXml.FromXml(MessageXml.ToXml(t, "xml"), "json"));
                Flatten(node, info.Format == "xml" ? XDocument.Parse(t).Root!.Name.LocalName : "", sb);
                return sb.ToString();
            default: return t;
        }
    }

    private static void Flatten(JsonNode? n, string path, StringBuilder sb)
    {
        switch (n)
        {
            case JsonObject o: foreach (var (k, v) in o) Flatten(v, path.Length == 0 ? k : path + "/" + k, sb); break;
            case JsonArray a: for (var i = 0; i < a.Count; i++) Flatten(a[i], $"{path}[{i}]", sb); break;
            case null: sb.Append(Csv([path, ""])).Append("\r\n"); break;
            default: sb.Append(Csv([path, n.ToString()])).Append("\r\n"); break;
        }
    }

    /// <summary>The usual file extension for content in this format.</summary>
    public static string Extension(string format) => format switch
    {
        "json" => "json", "xml" => "xml", "csv" => "csv", "x12" or "edifact" => "edi", "hl7" => "hl7", _ => "txt"
    };
}
