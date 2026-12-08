using System.Text;
using System.Text.Json.Nodes;
using Engine.Formats.X12;
namespace Engine.Formats.X12.Tests;
/// <summary>
/// Regression baseline: the validator's issues and the 997/999/TA1 it builds for fixed inputs must not change unless a golden file
/// is updated on purpose (set NB_UPDATE_GOLDEN=1 and run the tests once). Inputs are the X12 samples and made-up files.
/// </summary>
public class GoldenTests
{
    private static string Root()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !Directory.Exists(Path.Combine(dir.FullName, "samples", "x12"))) dir = dir.Parent;
        return dir!.FullName;
    }
    private static string GoldenDir => Path.Combine(Root(), "tests", "Engine.Formats.X12.Tests", "Golden");
    private static readonly DateTime Now = new(2026, 1, 2, 3, 4, 0, DateTimeKind.Utc);

    private static string Isa(string from, string to, string ver = "00401", string ack = "0") =>
        $"ISA*00*          *00*          *ZZ*{from,-15}*ZZ*{to,-15}*260102*0304*U*{ver}*000000001*{ack}*T*>~";

    public static IEnumerable<object[]> Inputs()
    {
        foreach (var f in Directory.GetFiles(Path.Combine(Root(), "samples", "x12"), "*.edi").OrderBy(x => x))
            yield return [Path.GetFileName(f), File.ReadAllText(f)];
        // made-up files: a broken 810, a generic-mode 837, an 835, and a 999 interchange
        yield return ["synthetic-810-errors", Isa("SENDER", "RECEIVER") + "GS*IN*SENDER*RECEIVER*20260102*0304*7*X*004010~ST*810*0001~BIG*2026013*INV1~IT1*1*X*EA*1.5**VC*A~IT1*2*1*EA*abc~CTT*5~SE*9*0002~GE*2*8~IEA*1*000000002~"];
        yield return ["synthetic-837-generic", Isa("SUBMITTER", "PAYER", "00501") + "GS*HC*SUBMITTER*PAYER*20260102*0304*1*X*005010X222A1~ST*837*0001*005010X222A1~BHT*0019*00*REF1*20260102*0304*CH~NM1*41*2*TEST SUBMITTER*****46*S1~HL*1**20*1~NM1*85*2*TEST CLINIC*****XX*1234567893~HL*2*1*22*0~SBR*P*18*******CI~NM1*IL*1*DOE*JANE****MI*M1~CLM*PCN1*100***11:B:1*Y*A*Y*Y~SE*10*0001~GE*1*1~IEA*1*000000001~"];
        yield return ["synthetic-835", Isa("PAYER", "PROVIDER", "00501") + "GS*HP*PAYER*PROVIDER*20260102*0304*3*X*005010X221A1~ST*835*0001*005010X221A1~BPR*I*100*C*ACH*CCP*01*999999999*DA*123456*1512345678**01*999999999*DA*654321*20260102~TRN*1*12345*1512345678~N1*PR*TEST PAYER~N1*PE*TEST CLINIC*XX*1234567893~CLP*PCN1*1*100*100**12*CLAIM1~SE*7*0001~GE*1*3~IEA*1*000000001~"];
        yield return ["synthetic-ta1-requested", Isa("SENDER", "RECEIVER", "00401", "1") + "GS*PO*SENDER*RECEIVER*20260102*0304*9*X*004010~ST*850*0001~BEG*00*SA*PO1**20260102~SE*3*0001~GE*1*9~IEA*1*000000001~"];
    }

    private static string Snapshot(string name, string text)
    {
        var sb = new StringBuilder();
        var schemas = X12Schemas.Default;
        List<X12Interchange> ics;
        try { ics = X12Parser.Parse(text); }
        catch (X12ParseException ex) { return "PARSE ERROR: " + ex.Message + "\n"; }
        foreach (var ic in ics)
        {
            var v = X12Validator.Validate(ic, schemas);
            sb.AppendLine("== issues");
            foreach (var i in v.Issues)
                sb.AppendLine($"{i.Level}|{i.Code}|{(i.IsError ? "E" : "W")}|{i.GroupControl}|{i.TransactionControl}|{i.SetId}|{i.SegmentId}|{i.SegmentPosition}|{i.ElementPosition}|{i.BadValue}|{i.Message}");
            var n = 100;
            var a997 = X12Ack.Build(ic, v, schemas, () => ++n, new AckOptions { Kind = "997", Now = Now, NewLineAfterSegment = true });
            sb.AppendLine("== 997").AppendLine(a997);
            n = 100;
            var a999 = X12Ack.Build(ic, v, schemas, () => ++n, new AckOptions { Kind = "999", Now = Now, NewLineAfterSegment = true });
            sb.AppendLine("== 999").AppendLine(a999);
            Oracle.Write(name, "997", a997);
            Oracle.Write(name, "999", a999);
            n = 100;
            sb.AppendLine("== TA1").AppendLine(X12Ack.BuildTa1(ic, !v.HasErrors, "000", () => ++n, Now));
            // JSON round trip: each transaction to JSON and back inside a new envelope
            var docs = ic.Groups.SelectMany(g => g.Transactions).Select(t => (t.SetId, X12Json.TransactionToJson(t, schemas, ic.Delimiters)["body"]!.AsObject())).ToList();
            n = 100;
            sb.AppendLine("== rebuilt").AppendLine(X12Json.BuildInterchange(docs.Select(d => (d.SetId, d.Item2)), new X12EnvelopeOptions { SenderId = "S", ReceiverId = "R", Now = Now, NewLineAfterSegment = true }, schemas, () => ++n));
        }
        return sb.ToString().Replace("\r\n", "\n");
    }

    [Theory]
    [MemberData(nameof(Inputs))]
    public void Validator_and_acknowledgments_match_the_golden_files(string name, string text)
    {
        var actual = Snapshot(name, text);
        var file = Path.Combine(GoldenDir, name + ".golden.txt");
        if (Environment.GetEnvironmentVariable("NB_UPDATE_GOLDEN") == "1" || !File.Exists(file))
        {
            Directory.CreateDirectory(GoldenDir);
            File.WriteAllText(file, actual);
            if (Environment.GetEnvironmentVariable("NB_UPDATE_GOLDEN") != "1") Assert.Fail($"Golden file {name} did not exist and was created; check it and run again.");
            return;
        }
        Assert.Equal(File.ReadAllText(file).Replace("\r\n", "\n"), actual);
    }
}

/// <summary>When NB_ORACLE_OUT is set, generated acknowledgments are written there for tests/oracle/x12_oracle.py (pyx12).</summary>
internal static class Oracle
{
    public static void Write(string name, string kind, string content)
    {
        var dir = Environment.GetEnvironmentVariable("NB_ORACLE_OUT");
        if (string.IsNullOrEmpty(dir)) return;
        Directory.CreateDirectory(dir);
        File.WriteAllText(Path.Combine(dir, $"{name}.{kind}.x12"), content);
    }
    /// <summary>A claim and our verdict, for tests/oracle/claims_oracle.py.</summary>
    public static void WriteClaim(string name, string content, List<X12Issue> errors)
    {
        var dir = Environment.GetEnvironmentVariable("NB_ORACLE_OUT");
        if (string.IsNullOrEmpty(dir)) return;
        var claims = Path.Combine(dir, "claims");
        Directory.CreateDirectory(claims);
        File.WriteAllText(Path.Combine(claims, name + ".837"), content);
        File.WriteAllText(Path.Combine(claims, name + ".ours.json"), System.Text.Json.JsonSerializer.Serialize(new
        {
            ok = errors.Count == 0,
            issues = errors.Select(e => $"{e.LoopPath} {e.ImplementationCode ?? e.Code.ToString()}: {e.Message}")
        }));
    }
}
