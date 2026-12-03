using System.Text.RegularExpressions;
using System.Xml.Linq;
using Engine.Runtime.Scripting;

namespace Engine.Runtime.Migration;

public sealed class ImportedTemplate
{
    public string Name { get; set; } = "";
    public string Description { get; set; } = "";
    public string Code { get; set; } = "";
    public bool Enabled { get; set; } = true;
    public List<string> Warnings { get; set; } = new();
}

/// <summary>Reads Mirth code template libraries (Settings > Code Templates > Export) into the NexBridge code library.</summary>
public static class MirthCodeTemplates
{
    private static readonly Regex Java = new(@"\bPackages\.|\bjava\.|\bjavax\.|\bnew\s+Packages|\bImportPackage|\bSerializerFactory|\bDatabaseConnectionFactory|\bFileUtil\b|\bHTTPUtil\b|\bSMTPConnectionFactory\b|\bAttachmentUtil\b|\bDICOMUtil\b|\bgetArrayOrXmlLength\b|\bcreateSegment\b|\bXML\s*\(", RegexOptions.Compiled);

    public static List<ImportedTemplate> Import(string xml, ScriptRunner runner)
    {
        XDocument doc;
        try { doc = XDocument.Parse(xml); }
        catch (System.Xml.XmlException ex) { throw new FormatException("The file is not valid XML: " + ex.Message); }
        var items = doc.Descendants("codeTemplate").ToList();
        if (items.Count == 0) throw new FormatException("No code templates were found. In Mirth use Settings > Code Templates > Export Library, then upload that file.");
        var list = new List<ImportedTemplate>();
        var names = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var e in items)
        {
            var props = e.Element("properties");
            var code = props?.Element("code")?.Value ?? "";
            if (string.IsNullOrWhiteSpace(code)) continue;
            var t = new ImportedTemplate { Name = e.Element("name")?.Value ?? "Imported", Description = e.Element("description")?.Value ?? props?.Element("type")?.Value ?? "", Code = code };
            var n = t.Name; var i = 2;
            while (!names.Add(n)) n = $"{t.Name} {i++}";
            t.Name = n;
            // Mirth syntax (for each, XML literals, .@attr) is rewritten; Mirth helpers such as DatabaseConnectionFactory and HttpClient are provided
            var blockers = MirthPrelude.Blockers(code);
            if (blockers.Count > 0)
            {
                t.Enabled = false;
                t.Warnings.Add("Uses " + string.Join(", ", blockers) + ". Imported switched off. Port it, then switch it on.");
            }
            else if (Java.IsMatch(code)) t.Warnings.Add("Uses Mirth objects; NexBridge provides Mirth-compatible versions. Test it with a real message.");
            t.Code = blockers.Count > 0 ? code : MirthPrelude.Rewrite(code);
            if (t.Enabled && runner.CheckLibrary(t.Code) is { } problem) { t.Enabled = false; t.Warnings.Add("The code does not load here: " + problem); }
            list.Add(t);
        }
        return list;
    }
}