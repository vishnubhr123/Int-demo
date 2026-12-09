using Engine.Formats.Edifact;
namespace Engine.Formats.X12.Tests;
/// <summary>EDIFACT message guides (ORDERS, ORDRSP, INVOIC, DESADV in D.96A and D.01B) and CONTRL with UCM/UCS/UCD. Made-up data only.</summary>
public class EdifactGuideTests
{
    private static string Wrap(string type, string version, string body)
    {
        var segs = body.Split('\'', StringSplitOptions.RemoveEmptyEntries).Length + 2;
        var rel = version[1..];
        return $"UNA:+.? 'UNB+UNOC:3+SENDER01:14+RECEIVER01:14+260105:0930+REF001'UNH+1+{type}:D:{rel}:UN'{body}UNT+{segs}+1'UNZ+1+REF001'";
    }
    private static (EdifactInterchange Ic, List<EdiIssue> Issues, EdiGuide? Guide) Check(string text)
    {
        var ic = EdifactParser.Parse(text).Single();
        var m = ic.Messages.Single();
        var g = EdiGuideRegistry.Default.For(m);
        return (ic, g is null ? [] : EdiGuideValidator.Validate(m, g, ic.Delimiters), g);
    }
    private const string Orders = "BGM+220+PO-1234+9'DTM+137:20260105:102'NAD+BY+5412345000013::9'NAD+SU+4012345500004::9'LIN+1++4000862141404:EN'QTY+21:10'PRI+AAA:12.50'LIN+2++4000862141411:EN'QTY+21:5'PRI+AAA:7.25'UNS+S'CNT+2:2'";
    private const string Ordrsp = "BGM+231+PO-1234-R+29'DTM+137:20260106:102'RFF+ON:PO-1234'NAD+BY+5412345000013::9'NAD+SU+4012345500004::9'LIN+1+5+4000862141404:EN'QTY+21:10'UNS+S'CNT+2:1'";
    private const string Invoic = "BGM+380+INV-77+9'DTM+137:20260110:102'RFF+ON:PO-1234'NAD+BY+5412345000013::9'NAD+SU+4012345500004::9'CUX+2:EUR:4'LIN+1++4000862141404:EN'QTY+47:10'MOA+203:125.00'PRI+AAA:12.50'UNS+S'CNT+2:1'MOA+77:148.75'TAX+7+VAT+++:::19+S'MOA+124:23.75'";
    private const string Desadv = "BGM+351+DES-55+9'DTM+137:20260107:102'DTM+11:20260107:102'RFF+ON:PO-1234'NAD+SU+4012345500004::9'NAD+DP+5412345000020::9'CPS+1'PAC+2++CT'LIN+1++4000862141404:EN'QTY+12:10'CNT+2:1'";

    [Theory]
    [InlineData("ORDERS", Orders)]
    [InlineData("ORDRSP", Ordrsp)]
    [InlineData("INVOIC", Invoic)]
    [InlineData("DESADV", Desadv)]
    public void Correct_messages_pass_in_both_directory_versions(string type, string body)
    {
        foreach (var v in new[] { "D96A", "D01B" })
        {
            var (_, issues, g) = Check(Wrap(type, v, body));
            Assert.NotNull(g);
            Assert.True(issues.Count == 0, $"{type} {v}: " + string.Join(" | ", issues.Select(i => $"#{i.SegmentPosition} {i.SegmentId} {i.Code}: {i.Message}")));
        }
        Assert.Null(Check(Wrap(type, "D93A", body)).Guide);   // other directories: base checks only
    }

    public static IEnumerable<object[]> Broken() =>
    [
        ["orders-no-bgm", "ORDERS", Orders.Replace("BGM+220+PO-1234+9'", ""), 13, "BGM"],
        ["orders-bad-date", "ORDERS", Orders.Replace("137:20260105:102", "137:20261305:102"), 12, "DTM"],
        ["orders-out-of-place", "ORDERS", Orders.Replace("UNS+S'", "UNS+S'BGM+220+X+9'"), 15, "BGM"],
        ["orders-bad-section", "ORDERS", Orders.Replace("UNS+S'", "UNS+X'"), 12, "UNS"],
        ["orders-count", "ORDERS", Orders.Replace("CNT+2:2'", "CNT+2:3'"), 12, "CNT"],
        ["orders-quantity-not-numeric", "ORDERS", Orders.Replace("QTY+21:5'", "QTY+21:five'"), 37, "QTY"],
        ["orders-two-bgm", "ORDERS", Orders.Replace("BGM+220+PO-1234+9'", "BGM+220+PO-1234+9'BGM+220+PO-1235+9'"), 35, "BGM"],
        ["invoic-no-summary-amount", "INVOIC", Invoic.Replace("MOA+77:148.75'TAX+7+VAT+++:::19+S'MOA+124:23.75'", ""), 13, "MOA"],
        ["invoic-bad-currency", "INVOIC", Invoic.Replace("CUX+2:EUR:4", "CUX+2:EURO:4"), 12, "CUX"],
        ["desadv-no-cps", "DESADV", Desadv.Replace("CPS+1'PAC+2++CT'LIN+1++4000862141404:EN'QTY+12:10'", ""), 13, "CPS"],
        ["ordrsp-no-uns", "ORDRSP", Ordrsp.Replace("UNS+S'", ""), 13, "UNS"],
    ];

    [Theory]
    [MemberData(nameof(Broken))]
    public void Each_broken_message_is_caught_with_its_CONTRL_code(string name, string type, string body, int code, string segment)
    {
        foreach (var v in new[] { "D96A", "D01B" })
        {
            var (_, issues, _) = Check(Wrap(type, v, body));
            Assert.True(issues.Any(i => i.Code == code && i.SegmentId == segment), $"{name} {v}: expected {code} on {segment}; got " + string.Join(" | ", issues.Select(i => $"#{i.SegmentPosition} {i.SegmentId} {i.Code}: {i.Message}")));
        }
    }

    [Fact]
    public void CONTRL_reports_the_message_the_segment_position_and_the_element()
    {
        // the repository sample has "7+tax" as a price: not a number
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !Directory.Exists(Path.Combine(dir.FullName, "samples", "edifact"))) dir = dir.Parent;
        var text = File.ReadAllText(Path.Combine(dir!.FullName, "samples", "edifact", "ORDERS-D96A.edi"));
        var (ic, issues, _) = Check(text);
        var price = Assert.Single(issues);
        Assert.Equal((11, "PRI", 1, 2, 37), (price.SegmentPosition, price.SegmentId, price.Element, price.Component, price.Code));
        var contrl = EdiGuideValidator.BuildContrl(ic, EdifactParser.Validate(ic), new Dictionary<string, List<EdiIssue>> { ["1"] = issues }, "C0001", new DateTime(2026, 1, 5, 10, 0, 0));
        Assert.Contains("UCI+REF001+SENDER01:14+RECEIVER01:14+7'", contrl);
        Assert.Contains("UCM+1+ORDERS:D:96A:UN+4'", contrl);
        Assert.Contains("UCS+11'UCD+37+1:2'", contrl);
        Assert.Contains("UNT+6+1'", contrl);   // UNH UCI UCM UCS UCD UNT
        // the CONTRL is itself a readable EDIFACT interchange
        var back = EdifactParser.Parse(contrl).Single();
        Assert.Empty(EdifactParser.Validate(back));
        Assert.Equal("CONTRL", back.Messages.Single().Type);
    }
}
