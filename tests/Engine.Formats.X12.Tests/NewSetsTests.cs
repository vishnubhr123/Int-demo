using System.Text.Json.Nodes;
using Engine.Formats.X12;
namespace Engine.Formats.X12.Tests;
/// <summary>Base schemas for 940, 945, 214 and 278: made-up samples parse into their loops, go to JSON and back unchanged, and are accepted.</summary>
public class NewSetsTests
{
    private static string Sample(string name)
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !Directory.Exists(Path.Combine(dir.FullName, "samples", "x12"))) dir = dir.Parent;
        return File.ReadAllText(Path.Combine(dir!.FullName, "samples", "x12", name));
    }
    [Theory]
    [InlineData("940-warehouse-order-made-up.edi", "940", "OW", "LX", "W01")]
    [InlineData("945-warehouse-advice-made-up.edi", "945", "SW", "LX", "W12")]
    [InlineData("214-carrier-status-made-up.edi", "214", "QM", "LX", "AT7")]
    [InlineData("278-services-review-request-made-up.edi", "278", "HI", "HL", "NM1")]
    public void Sample_parses_into_loops_round_trips_and_is_accepted(string file, string set, string functionalId, string outerLoop, string innerLoop)
    {
        var s = X12Schemas.Default;
        Assert.Equal(functionalId, s.Set(set)!.FunctionalId);
        var ic = X12Parser.Parse(Sample(file)).Single();
        var v = X12Validator.Validate(ic, s);
        Assert.False(v.HasErrors, string.Join(" | ", v.Issues.Select(i => i.Message)));
        var t = ic.Groups.Single().Transactions.Single();
        var body = X12Json.TransactionToJson(t, s, ic.Delimiters)["body"]!.AsObject();
        // the outer loop holds the inner loop (for example LX > W01, HL > NM1)
        var outer = body.Single(kv => kv.Key.StartsWith(outerLoop, StringComparison.Ordinal) && kv.Value is JsonArray).Value!.AsArray();
        Assert.True(outer.Count >= 2);
        Assert.Contains(outer.OfType<JsonObject>(), o => o.Any(kv => kv.Key.StartsWith(innerLoop, StringComparison.Ordinal)));
        var n = 0;
        var rebuilt = X12Json.BuildInterchange([(set, body)], new X12EnvelopeOptions { SenderId = "S", ReceiverId = "R" }, s, () => ++n);
        var again = X12Parser.Parse(rebuilt).Single().Groups.Single().Transactions.Single();
        Assert.Equal(t.Body.Select(x => x.ToX12(ic.Delimiters)), again.Body.Select(x => x.ToX12(ic.Delimiters)));
        var ack = X12Ack.Build(ic, v, s, () => ++n, new AckOptions { Kind = "997" });
        Assert.Contains($"AK2*{set}*0001", ack);
        Assert.Contains("AK5*A", ack);
    }
}
