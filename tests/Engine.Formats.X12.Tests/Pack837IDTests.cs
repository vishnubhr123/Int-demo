using Engine.Formats.X12;
using Engine.Formats.X12.Guides;
namespace Engine.Formats.X12.Tests;
/// <summary>
/// The 837I (005010X223A2) and 837D (005010X224A2) starter packs on made-up claims (no real patient, member or provider
/// data; the NPI is the public CMS example 1234567893). Each broken file breaks one rule.
/// </summary>
public class Pack837IDTests
{
    private const string Isa = "ISA*00*          *00*          *ZZ*TGJ23          *ZZ*66783JJT       *260102*1200*^*00501*000000001*0*T*:~";
    private static string Self(string claim) => Pack837PTests.Head + "HL*2*1*22*0~SBR*P*18*******CI~NM1*IL*1*DOE*JANE****MI*M12345~N3*456 OAK ST~N4*ANYTOWN*PA*174091234~DMG*D8*19800101*F~NM1*PR*2*TEST PAYER*****PI*12345~" + claim;
    private static string Child(string claim) => Pack837PTests.Head + "HL*2*1*22*1~SBR*P********CI~NM1*IL*1*DOE*JOHN****MI*M12345~NM1*PR*2*TEST PAYER*****PI*12345~"
        + "HL*3*2*23*0~PAT*19~NM1*QC*1*DOE*JIMMY~N3*456 OAK ST~N4*ANYTOWN*PA*174091234~DMG*D8*20150101*M~" + claim;
    public const string InstClaim = "CLM*PCN001*500***11:A:1**A*Y*Y~DTP*434*RD8*20260101-20260102~CL1*1*7*01~HI*ABK:J449~HI*ABF:R509~NM1*71*1*DOC*JOHN****XX*1234567893~"
        + "LX*1~SV2*0450*HC:99283*500*UN*1~DTP*472*D8*20260101~";
    public const string DentClaim = "CLM*PCN001*150***11:B:1*Y*A*Y*Y~NM1*82*1*SMILE*ANNA****XX*1234567893~LX*1~SV3*AD:D0120*150****1~TOO*JP*3*O~DTP*472*D8*20260101~";
    public static string File(string guide, string body)
    {
        var n = body.Split('~', StringSplitOptions.RemoveEmptyEntries).Length + 2;
        return Isa + $"GS*HC*TGJ23*66783JJT*20260102*1200*1*X*{guide}~ST*837*0001*{guide}~" + body + $"SE*{n}*0001~GE*1*1~IEA*1*000000001~";
    }
    public static List<X12Issue> Errors(string guide, string body)
    {
        var ic = X12Parser.Parse(File(guide, body)).Single();
        var r = new X12ValidationResult();
        IgValidator.Validate(ic, r, (g, t) => GuideRegistry.Default.ForTransaction(t.SetId, t.St.E(3), g.Gs.E(8)) is { } p ? new CompiledGuide(p) : null);
        return r.Issues.Where(i => i.IsError).ToList();
    }
    private static string Show(List<X12Issue> errors) => string.Join(" | ", errors.Select(e => $"{e.LoopPath} {e.ImplementationCode}/{e.Code}: {e.Message}"));

    [Theory]
    [InlineData("005010X223A2", "837", "Institutional")]
    [InlineData("005010X224A2", "837", "Dental")]
    public void The_packs_load_with_coverage_and_are_found_from_st03(string guide, string set, string title)
    {
        var pack = GuideRegistry.Default.Resolve(guide) ?? throw new InvalidOperationException(guide + " not embedded");
        Assert.Equal(set, pack.Set);
        Assert.Contains(title, pack.Title);
        Assert.NotEmpty(pack.Covered);
        Assert.NotEmpty(pack.NotCovered);
        Assert.Same(pack, GuideRegistry.Default.ForTransaction("837", guide, guide));
    }

    [Theory]
    [InlineData("837i-ok-self", "005010X223A2", InstClaim, true)]
    [InlineData("837i-ok-child", "005010X223A2", InstClaim, false)]
    [InlineData("837d-ok-self", "005010X224A2", DentClaim, true)]
    [InlineData("837d-ok-child", "005010X224A2", DentClaim, false)]
    public void Correct_claims_have_no_errors(string name, string guide, string claim, bool self)
    {
        var body = self ? Self(claim) : Child(claim);
        var errors = Errors(guide, body);
        Oracle.WriteClaim(name, File(guide, body), errors);
        Assert.True(errors.Count == 0, Show(errors));
    }

    public static IEnumerable<object[]> Broken() =>
    [
        ["837i-no-statement-dates", "005010X223A2", Self(InstClaim.Replace("DTP*434*RD8*20260101-20260102~", "")), "3", "2300"],
        ["837i-bad-revenue-code", "005010X223A2", Self(InstClaim.Replace("SV2*0450*", "SV2*45*")), "I12", "2400"],
        ["837i-professional-qualifier", "005010X223A2", Self(InstClaim.Replace("11:A:1", "11:B:1")), "I6", "2300"],
        ["837i-no-principal-diagnosis", "005010X223A2", Self(InstClaim.Replace("HI*ABK:J449~", "")), "I6", "2300"],
        ["837i-bad-attending-npi", "005010X223A2", Self(InstClaim.Replace("DOC*JOHN****XX*1234567893", "DOC*JOHN****XX*1234567890")), "I12", "2310A"],
        ["837i-bad-unit", "005010X223A2", Self(InstClaim.Replace("*500*UN*1~", "*500*MJ*1~")), "I6", "2400"],
        ["837i-replacement-without-f8", "005010X223A2", Self(InstClaim.Replace("11:A:1", "11:A:7")), "I6", "2300"],
        ["837d-bad-tooth", "005010X224A2", Self(DentClaim.Replace("TOO*JP*3*O", "TOO*JP*33*O")), "I6", "2400"],
        ["837d-cdt-form", "005010X224A2", Self(DentClaim.Replace("AD:D0120", "AD:99213")), "I12", "2400"],
        ["837d-not-ada-qualifier", "005010X224A2", Self(DentClaim.Replace("AD:D0120", "HC:D0120")), "I6", "2400"],
        ["837d-bad-surface", "005010X224A2", Self(DentClaim.Replace("TOO*JP*3*O", "TOO*JP*3*Z")), "I6", "2400"],
        ["837d-bad-rendering-npi", "005010X224A2", Self(DentClaim.Replace("ANNA****XX*1234567893", "ANNA****XX*1234567890")), "I12", "2310B"],
        ["837d-patient-loop-when-self", "005010X224A2", Self(DentClaim).Replace("NM1*PR*2*TEST PAYER*****PI*12345~", "NM1*PR*2*TEST PAYER*****PI*12345~HL*3*2*23*0~PAT*19~NM1*QC*1*DOE*JIM~N3*1 ELM ST~N4*ANYTOWN*PA*174091234~DMG*D8*20150101*M~").Replace("HL*2*1*22*0", "HL*2*1*22*1"), "I9", "2000C"],
    ];

    [Theory]
    [MemberData(nameof(Broken))]
    public void Each_broken_claim_is_caught_with_its_loop_and_code(string name, string guide, string body, string code, string loop)
    {
        var errors = Errors(guide, body);
        Oracle.WriteClaim(name, File(guide, body), errors);
        Assert.True(errors.Any(e => (e.ImplementationCode == code || e.Code.ToString() == code) && (e.LoopId == loop || (e.LoopPath ?? "").Contains(loop))),
            $"{name}: expected {code} in {loop}; got " + Show(errors));
    }

    [Fact]
    public void A_dental_claim_is_not_checked_against_the_professional_guide()
    {
        // the 837D body under the 837P guide: SV3 and TOO are not in 837P, so it does not pass by accident
        var errors = Pack837PTests.Errors(Self(DentClaim));
        Assert.NotEmpty(errors);
    }
}
