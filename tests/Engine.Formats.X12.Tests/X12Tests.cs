using System.Text.Json.Nodes;
using Engine.Formats.X12;

namespace Engine.Formats.X12.Tests;

public class X12Tests
{
    private static string Sample(string name)
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !Directory.Exists(Path.Combine(dir.FullName, "samples", "x12"))) dir = dir.Parent;
        return File.ReadAllText(Path.Combine(dir!.FullName, "samples", "x12", name));
    }

    private static readonly X12Schemas S = X12Schemas.Default;
    private static int _ctl = 100;
    private static int Next() => ++_ctl;

    [Fact]
    public void Reads_delimiters_from_ISA_and_splits_envelope()
    {
        var ic = X12Parser.Parse(Sample("810-STATE-281026015744889.edi")).Single();
        Assert.Equal('*', ic.Delimiters.Element);
        Assert.Equal('>', ic.Delimiters.SubElement);
        Assert.Equal('~', ic.Delimiters.Segment);
        var g = ic.Groups.Single();
        Assert.Equal("IN", g.Gs.E(1));
        var t = g.Transactions.Single();
        Assert.Equal("810", t.SetId);
        Assert.Equal(11, t.Body.Count);
    }

    [Theory]
    [InlineData("810-STATE-281026015744889.edi")]
    [InlineData("850-scionhealth-PO-684783.edi")]
    [InlineData("810-Borden-multi-ST-trimmed.edi")]
    public void Real_samples_validate_cleanly(string file)
    {
        var ics = X12Parser.Parse(Sample(file));
        var v = X12Validator.Validate(ics, S);
        Assert.True(v.Issues.Count == 0, string.Join("\n", X12Ack.Describe(v)));
    }

    [Fact]
    public void Handles_line_breaks_and_multiple_transactions()
    {
        var po = X12Parser.Parse(Sample("850-scionhealth-PO-684783.edi")).Single();
        var doc = X12Json.Documents(po, S).Single();
        var po1 = doc["body"]!["PO1"]!.AsArray();
        Assert.Equal(5, po1.Count);
        Assert.Equal("2B0041", po1[2]!["PO1"]!["PO107"]!.ToString());

        var inv = X12Parser.Parse(Sample("810-Borden-multi-ST-trimmed.edi")).Single();
        var docs = X12Json.Documents(inv, S);
        Assert.Equal(2, docs.Count);
        var lines = docs[1]["body"]!["IT1"]!.AsArray();
        Assert.Equal("-400", lines[1]!["IT1"]!["IT102"]!.ToString());
    }

    [Fact]
    public void Nests_loops_using_the_schema()
    {
        var ic = X12Parser.Parse(Sample("810-STATE-281026015744889.edi")).Single();
        var body = X12Json.Documents(ic, S).Single()["body"]!;
        Assert.Equal("20261027", body["BIG"]!["BIG01"]!.ToString());
        var n1 = body["N1"]!.AsArray().Single()!;
        Assert.Equal("MILFORD AL OPCO, LLC", n1["N1"]!["N102"]!.ToString());
        Assert.Equal("PA", n1["N4"]!["N402"]!.ToString());
        var it1 = body["IT1"]!.AsArray().Single()!;
        Assert.Equal("134000", it1["IT1"]!["IT107"]!.ToString());
        Assert.Equal("1", it1["QTY"]![0]!["QTY02"]!.ToString());
        Assert.Equal("9434", body["TDS"]!["TDS01"]!.ToString());
        Assert.Equal("5.34", body["TXI"]![0]!["TXI02"]!.ToString());
    }

    [Theory]
    [InlineData("810-STATE-281026015744889.edi")]
    [InlineData("850-scionhealth-PO-684783.edi")]
    [InlineData("810-Borden-multi-ST-trimmed.edi")]
    public void Json_round_trip_gives_identical_segments(string file)
    {
        var original = X12Parser.Parse(Sample(file)).Single();
        var json = X12Json.ToJson(original, S);
        var text = X12Json.FromJson(json, S);
        var again = X12Parser.Parse(text).Single();
        string Flat(X12Interchange i) => string.Join("|", i.Groups.SelectMany(g => new[] { g.Gs }.Concat(g.Transactions.SelectMany(t => new[] { t.St }.Concat(t.Body).Append(t.Se!))).Append(g.Ge!)).Select(s => s.ToX12(i.Delimiters)));
        Assert.Equal(Flat(original), Flat(again));
        Assert.Empty(X12Validator.Validate(again, S).Issues);
    }

    [Fact]
    public void Detects_structural_and_syntax_errors()
    {
        var text = "ISA*00*          *00*          *ZZ*SENDER         *ZZ*RECEIVER       *261027*2134*U*00401*000000001*0*P*>~GS*IN*SENDER*RECEIVER*20261027*2134*1*X*004010~" +
                   "ST*810*0001~NTE*ZZZ*note~IT1**abc*EA*1.00~XYZ*1~TDS*12.5~CTT*1~SE*9*0001~GE*1*1~IEA*1*000000001~";
        var v = X12Validator.Validate(X12Parser.Parse(text), S);
        var msgs = X12Ack.Describe(v);
        Assert.Contains(v.Issues, i => i.Code == 3 && i.SegmentId == "BIG");                   // mandatory BIG missing
        Assert.Contains(v.Issues, i => i.Level == IssueLevel.Element && i.Code == 6 && i.SegmentId == "IT1");   // abc is not numeric
        Assert.Contains(v.Issues, i => i.Level == IssueLevel.Segment && i.Code == 1 && i.SegmentId == "XYZ");   // unknown segment
        Assert.Contains(v.Issues, i => i.Level == IssueLevel.Transaction && i.Code == 4);      // SE01 count wrong
        Assert.Contains(v.Issues, i => i.SegmentId == "TDS" && i.Code == 6);                   // TDS must be a whole number (implied decimals)
        Assert.True(v.HasErrors, string.Join("\n", msgs));
    }

    [Fact]
    public void Detects_bad_dates_and_envelope_count_mismatch()
    {
        var text = "ISA*00*          *00*          *ZZ*SENDER         *ZZ*RECEIVER       *261027*2134*U*00401*000000001*0*P*>~GS*IN*SENDER*RECEIVER*20261027*2134*1*X*004010~" +
                   "ST*810*0001~BIG*20261332*INV1~TDS*100~SE*4*0001~GE*2*1~IEA*1*000000009~";
        var v = X12Validator.Validate(X12Parser.Parse(text), S);
        Assert.Contains(v.Issues, i => i.SegmentId == "BIG" && i.Code == 8);
        Assert.Contains(v.Issues, i => i.Level == IssueLevel.Group && i.Code == 4);
        Assert.Contains(v.Issues, i => i.Level == IssueLevel.Interchange && i.Code == 5);
    }

    [Fact]
    public void Builds_valid_997_for_clean_file_and_rejecting_997_for_bad_file()
    {
        var ok = X12Parser.Parse(Sample("810-Borden-multi-ST-trimmed.edi")).Single();
        var ack = X12Ack.Build(ok, X12Validator.Validate(ok, S), S, Next);
        var ackIc = X12Parser.Parse(ack).Single();
        Assert.Equal("997", ackIc.Groups.Single().Transactions.Single().SetId);
        Assert.Empty(X12Validator.Validate(ackIc, S).Issues);
        var body = ackIc.Groups.Single().Transactions.Single().Body;
        Assert.Equal("A", body.First(b => b.Id == "AK9").E(1));
        Assert.Equal(2, body.Count(b => b.Id == "AK2"));
        Assert.All(body.Where(b => b.Id == "AK5"), b => Assert.Equal("A", b.E(1)));
        Assert.Equal("020012146", ackIc.Isa.E(8).Trim());   // sender and receiver are swapped
        Assert.Equal("PROCUREPRTNR", ackIc.Isa.E(6).Trim());

        var badText = "ISA*00*          *00*          *ZZ*SENDER         *ZZ*RECEIVER       *261027*2134*U*00401*000000001*0*P*>~GS*IN*SENDER*RECEIVER*20261027*2134*1*X*004010~" +
                      "ST*810*0001~BIG*20261027*INV1~IT1**abc*EA*1.00~TDS*100~CTT*1~SE*6*0001~GE*1*1~IEA*1*000000001~";
        var bad = X12Parser.Parse(badText).Single();
        var badAck = X12Parser.Parse(X12Ack.Build(bad, X12Validator.Validate(bad, S), S, Next)).Single();
        var b2 = badAck.Groups.Single().Transactions.Single().Body;
        Assert.Equal("R", b2.First(b => b.Id == "AK5").E(1));
        Assert.Equal("R", b2.First(b => b.Id == "AK9").E(1));
        Assert.Contains(b2, s => s.Id == "AK3" && s.E(1) == "IT1");
        Assert.Contains(b2, s => s.Id == "AK4" && s.E(3) == "6");
    }

    [Fact]
    public void Builds_999_and_TA1()
    {
        var ic = X12Parser.Parse(Sample("850-scionhealth-PO-684783.edi")).Single();
        var a999 = X12Parser.Parse(X12Ack.Build(ic, X12Validator.Validate(ic, S), S, Next, new AckOptions { Kind = "999" })).Single();
        var t = a999.Groups.Single().Transactions.Single();
        Assert.Equal("999", t.SetId);
        Assert.Contains(t.Body, s => s.Id == "IK5" && s.E(1) == "A");
        var ta1 = X12Ack.BuildTa1(ic, true, "", Next);
        Assert.Contains("TA1*961283478", ta1);
        Assert.Contains("*A*000", ta1);
    }

    [Fact]
    public void Unknown_transaction_sets_work_in_generic_mode()
    {
        var text = "ISA*00*          *00*          *ZZ*SENDER         *ZZ*RECEIVER       *261027*2134*U*00401*000000001*0*P*>~GS*HC*SENDER*RECEIVER*20261027*2134*1*X*004010X098A1~" +
                   "ST*837*0001~BHT*0019*00*123*20261027*2134*CH~NM1*41*2*ACME*****46*12345~SE*4*0001~GE*1*1~IEA*1*000000001~";
        var ic = X12Parser.Parse(text).Single();
        Assert.Empty(X12Validator.Validate(ic, S).Issues);
        var json = X12Json.ToJson(ic, S);
        Assert.NotNull(json["groups"]![0]!["transactions"]![0]!["body"]![X12Structure.GenericKey]);
        var back = X12Parser.Parse(X12Json.FromJson(json, S)).Single();
        Assert.Equal("NM1*41*2*ACME*****46*12345", back.Groups[0].Transactions[0].Body[1].ToX12(back.Delimiters));
    }

    [Fact]
    public void Builds_a_new_interchange_from_a_body()
    {
        var body = JsonNode.Parse("""
            { "BIG": { "BIG01": "20260101", "BIG02": "INV-1" },
              "N1": [ { "N1": { "N101": "ST", "N102": "Care Center", "N103": "92", "N104": "55" }, "N4": { "N401": "Dayton", "N402": "OH", "N403": "45402" } } ],
              "IT1": [ { "IT1": { "IT101": "1", "IT102": "2", "IT103": "EA", "IT104": "10.00" } },
                       { "IT1": { "IT101": "2", "IT102": "1", "IT103": "EA", "IT104": "5.50" } } ],
              "TDS": { "TDS01": "2550" }, "CTT": { "CTT01": "2" } }
            """)!.AsObject();
        var text = X12Json.BuildInterchange([("810", body)], new X12EnvelopeOptions { SenderId = "ME", ReceiverId = "YOU" }, S, Next);
        var ic = X12Parser.Parse(text).Single();
        var v = X12Validator.Validate(ic, S);
        Assert.True(v.Issues.Count == 0, string.Join("\n", X12Ack.Describe(v)));
        Assert.Equal("IN", ic.Groups[0].Gs.E(1));
        Assert.Equal(7, ic.Groups[0].Transactions[0].Body.Count);   // BIG N1 N4 IT1 IT1 TDS CTT
    }

    [Fact]
    public void Rejects_non_x12_input()
    {
        Assert.Throws<X12ParseException>(() => X12Parser.Parse("hello"));
        Assert.Throws<X12ParseException>(() => X12Parser.Parse(""));
    }

    [Fact]
    public void Custom_delimiters_are_respected()
    {
        var text = "ISA|00|          |00|          |ZZ|A              |ZZ|B              |261027|2134|U|00401|000000001|0|P|^#GS|IN|A|B|20261027|2134|1|X|004010#ST|810|0001#BIG|20261027|X1#TDS|100#SE|4|0001#GE|1|1#IEA|1|000000001#";
        var ic = X12Parser.Parse(text).Single();
        Assert.Equal('|', ic.Delimiters.Element);
        Assert.Equal('#', ic.Delimiters.Segment);
        Assert.Equal("X1", ic.Groups[0].Transactions[0].Body[0].E(2));
    }
}
