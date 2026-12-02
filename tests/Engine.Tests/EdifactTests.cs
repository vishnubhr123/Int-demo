using System.Text.Json.Nodes;
using Engine.Formats.Edifact;
using Engine.Mapping;

namespace Engine.Tests;

public class EdifactTests
{
    private static string Sample()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !Directory.Exists(Path.Combine(dir.FullName, "samples", "edifact"))) dir = dir.Parent;
        return File.ReadAllText(Path.Combine(dir!.FullName, "samples", "edifact", "ORDERS-D96A.edi"));
    }

    [Fact]
    public void Parses_service_string_release_characters_and_structure()
    {
        var ic = EdifactParser.Parse(Sample()).Single();
        Assert.True(ic.HasUna);
        Assert.Equal("REF001", ic.ControlReference);
        var m = ic.Messages.Single();
        Assert.Equal("ORDERS", m.Type);
        Assert.Equal(12, m.Body.Count);
        Assert.Empty(EdifactParser.Validate(ic));
        // "7?+tax" holds an escaped plus sign
        var pri = m.Body.Last(b => b.Id == "PRI");
        Assert.Equal("AAA:7?+tax", pri.E(1));
    }

    [Fact]
    public void Finds_count_and_reference_errors_in_plain_words()
    {
        var bad = Sample().Replace("UNT+14+1", "UNT+9+2").Replace("UNZ+1+REF001", "UNZ+2+REF999");
        var issues = EdifactParser.Validate(EdifactParser.Parse(bad).Single());
        Assert.Contains(issues, i => i.Contains("UNT01") );
        Assert.Contains(issues, i => i.Contains("UNT02"));
        Assert.Contains(issues, i => i.Contains("UNZ01"));
        Assert.Contains(issues, i => i.Contains("UNZ02"));
        Assert.Throws<EdifactException>(() => EdifactParser.Parse("hello"));
        Assert.Throws<EdifactException>(() => EdifactParser.Parse(""));
    }

    [Fact]
    public void Contrl_accepts_good_and_rejects_bad_interchanges()
    {
        var good = EdifactParser.Parse(Sample()).Single();
        Assert.Contains("UCI+REF001+SENDER01:14+RECEIVER01:14+7'", EdifactParser.BuildContrl(good, [], "9"));
        var bad = EdifactParser.Parse(Sample().Replace("UNT+14+1", "UNT+9+1")).Single();
        var text = EdifactParser.BuildContrl(bad, EdifactParser.Validate(bad), "9");
        Assert.Contains("+4'", text);
        Assert.Empty(EdifactParser.Validate(EdifactParser.Parse(text).Single()));   // the acknowledgment itself is well formed
    }

    [Fact]
    public void Maps_EDIFACT_to_JSON_and_JSON_back_to_valid_EDIFACT()
    {
        var m = new MappingDef { SourceFormat = "edifact", TargetFormat = "json", Source = new() { EachRowIsDocument = true } };
        m.Rules.Add(new MapRule { Target = "orderNumber", Sources = ["body._segments[1].BGM02"] });
        m.Rules.Add(new MapRule { Target = "type", Sources = ["messageType"] });
        var g = new RepeatGroup { SourcePath = "body._segments", TargetPath = "lines" };
        g.When = new Condition { Source = "id", Op = "equals", Value = "QTY" };
        g.Rules.Add(new MapRule { Target = "qty", Sources = ["QTY01[1]"] });
        m.Groups.Add(g);
        var json = JsonNode.Parse(MappingEngine.Run(m, Sample()).Output)!;
        Assert.Equal("ORDERS", json["type"]!.ToString());
        Assert.Equal(2, json["lines"]!.AsArray().Count);
        Assert.Equal("5", json["lines"]![1]!["qty"]!.ToString());

        // round trip: parse, write, parse again, still valid and identical in content
        var doc = EdifactParser.Documents(EdifactParser.Parse(Sample()).Single());
        var text = EdifactParser.Write(doc, "SENDER01:14", "RECEIVER01:14", "REF002");
        var back = EdifactParser.Parse(text).Single();
        Assert.Empty(EdifactParser.Validate(back));
        Assert.Equal(12, back.Messages[0].Body.Count);
        Assert.Equal("AAA:7?+tax", back.Messages[0].Body.Last(b => b.Id == "PRI").E(1));
    }
}