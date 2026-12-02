namespace Engine.Mapping;

public sealed class MappingTemplate
{
    public string Key { get; init; } = "";
    public string Name { get; init; } = "";
    public string Description { get; init; } = "";
    public MappingDef Definition { get; init; } = new();
}

/// <summary>Ready-made mappings that support staff can start from and adjust. Each carries a sample so it can be tried at once.</summary>
public static class BuiltInTemplates
{
    private static MapRule R(string target, string? source = null, string? constant = null, params Step[] steps)
        => new() { Target = target, Sources = source is null ? [] : [source], Constant = constant, Steps = steps.ToList() };

    private static Step S(string op, params (string K, string V)[] args) => new() { Op = op, Args = args.ToDictionary(a => a.K, a => a.V) };

    public const string AdtSample = "MSH|^~\\&|REG|HOSP|EHR|HOSP|20260105093000||ADT^A01|MSG0001|P|2.5\rPID|1||MRN12345^^^HOSP||Smith^John^Quincy||19800203|M|||12 Main St^^Dayton^OH^45402||937-555-0100\rPV1|1|I|ICU^101^A";

    public const string InvoiceCsvSample = "invoice,date,customer,sku,qty,price\r\nINV-1001,20260105,Care Center,A100,2,10.00\r\nINV-1001,20260105,Care Center,B200,1,5.50\r\n";

    public const string Edi850Sample = "ISA*00*          *00*          *ZZ*BUYER          *ZZ*SUPPLIER       *260105*0930*U*00401*000000101*0*P*>~GS*PO*BUYER*SUPPLIER*20260105*0930*101*X*004010~ST*850*0001~BEG*00*SA*PO-5001**20260105~N1*ST*Care Center*92*55~PO1*1*6*CA*12.50**VN*A100~PO1*2*3*CA*7.25**VN*B200~CTT*2~SE*8*0001~GE*1*101~IEA*1*000000101~";

    public static IReadOnlyList<(MappingTemplate Template, string Sample)> All { get; } = Build();

    private static List<(MappingTemplate, string)> Build()
    {
        var list = new List<(MappingTemplate, string)>();

        // ---- HL7 ADT to FHIR Patient ----
        var fhir = new MappingDef { SourceFormat = "hl7", TargetFormat = "json", Source = new() { EachRowIsDocument = true } };
        fhir.Lookups["gender"] = new() { ["M"] = "male", ["F"] = "female", ["O"] = "other", ["U"] = "unknown" };
        fhir.Rules.AddRange([
            R("resourceType", constant: "Patient"),
            R("id", "PID[0].3.1"),
            R("identifier[0].system", constant: "urn:oid:mrn"),
            R("identifier[0].value", "PID[0].3.1"),
            R("name[0].family", "PID[0].5.1"),
            R("name[0].given[0]", "PID[0].5.2"),
            R("name[0].given[1]", "PID[0].5.3"),
            R("gender", "PID[0].8", null, S("lookup", ("table", "gender"), ("default", "unknown"))),
            R("birthDate", "PID[0].7", null, S("dateFormat", ("to", "yyyy-MM-dd"))),
            R("address[0].line[0]", "PID[0].11.1"),
            R("address[0].city", "PID[0].11.3"),
            R("address[0].state", "PID[0].11.4"),
            R("address[0].postalCode", "PID[0].11.5"),
            R("telecom[0].system", constant: "phone"),
            R("telecom[0].value", "PID[0].13"),
        ]);
        list.Add((new MappingTemplate { Key = "hl7-adt-to-fhir-patient", Name = "HL7 admission (ADT) to FHIR Patient", Description = "Turns the patient segment of an ADT message into a FHIR R4 Patient resource.", Definition = fhir }, AdtSample));

        // ---- CSV invoice lines to X12 810 ----
        var csv810 = new MappingDef
        {
            SourceFormat = "csv", TargetFormat = "x12", Source = new() { HasHeader = true },
            Target = new() { SetId = "810", SenderId = "YOURID", ReceiverId = "PARTNERID" }
        };
        csv810.Rules.AddRange([
            R("BIG.BIG01", "rows[0].date"), R("BIG.BIG02", "rows[0].invoice"),
            R("N1[0].N1.N101", constant: "ST"), R("N1[0].N1.N102", "rows[0].customer", null, S("upper")),
            R("TDS.TDS01", "$sumproduct:rows.qty|rows.price", null, S("multiply", ("by", "100")), S("round", ("places", "0"))), R("CTT.CTT01", "$count:rows"),
        ]);
        var g = new RepeatGroup { SourcePath = "rows", TargetPath = "IT1" };
        g.Rules.AddRange([R("IT1.IT101", "$index"), R("IT1.IT102", "qty"), R("IT1.IT103", constant: "EA"), R("IT1.IT104", "price"), R("IT1.IT106", constant: "VN"), R("IT1.IT107", "sku")]);
        csv810.Groups.Add(g);
        list.Add((new MappingTemplate { Key = "csv-to-x12-810", Name = "CSV invoice lines to X12 810 invoice", Description = "One row per invoice line becomes one 810 invoice. The invoice total is worked out from quantity times price.", Definition = csv810 }, InvoiceCsvSample));

        // ---- X12 850 to CSV ----
        var po = new MappingDef { SourceFormat = "x12", TargetFormat = "csv", Source = new() { EachRowIsDocument = true }, Target = new() { RowsPath = "lines" } };
        po.Rules.AddRange([R("po_number", "body.BEG.BEG03"), R("po_date", "body.BEG.BEG05", null, S("dateFormat", ("to", "yyyy-MM-dd"))), R("ship_to", "body.N1[0].N1.N102")]);
        var pg = new RepeatGroup { SourcePath = "body.PO1", TargetPath = "lines" };
        pg.Rules.AddRange([R("line", "PO1.PO101"), R("sku", "PO1.PO107"), R("qty", "PO1.PO102"), R("unit", "PO1.PO103"), R("price", "PO1.PO104")]);
        po.Groups.Add(pg);
        list.Add((new MappingTemplate { Key = "x12-850-to-csv", Name = "X12 850 purchase order to CSV", Description = "One CSV row per purchase order line, with the order number and ship-to repeated on every row.", Definition = po }, Edi850Sample));

        // ---- X12 810 to JSON ----
        var inv = new MappingDef { SourceFormat = "x12", TargetFormat = "json", Source = new() { EachRowIsDocument = true } };
        inv.Lookups["uom"] = new() { ["EA"] = "Each", ["CA"] = "Case", ["BX"] = "Box" };
        inv.Rules.AddRange([
            R("invoice.number", "body.BIG.BIG02"), R("invoice.date", "body.BIG.BIG01", null, S("dateFormat", ("to", "yyyy-MM-dd"))),
            R("invoice.total", "body.TDS.TDS01", null, S("implied", ("places", "2"))), R("customer.name", "body.N1[0].N1.N102"), R("currency", constant: "USD"),
        ]);
        var ig = new RepeatGroup { SourcePath = "body.IT1", TargetPath = "lines" };
        ig.Rules.AddRange([R("line", "$index"), R("sku", "IT1.IT107"), R("quantity", "IT1.IT102", null, S("toNumber")), R("unitPrice", "IT1.IT104", null, S("toNumber")), R("unit", "IT1.IT103", null, S("lookup", ("table", "uom")))]);
        inv.Groups.Add(ig);
        list.Add((new MappingTemplate { Key = "x12-810-to-json", Name = "X12 810 invoice to JSON", Description = "Header, total (with the decimal point put back) and one entry per invoice line.", Definition = inv }, Edi810Sample));

        return list;
    }

    public const string Edi810Sample = "ISA*00*          *00*          *ZZ*SUPPLIER       *ZZ*BUYER          *260105*0930*U*00401*000000201*0*P*>~GS*IN*SUPPLIER*BUYER*20260105*0930*201*X*004010~ST*810*0001~BIG*20260105*INV-1001~N1*ST*Care Center*92*55~IT1**2*EA*10.00**VN*A100~IT1**1*CA*5.50**VN*B200~TDS*2550~CTT*2~SE*9*0001~GE*1*201~IEA*1*000000201~";
}
