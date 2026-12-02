using System.Text.Json.Nodes;
using Engine.Formats.X12;
using Engine.Mapping;

namespace Engine.Tests;

public class MappingTests
{
    private static string Sample(string name)
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !Directory.Exists(Path.Combine(dir.FullName, "samples", "x12"))) dir = dir.Parent;
        return File.ReadAllText(Path.Combine(dir!.FullName, "samples", "x12", name));
    }

    private static int _c = 500;
    private static MappingRunOptions Run => new() { NextControl = () => ++_c, Now = new DateTime(2026, 1, 2, 3, 4, 5, DateTimeKind.Utc) };

    private static MappingDef Invoice810ToJson()
    {
        var m = new MappingDef { SourceFormat = "x12", TargetFormat = "json", Source = new() { EachRowIsDocument = true } };
        m.Rules.Add(new MapRule { Target = "invoice.number", Sources = ["body.BIG.BIG02"] });
        m.Rules.Add(new MapRule { Target = "invoice.date", Sources = ["body.BIG.BIG01"], Steps = [new Step { Op = "dateFormat", Args = { ["to"] = "yyyy-MM-dd" } }] });
        m.Rules.Add(new MapRule { Target = "invoice.total", Sources = ["body.TDS.TDS01"], Steps = [new Step { Op = "implied", Args = { ["places"] = "2" } }] });
        m.Rules.Add(new MapRule { Target = "shipTo.name", Sources = ["body.N1.N1.N102"], Steps = [new Step { Op = "title" }] });
        m.Rules.Add(new MapRule { Target = "currency", Constant = "USD" });
        var g = new RepeatGroup { SourcePath = "body.IT1", TargetPath = "lines" };
        g.Rules.Add(new MapRule { Target = "line", Sources = ["$index"] });
        g.Rules.Add(new MapRule { Target = "sku", Sources = ["IT1.IT107"] });
        g.Rules.Add(new MapRule { Target = "qty", Sources = ["IT1.IT102"], Steps = [new Step { Op = "toNumber" }] });
        g.Rules.Add(new MapRule { Target = "price", Sources = ["IT1.IT104"], Steps = [new Step { Op = "toNumber" }] });
        g.Rules.Add(new MapRule { Target = "uom", Sources = ["IT1.IT103"], Steps = [new Step { Op = "lookup", Args = { ["table"] = "uom" } }] });
        m.Groups.Add(g);
        m.Lookups["uom"] = new() { ["EA"] = "Each", ["CA"] = "Case" };
        return m;
    }

    [Fact]
    public void X12_810_to_JSON_with_steps_lookups_and_repeating_lines()
    {
        var r = MappingEngine.Run(Invoice810ToJson(), Sample("810-STATE-281026015744889.edi"), Run);
        var j = JsonNode.Parse(r.Output)!;
        Assert.Equal("0904400966", j["invoice"]!["number"]!.ToString());
        Assert.Equal("2026-10-27", j["invoice"]!["date"]!.ToString());
        Assert.Equal("94.34", j["invoice"]!["total"]!.ToString());
        Assert.Equal("Milford Al Opco, Llc", j["shipTo"]!["name"]!.ToString());
        Assert.Equal("USD", j["currency"]!.ToString());
        var line = j["lines"]![0]!;
        Assert.Equal("134000", line["sku"]!.ToString());
        Assert.Equal("Each", line["uom"]!.ToString());
        Assert.Equal(89.00m, line["price"]!.GetValue<decimal>());
    }

    [Fact]
    public void Multi_invoice_file_gives_one_document_per_ST_and_negative_lines_survive()
    {
        var r = MappingEngine.Run(Invoice810ToJson(), Sample("810-Borden-multi-ST-trimmed.edi"), Run);
        Assert.Equal(2, r.InputDocuments);
        var arr = JsonNode.Parse(r.Output)!.AsArray();
        Assert.Equal(2, arr.Count);
        Assert.Equal(-400m, arr[1]!["lines"]![1]!["qty"]!.GetValue<decimal>());
        Assert.Equal("0.00", arr[1]!["invoice"]!["total"]!.GetValue<decimal>().ToString("0.00"));
    }

    [Fact]
    public void CSV_to_X12_810_and_back_validates_clean()
    {
        var csv = "invoice,date,customer,sku,qty,price\r\nINV-1,20260105,Care Center,A100,2,10.00\r\nINV-1,20260105,Care Center,B200,1,5.50\r\n";
        var m = new MappingDef
        {
            SourceFormat = "csv", TargetFormat = "x12",
            Source = new() { HasHeader = true },
            Target = new() { SetId = "810", SenderId = "ME", ReceiverId = "YOU" }
        };
        m.Rules.Add(new MapRule { Target = "BIG.BIG01", Sources = ["rows[0].date"] });
        m.Rules.Add(new MapRule { Target = "BIG.BIG02", Sources = ["rows[0].invoice"] });
        m.Rules.Add(new MapRule { Target = "N1[0].N1.N101", Constant = "ST" });
        m.Rules.Add(new MapRule { Target = "N1[0].N1.N102", Sources = ["rows[0].customer"], Steps = [new Step { Op = "upper" }] });
        m.Rules.Add(new MapRule { Target = "TDS.TDS01", Constant = "2550" });
        m.Rules.Add(new MapRule { Target = "CTT.CTT01", Sources = ["$count:rows"] });
        var g = new RepeatGroup { SourcePath = "rows", TargetPath = "IT1" };
        g.Rules.Add(new MapRule { Target = "IT1.IT101", Sources = ["$index"] });
        g.Rules.Add(new MapRule { Target = "IT1.IT102", Sources = ["qty"] });
        g.Rules.Add(new MapRule { Target = "IT1.IT103", Constant = "EA" });
        g.Rules.Add(new MapRule { Target = "IT1.IT104", Sources = ["price"] });
        g.Rules.Add(new MapRule { Target = "IT1.IT106", Constant = "VN" });
        g.Rules.Add(new MapRule { Target = "IT1.IT107", Sources = ["sku"] });
        m.Groups.Add(g);
        var r = MappingEngine.Run(m, csv, Run);
        var ic = X12Parser.Parse(r.Output).Single();
        var v = X12Validator.Validate(ic, X12Schemas.Default);
        Assert.True(v.Issues.Count == 0, string.Join("\n", X12Ack.Describe(v)));
        var body = ic.Groups[0].Transactions[0].Body;
        Assert.Equal(2, body.Count(b => b.Id == "IT1"));
        Assert.Equal("CARE CENTER", body.First(b => b.Id == "N1").E(2));
    }

    [Fact]
    public void JSON_to_HL7_and_HL7_to_JSON()
    {
        var m = new MappingDef { SourceFormat = "json", TargetFormat = "hl7" };
        m.Rules.Add(new MapRule { Target = "MSH[0].3", Constant = "NEXBRIDGE" });
        m.Rules.Add(new MapRule { Target = "MSH[0].9.1", Constant = "ADT" });
        m.Rules.Add(new MapRule { Target = "MSH[0].9.2", Constant = "A01" });
        m.Rules.Add(new MapRule { Target = "MSH[0].10", Constant = "MSG1" });
        m.Rules.Add(new MapRule { Target = "MSH[0].12", Constant = "2.5" });
        m.Rules.Add(new MapRule { Target = "PID[0].3.1", Sources = ["patient.mrn"] });
        m.Rules.Add(new MapRule { Target = "PID[0].5.1", Sources = ["patient.last"] });
        m.Rules.Add(new MapRule { Target = "PID[0].5.2", Sources = ["patient.first"] });
        m.Rules.Add(new MapRule { Target = "PID[0].7", Sources = ["patient.dob"], Steps = [new Step { Op = "dateFormat", Args = { ["to"] = "yyyyMMdd" } }] });
        var r = MappingEngine.Run(m, "{\"patient\":{\"mrn\":\"12345\",\"last\":\"Smith\",\"first\":\"John\",\"dob\":\"1980-02-03\"}}", Run);
        Assert.Contains("PID|||12345||Smith^John||19800203", r.Output);
        Assert.StartsWith("MSH|^~\\&|NEXBRIDGE", r.Output);

        var back = new MappingDef { SourceFormat = "hl7", TargetFormat = "json" };
        back.Rules.Add(new MapRule { Target = "mrn", Sources = ["PID[0].3.1"] });
        back.Rules.Add(new MapRule { Target = "name", Sources = ["PID[0].5.2", "PID[0].5.1"], Join = " " });
        back.Rules.Add(new MapRule { Target = "type", Sources = ["MSH[0].9.1"] });
        var j = JsonNode.Parse(MappingEngine.Run(back, r.Output, Run).Output)!;
        Assert.Equal("12345", j["mrn"]!.ToString());
        Assert.Equal("John Smith", j["name"]!.ToString());
        Assert.Equal("ADT", j["type"]!.ToString());
    }

    [Fact]
    public void XML_to_JSON_and_JSON_to_XML()
    {
        var m = new MappingDef { SourceFormat = "xml", TargetFormat = "xml", Target = new() { RootName = "Order" } };
        m.Rules.Add(new MapRule { Target = "Id", Sources = ["order.@id"] });
        var g = new RepeatGroup { SourcePath = "order.line", TargetPath = "Lines" };
        g.Rules.Add(new MapRule { Target = "Sku", Sources = ["sku"] });
        m.Groups.Add(g);
        var r = MappingEngine.Run(m, "<order id=\"9\"><line><sku>A</sku></line><line><sku>B</sku></line></order>", Run);
        Assert.Contains("<Id>9</Id>", r.Output);
        Assert.Contains("<Sku>B</Sku>", r.Output);
    }

    [Fact]
    public void Conditions_defaults_and_joined_sources()
    {
        var m = new MappingDef { SourceFormat = "json", TargetFormat = "json" };
        m.Rules.Add(new MapRule { Target = "full", Sources = ["a", "b"], Join = " " });
        m.Rules.Add(new MapRule { Target = "vip", Constant = "yes", When = new Condition { Source = "tier", Op = "equals", Value = "gold" } });
        m.Rules.Add(new MapRule { Target = "region", Sources = ["missing"], Default = "N/A" });
        var j = JsonNode.Parse(MappingEngine.Run(m, "{\"a\":\"Jane\",\"b\":\"Doe\",\"tier\":\"gold\"}", Run).Output)!;
        Assert.Equal("Jane Doe", j["full"]!.ToString());
        Assert.Equal("yes", j["vip"]!.ToString());
        Assert.Equal("N/A", j["region"]!.ToString());
        var j2 = JsonNode.Parse(MappingEngine.Run(m, "{\"a\":\"Jane\",\"tier\":\"silver\"}", Run).Output)!;
        Assert.Null(j2["vip"]);
        Assert.Equal("Jane", j2["full"]!.ToString());
    }

    [Fact]
    public void CSV_writer_flattens_rows_and_quotes()
    {
        var m = new MappingDef { SourceFormat = "x12", TargetFormat = "csv", Source = new() { EachRowIsDocument = true }, Target = new() { RowsPath = "lines" } };
        m.Rules.Add(new MapRule { Target = "invoice", Sources = ["body.BIG.BIG02"] });
        m.Rules.Add(new MapRule { Target = "customer", Sources = ["body.N1.N1.N102"] });
        var g = new RepeatGroup { SourcePath = "body.IT1", TargetPath = "lines" };
        g.Rules.Add(new MapRule { Target = "sku", Sources = ["IT1.IT107"] });
        g.Rules.Add(new MapRule { Target = "qty", Sources = ["IT1.IT102"] });
        m.Groups.Add(g);
        var csv = MappingEngine.Run(m, Sample("810-STATE-281026015744889.edi"), Run).Output;
        var lines = csv.Split("\r\n", StringSplitOptions.RemoveEmptyEntries);
        Assert.Equal("invoice,customer,sku,qty", lines[0]);
        Assert.Equal("0904400966,\"MILFORD AL OPCO, LLC\",134000,1", lines[1]);
    }

    [Fact]
    public void Csv_parser_handles_quotes_bom_and_multiline()
    {
        var rows = FormatIO.ParseCsv("\uFEFFa,b\r\n\"x,1\",\"he said \"\"hi\"\"\"\r\n\"line1\nline2\",z\r\n", ',', true);
        Assert.Equal(2, rows.Count);
        Assert.Equal("x,1", rows[0]["a"]!.ToString());
        Assert.Equal("he said \"hi\"", rows[0]["b"]!.ToString());
        Assert.Equal("line1\nline2", rows[1]["a"]!.ToString());
        Assert.Throws<FormatException2>(() => FormatIO.ParseCsv("a\r\n\"open", ',', true));
    }

    [Fact]
    public void Invalid_mappings_are_rejected_with_plain_messages()
    {
        var m = new MappingDef { SourceFormat = "json", TargetFormat = "x12" };
        m.Rules.Add(new MapRule { Target = "", Sources = ["a"] });
        m.Rules.Add(new MapRule { Target = "x", Sources = ["a"], Steps = [new Step { Op = "nope" }] });
        m.Rules.Add(new MapRule { Target = "y", Sources = ["a"], Steps = [new Step { Op = "lookup", Args = { ["table"] = "missing" } }] });
        var errors = m.Validate();
        Assert.Contains(errors, e => e.Contains("transaction set"));
        Assert.Contains(errors, e => e.Contains("no target"));
        Assert.Contains(errors, e => e.Contains("unknown step"));
        Assert.Contains(errors, e => e.Contains("does not exist"));
    }

    [Fact]
    public void Suggestions_match_by_meaning_and_draft_builds_groups()
    {
        var src = Inspect.TreeFromDocument(X12Parser.Parse(Sample("810-STATE-281026015744889.edi")).SelectMany(i => X12Json.Documents(i, X12Schemas.Default)).First(), "x12");
        var tgt = Inspect.TreeFromDocument(JsonNode.Parse("{\"invoiceNumber\":\"x\",\"invoiceDate\":\"20260101\",\"lines\":[{\"quantity\":\"1\",\"unitPrice\":\"2\",\"productCode\":\"p\"}],\"totalAmount\":\"1\"}")!, "json");
        var sug = Inspect.Suggest(src, tgt);
        Assert.Contains(sug, s => s.TargetPath == "invoiceNumber" && s.SourcePath.Contains("BIG02"));
        Assert.Contains(sug, s => s.TargetPath == "lines[].quantity" && (s.SourcePath.Contains("IT102") || s.SourcePath.Contains("QTY02")));
        var draft = Inspect.Draft(new MappingDef { SourceFormat = "x12", TargetFormat = "json" }, sug);
        Assert.Contains(draft.Groups, g => g.TargetPath == "lines");
    }

    [Fact]
    public void X12_skeleton_lists_every_segment_with_labels()
    {
        var sk = Inspect.X12Skeleton("850");
        var po1 = sk.Children.First(c => c.Name == "PO1");
        Assert.Equal("array", po1.Kind);
        var qty = po1.Children.First(c => c.Name == "PO1").Children.First(c => c.Name == "PO102");
        Assert.Equal("Quantity Ordered", qty.Label);
    }

    [Fact]
    public void Explain_produces_plain_english()
    {
        var lines = Inspect.Explain(Invoice810ToJson());
        Assert.Contains(lines, l => l.Contains("insert a decimal point 2 places"));
        Assert.Contains(lines, l => l.StartsWith("For every \"body.IT1\""));
    }

    [Fact]
    public void Heavy_file_maps_in_reasonable_time()
    {
        var sb = new System.Text.StringBuilder("id,name,qty\r\n");
        for (var i = 0; i < 100_000; i++) sb.Append(i).Append(",Item ").Append(i).Append(",3\r\n");
        var m = new MappingDef { SourceFormat = "csv", TargetFormat = "json", Source = new() { EachRowIsDocument = true } };
        m.Rules.Add(new MapRule { Target = "sku", Sources = ["id"] });
        m.Rules.Add(new MapRule { Target = "qty", Sources = ["qty"], Steps = [new Step { Op = "toNumber" }] });
        var sw = System.Diagnostics.Stopwatch.StartNew();
        var r = MappingEngine.Run(m, sb.ToString(), Run);
        Assert.Equal(100_000, r.InputDocuments);
        Assert.True(sw.Elapsed < TimeSpan.FromSeconds(30), $"took {sw.Elapsed}");
    }

    [Fact]
    public void Ops_add_update_remove_build_groups_and_round_trip_through_Links()
    {
        var def = new MappingDef { SourceFormat = "x12", TargetFormat = "json", Source = new() { EachRowIsDocument = true } };
        def = MappingOps.Add(def, new LinkView { Sources = ["body.BIG.BIG02"], Target = "invoice.number" });
        def = MappingOps.Add(def, new LinkView { Sources = ["body.IT1[].IT1.IT107"], Target = "lines[].sku" });
        def = MappingOps.Add(def, new LinkView { Sources = ["body.IT1[].IT1.IT102", "$const: pcs"], Target = "lines[].qty", Join = "" });
        // a header field copied onto every line
        def = MappingOps.Add(def, new LinkView { Sources = ["body.BIG.BIG02"], Target = "lines[].invoice" });
        Assert.Single(def.Groups);
        Assert.Equal("body.IT1", def.Groups[0].SourcePath);
        Assert.Equal("lines", def.Groups[0].TargetPath);
        Assert.Contains(def.Groups[0].Rules, r => r.Target == "invoice" && r.Sources.SequenceEqual(["$root.body.BIG.BIG02"]));

        var links = MappingOps.Links(def);
        Assert.Equal(4, links.Count);
        Assert.Contains(links, l => l.Target == "lines[].invoice" && l.Sources.SequenceEqual(["body.BIG.BIG02"]));
        Assert.Contains(links, l => l.Target == "lines[].sku" && l.Sources.SequenceEqual(["body.IT1[].IT1.IT107"]));

        var r = MappingEngine.Run(def, Sample("810-STATE-281026015744889.edi"), Run);
        var j = JsonNode.Parse(r.Output)!;
        Assert.Equal("0904400966", j["invoice"]!["number"]!.ToString());
        Assert.Equal("0904400966", j["lines"]![0]!["invoice"]!.ToString());
        Assert.Equal("1 pcs", j["lines"]![0]!["qty"]!.ToString().Replace("  ", " "));

        var sku = links.First(l => l.Target == "lines[].sku");
        sku.Steps.Add(new Step { Op = "upper" });
        def = MappingOps.Update(def, sku.Id, sku);
        Assert.Equal(4, MappingOps.Links(def).Count);
        Assert.Single(MappingOps.Links(def).First(l => l.Id == sku.Id).Steps);

        // different repeating lists cannot be combined; the message says why
        var ex = Assert.Throws<ArgumentException>(() => MappingOps.Add(def, new LinkView { Sources = ["body.IT1[].IT1.IT102", "body.N1[].N1.N102"], Target = "x[].y" }));
        Assert.Contains("different repeating list", ex.Message);

        foreach (var l in MappingOps.Links(def).ToList()) def = MappingOps.Remove(def, l.Id);
        Assert.Empty(def.Groups);
        Assert.Empty(def.Rules);
        Assert.Throws<ArgumentException>(() => MappingOps.Remove(def, "nope"));
    }

    [Fact]
    public void Ops_add_many_skips_duplicates()
    {
        var def = MappingOps.AddMany(new MappingDef(), [("a", "x", null), ("a", "x", null), ("b", "y", null)]);
        Assert.Equal(2, MappingOps.Links(def).Count);
    }
    [Fact]
    public void Excel_workbook_is_read_and_mapped_to_json()
    {
        using var wb = new ClosedXML.Excel.XLWorkbook();
        var ws = wb.AddWorksheet("Orders");
        ws.Cell(1, 1).Value = "sku"; ws.Cell(1, 2).Value = "qty"; ws.Cell(1, 3).Value = "date";
        ws.Cell(2, 1).Value = "A100"; ws.Cell(2, 2).Value = 3; ws.Cell(2, 3).Value = new DateTime(2026, 2, 3);
        ws.Cell(3, 1).Value = "B200"; ws.Cell(3, 2).Value = 7;
        using var ms = new MemoryStream(); wb.SaveAs(ms);
        var b64 = Convert.ToBase64String(ms.ToArray());

        var m = new MappingDef { SourceFormat = "xlsx", TargetFormat = "json", Source = new() { EachRowIsDocument = true, Sheet = "Orders" } };
        m.Rules.Add(new MapRule { Target = "sku", Sources = ["sku"] });
        m.Rules.Add(new MapRule { Target = "qty", Sources = ["qty"], Steps = [new Step { Op = "toNumber" }] });
        m.Rules.Add(new MapRule { Target = "date", Sources = ["date"] });
        var arr = JsonNode.Parse(MappingEngine.Run(m, b64, Run).Output)!.AsArray();
        Assert.Equal(2, arr.Count);
        Assert.Equal("B200", arr[1]!["sku"]!.ToString());
        Assert.Equal(3m, arr[0]!["qty"]!.GetValue<decimal>());
        Assert.Equal("2026-02-03", arr[0]!["date"]!.ToString());

        m.Source.Sheet = "Missing";
        Assert.Throws<FormatException2>(() => MappingEngine.Run(m, b64, Run));
        Assert.Throws<FormatException2>(() => MappingEngine.Run(m, "not base64!!", Run));
        // Excel is not an output format
        Assert.Contains(new MappingDef { SourceFormat = "json", TargetFormat = "xlsx" }.Validate(), e => e.Contains("Excel"));
    }}

public class TemplateTests
{
    private static int _c = 900;
    private static MappingRunOptions Run => new() { NextControl = () => ++_c };

    [Fact]
    public void Every_template_is_valid_and_runs_on_its_own_sample()
    {
        foreach (var (tpl, sample) in BuiltInTemplates.All)
        {
            Assert.Empty(tpl.Definition.Validate());
            var r = MappingEngine.Run(tpl.Definition, sample, Run);
            Assert.False(string.IsNullOrWhiteSpace(r.Output), tpl.Key);
            Assert.True(r.InputDocuments >= 1, tpl.Key);
        }
    }

    private static string Out(string key)
    {
        var (tpl, sample) = BuiltInTemplates.All.First(x => x.Template.Key == key);
        return MappingEngine.Run(tpl.Definition, sample, Run).Output;
    }

    [Fact]
    public void Hl7_adt_becomes_a_fhir_patient()
    {
        var p = JsonNode.Parse(Out("hl7-adt-to-fhir-patient"))!;
        Assert.Equal("Patient", p["resourceType"]!.ToString());
        Assert.Equal("MRN12345", p["identifier"]![0]!["value"]!.ToString());
        Assert.Equal("Smith", p["name"]![0]!["family"]!.ToString());
        Assert.Equal("John", p["name"]![0]!["given"]![0]!.ToString());
        Assert.Equal("Quincy", p["name"]![0]!["given"]![1]!.ToString());
        Assert.Equal("male", p["gender"]!.ToString());
        Assert.Equal("1980-02-03", p["birthDate"]!.ToString());
        Assert.Equal("Dayton", p["address"]![0]!["city"]!.ToString());
        Assert.Equal("45402", p["address"]![0]!["postalCode"]!.ToString());
    }

    [Fact]
    public void Csv_lines_become_a_valid_810_with_a_calculated_total()
    {
        var edi = Out("csv-to-x12-810");
        var ic = X12Parser.Parse(edi).Single();
        var v = X12Validator.Validate(ic, X12Schemas.Default);
        Assert.True(v.Issues.Count == 0, string.Join("\n", X12Ack.Describe(v)));
        Assert.Equal("2550", ic.Groups[0].Transactions[0].Body.First(b => b.Id == "TDS").E(1));    // 2 x 10.00 + 1 x 5.50 = 25.50
        Assert.Equal(2, ic.Groups[0].Transactions[0].Body.Count(b => b.Id == "IT1"));
    }

    [Fact]
    public void Po_850_becomes_csv_rows_and_invoice_810_becomes_json()
    {
        var csv = Out("x12-850-to-csv").Split("\r\n", StringSplitOptions.RemoveEmptyEntries);
        Assert.Equal("po_number,po_date,ship_to,line,sku,qty,unit,price", csv[0]);
        Assert.Equal("PO-5001,2026-01-05,Care Center,1,A100,6,CA,12.50", csv[1]);
        Assert.Equal(3, csv.Length);

        var inv = JsonNode.Parse(Out("x12-810-to-json"))!;
        Assert.Equal("INV-1001", inv["invoice"]!["number"]!.ToString());
        Assert.Equal("25.5", inv["invoice"]!["total"]!.ToString());
        Assert.Equal("Case", inv["lines"]![1]!["unit"]!.ToString());
    }
}