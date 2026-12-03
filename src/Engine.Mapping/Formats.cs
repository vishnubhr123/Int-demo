using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Xml.Linq;
using Engine.Formats.X12;

namespace Engine.Mapping;

public sealed class FormatException2(string message) : Exception(message);

public static class FormatIO
{
    public static readonly string[] Supported = ["x12", "edifact", "hl7", "cda", "ncpdp", "json", "xml", "csv", "fixed", "xlsx"];

    // ================= parse: text -> documents =================

    public static List<JsonNode> Parse(string format, string text, FormatOptions o, X12Schemas? schemas = null)
    {
        schemas ??= X12Schemas.Default;
        try
        {
            switch (format.ToLowerInvariant())
            {
                case "x12":
                    return X12Parser.Parse(text).SelectMany(ic => X12Json.Documents(ic, schemas)).Cast<JsonNode>().ToList();
                case "json":
                    {
                        var n = JsonNode.Parse(text, null, new JsonDocumentOptions { AllowTrailingCommas = true, CommentHandling = JsonCommentHandling.Skip })
                                ?? throw new FormatException2("The JSON is empty.");
                        if (n is JsonArray a)
                            return o.EachRowIsDocument ? a.Select(x => x ?? new JsonObject()).ToList() : [new JsonObject { ["items"] = a.DeepClone() }];
                        return [n];
                    }
                case "csv":
                    {
                        var rows = ParseCsv(text, o.Delimiter.Length > 0 ? o.Delimiter[0] : ',', o.HasHeader);
                        return o.EachRowIsDocument ? rows.Cast<JsonNode>().ToList() : [new JsonObject { ["rows"] = new JsonArray(rows.Select(r => (JsonNode?)r).ToArray()) }];
                    }
                case "xml":
                    {
                        var doc = XDocument.Parse(text);
                        return [new JsonObject { [doc.Root!.Name.LocalName] = XmlToJson(doc.Root) }];
                    }
                case "hl7":
                    return ParseHl7(text);
                case "cda":
                    {
                        // HL7 v3 / CDA: XML in the urn:hl7-org:v3 namespace; the tree uses local names
                        var doc = XDocument.Parse(text);
                        return [new JsonObject { [doc.Root!.Name.LocalName] = XmlToJson(doc.Root) }];
                    }
                case "ncpdp":
                    return [Ncpdp.Parse(text)];
                case "fixed":
                    {
                        var rows = FixedWidth.Parse(text, o.FixedLayout);
                        return o.EachRowIsDocument ? rows.Cast<JsonNode>().ToList() : [new JsonObject { ["rows"] = new JsonArray(rows.Select(r => (JsonNode?)r).ToArray()) }];
                    }
                case "edifact":
                    return Engine.Formats.Edifact.EdifactParser.Parse(text).SelectMany(ic => Engine.Formats.Edifact.EdifactParser.Documents(ic)).Cast<JsonNode>().ToList();
                case "xlsx":
                    {
                        var rows = ParseXlsx(text, o);
                        return o.EachRowIsDocument ? rows.Cast<JsonNode>().ToList() : [new JsonObject { ["rows"] = new JsonArray(rows.Select(r => (JsonNode?)r).ToArray()) }];
                    }
                default:
                    throw new FormatException2($"Unknown format '{format}'.");
            }
        }
        catch (JsonException ex) { throw new FormatException2("The JSON could not be read: " + ex.Message); }
        catch (System.Xml.XmlException ex) { throw new FormatException2("The XML could not be read: " + ex.Message); }
        catch (X12ParseException ex) { throw new FormatException2(ex.Message); }
        catch (Engine.Formats.Edifact.EdifactException ex) { throw new FormatException2(ex.Message); }
    }

    // ================= write: documents -> text =================

    public static string Write(string format, IReadOnlyList<JsonNode> docs, FormatOptions o, Func<int>? nextControl = null, X12Schemas? schemas = null)
    {
        schemas ??= X12Schemas.Default;
        switch (format.ToLowerInvariant())
        {
            case "json":
                {
                    JsonNode node = docs.Count == 1 ? docs[0] : new JsonArray(docs.Select(d => (JsonNode?)d.DeepClone()).ToArray());
                    return node.ToJsonString(new JsonSerializerOptions { WriteIndented = o.Pretty, Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping });
                }
            case "csv": return WriteCsv(docs, o);
            case "xml":
                {
                    var root = new XElement(XmlName(o.RootName));
                    if (docs.Count == 1) AddXml(root, docs[0]);
                    else foreach (var d in docs) { var e = new XElement("document"); AddXml(e, d); root.Add(e); }
                    return new XDocument(new XDeclaration("1.0", "utf-8", null), root).ToString();
                }
            case "x12":
                {
                    if (nextControl is null) { var c = (int)(DateTime.UtcNow.Ticks % 900_000_000) + 1; nextControl = () => c++; }
                    var tx = docs.Select(d => (SetId: d["setId"]?.ToString() is { Length: > 0 } s ? s : o.SetId, Body: (d["body"] as JsonObject) ?? (JsonObject)d)).ToList();
                    foreach (var t in tx) if (t.SetId.Length == 0) throw new FormatException2("The X12 target needs a transaction set id.");
                    return X12Json.BuildInterchange(tx, new X12EnvelopeOptions
                    {
                        SenderQualifier = o.SenderQualifier, SenderId = o.SenderId, ReceiverQualifier = o.ReceiverQualifier, ReceiverId = o.ReceiverId,
                        Usage = o.Usage, Version = o.Version, GroupVersion = o.GroupVersion, NewLineAfterSegment = o.NewLines
                    }, schemas, nextControl);
                }
            case "hl7": return string.Join("\r", docs.Select(WriteHl7));
            case "cda":
                {
                    XNamespace v3 = "urn:hl7-org:v3";
                    var src = docs[0] is JsonObject jo && jo.Count == 1 && jo.First().Value is JsonObject inner && jo.First().Key == "ClinicalDocument" ? inner : docs[0];
                    var root = new XElement("ClinicalDocument");
                    AddXml(root, src);
                    // put every element in the HL7 v3 namespace, as CDA requires
                    XNamespace xsi = "http://www.w3.org/2001/XMLSchema-instance";
                    foreach (var e in root.DescendantsAndSelf())
                    {
                        e.Name = v3 + e.Name.LocalName;
                        // CDA only uses "type" as xsi:type (for example <value xsi:type="PQ"/>); reading drops the prefix, writing restores it
                        if (e.Attribute("type") is { } ta) { ta.Remove(); e.SetAttributeValue(xsi + "type", ta.Value); }
                    }
                    root.SetAttributeValue(XNamespace.Xmlns + "xsi", xsi.NamespaceName);
                    return new XDocument(new XDeclaration("1.0", "utf-8", null), root).ToString();
                }
            case "ncpdp": return string.Concat(docs.OfType<JsonObject>().Select(Ncpdp.Write));
            case "fixed": return FixedWidth.Write(docs, o.FixedLayout, o.RowsPath);
            case "edifact":
                {
                    var n = (int)(DateTime.UtcNow.Ticks % 99_999_999) + 1;
                    return Engine.Formats.Edifact.EdifactParser.Write(docs.OfType<JsonObject>(), o.SenderId, o.ReceiverId, nextControl is null ? n.ToString() : nextControl().ToString(), null, o.NewLines);
                }
            case "xlsx": throw new FormatException2("Excel files can be read but not written. Choose CSV as the output; it opens in Excel.");
            default: throw new FormatException2($"Unknown format '{format}'.");
        }
    }

    // ================= Excel =================

    /// <summary>Reads the first (or named) worksheet of an .xlsx file given as base64 text. The first row holds the column names unless HasHeader is off.</summary>
    public static List<JsonObject> ParseXlsx(string base64, FormatOptions o)
    {
        byte[] bytes;
        try { bytes = Convert.FromBase64String(base64.Trim()); }
        catch (System.FormatException) { throw new FormatException2("The Excel file must be supplied as base64 text. Upload the file in the sample box, or set the file source to base64 content."); }
        try
        {
            using var ms = new MemoryStream(bytes);
            using var wb = new ClosedXML.Excel.XLWorkbook(ms);
            var ws = string.IsNullOrWhiteSpace(o.Sheet) ? wb.Worksheets.First() : wb.Worksheets.TryGetWorksheet(o.Sheet, out var named) ? named : throw new FormatException2($"There is no sheet called \"{o.Sheet}\" in the workbook.");
            var used = ws.RangeUsed();
            if (used is null) return [];
            var firstRow = used.FirstRow().RowNumber();
            var cols = used.ColumnCount();
            var firstCol = used.FirstColumn().ColumnNumber();
            string Cell(int r, int c)
            {
                var cell = ws.Cell(r, c);
                if (cell.IsEmpty()) return "";
                return cell.DataType == ClosedXML.Excel.XLDataType.DateTime ? cell.GetDateTime().ToString("yyyy-MM-dd") : cell.GetFormattedString();
            }
            var names = Enumerable.Range(0, cols).Select(i => o.HasHeader && Cell(firstRow, firstCol + i) is { Length: > 0 } h ? h.Trim() : $"column{i + 1}").ToList();
            var result = new List<JsonObject>();
            for (var r = firstRow + (o.HasHeader ? 1 : 0); r <= used.LastRow().RowNumber(); r++)
            {
                var row = new JsonObject();
                var any = false;
                for (var i = 0; i < cols; i++) { var v = Cell(r, firstCol + i); if (v.Length > 0) any = true; row[names[i]] = v; }
                if (any) result.Add(row);
            }
            return result;
        }
        catch (FormatException2) { throw; }
        catch (Exception ex) when (ex is not OutOfMemoryException) { throw new FormatException2("The Excel file could not be read: " + ex.Message); }
    }

    // ================= CSV =================

    public static List<JsonObject> ParseCsv(string text, char delim, bool header)
    {
        var records = new List<List<string>>();
        var row = new List<string>();
        var sb = new StringBuilder();
        var inQ = false;
        var any = false;
        for (var i = 0; i < text.Length; i++)
        {
            var c = text[i];
            if (inQ)
            {
                if (c == '"') { if (i + 1 < text.Length && text[i + 1] == '"') { sb.Append('"'); i++; } else inQ = false; }
                else sb.Append(c);
            }
            else if (c == '"') { inQ = true; any = true; }
            else if (c == delim) { row.Add(sb.ToString()); sb.Clear(); any = true; }
            else if (c == '\r' || c == '\n')
            {
                if (c == '\r' && i + 1 < text.Length && text[i + 1] == '\n') i++;
                if (any || sb.Length > 0 || row.Count > 0) { row.Add(sb.ToString()); records.Add(row); }
                row = new(); sb.Clear(); any = false;
            }
            else { sb.Append(c); any = true; }
        }
        if (any || sb.Length > 0 || row.Count > 0) { row.Add(sb.ToString()); records.Add(row); }
        if (inQ) throw new FormatException2("The CSV has a quote that is never closed.");
        if (records.Count == 0) return [];
        var names = header
            ? records[0].Select((h, i) => string.IsNullOrWhiteSpace(h) ? $"column{i + 1}" : h.Trim().TrimStart('\uFEFF')).ToList()
            : Enumerable.Range(1, records.Max(r => r.Count)).Select(i => $"column{i}").ToList();
        var result = new List<JsonObject>();
        foreach (var r in records.Skip(header ? 1 : 0))
        {
            var o = new JsonObject();
            for (var i = 0; i < names.Count; i++) o[names[i]] = i < r.Count ? r[i] : "";
            result.Add(o);
        }
        return result;
    }

    private static string WriteCsv(IReadOnlyList<JsonNode> docs, FormatOptions o)
    {
        var rows = new List<Dictionary<string, string>>();
        foreach (var d in docs)
        {
            if (d is not JsonObject obj) continue;
            var path = o.RowsPath?.Trim() ?? "";
            JsonArray? arr = path.Length > 0 ? PathEval.Select(Ctx.ForRoot(obj), path).FirstOrDefault() as JsonArray ?? new JsonArray(PathEval.Select(Ctx.ForRoot(obj), path).Select(x => x?.DeepClone()).ToArray())
                : obj["rows"] as JsonArray;
            if (arr is null || arr.Count == 0)
            {
                if (path.Length > 0 || obj["rows"] is not null) continue;
                rows.Add(Flat(obj));
                continue;
            }
            var parentFlat = Flat(obj, skipKey: path.Split('.')[0]);
            foreach (var item in arr)
            {
                var r = new Dictionary<string, string>(parentFlat);
                foreach (var kv in Flat(item as JsonObject ?? new JsonObject { ["value"] = item?.DeepClone() })) r[kv.Key] = kv.Value;
                rows.Add(r);
            }
        }
        var cols = new List<string>();
        foreach (var r in rows) foreach (var k in r.Keys) if (!cols.Contains(k)) cols.Add(k);
        var d2 = o.Delimiter.Length > 0 ? o.Delimiter[0] : ',';
        var sb = new StringBuilder();
        string Q(string s) => s.IndexOfAny([d2, '"', '\r', '\n']) >= 0 || s.StartsWith(' ') || s.EndsWith(' ') ? "\"" + s.Replace("\"", "\"\"") + "\"" : s;
        if (o.HasHeader) sb.Append(string.Join(d2, cols.Select(Q))).Append("\r\n");
        foreach (var r in rows) sb.Append(string.Join(d2, cols.Select(c => Q(r.GetValueOrDefault(c, ""))))).Append("\r\n");
        return sb.ToString();
    }

    private static Dictionary<string, string> Flat(JsonObject obj, string? skipKey = null)
    {
        var r = new Dictionary<string, string>();
        void Walk(JsonNode? n, string prefix)
        {
            switch (n)
            {
                case JsonObject o:
                    foreach (var kv in o) if (prefix.Length > 0 || kv.Key != skipKey) Walk(kv.Value, prefix.Length == 0 ? kv.Key : prefix + "." + kv.Key);
                    break;
                case JsonArray a:
                    if (a.Count > 0 && a.All(x => x is JsonValue)) r[prefix] = string.Join(";", a.Select(x => PathEval.Scalar(x)));
                    break; // nested arrays are not flattened into a row
                case JsonValue v:
                    r[prefix] = PathEval.Scalar(v) ?? "";
                    break;
            }
        }
        Walk(obj, "");
        return r;
    }

    // ================= XML =================

    public static JsonNode XmlToJson(XElement e)
    {
        var o = new JsonObject();
        foreach (var a in e.Attributes().Where(a => !a.IsNamespaceDeclaration)) o["@" + a.Name.LocalName] = a.Value;
        var kids = e.Elements().ToList();
        if (kids.Count == 0)
        {
            if (o.Count == 0) return JsonValue.Create(e.Value)!;
            if (e.Value.Length > 0) o["#text"] = e.Value;
            return o;
        }
        foreach (var g in kids.GroupBy(k => k.Name.LocalName))
        {
            var list = g.ToList();
            o[g.Key] = list.Count == 1 ? XmlToJson(list[0]) : new JsonArray(list.Select(x => (JsonNode?)XmlToJson(x)).ToArray());
        }
        return o;
    }

    private static string XmlName(string n)
    {
        var s = new string((n ?? "item").Select(c => char.IsLetterOrDigit(c) || c is '_' or '-' or '.' ? c : '_').ToArray());
        return s.Length == 0 || char.IsDigit(s[0]) || s[0] == '-' ? "_" + s : s;
    }

    private static void AddXml(XElement parent, JsonNode? n)
    {
        switch (n)
        {
            case JsonObject o:
                foreach (var kv in o)
                {
                    if (kv.Key.StartsWith('@')) parent.SetAttributeValue(XmlName(kv.Key[1..]), PathEval.Scalar(kv.Value));
                    else if (kv.Key == "#text") parent.Add(new XText(PathEval.Scalar(kv.Value) ?? ""));
                    else if (kv.Value is JsonArray arr) foreach (var item in arr) { var c = new XElement(XmlName(kv.Key)); AddXml(c, item); parent.Add(c); }
                    else { var c = new XElement(XmlName(kv.Key)); AddXml(c, kv.Value); parent.Add(c); }
                }
                break;
            case JsonArray a:
                foreach (var item in a) { var c = new XElement("item"); AddXml(c, item); parent.Add(c); }
                break;
            case JsonValue v:
                parent.Add(new XText(PathEval.Scalar(v) ?? ""));
                break;
        }
    }

    // ================= HL7 v2 =================
    // Document shape: { "MSH": [ { "1": "|", "2": "^~\\&", "3": "APP" ... } ], "PID": [ { "3": {"1": "123"}, "5": {"1":"Smith","2":"John"} } ] }
    // Field value: string, or object of components {"1":..,"2":..}, or array when the field repeats (~).

    public static List<JsonNode> ParseHl7(string text)
    {
        var lines = text.Replace("\r\n", "\r").Replace('\n', '\r').Split('\r', StringSplitOptions.RemoveEmptyEntries);
        var docs = new List<JsonNode>();
        JsonObject? cur = null;
        var fieldSep = '|'; var compSep = '^'; var repSep = '~'; var subSep = '&';
        foreach (var line in lines)
        {
            if (line.StartsWith("MSH"))
            {
                if (line.Length < 8) throw new FormatException2("The MSH segment is too short.");
                fieldSep = line[3]; compSep = line[4]; repSep = line[5]; subSep = line[7];
                cur = new JsonObject();
                docs.Add(cur);
            }
            else if (cur is null) { if (line.StartsWith("FHS") || line.StartsWith("BHS") || line.StartsWith("BTS") || line.StartsWith("FTS")) continue; throw new FormatException2("HL7 message must start with MSH."); }
            var parts = line.Split(fieldSep);
            var id = parts[0];
            var seg = new JsonObject();
            var start = 1;
            if (id == "MSH") { seg["1"] = fieldSep.ToString(); if (parts.Length > 1) seg["2"] = parts[1]; start = 2; }
            for (var i = start; i < parts.Length; i++)
            {
                if (parts[i].Length == 0) continue;
                var fieldNo = id == "MSH" ? i + 1 : i;
                seg[fieldNo.ToString()] = id == "MSH" && fieldNo == 2 ? parts[i] : ParseHl7Field(parts[i], compSep, repSep, subSep);
            }
            (cur![id] as JsonArray ?? (JsonArray)(cur[id] = new JsonArray())!).Add(seg);
        }
        if (docs.Count == 0) throw new FormatException2("No HL7 message found.");
        return docs;
    }

    private static JsonNode ParseHl7Field(string f, char comp, char rep, char sub)
    {
        JsonNode One(string s)
        {
            if (!s.Contains(comp) && !s.Contains(sub)) return Unescape(s);
            var o = new JsonObject();
            var cs = s.Split(comp);
            for (var i = 0; i < cs.Length; i++) if (cs[i].Length > 0) o[(i + 1).ToString()] = Unescape(cs[i]);
            return o;
        }
        if (!f.Contains(rep)) return One(f);
        return new JsonArray(f.Split(rep).Select(x => (JsonNode?)One(x)).ToArray());
    }

    private static string Unescape(string s) => s.Contains('\\')
        ? s.Replace("\\F\\", "|").Replace("\\S\\", "^").Replace("\\T\\", "&").Replace("\\R\\", "~").Replace("\\E\\", "\\")
        : s;

    private static string Escape(string s) => s.Replace("\\", "\\E\\").Replace("|", "\\F\\").Replace("^", "\\S\\").Replace("&", "\\T\\").Replace("~", "\\R\\");

    public static string WriteHl7(JsonNode doc)
    {
        if (doc is not JsonObject root) throw new FormatException2("HL7 output must be an object of segments.");
        var sb = new StringBuilder();
        IEnumerable<KeyValuePair<string, JsonNode?>> ordered = root.Where(k => k.Key == "MSH").Concat(root.Where(k => k.Key != "MSH"));
        foreach (var kv in ordered)
        {
            var segs = kv.Value is JsonArray a ? a.Select(x => x as JsonObject) : [kv.Value as JsonObject];
            foreach (var seg in segs)
            {
                if (seg is null) continue;
                var max = seg.Select(f => int.TryParse(f.Key, out var n) ? n : 0).DefaultIfEmpty(0).Max();
                var fields = new string[max + 1];
                foreach (var f in seg) if (int.TryParse(f.Key, out var n) && n >= 1) fields[n] = HlField(f.Value);
                sb.Append(kv.Key);
                if (kv.Key == "MSH")
                {
                    sb.Append('|').Append(string.IsNullOrEmpty(fields.ElementAtOrDefault(2)) ? "^~\\&" : seg["2"]!.ToString());
                    for (var i = 3; i <= max; i++) sb.Append('|').Append(fields[i]);
                }
                else for (var i = 1; i <= max; i++) sb.Append('|').Append(fields[i]);
                sb.Append('\r');
            }
        }
        return sb.ToString().TrimEnd('\r');
    }

    private static string HlField(JsonNode? n)
    {
        switch (n)
        {
            case null: return "";
            case JsonArray a: return string.Join("~", a.Select(HlField));
            case JsonObject o:
                {
                    var max = o.Select(f => int.TryParse(f.Key, out var k) ? k : 0).DefaultIfEmpty(0).Max();
                    var comps = new string[max];
                    foreach (var f in o) if (int.TryParse(f.Key, out var k) && k >= 1) comps[k - 1] = Escape(PathEval.Scalar(f.Value) ?? "");
                    return string.Join("^", comps.Select(c => c ?? ""));
                }
            default: return Escape(PathEval.Scalar(n) ?? "");
        }
    }
}
