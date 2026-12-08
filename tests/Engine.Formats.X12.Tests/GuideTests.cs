using Engine.Formats.X12;
using Engine.Formats.X12.Guides;
namespace Engine.Formats.X12.Tests;
/// <summary>Rule packs: loading with precise errors, versions, loop structure, HL hierarchy, element rules and situational rules. Made-up data.</summary>
public class GuideTests
{
    // a small guide shaped like an 837: a submitter loop, HL levels 20 > 22, a claim with a situational rule
    private const string Pack = """
    {
      "guide": "TEST-837", "version": "1.0", "set": "837", "functionalId": "HC", "title": "Test claim",
      "segmentDefs": { "BHT": { "elements": 6 }, "SBR": { "elements": 9 }, "CLM": { "elements": 20 }, "PAT": { "elements": 9 }, "HI": { "elements": 12 } },
      "codeLists": { "BHT01": ["0019"] },
      "externalCodeLists": ["ICD10"],
      "items": [
        { "seg": "BHT", "usage": "R", "elements": [ { "pos": 1, "ref": 1005, "usage": "R", "codeList": "BHT01" }, { "pos": 4, "usage": "R", "check": "date" } ] },
        { "loop": "1000A", "usage": "R", "items": [
          { "seg": "NM1", "usage": "R", "variant": { "NM101": ["41"] }, "elements": [ { "pos": 2, "ref": 1065, "usage": "R", "codes": ["1", "2"] } ], "syntax": ["P0809"] },
          { "seg": "PER", "usage": "R", "max": 2 } ] },
        { "loop": "2000A", "usage": "R", "max": "unbounded", "hl": { "level": "20", "parents": [] }, "items": [
          { "seg": "HL", "usage": "R", "variant": { "HL03": ["20"] } },
          { "loop": "2010AA", "usage": "R", "items": [
            { "seg": "NM1", "usage": "R", "variant": { "NM101": ["85"] }, "elements": [ { "pos": 9, "ref": 67, "usage": "R", "check": "npi" } ] },
            { "seg": "N3", "usage": "S" },
            { "seg": "REF", "usage": "N", "variant": { "REF01": ["SY"] } } ] } ] },
        { "loop": "2000B", "usage": "R", "max": "unbounded", "hl": { "level": "22", "parents": ["20"] }, "items": [
          { "seg": "HL", "usage": "R", "variant": { "HL03": ["22"] } },
          { "seg": "SBR", "usage": "R", "elements": [ { "pos": 1, "usage": "R", "codes": ["P", "S", "T"] } ] },
          { "seg": "PAT", "usage": "S" },
          { "loop": "2300", "usage": "S", "max": 100, "items": [
            { "seg": "CLM", "usage": "R", "elements": [ { "pos": 2, "usage": "R", "check": "amount" }, { "pos": 7, "usage": "S", "pattern": "[AY]" } ] },
            { "seg": "HI", "usage": "S", "elements": [ { "pos": 1, "sub": 2, "codeList": "ICD10" } ] } ] } ] }
      ],
      "rules": [
        { "id": "T.PAT", "path": "2000B/PAT", "usage": "R", "when": { "element": "SBR02", "absent": true }, "text": "Patient information is required when the subscriber is not the patient." },
        { "id": "T.N3", "path": "2000A/2010AA/N3", "usage": "N", "when": { "segmentPresent": "HL", "and": [ { "element": "HL04", "eq": "0" } ] } }
      ]
    }
    """;
    private static readonly CompiledGuide Guide = new(RulePackLoader.Load(Pack, "test.json"));
    private const string Isa = "ISA*00*          *00*          *ZZ*SUBMITTER      *ZZ*PAYER          *260102*0304*^*00501*000000001*0*T*:~";

    private static List<X12Issue> Run(string body)
    {
        var text = Isa + "GS*HC*SUBMITTER*PAYER*20260102*0304*1*X*TEST-837~ST*837*0001*TEST-837~" + body + "SE*" + (body.Split('~', StringSplitOptions.RemoveEmptyEntries).Length + 2) + "*0001~GE*1*1~IEA*1*000000001~";
        var ic = X12Parser.Parse(text).Single();
        var r = new X12ValidationResult();
        IgValidator.Validate(ic, r, (_, _) => Guide);
        return r.Issues;
    }
    private const string Good = "BHT*0019*00*REF1*20260102~NM1*41*2*SUBMITTER*****46*S1~PER*IC*NAME~HL*1**20*1~NM1*85*2*CLINIC*****XX*1234567893~HL*2*1*22*0~SBR*P*18~CLM*PCN1*100.50*****A~";

    [Fact]
    public void A_correct_claim_has_no_issues()
    {
        var issues = Run(Good);
        Assert.True(issues.All(i => !i.IsError), string.Join(" | ", issues.Select(i => i.Message)));
    }

    [Fact]
    public void Loops_are_found_by_qualifier_and_paths_are_reported()
    {
        // the billing provider NM1 (85) without the required NPI: loop 2010AA, element 9
        var i = Assert.Single(Run(Good.Replace("*XX*1234567893", "")), x => x.IsError);
        Assert.Equal("2010AA", i.LoopId);
        Assert.Equal("2000A/2010AA/NM1", i.LoopPath);
        Assert.Equal(9, i.ElementPosition);
        Assert.Equal(67, i.ElementRef);
        Assert.Equal("TEST-837@1.0", i.Pack);
    }

    [Fact]
    public void Missing_loop_not_used_segment_repeats_and_unexpected_segments()
    {
        var noSubmitter = Run(Good.Replace("NM1*41*2*SUBMITTER*****46*S1~PER*IC*NAME~", ""));
        Assert.Contains(noSubmitter, i => i.ImplementationCode == "I7" && i.LoopId == "1000A");
        var notUsed = Run(Good.Replace("~HL*2*", "~REF*SY*123~HL*2*"));
        Assert.Contains(notUsed, i => i.ImplementationCode == "I4" && i.SegmentId == "REF" && i.LoopId == "2010AA");
        var tooMany = Run(Good.Replace("PER*IC*NAME~", "PER*IC*A~PER*IC*B~PER*IC*C~"));
        Assert.Contains(tooMany, i => i.Code == 5 && i.SegmentId == "PER");
        var stray = Run(Good.Replace("~SBR*P*18~", "~SBR*P*18~ZZZ*1~"));
        Assert.Contains(stray, i => i.Code == 1 && i.SegmentId == "ZZZ");
    }

    [Fact]
    public void Hl_hierarchy_numbering_parents_and_child_codes()
    {
        Assert.Contains(Run(Good.Replace("HL*2*1*22*0", "HL*3*1*22*0")), i => i.SegmentId == "HL" && i.ElementPosition == 1);
        Assert.Contains(Run(Good.Replace("HL*2*1*22*0", "HL*2*9*22*0")), i => i.SegmentId == "HL" && i.ElementPosition == 2);
        Assert.Contains(Run(Good.Replace("HL*1**20*1", "HL*1**20*0")), i => i.SegmentId == "HL" && i.ElementPosition == 4);
    }

    [Fact]
    public void Element_codes_lists_checks_patterns_and_syntax_notes()
    {
        Assert.Contains(Run(Good.Replace("NM1*41*2*", "NM1*41*7*")), i => i.ImplementationCode == "I6" && i.ElementPosition == 2);
        Assert.Contains(Run(Good.Replace("BHT*0019", "BHT*0020")), i => i.ImplementationCode == "I6" && i.SegmentId == "BHT");
        Assert.Contains(Run(Good.Replace("1234567893", "1234567890")), i => i.ImplementationCode == "I12" && i.Message.Contains("NPI"));
        Assert.Contains(Run(Good.Replace("CLM*PCN1*100.50", "CLM*PCN1*100.505")), i => i.ImplementationCode == "I12" && i.ElementPosition == 2);
        Assert.Contains(Run(Good.Replace("*****A~", "*****Q~")), i => i.ImplementationCode == "I12" && i.ElementPosition == 7);
        Assert.Contains(Run(Good.Replace("*46*S1~", "*46~")), i => i.Code == 2 && i.Message.Contains("P0809"));
        Assert.Contains(Run(Good.Replace("20260102~NM1", "20261340~NM1")), i => i.SegmentId == "BHT" && i.ElementPosition == 4);
        // an external code list that is not installed is a warning, not an error
        var hi = Run(Good + "HI*ABK:J449~");
        Assert.Contains(hi, i => !i.IsError && i.Message.Contains("not installed"));
        Assert.DoesNotContain(hi, i => i.IsError);
    }

    [Fact]
    public void Situational_rules_apply_only_when_their_condition_holds()
    {
        // SBR02 empty: the subscriber is not the patient, so PAT is required
        var pat = Run(Good.Replace("SBR*P*18~", "SBR*P~"));
        var i = Assert.Single(pat, x => x.RuleId == "T.PAT");
        Assert.Equal("I6", i.ImplementationCode);
        Assert.Equal("2000B", i.LoopId);
        Assert.Equal("SBR", i.TriggerSegmentId);
        Assert.DoesNotContain(Run(Good.Replace("SBR*P*18~", "SBR*P~PAT*19~")), x => x.RuleId == "T.PAT");
        // N3 is not used when the billing provider HL has no children
        Assert.Contains(Run(Good.Replace("HL*1**20*1~NM1*85*2*CLINIC*****XX*1234567893~", "HL*1**20*0~NM1*85*2*CLINIC*****XX*1234567893~N3*ADDRESS~")), x => x.RuleId == "T.N3" && x.ImplementationCode == "I9");
    }

    private static (string Ack999, string Ack997) Acks(string body)
    {
        var text = Isa + "GS*HC*SUBMITTER*PAYER*20260102*0304*1*X*TEST-837~ST*837*0001*TEST-837~" + body + "SE*" + (body.Split('~', StringSplitOptions.RemoveEmptyEntries).Length + 2) + "*0001~GE*1*1~IEA*1*000000001~";
        var ic = X12Parser.Parse(text).Single();
        var r = X12Validator.Validate(ic, X12Schemas.Default);
        IgValidator.Validate(ic, r, (_, _) => Guide);
        var now = new DateTime(2026, 1, 2, 3, 4, 0, DateTimeKind.Utc);
        var n = 100; var a999 = X12Ack.Build(ic, r, X12Schemas.Default, () => ++n, new AckOptions { Kind = "999", Now = now, NewLineAfterSegment = true });
        n = 100; var a997 = X12Ack.Build(ic, r, X12Schemas.Default, () => ++n, new AckOptions { Kind = "997", Now = now, NewLineAfterSegment = true });
        return (a999, a997);
    }

    [Fact]
    public void The_999_reports_loop_element_reference_implementation_codes_and_context()
    {
        var (a999, a997) = Acks(Good.Replace("1234567893", "1234567890").Replace("SBR*P*18~", "SBR*P~"));
        Oracle.Write("guide-errors", "999", a999);
        Oracle.Write("guide-errors", "997", a997);
        var (ok999, ok997) = Acks(Good);
        Oracle.Write("guide-ok", "999", ok999);
        Oracle.Write("guide-ok", "997", ok997);
        // bad NPI in 2010AA: IK3 with the loop, IK4 with element 9, reference 67, code I12
        Assert.Contains("IK3*NM1*6*2010*8~", a999);
        Assert.Contains("IK4*9*67*I12*1234567890~", a999);
        // PAT required because SBR02 is empty: I6 in loop 2000B with the situational trigger and the claim as business unit
        Assert.Matches(@"IK3\*PAT\*\d+\*2000\*I6~", a999);
        Assert.Contains("CTX*SITUATIONAL TRIGGER*SBR*", a999);
        Assert.Contains("CTX*CLM01:PCN1~", a999);
        Assert.Contains("IK5*R*I5~", a999);
        Assert.Contains("AK9*R*1*1*0~", a999);
        // the 997 gets the nearest standard codes and the loop id in AK303
        Assert.Contains("AK3*NM1*6*2010*8~", a997);
        Assert.Contains("AK4*9*67*6*1234567890~", a997);
        Assert.Matches(@"AK3\*PAT\*\d+\*2000\*3~", a997);
        Assert.Contains("AK5*R*5~", a997);
        Assert.DoesNotContain("CTX", a997);
        Assert.DoesNotContain("I12", a997);
    }

    [Fact]
    public void Loader_refuses_bad_packs_with_the_path_and_reason()
    {
        void Bad(string json, string path, string reason)
        {
            var ex = Assert.Throws<RulePackException>(() => RulePackLoader.Load(json, "bad.json"));
            Assert.Equal(path, ex.JsonPath);
            Assert.Contains(reason, ex.Reason);
        }
        Bad("{", "line 1", "not valid JSON");
        Bad("""{ "version": "1", "set": "837", "items": [] }""", "$.guide", "required");
        Bad("""{ "guide": "G", "version": "1", "set": "837", "items": [ { "seg": "XYZ" } ] }""", "$.items[0].seg", "not in the catalogue");
        Bad("""{ "guide": "G", "version": "1", "set": "837", "items": [ { "seg": "N3", "usage": "Q" } ] }""", "$.items[0].usage", "R, S or N");
        Bad("""{ "guide": "G", "version": "1", "set": "837", "items": [ { "loop": "L", "items": [ { "loop": "M", "items": [ { "seg": "N3" } ] } ] } ] }""", "$.items[0].items[0]", "trigger segment");
        Bad("""{ "guide": "G", "version": "1", "set": "837", "items": [ { "seg": "N3", "elements": [ { "pos": 9 } ] } ] }""", "$.items[0].elements[0].pos", "N3 has");
        Bad("""{ "guide": "G", "version": "1", "set": "837", "items": [ { "seg": "N3", "elements": [ { "pos": 1, "codeList": "NOPE" } ] } ] }""", "$.items[0].elements[0].codeList", "not defined");
        Bad("""{ "guide": "G", "version": "1", "set": "837", "items": [ { "seg": "N3" } ], "rules": [ { "id": "r", "path": "2300/CLM", "when": { "segmentPresent": "N3" } } ] }""", "$.rules[0].path", "not a loop, segment or element");
        Bad("""{ "guide": "G", "version": "1", "set": "837", "items": [ { "seg": "N3" } ], "rules": [ { "id": "r", "path": "N3", "when": { "element": "N3" } } ] }""", "$.rules[0].when.element", "not an element reference");
        Bad("""{ "guide": "G", "version": "1", "set": "837", "items": [ { "seg": "N3", "syntax": ["X0102"] } ] }""", "$.items[0].syntax", "not a syntax note");
    }

    [Fact]
    public void Registry_resolves_versions_and_transactions()
    {
        var reg = new GuideRegistry();
        reg.Add(RulePackLoader.Load(Pack, "a.json"));
        reg.Add(RulePackLoader.Load(Pack.Replace("\"version\": \"1.0\"", "\"version\": \"1.10\""), "b.json"));
        reg.Add(RulePackLoader.Load(Pack.Replace("\"version\": \"1.0\"", "\"version\": \"2.0\"").Replace("\"title\"", "\"status\": \"retired\", \"title\""), "c.json"));
        Assert.Equal("1.10", reg.Resolve("TEST-837")!.Version);        // newest active; 2.0 is retired
        Assert.Equal("2.0", reg.Resolve("TEST-837@2.0")!.Version);
        Assert.Null(reg.Resolve("NOPE"));
        Assert.Equal("1.10", reg.ForTransaction("837", "TEST-837", null)!.Version);
        Assert.Null(reg.ForTransaction("835", "TEST-837", null));        // wrong set
        Assert.True(IgValidatorProbe.Npi("1234567893"));
        Assert.False(IgValidatorProbe.Npi("1234567890"));
    }
}

/// <summary>Reaches the NPI check through a one-segment pack, so the test does not depend on private methods.</summary>
internal static class IgValidatorProbe
{
    private static readonly CompiledGuide G = new(RulePackLoader.Load("""{ "guide": "N", "version": "1", "set": "837", "items": [ { "seg": "NM1", "elements": [ { "pos": 9, "check": "npi" } ] } ] }""", "n.json"));
    public static bool Npi(string v)
    {
        var ic = X12Parser.Parse("ISA*00*          *00*          *ZZ*A              *ZZ*B              *260102*0304*^*00501*000000001*0*T*:~GS*HC*A*B*20260102*0304*1*X*N~ST*837*0001~NM1*85*2*X*****XX*" + v + "~SE*3*0001~GE*1*1~IEA*1*000000001~").Single();
        return !IgValidator.Validate(ic.Groups[0].Transactions[0], G).Any(i => i.IsError);
    }
}
