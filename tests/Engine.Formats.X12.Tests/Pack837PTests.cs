using System.Text.Json;
using Engine.Formats.X12;
using Engine.Formats.X12.Guides;
namespace Engine.Formats.X12.Tests;
/// <summary>
/// The 837P starter pack (005010X222A1) on made-up claims: no real patient, member or provider data (the NPI is the
/// public CMS example 1234567893). Each broken file breaks one rule. When NB_ORACLE_OUT is set the files and our verdicts
/// are written there; tests/oracle/claims_oracle.py then compares them with pyx12.
/// </summary>
public class Pack837PTests
{
    private const string Isa = "ISA*00*          *00*          *ZZ*TGJ23          *ZZ*66783JJT       *260102*1200*^*00501*000000001*0*T*:~";
    public const string Head = "BHT*0019*00*0123*20260102*1200*CH~NM1*41*2*TEST SUBMITTER*****46*TGJ23~PER*IC*JERRY*TE*3055552222~NM1*40*2*TEST RECEIVER*****46*66783JJT~"
        + "HL*1**20*1~NM1*85*2*TEST CLINIC*****XX*1234567893~N3*123 MAIN ST~N4*ANYTOWN*PA*174091234~REF*EI*123456789~";
    public const string Claim = "CLM*PCN001*100***11:B:1*Y*A*Y*Y~HI*ABK:J449~LX*1~SV1*HC:99213*100*UN*1***1~DTP*472*D8*20260101~";
    /// <summary>The subscriber is the patient.</summary>
    public const string Self = Head + "HL*2*1*22*0~SBR*P*18*******CI~NM1*IL*1*DOE*JANE****MI*M12345~N3*456 OAK ST~N4*ANYTOWN*PA*174091234~DMG*D8*19800101*F~NM1*PR*2*TEST PAYER*****PI*12345~" + Claim;
    /// <summary>The patient is the subscriber's child.</summary>
    public const string Child = Head + "HL*2*1*22*1~SBR*P********CI~NM1*IL*1*DOE*JOHN****MI*M12345~NM1*PR*2*TEST PAYER*****PI*12345~"
        + "HL*3*2*23*0~PAT*19~NM1*QC*1*DOE*JIMMY~N3*456 OAK ST~N4*ANYTOWN*PA*174091234~DMG*D8*20150101*M~" + Claim;

    public static string File(string body)
    {
        var n = body.Split('~', StringSplitOptions.RemoveEmptyEntries).Length + 2;
        return Isa + "GS*HC*TGJ23*66783JJT*20260102*1200*1*X*005010X222A1~ST*837*0001*005010X222A1~" + body + $"SE*{n}*0001~GE*1*1~IEA*1*000000001~";
    }

    private static readonly RulePack Pack = GuideRegistry.Default.Resolve("005010X222A1") ?? throw new InvalidOperationException("837P pack not embedded");
    private static readonly CompiledGuide Guide = new(Pack);

    public static List<X12Issue> Errors(string body)
    {
        var ic = X12Parser.Parse(File(body)).Single();
        var r = new X12ValidationResult();
        IgValidator.Validate(ic, r, (g, t) => GuideRegistry.Default.ForTransaction(t.SetId, t.St.E(3), g.Gs.E(8)) is { } p ? new CompiledGuide(p) : null);
        return r.Issues.Where(i => i.IsError).ToList();
    }

    public static IEnumerable<object[]> Broken() =>
    [
        ["bad-npi", Self.Replace("1234567893", "1234567890"), "I12", "2010AA"],
        ["no-tax-id", Self.Replace("REF*EI*123456789~", ""), "3", "2010AA"],
        ["zip-5", Self.Replace("N4*ANYTOWN*PA*174091234~REF*EI", "N4*ANYTOWN*PA*17409~REF*EI"), "I12", "2010AA"],
        ["patient-loop-when-self", Self.Replace("NM1*PR*2*TEST PAYER*****PI*12345~", "NM1*PR*2*TEST PAYER*****PI*12345~HL*3*2*23*0~PAT*19~NM1*QC*1*DOE*JIM~N3*1 ELM ST~N4*ANYTOWN*PA*174091234~DMG*D8*20150101*M~").Replace("HL*2*1*22*0", "HL*2*1*22*1"), "I9", "2000C"],
        ["replacement-without-f8", Self.Replace("11:B:1", "11:B:7"), "I6", "2300"],
        ["no-service-date", Self.Replace("DTP*472*D8*20260101~", ""), "3", "2400"],
        ["bad-bht06", Self.Replace("1200*CH~", "1200*ZZ~"), "I6", null!],
        ["bad-claim-filing", Self.Replace("*******CI~", "*******XX~"), "I6", "2000B"],
        ["bad-hl-parent", Self.Replace("HL*2*1*22*0", "HL*2*5*22*0"), "I12", "2000B"],
        ["no-payer", Self.Replace("NM1*PR*2*TEST PAYER*****PI*12345~", ""), "I7", "2010BB"],
    ];

    [Fact]
    public void The_pack_loads_with_coverage_and_is_found_from_st03()
    {
        Assert.Equal("837", Pack.Set);
        Assert.NotEmpty(Pack.Covered);
        Assert.NotEmpty(Pack.NotCovered);
        Assert.Same(Pack, GuideRegistry.Default.ForTransaction("837", "005010X222A1", "005010X222A1"));
    }

    [Theory]
    [InlineData("self")]
    [InlineData("child")]
    public void Correct_claims_have_no_errors(string which)
    {
        var body = which == "self" ? Self : Child;
        var errors = Errors(body);
        Oracle.WriteClaim("837p-ok-" + which, File(body), errors);
        Assert.True(errors.Count == 0, string.Join(" | ", errors.Select(e => $"{e.LoopPath} {e.ImplementationCode}: {e.Message}")));
    }

    [Theory]
    [MemberData(nameof(Broken))]
    public void Each_broken_claim_is_caught_with_its_loop_and_code(string name, string body, string code, string? loop)
    {
        var errors = Errors(body);
        Oracle.WriteClaim("837p-" + name, File(body), errors);
        Assert.True(errors.Any(e => (e.ImplementationCode == code || e.Code.ToString() == code) && (loop is null || e.LoopId == loop || (e.LoopPath ?? "").Contains(loop))),
            $"{name}: expected {code} in {loop}; got " + string.Join(" | ", errors.Select(e => $"{e.LoopPath} {e.ImplementationCode}/{e.Code}: {e.Message}")));
    }

    [Fact]
    public void Five_thousand_claims_validate_quickly()
    {
        var sb = new System.Text.StringBuilder(Head);
        for (var i = 0; i < 5000; i++)
            sb.Append($"HL*{i + 2}*1*22*0~SBR*P*18*******CI~NM1*IL*1*DOE*JANE****MI*M{i:00000}~N3*456 OAK ST~N4*ANYTOWN*PA*174091234~DMG*D8*19800101*F~NM1*PR*2*TEST PAYER*****PI*12345~")
              .Append(Claim.Replace("PCN001", $"PCN{i:00000}"));
        var text = File(sb.ToString());
        var before = GC.GetTotalMemory(true);
        var sw = System.Diagnostics.Stopwatch.StartNew();
        var ic = X12Parser.Parse(text).Single();
        var r = X12Validator.Validate(ic, X12Schemas.Default);
        IgValidator.Validate(ic, r, (_, _) => Guide);
        sw.Stop();
        var mb = (GC.GetTotalMemory(false) - before) / 1024 / 1024;
        Assert.DoesNotContain(r.Issues, i => i.IsError && i.Source is "pack");
        System.IO.File.WriteAllText(Path.Combine(Path.GetTempPath(), "nb-837p-perf.txt"), $"{text.Length / 1024 / 1024.0:F1} MB, 5000 claims, {sw.ElapsedMilliseconds} ms, {mb} MB managed growth");
        Assert.True(sw.Elapsed < TimeSpan.FromSeconds(10), $"took {sw.ElapsedMilliseconds} ms");
    }
}

