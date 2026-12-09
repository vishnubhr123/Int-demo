using System.Text;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Engine.Core;

/// <summary>
/// Masks protected health information in healthcare messages, keeping their structure: X12 health transactions
/// (837, 835, 270/271, 276/277, 278, 834, 820, 275), HL7 v2, FHIR JSON and CDA. Values become empty, separators stay
/// (NM1*IL*1*DOE*JOHN****MI*123 becomes NM1*IL*1*****MI*), so a reader still sees which segment and field is where.
/// </summary>
public static class PhiMasker
{
    private static readonly Regex X12Health = new(@"(?:^|[~\r\n])\s*ST\W(837|835|270|271|276|277|278|834|820|275)\W", RegexOptions.Compiled);
    private static readonly HashSet<string> X12Envelope = ["ISA", "GS", "ST", "SE", "GE", "IEA", "TA1", "BHT", "HL", "LX", "SBR", "PAT", "AK1", "AK2", "IK3", "IK4", "AK9", "IK5", "AK5"];
    private static readonly Regex Qualifier = new("^[A-Z0-9]{1,2}$", RegexOptions.Compiled);
    private static readonly HashSet<string> Hl7Phi = ["PID", "PD1", "NK1", "IN1", "IN2", "IN3", "GT1", "PV1", "PV2", "MRG", "ACC", "DG1", "AL1", "OBX", "NTE", "PR1", "ROL"];
    private static readonly HashSet<string> FhirKeep = ["resourceType", "id", "system", "code", "use", "status", "url", "type", "fullUrl", "method", "profile", "versionId", "lastUpdated", "gender", "intent", "category"];

    public static bool IsHealthcare(string? content)
    {
        if (string.IsNullOrWhiteSpace(content)) return false;
        var s = content.TrimStart();
        if (s.StartsWith("MSH", StringComparison.Ordinal) && s.Length > 3 && !char.IsLetterOrDigit(s[3])) return true;
        if (s.StartsWith("ISA", StringComparison.Ordinal)) return X12Health.IsMatch(s.Length > 4000 ? s[..4000] : s);
        if (s.StartsWith('{') && s.Contains("\"resourceType\"", StringComparison.Ordinal)) return true;
        if (s.StartsWith('<') && s.Contains("ClinicalDocument", StringComparison.Ordinal)) return true;
        return false;
    }

    /// <summary>The content with PHI masked when it is a healthcare message; anything else is returned unchanged.</summary>
    public static string Mask(string? content)
    {
        if (!IsHealthcare(content)) return content ?? "";
        var s = content!.TrimStart();
        try
        {
            if (s.StartsWith("ISA", StringComparison.Ordinal)) return MaskX12(content!);
            if (s.StartsWith("MSH", StringComparison.Ordinal)) return MaskHl7(content!);
            if (s.StartsWith('{')) return MaskFhir(content!);
            return MaskXml(content!);
        }
        catch (Exception ex) when (ex is FormatException or System.Text.Json.JsonException or IndexOutOfRangeException)
        {
            return "(healthcare content hidden: you do not have the View PHI permission)";
        }
    }

    private static string MaskX12(string text)
    {
        var start = text.IndexOf("ISA", StringComparison.Ordinal);
        if (text.Length < start + 106) throw new FormatException();
        var el = text[start + 3];
        var comp = text[start + 104];
        var seg = text[start + 105];
        var sb = new StringBuilder(text.Length);
        foreach (var raw in text.Split(seg))
        {
            if (sb.Length > 0) sb.Append(seg);
            var lead = raw.Length - raw.TrimStart().Length;
            var s = raw.TrimStart();
            var parts = s.Split(el);
            if (parts.Length < 2 || X12Envelope.Contains(parts[0])) { sb.Append(raw); continue; }
            sb.Append(raw[..lead]).Append(parts[0]);
            for (var i = 1; i < parts.Length; i++)
            {
                sb.Append(el);
                // the first element is usually a qualifier; other short codes (IL, 1, MI) stay, values go
                sb.Append(string.Join(comp, parts[i].Split(comp).Select(v => i == 1 && v.Length <= 3 || Qualifier.IsMatch(v) ? v : "")));
            }
        }
        return sb.ToString();
    }

    private static string MaskHl7(string text)
    {
        var fs = text.TrimStart()[3];
        var lines = Regex.Split(text, "(\r\n|\r|\n)");
        for (var i = 0; i < lines.Length; i++)
        {
            var parts = lines[i].Split(fs);
            if (parts.Length < 2 || !Hl7Phi.Contains(parts[0])) continue;
            for (var f = 2; f < parts.Length; f++)
            {
                if (parts[0] == "OBX" && f != 5) continue;   // only the result value of an observation
                parts[f] = Regex.Replace(parts[f], @"[^\^~&\\]", "");
            }
            lines[i] = string.Join(fs, parts);
        }
        return string.Concat(lines);
    }

    private static string MaskFhir(string text)
    {
        var node = JsonNode.Parse(text);
        void Walk(JsonNode? n, string? key)
        {
            switch (n)
            {
                case JsonObject o: foreach (var (k, v) in o.ToList()) { if (v is JsonValue jv && jv.TryGetValue<string>(out _) && !FhirKeep.Contains(k)) o[k] = ""; else Walk(v, k); } break;
                case JsonArray a: for (var i = 0; i < a.Count; i++) { if (a[i] is JsonValue jv && jv.TryGetValue<string>(out _) && !FhirKeep.Contains(key ?? "")) a[i] = ""; else Walk(a[i], key); } break;
            }
        }
        Walk(node, null);
        return node?.ToJsonString(new System.Text.Json.JsonSerializerOptions { WriteIndented = text.Contains('\n') }) ?? "";
    }

    private static string MaskXml(string text)
    {
        var s = Regex.Replace(text, @">([^<]+)<", m => string.IsNullOrWhiteSpace(m.Groups[1].Value) ? m.Value : "><");
        return Regex.Replace(s, @"\b(extension|value|displayName)=""[^""]*""", m => m.Groups[1].Value + "=\"\"");
    }

    /// <summary>Source and channel map values of a healthcare message, masked except a few technical keys.</summary>
    public static string MaskMapJson(string? json)
    {
        if (string.IsNullOrWhiteSpace(json)) return json ?? "";
        try
        {
            if (JsonNode.Parse(json) is not JsonObject o) return json;
            foreach (var (k, v) in o.ToList())
                if (k is not ("source" or "contentType" or "channel" or "callingAE" or "calledAE" or "sopClassUid") && v is JsonValue) o[k] = "";
            return o.ToJsonString();
        }
        catch (System.Text.Json.JsonException) { return json; }
    }
}
