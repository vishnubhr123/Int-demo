using Engine.Formats.X12;
using Engine.Formats.X12.Guides;
namespace Engine.Formats.X12.Tests;
/// <summary>270/271, 276/277 and 846 packs on made-up files (no real member or provider data; the NPI is the public CMS example).</summary>
public class PackHealthTests
{
    private static string File(string fid, string gs08, string st, string body, string isaVer = "00501")
    {
        var n = body.Split('~', StringSplitOptions.RemoveEmptyEntries).Length + 2;
        var st03 = gs08.StartsWith("005010X") ? "*" + gs08 : "";
        return $"ISA*00*          *00*          *ZZ*SENDER         *ZZ*RECEIVER       *260102*1200*^*{isaVer}*000000001*0*T*:~GS*{fid}*SENDER*RECEIVER*20260102*1200*1*X*{gs08}~ST*{st}*0001{st03}~{body}SE*{n}*0001~GE*1*1~IEA*1*000000001~";
    }
    private static List<X12Issue> Errors(string text, string name)
    {
        var ic = X12Parser.Parse(text).Single();
        var r = new X12ValidationResult();
        var used = new List<string>();
        IgValidator.Validate(ic, r, (g, t) => { var p = GuideRegistry.Default.ForTransaction(t.SetId, t.St.E(3), g.Gs.E(8)); if (p is null) return null; used.Add(p.Set); return new CompiledGuide(p); });
        Assert.Single(used);
        var errors = r.Issues.Where(i => i.IsError).ToList();
        Oracle.WriteClaim(name, text, errors);
        return errors;
    }

    private const string Hl270 = "HL*1**20*1~NM1*PR*2*TEST PAYER*****PI*12345~HL*2*1*21*1~NM1*1P*2*TEST CLINIC*****XX*1234567893~HL*3*2*22*0~";
    private const string E270 = "BHT*0022*13*10001234*20260102*1319~" + Hl270 + "TRN*1*93175-012547*9877281234~NM1*IL*1*DOE*JANE****MI*M12345~DMG*D8*19800101*F~DTP*291*D8*20260102~EQ*30~";
    private const string E271 = "BHT*0022*11*10001234*20260102*1319~" + Hl270 + "TRN*2*93175-012547*9877281234~NM1*IL*1*DOE*JANE****MI*M12345~DMG*D8*19800101*F~DTP*346*D8*20260101~EB*1**30**GOLD PLAN~EB*C*IND*30***23*500~";
    private const string Hl276 = "HL*1**20*1~NM1*PR*2*TEST PAYER*****PI*12345~HL*2*1*21*1~NM1*41*2*TEST CLINIC*****46*X67E~HL*3*2*19*1~NM1*1P*2*TEST CLINIC*****XX*1234567893~HL*4*3*22*0~";
    private const string E276 = "BHT*0010*13*ABC276XXX*20260102*1425~" + Hl276 + "DMG*D8*19800101~NM1*IL*1*DOE*JANE****MI*M12345~TRN*1*ABCXYZ1~REF*EJ*PCN001~AMT*T3*100~DTP*472*RD8*20260101-20260101~";
    private const string E277 = "BHT*0010*08*ABC276XXX*20260102*1425*DG~" + Hl276 + "NM1*IL*1*DOE*JANE****MI*M12345~TRN*2*ABCXYZ1~STC*A1:20*20260102**100~REF*EJ*PCN001~DTP*472*RD8*20260101-20260101~";
    private const string E846 = "BIA*00*MM*INV1*20260102~N1*SU*TEST SUPPLIER*92*S1~LIN**VN*ITEM1*UP*012345678905~PID*F****WIDGET~QTY*33*100*EA~LIN**VN*ITEM2~QTY*33*5*EA~CTT*2~";

    public static IEnumerable<object[]> Cases() =>
    [
        // name, functional id, GS08, set, body, ISA version, expected code (null = no errors), expected loop
        ["270-ok", "HS", "005010X279A1", "270", E270, "00501", null!, null!],
        ["270-bad-birth-date", "HS", "005010X279A1", "270", E270.Replace("19800101", "19801340"), "00501", "I12", "2100C"],
        ["270-no-subscriber", "HS", "005010X279A1", "270", E270.Replace("NM1*IL*1*DOE*JANE****MI*M12345~", ""), "00501", "I7", "2100C"],
        ["271-ok", "HB", "005010X279A1", "271", E271, "00501", null!, null!],
        ["271-bad-eb01", "HB", "005010X279A1", "271", E271.Replace("EB*1**30", "EB*Z**30"), "00501", "I6", "2110C"],
        ["271-bad-aaa", "HB", "005010X279A1", "271", E271.Replace("MI*M12345~DMG", "MI*M12345~AAA*Y**ZZ*C~DMG"), "00501", "I6", "2100C"],
        ["276-ok", "HR", "005010X212", "276", E276, "00501", null!, null!],
        ["276-bad-trn01", "HR", "005010X212", "276", E276.Replace("TRN*1*", "TRN*3*"), "00501", "I6", "2200D"],
        ["276-no-subscriber", "HR", "005010X212", "276", E276.Replace("NM1*IL*1*DOE*JANE****MI*M12345~", ""), "00501", "I7", "2100D"],
        ["277-ok", "HN", "005010X212", "277", E277, "00501", null!, null!],
        ["277-bad-status-date", "HN", "005010X212", "277", E277.Replace("STC*A1:20*20260102", "STC*A1:20*20261340"), "00501", "I12", "2200D"],
        ["277-no-status", "HN", "005010X212", "277", E277.Replace("STC*A1:20*20260102**100~", ""), "00501", "3", "2200D"],
        ["846-ok", "IB", "004010", "846", E846, "00401", null!, null!],
        ["846-bad-product-qualifier", "IB", "004010", "846", E846.Replace("LIN**VN*ITEM2", "LIN**XX*ITEM2"), "00401", "I6", "LIN"],
        ["846-bad-quantity-qualifier", "IB", "004010", "846", E846.Replace("QTY*33*5*EA", "QTY*ZZ*5*EA"), "00401", "I6", "QTY"],
    ];

    [Theory]
    [MemberData(nameof(Cases))]
    public void Pack_accepts_the_good_file_and_catches_each_broken_one(string name, string fid, string gs08, string set, string body, string isaVer, string? code, string? loop)
    {
        var text = File(fid, gs08, set, body, isaVer);
        if (isaVer == "00401") text = text.Replace("*^*00401*", "*U*00401*");
        var errors = Errors(text, name);
        if (code is null) Assert.True(errors.Count == 0, name + ": " + string.Join(" | ", errors.Select(e => $"{e.LoopPath} {e.ImplementationCode}/{e.Code}: {e.Message}")));
        else Assert.True(errors.Any(e => (e.ImplementationCode == code || e.Code.ToString() == code) && (e.LoopId == loop || (e.LoopPath ?? "").Contains(loop!))),
            $"{name}: expected {code} in {loop}; got " + string.Join(" | ", errors.Select(e => $"{e.LoopPath} {e.ImplementationCode}/{e.Code}: {e.Message}")));
    }

    [Fact]
    public void Guides_that_cover_two_sets_resolve_per_set()
    {
        Assert.Equal("270", GuideRegistry.Default.Resolve("005010X279A1", "270")!.Set);
        Assert.Equal("271", GuideRegistry.Default.Resolve("005010X279A1", "271")!.Set);
        Assert.Equal("277", GuideRegistry.Default.ForTransaction("277", "005010X212", "005010X212")!.Set);
        Assert.Equal("846", GuideRegistry.Default.ForTransaction("846", null, "004010")!.Set);
        Assert.Null(GuideRegistry.Default.ForTransaction("850", null, "004010"));
    }
}
