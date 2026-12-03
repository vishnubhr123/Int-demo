using System.Text;
using System.Text.Json.Nodes;
using Engine.Mapping;
using Engine.Runtime.Connectors;
using FellowOakDicom;
namespace Engine.Tests;

/// <summary>NCPDP, fixed-width and CDA formats, the added mapping steps, the PDF/RTF writer and the DICOM/image viewer.</summary>
public class NewFormatTests
{
    private static MappingRunOptions Run => new() { NextControl = () => 1, Now = new DateTime(2026, 1, 2, 3, 4, 5, DateTimeKind.Utc) };
    private const char Fs = '\u001C', Rs = '\u001E', Gs = '\u001D';

    private static string NcpdpClaim() =>
        "610279" + "D0" + "B1" + "PCN1234567" + "1" + "01" + "1234567890     " + "20260115" + "VENDOR0001"
        + Rs + Fs + "AM01" + Fs + "C419800101" + Fs + "C52" + Fs + "CAJOHN" + Fs + "CBSMITH"
        + Rs + Fs + "AM04" + Fs + "C2MEMBER123"
        + Gs + Rs + Fs + "AM07" + Fs + "EM1" + Fs + "D2RX000123" + Fs + "E103" + Fs + "D700093715301" + Fs + "E730000" + Fs + "D530";

    [Fact]
    public void Ncpdp_claim_is_read_into_header_segments_and_transactions_and_written_back_unchanged()
    {
        var doc = (JsonObject)FormatIO.Parse("ncpdp", NcpdpClaim(), new FormatOptions())[0];
        Assert.Equal("request", doc["header"]!["kind"]!.ToString());
        Assert.Equal("610279", doc["header"]!["binNumber"]!.ToString());
        Assert.Equal("B1", doc["header"]!["transactionCode"]!.ToString());
        Assert.Equal("20260115", doc["header"]!["dateOfService"]!.ToString());
        Assert.Equal("patient", doc["segments"]![0]!["name"]!.ToString());
        Assert.Equal("SMITH", doc["segments"]![0]!["fields"]!["CB"]!.ToString());
        var claim = doc["transactions"]![0]!["segments"]![0]!;
        Assert.Equal("07", claim["AM"]!.ToString());
        Assert.Equal("00093715301", claim["fields"]!["D7"]!.ToString());
        Assert.Equal(NcpdpClaim(), FormatIO.Write("ncpdp", [doc], new FormatOptions()));

        var bad = Assert.Throws<FormatException2>(() => FormatIO.Parse("ncpdp", "too short", new FormatOptions()));
        Assert.Contains("NCPDP", bad.Message);
    }

    [Fact]
    public void Ncpdp_claim_maps_to_json()
    {
        var m = new MappingDef { SourceFormat = "ncpdp", TargetFormat = "json" };
        m.Rules.Add(new MapRule { Target = "bin", Sources = ["header.binNumber"] });
        m.Rules.Add(new MapRule { Target = "patient.last", Sources = ["segments[0].fields.CB"], Steps = [new Step { Op = "title" }] });
        m.Rules.Add(new MapRule { Target = "ndc", Sources = ["transactions[0].segments[0].fields.D7"] });
        var r = MappingEngine.Run(m, NcpdpClaim(), Run);
        var j = JsonNode.Parse(r.Output)!;
        Assert.Equal("610279", j["bin"]!.ToString());
        Assert.Equal("Smith", j["patient"]!["last"]!.ToString());
        Assert.Equal("00093715301", j["ndc"]!.ToString());
    }

    [Fact]
    public void Fixed_width_file_is_read_and_written_with_a_layout()
    {
        const string layout = "sku:8,qty:5,desc:12";
        var text = "AB-100  " + "    3" + "Gloves      " + "\r\n" + "AB-200  " + "   12" + "Masks       " + "\r\n";
        var m = new MappingDef { SourceFormat = "fixed", TargetFormat = "json", Source = new() { FixedLayout = layout } };
        var g = new RepeatGroup { SourcePath = "rows", TargetPath = "lines" };
        g.Rules.Add(new MapRule { Target = "sku", Sources = ["sku"] });
        g.Rules.Add(new MapRule { Target = "qty", Sources = ["qty"], Steps = [new Step { Op = "toNumber" }] });
        g.Rules.Add(new MapRule { Target = "desc", Sources = ["desc"] });
        m.Groups.Add(g);
        var j = JsonNode.Parse(MappingEngine.Run(m, text, Run).Output)!;
        Assert.Equal("AB-200", j["lines"]![1]!["sku"]!.ToString());
        Assert.Equal(12, j["lines"]![1]!["qty"]!.GetValue<decimal>());
        Assert.Equal("Masks", j["lines"]![1]!["desc"]!.ToString());

        // and back: numbers right-aligned, text left-aligned, every line exactly 25 characters
        var back = FormatIO.Write("fixed", [JsonNode.Parse("""{"rows":[{"sku":"AB-100","qty":3,"desc":"Gloves"},{"sku":"AB-200","qty":12,"desc":"Masks"}]}""")!], new FormatOptions { FixedLayout = layout });
        Assert.Equal(text, back);

        Assert.Throws<FormatException2>(() => FixedWidth.Layout("sku,qty:x"));
        Assert.Contains(new MappingDef { SourceFormat = "fixed", TargetFormat = "json" }.Validate(), e => e.Contains("layout", StringComparison.OrdinalIgnoreCase));
    }

    private const string Cda = """
        <?xml version="1.0" encoding="UTF-8"?>
        <ClinicalDocument xmlns="urn:hl7-org:v3" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
          <id root="2.16.840.1.113883.19.5" extension="DOC-1"/>
          <title>Discharge summary</title>
          <recordTarget><patientRole><id extension="PAT-9" root="2.16.840.1.113883.19.5"/>
            <patient><name><given>Ann</given><family>Lee</family></name></patient></patientRole></recordTarget>
          <component><observation><value xsi:type="PQ" value="72" unit="kg"/></observation></component>
        </ClinicalDocument>
        """;

    [Fact]
    public void Cda_document_is_read_by_element_name_and_written_in_the_hl7_v3_namespace()
    {
        var m = new MappingDef { SourceFormat = "cda", TargetFormat = "json" };
        m.Rules.Add(new MapRule { Target = "patientId", Sources = ["ClinicalDocument.recordTarget.patientRole.id.@extension"] });
        m.Rules.Add(new MapRule { Target = "family", Sources = ["ClinicalDocument.recordTarget.patientRole.patient.name.family"] });
        m.Rules.Add(new MapRule { Target = "weight", Sources = ["ClinicalDocument.component.observation.value.@value"], Steps = [new Step { Op = "toNumber" }] });
        var j = JsonNode.Parse(MappingEngine.Run(m, Cda, Run).Output)!;
        Assert.Equal("PAT-9", j["patientId"]!.ToString());
        Assert.Equal("Lee", j["family"]!.ToString());
        Assert.Equal(72, j["weight"]!.GetValue<decimal>());

        var doc = FormatIO.Parse("cda", Cda, new FormatOptions());
        var xml = FormatIO.Write("cda", doc, new FormatOptions());
        var x = System.Xml.Linq.XDocument.Parse(xml);
        System.Xml.Linq.XNamespace v3 = "urn:hl7-org:v3", xsi = "http://www.w3.org/2001/XMLSchema-instance";
        Assert.Equal(v3 + "ClinicalDocument", x.Root!.Name);
        Assert.Equal("Lee", x.Root.Descendants(v3 + "family").Single().Value);
        Assert.Equal("PQ", x.Root.Descendants(v3 + "value").Single().Attribute(xsi + "type")!.Value);
    }

    private static object? Step(string op, string input, params (string K, string V)[] args)
    {
        var s = new Step { Op = op };
        foreach (var (k, v) in args) s.Args[k] = v;
        return Steps.Apply(s, input, new StepContext { Now = new DateTime(2026, 3, 10, 0, 0, 0, DateTimeKind.Utc) });
    }

    [Fact]
    public void Added_mapping_steps_work()
    {
        Assert.Equal("20260315", Step("addDays", "20260310", ("days", "5")));
        Assert.Equal("2026-03-05", Step("addDays", "20260310", ("days", "-5"), ("to", "yyyy-MM-dd")));
        Assert.Equal("20260311", Step("today", "ignored", ("days", "1")));
        Assert.Equal("1,234.50", Step("formatNumber", "1234.5", ("format", "#,##0.00")));
        Assert.Equal(2.5m, Step("divide", "10", ("by", "4")));
        Assert.Equal(2m, Step("floor", "2.9"));
        Assert.Equal(3m, Step("ceiling", "2.1"));
        Assert.Equal("42", Step("removeLeadingZeros", "00042"));
        Assert.Equal("0", Step("removeLeadingZeros", "000"));
        Assert.Equal("Active", Step("mapValues", "a", ("pairs", "A=Active;I=Inactive")));
        Assert.Equal("Unknown", Step("mapValues", "X", ("pairs", "A=Active"), ("default", "Unknown")));
        Assert.Equal("rush", Step("ifContains", "PO URGENT 1", ("text", "urgent"), ("then", "rush"), ("else", "normal")));
        Assert.Equal("normal", Step("ifContains", "PO 1", ("text", "urgent"), ("then", "rush"), ("else", "normal")));
        Assert.Equal("sku", Step("ifMatches", "AB-12", ("pattern", @"^[A-Z]{2}-\d+$"), ("then", "sku")));
        Assert.Equal("N/A", Step("ifEmpty", " ", ("then", "N/A")));
        Assert.Equal("user", Step("textBefore", "user@example.com", ("text", "@")));
        Assert.Equal("example.com", Step("textAfter", "user@example.com", ("text", "@")));
        Assert.Equal(@"A\F\B\S\C", Step("hl7Escape", "A|B^C"));
        Assert.Equal("ACME Co", Step("x12Clean", "ACME* Co~\r\n"));
        Assert.Equal("aGk=", Step("base64Encode", "hi"));
        Assert.Equal("hi", Step("base64Decode", "aGk="));
        Assert.Equal("abc", Step("checkLength", "abc", ("min", "1"), ("max", "5")));
        Assert.Contains("must have 1 to 2", Assert.Throws<FormatException2>(() => Step("checkLength", "abc", ("min", "1"), ("max", "2"))).Message);
        Assert.Equal("PO number missing", Assert.Throws<FormatException2>(() => Step("required", "", ("message", "PO number missing"))).Message);
        foreach (var op in Steps.Catalog.Select(c => c.Op)) Assert.Contains(op, Steps.Known);
        foreach (var op in Steps.Known) Assert.NotEqual(op, Steps.Describe(new Step { Op = op }));
    }

    [Fact]
    public void Pdf_has_the_title_wraps_long_text_and_continues_on_new_pages()
    {
        var lines = string.Join("\n", Enumerable.Range(1, 150).Select(i => $"Line {i}: " + new string('x', i % 3 == 0 ? 160 : 20)));
        var pdf = Pdf.Build("Order (PO-77)", lines, "letter", 10);
        var text = Encoding.Latin1.GetString(pdf);
        Assert.StartsWith("%PDF-1.4", text);
        Assert.EndsWith("%%EOF\n", text.Replace("\r\n", "\n"));
        Assert.Contains(@"Order \(PO-77\)", text);
        Assert.Contains("/MediaBox [0 0 612 792]", text);
        var pages = System.Text.RegularExpressions.Regex.Matches(text, @"/Type /Page\b").Count;
        Assert.True(pages >= 3, $"expected several pages, got {pages}");
        // the cross-reference table points at real objects
        var start = int.Parse(System.Text.RegularExpressions.Regex.Match(text, @"startxref\s+(\d+)").Groups[1].Value);
        Assert.StartsWith("xref", text[start..]);
        var first = System.Text.RegularExpressions.Regex.Match(text[start..], @"\n(\d{10}) 00000 n").Groups[1].Value;
        Assert.StartsWith("1 0 obj", text[int.Parse(first)..]);

        var rtf = Encoding.ASCII.GetString(Rtf.Build("Résumé {x}", "line one\nline two\\"));
        Assert.StartsWith(@"{\rtf1", rtf);
        Assert.Contains(@"R\u233?sum\u233? \{x\}", rtf);
        Assert.Contains(@"line two\\", rtf);
        Assert.EndsWith("}", rtf.TrimEnd());
    }

    [Fact]
    public void Viewer_recognises_dicom_with_a_picture_and_tags_and_plain_images()
    {
        const int w = 64, h = 32;
        var pixels = new byte[w * h];
        for (var i = 0; i < pixels.Length; i++) pixels[i] = (byte)(i % w * 4);
        var ds = new DicomDataset(DicomTransferSyntax.ExplicitVRLittleEndian)
        {
            { DicomTag.SOPClassUID, DicomUID.SecondaryCaptureImageStorage },
            { DicomTag.SOPInstanceUID, DicomUIDGenerator.GenerateDerivedFromUUID() },
            { DicomTag.PatientID, "PAT-5" }, { DicomTag.PatientName, "Doe^Jane" }, { DicomTag.Modality, "OT" },
            { DicomTag.Rows, (ushort)h }, { DicomTag.Columns, (ushort)w }, { DicomTag.BitsAllocated, (ushort)8 }, { DicomTag.BitsStored, (ushort)8 },
            { DicomTag.HighBit, (ushort)7 }, { DicomTag.PixelRepresentation, (ushort)0 }, { DicomTag.SamplesPerPixel, (ushort)1 },
            { DicomTag.PhotometricInterpretation, "MONOCHROME2" },
        };
        var px = FellowOakDicom.Imaging.DicomPixelData.Create(ds, true);
        px.AddFrame(new FellowOakDicom.IO.Buffer.MemoryByteBuffer(pixels));
        using var ms = new MemoryStream();
        new DicomFile(ds).Save(ms);
        var v = AttachmentViewer.Inspect(Convert.ToBase64String(ms.ToArray()))!;
        Assert.Equal("dicom", v.Kind);
        Assert.Equal(w, v.Width);
        Assert.Contains(v.Tags, t => t.Name == "Patient ID" && t.Value == "PAT-5");
        Assert.Contains(v.Tags, t => t.Tag == "(7FE0,0010)" && t.Value.StartsWith("(binary"));
        var png = Convert.FromBase64String(v.PreviewPng!);
        Assert.Equal(new byte[] { 0x89, 0x50, 0x4E, 0x47 }, png[..4]);
        Assert.Equal(w, (png[16] << 24) | (png[17] << 16) | (png[18] << 8) | png[19]);   // IHDR width

        Assert.Equal("image", AttachmentViewer.Inspect(Convert.ToBase64String(png))!.Kind);
        Assert.Equal("pdf", AttachmentViewer.Inspect(Convert.ToBase64String(Pdf.Build("t", "x")))!.Kind);
        Assert.Null(AttachmentViewer.Inspect("ISA*00*          *00*~"));
        Assert.Null(AttachmentViewer.Inspect("SGVsbG8gd29ybGQsIHRoaXMgaXMgdGV4dA=="));
    }
}
