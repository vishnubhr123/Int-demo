using Engine.Core;
using Engine.Data;
using Engine.Runtime.Engine;
using Engine.Runtime.Scripting;
using Microsoft.Extensions.Logging.Abstractions;
namespace Engine.Tests;
/// <summary>Rule Builder filters (no code) and the scheduler's catch-up of missed runs. Made-up messages.</summary>
public class RuleBuilderAndSchedulerTests
{
    private static readonly ScriptRunner Runner = new(new EngineOptions { ScriptTimeoutSeconds = 10 }, NullLogger<ScriptRunner>.Instance);
    private const string X12 = "ISA*00*          *00*          *ZZ*SENDER         *ZZ*RECEIVER       *261207*1200*U*00401*000000001*0*T*>~GS*IN*SENDER*RECEIVER*20261207*1200*1*X*004010~ST*810*0001~BIG*20261207*INV-77**PO-9~TDS*12500~SE*4*0001~GE*1*1~IEA*1*000000001~";
    private const string Hl7 = "MSH|^~\\&|LAB|HOSP|EHR|HOSP|20261207120000||ORU^R01|MSG1|P|2.5\rPID|1||12345^^^HOSP||DOE^JANE\r";

    private static FilterRule R(string field, string cond, params string[] values) => new() { Field = field, Condition = cond, Values = [.. values] };
    private static async Task<bool> Passes(string msg, params FilterRule[] rules)
    {
        var ctx = new ScriptContext { Msg = msg };
        ctx.SourceMap["originalFilename"] = "inbound_810_A.edi";
        return await Runner.FilterAsync(new ScriptConfig { Rules = [.. rules] }, ctx, default);
    }

    [Fact]
    public async Task Rules_on_x12_fields()
    {
        Assert.True(await Passes(X12, R("ST.01", "equals", "850", "810")));
        Assert.False(await Passes(X12, R("ST.01", "equals", "850")));
        Assert.True(await Passes(X12, R("BIG.02", "startsWith", "INV-")));
        Assert.True(await Passes(X12, R("TDS.01", "greaterThan", "10000")));
        Assert.False(await Passes(X12, R("TDS.01", "lessThan", "100")));
        Assert.True(await Passes(X12, R("BIG.04", "exists")));
        Assert.True(await Passes(X12, R("N1.01", "notExists")));
        Assert.True(await Passes(X12, R("GS.02", "notEquals", "OTHER")));
    }

    [Fact]
    public async Task Rules_on_hl7_maps_and_the_whole_message_with_and_or()
    {
        Assert.True(await Passes(Hl7, R("MSH.9.1", "equals", "ORU")));
        Assert.False(await Passes(Hl7, R("PID.5.1", "equals", "doe")));   // case matters
        Assert.True(await Passes(Hl7, R("PID.3.1", "matches", "^\\d+$")));
        var ci = R("PID.5.1", "equals", "doe"); ci.IgnoreCase = true;
        Assert.True(await Passes(Hl7, ci));
        Assert.True(await Passes(X12, R("map:originalFilename", "contains", "_810_")));
        Assert.True(await Passes(X12, R("", "contains", "PO-9")));
        // A and B or C = (A and B) or C
        var c = R("ST.01", "equals", "810"); c.Operator = "OR";
        Assert.True(await Passes(X12, R("ST.01", "equals", "850"), R("BIG.02", "equals", "INV-77"), c));
        var b = R("BIG.02", "equals", "NOPE"); var d = R("ST.01", "equals", "999"); d.Operator = "OR";
        Assert.False(await Passes(X12, R("ST.01", "equals", "810"), b, d));
        // a switched-off rule is ignored
        var off = R("ST.01", "equals", "850"); off.Enabled = false;
        Assert.True(await Passes(X12, off));
    }

    [Fact]
    public void Validation_and_values_cannot_inject_code()
    {
        Assert.NotNull(FilterRules.Validate([R("BIG.02", "between", "1")]));
        Assert.NotNull(FilterRules.Validate([R("BIG.02", "equals")]));
        Assert.NotNull(FilterRules.Validate([R("TDS.01", "greaterThan", "lots")]));
        Assert.NotNull(FilterRules.Validate([R("BIG.02", "matches", "([")]));
        Assert.NotNull(FilterRules.Validate([R("a'];x();//", "exists")]));
        Assert.Null(FilterRules.Validate([R("order/line[0]/sku", "exists"), R("map:x", "notEmpty")]));
        var code = FilterRules.ToScript([R("BIG.02", "equals", "x\"); throw 1; //")]);
        Assert.Contains("\\u0022", code);   // the value stays inside a JSON string
    }

    [Fact]
    public async Task Rules_on_xml_paths()
    {
        const string xml = "<order><id>A-1</id><line><sku>S1</sku></line><line><sku>S2</sku></line></order>";
        Assert.True(await Passes(xml, R("id", "equals", "A-1")));
        Assert.True(await Passes(xml, R("line[1]/sku", "equals", "S2")));
        Assert.False(await Passes(xml, R("line[2]/sku", "exists")));
    }

    [Fact]
    public void Catch_up_finds_the_missed_run_within_a_day()
    {
        var cron = CronExpression.Parse("0 6 * * *");
        var now = new DateTime(2026, 12, 8, 9, 0, 0, DateTimeKind.Utc);
        // last run was yesterday 06:00, today's 06:00 was missed
        Assert.Equal(new DateTime(2026, 12, 8, 6, 0, 0, DateTimeKind.Utc),
            SchedulerService.MissedDue(cron, TimeZoneInfo.Utc, new ScheduleRow { LastDueAt = new DateTime(2026, 12, 7, 6, 0, 0, DateTimeKind.Utc) }, now));
        // today's run happened
        Assert.Null(SchedulerService.MissedDue(cron, TimeZoneInfo.Utc, new ScheduleRow { LastDueAt = new DateTime(2026, 12, 8, 6, 0, 0, DateTimeKind.Utc) }, now));
        // a new schedule that never ran does not run at once
        Assert.Null(SchedulerService.MissedDue(cron, TimeZoneInfo.Utc, new ScheduleRow(), now));
        // only one catch-up even when several runs were missed
        var every = CronExpression.Parse("0 * * * *");
        Assert.Equal(new DateTime(2026, 12, 8, 9, 0, 0, DateTimeKind.Utc), SchedulerService.MissedDue(every, TimeZoneInfo.Utc, new ScheduleRow { LastDueAt = now.AddHours(-5) }, now));
    }
}
