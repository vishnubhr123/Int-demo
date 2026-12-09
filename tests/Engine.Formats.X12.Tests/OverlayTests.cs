using Engine.Formats.X12;
using Engine.Formats.X12.Guides;
namespace Engine.Formats.X12.Tests;
/// <summary>Partner overlays (companion guides) on the 837P pack: they tighten, and anything that would loosen the guide is refused.</summary>
public class OverlayTests
{
    private static readonly RulePack Pack = GuideRegistry.Default.Resolve("005010X222A1")!;
    private static List<X12Issue> Run(string overlayJson, string body)
    {
        var guide = GuideOverlays.Apply(Pack, GuideOverlays.Parse(overlayJson));
        var ic = X12Parser.Parse(Pack837PTests.File(body)).Single();
        var r = new X12ValidationResult();
        IgValidator.Validate(ic, r, (_, _) => guide);
        return r.Issues.Where(i => i.IsError).ToList();
    }
    private const string Tight = """
        {
          "guide": "005010X222A1", "name": "Test payer companion guide",
          "rules": [ { "id": "PAYER.2300.REF.G1", "path": "2000A/2000B/2300/REF*G1", "usage": "R", "text": "This payer needs the prior authorization number (REF*G1) on every claim." } ],
          "elements": [
            { "path": "2300/CLM/05-1", "codes": ["11", "22"], "text": "This payer takes office (11) and outpatient (22) claims only." },
            { "path": "2010BA/NM1/09", "pattern": "M\\d{5}", "text": "Member ids are M plus 5 digits." }
          ],
          "codeLists": { "CLAIM_FILING": ["CI", "HM"] }
        }
        """;

    [Fact]
    public void An_overlay_adds_rules_narrows_codes_and_adds_patterns_and_its_issues_say_overlay()
    {
        // the base claim has no REF*G1: the overlay rule fires, the rest passes
        var errors = Run(Tight, Pack837PTests.Self);
        var g1 = Assert.Single(errors);
        Assert.Equal("overlay", g1.Source);
        Assert.Equal("PAYER.2300.REF.G1", g1.RuleId);
        var withRef = Pack837PTests.Self.Replace("HI*ABK:J449~", "REF*G1*AUTH123~HI*ABK:J449~");
        var left = Run(Tight, withRef); Assert.True(left.Count == 0, string.Join(" | ", left.Select(x => $"{x.LoopPath} {x.RuleId} {x.Message}")));
        // place of service 21 is allowed by the guide but not by this payer
        var pos = Run(Tight, withRef.Replace("11:B:1", "21:B:1"));
        var e = Assert.Single(pos);
        Assert.Equal("overlay", e.Source);
        Assert.Equal("I6", e.ImplementationCode);
        Assert.Contains("office (11)", e.Message);
        // member id pattern, and a narrowed code list
        Assert.Contains(Run(Tight, withRef.Replace("MI*M12345", "MI*X99")), i => i.Source == "overlay" && i.ImplementationCode == "I12");
        Assert.Contains(Run(Tight, withRef.Replace("*******CI~", "*******MB~")), i => i.ImplementationCode == "I6");
        // without the overlay the same claim is fine
        Assert.Empty(Pack837PTests.Errors(withRef.Replace("11:B:1", "21:B:1")));
    }

    [Theory]
    [InlineData("""{ "path": "2300/CLM/01", "usage": "S" }""", "requires this element")]
    [InlineData("""{ "path": "2010CA/NM1/09", "usage": "S" }""", "not used")]
    [InlineData("""{ "path": "BHT/06", "codes": ["CH", "ZZ"] }""", "ZZ would be allowed")]
    [InlineData("""{ "path": "2300/CLM/01", "maxLength": 50 }""", "longer than the guide's 38")]
    [InlineData("""{ "path": "2010AA/NM1/09", "check": "date" }""", "already checks this as npi")]
    [InlineData("""{ "path": "2300/XYZ/01", "codes": ["1"] }""", "no such segment")]
    public void Anything_that_would_loosen_the_guide_is_refused_with_a_reason(string element, string reason)
    {
        var json = $$"""{ "guide": "005010X222A1", "elements": [ {{element}} ] }""";
        var ex = Assert.Throws<OverlayException>(() => GuideOverlays.Apply(Pack, GuideOverlays.Parse(json)));
        Assert.Contains(ex.Problems, p => p.Contains(reason));
    }

    [Fact]
    public void A_code_list_cannot_widen_and_rules_must_name_a_real_path()
    {
        var wider = """{ "guide": "005010X222A1", "codeLists": { "CLAIM_FILING": ["CI", "QQ"] } }""";
        Assert.Contains(Assert.Throws<OverlayException>(() => GuideOverlays.Apply(Pack, GuideOverlays.Parse(wider))).Problems, p => p.Contains("QQ"));
        var badPath = """{ "guide": "005010X222A1", "rules": [ { "id": "X.1", "path": "2000A/9999", "usage": "R" } ] }""";
        Assert.Throws<OverlayException>(() => GuideOverlays.Apply(Pack, GuideOverlays.Parse(badPath)));
        var other = """{ "guide": "005010X223A2" }""";
        Assert.Throws<OverlayException>(() => GuideOverlays.Apply(Pack, GuideOverlays.Parse(other)));
    }

    [Fact]
    public void Partner_matching_uses_every_filled_field()
    {
        var p = new OverlayPartner { IsaReceiver = "66783JJT", GsSender = "TGJ23" };
        Assert.True(p.Matches("TGJ23          ", "66783JJT       ", "TGJ23", "66783JJT", ""));
        Assert.False(p.Matches("TGJ23", "OTHER", "TGJ23", "66783JJT", ""));
        Assert.False(p.Matches("TGJ23", "66783JJT", "OTHER", "66783JJT", ""));
        Assert.True(new OverlayPartner { As2Id = "PAYER-AS2" }.Matches("A", "B", "C", "D", "payer-as2"));
        Assert.False(new OverlayPartner().Matches("A", "B", "C", "D", ""));   // an overlay must name its partner
    }
}
