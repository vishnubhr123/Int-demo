using System.Text;
using System.Text.Json.Nodes;
namespace Engine.Mapping;

/// <summary>
/// NCPDP Telecommunication D.0 (pharmacy claims). A request starts with a 56-character header, a response with a
/// 31-character header; then segments separated by 0x1E, transactions by 0x1D, fields by 0x1C. Each field starts with its
/// two-character id; segment ids are in field AM. The tree is { header:{...}, transactions:[ { segments:[ { AM:"07", fields:{...} } ] } ] }.
/// </summary>
public static class Ncpdp
{
    public const char Segment = '\u001E', Group = '\u001D', Field = '\u001C';
    private static readonly (string Name, int Len)[] RequestHeader =
        [("binNumber", 6), ("version", 2), ("transactionCode", 2), ("processorControlNumber", 10), ("transactionCount", 1),
         ("serviceProviderIdQualifier", 2), ("serviceProviderId", 15), ("dateOfService", 8), ("softwareVendorCertificationId", 10)];
    private static readonly (string Name, int Len)[] ResponseHeader =
        [("version", 2), ("transactionCode", 2), ("transactionCount", 1), ("headerResponseStatus", 1),
         ("serviceProviderIdQualifier", 2), ("serviceProviderId", 15), ("dateOfService", 8)];
    public static readonly Dictionary<string, string> SegmentNames = new()
    {
        ["01"] = "patient", ["02"] = "pharmacyProvider", ["03"] = "prescriber", ["04"] = "insurance", ["05"] = "coordinationOfBenefits",
        ["06"] = "workersComp", ["07"] = "claim", ["08"] = "drugUtilizationReview", ["09"] = "coupon", ["10"] = "compound", ["11"] = "pricing",
        ["12"] = "priorAuthorization", ["13"] = "clinical", ["14"] = "additionalDocumentation", ["15"] = "facility", ["16"] = "narrative",
        ["20"] = "responseMessage", ["21"] = "responseStatus", ["22"] = "responseClaim", ["23"] = "responsePricing", ["24"] = "responseDur",
        ["25"] = "responseInsurance", ["26"] = "responsePriorAuth", ["28"] = "responseCob", ["29"] = "responsePatient"
    };

    public static JsonObject Parse(string text)
    {
        text = text.TrimEnd('\r', '\n');
        var first = text.IndexOfAny([Segment, Group]);
        var head = first < 0 ? text : text[..first];
        // a request starts with the 6-digit BIN, a response with the version "D0"
        var isResponse = head.StartsWith("D0", StringComparison.Ordinal);
        var layout = isResponse ? ResponseHeader : RequestHeader;
        if (head.Length < layout.Sum(x => x.Len)) throw new FormatException2($"This is not an NCPDP D.0 message: the header is {head.Length} characters, expected {layout.Sum(x => x.Len)}.");
        var header = new JsonObject { ["kind"] = isResponse ? "response" : "request" };
        var pos = 0;
        foreach (var (name, len) in layout) { header[name] = head.Substring(pos, len).Trim(); pos += len; }
        var rest = first < 0 ? "" : text[first..];
        var txs = new JsonArray();
        var headerSegments = new JsonArray();
        var groups = rest.Split(Group);
        for (var g = 0; g < groups.Length; g++)
        {
            var segs = new JsonArray();
            foreach (var seg in groups[g].Split(Segment, StringSplitOptions.RemoveEmptyEntries))
            {
                var fields = new JsonObject();
                string id = "";
                foreach (var f in seg.Split(Field, StringSplitOptions.RemoveEmptyEntries))
                {
                    if (f.Length < 2) continue;
                    var fid = f[..2]; var val = f[2..];
                    if (fid == "AM") { id = val; continue; }
                    // repeating fields become arrays
                    if (fields[fid] is JsonArray arr) arr.Add(val);
                    else if (fields[fid] is JsonNode existing) fields[fid] = new JsonArray(existing.DeepClone(), val);
                    else fields[fid] = val;
                }
                if (id.Length == 0 && fields.Count == 0) continue;
                segs.Add(new JsonObject { ["AM"] = id, ["name"] = SegmentNames.GetValueOrDefault(id, "segment" + id), ["fields"] = fields });
            }
            // segments before the first group separator (patient, insurance) apply to the whole message
            if (g == 0 && groups.Length > 1) foreach (var s in segs) headerSegments.Add(s!.DeepClone());
            else if (segs.Count > 0) txs.Add(new JsonObject { ["segments"] = segs });
        }
        return new JsonObject { ["header"] = header, ["segments"] = headerSegments, ["transactions"] = txs };
    }

    public static string Write(JsonObject doc)
    {
        var header = doc["header"] as JsonObject ?? new JsonObject();
        var isResponse = header["kind"]?.ToString() == "response";
        var sb = new StringBuilder();
        foreach (var (name, len) in isResponse ? ResponseHeader : RequestHeader)
        {
            var v = header[name]?.ToString() ?? "";
            sb.Append(v.Length > len ? v[..len] : v.PadRight(len));
        }
        void Seg(JsonObject s)
        {
            sb.Append(Segment).Append(Field).Append("AM").Append(s["AM"]?.ToString() ?? "");
            if (s["fields"] is JsonObject fs)
                foreach (var (k, v) in fs)
                {
                    if (v is JsonArray a) foreach (var x in a) sb.Append(Field).Append(k).Append(x?.ToString());
                    else sb.Append(Field).Append(k).Append(v?.ToString());
                }
        }
        if (doc["segments"] is JsonArray hs) foreach (var s in hs.OfType<JsonObject>()) Seg(s);
        if (doc["transactions"] is JsonArray txs)
            foreach (var t in txs.OfType<JsonObject>())
            {
                sb.Append(Group);
                if (t["segments"] is JsonArray ss) foreach (var s in ss.OfType<JsonObject>()) Seg(s);
            }
        return sb.ToString();
    }
}

/// <summary>Fixed-width text: each line is one record; the layout gives each field's name and width.</summary>
public static class FixedWidth
{
    public static List<(string Name, int Len)> Layout(string spec)
    {
        var list = new List<(string, int)>();
        foreach (var part in spec.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
        {
            var i = part.LastIndexOf(':');
            if (i <= 0 || !int.TryParse(part[(i + 1)..], out var n) || n <= 0) throw new FormatException2($"'{part}' in the fixed-width layout must look like name:length.");
            list.Add((part[..i].Trim(), n));
        }
        if (list.Count == 0) throw new FormatException2("The fixed-width layout is empty. Enter fields such as sku:10,qty:5.");
        return list;
    }

    public static List<JsonObject> Parse(string text, string spec)
    {
        var layout = Layout(spec);
        var rows = new List<JsonObject>();
        foreach (var line in text.Replace("\r\n", "\n").Split('\n'))
        {
            if (line.Trim().Length == 0) continue;
            var o = new JsonObject(); var pos = 0;
            foreach (var (name, len) in layout)
            {
                o[name] = pos >= line.Length ? "" : line.Substring(pos, Math.Min(len, line.Length - pos)).Trim();
                pos += len;
            }
            rows.Add(o);
        }
        return rows;
    }

    public static string Write(IReadOnlyList<JsonNode> docs, string spec, string rowsPath)
    {
        var layout = Layout(spec);
        var sb = new StringBuilder();
        IEnumerable<JsonObject> Rows(JsonNode d)
        {
            var path = string.IsNullOrWhiteSpace(rowsPath) ? "rows" : rowsPath.Trim().TrimEnd('[', ']');
            if (d is JsonObject o && o[path] is JsonArray a) return a.OfType<JsonObject>();
            return d is JsonObject one ? [one] : [];
        }
        foreach (var r in docs.SelectMany(Rows))
        {
            foreach (var (name, len) in layout)
            {
                var v = PathEval.Scalar(r[name]) ?? "";
                // numbers are right-aligned, everything else left-aligned
                var isNum = decimal.TryParse(v, System.Globalization.NumberStyles.Number, System.Globalization.CultureInfo.InvariantCulture, out _);
                v = v.Length > len ? v[..len] : isNum ? v.PadLeft(len) : v.PadRight(len);
                sb.Append(v);
            }
            sb.Append("\r\n");
        }
        return sb.ToString();
    }
}