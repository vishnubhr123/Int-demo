using Engine.Core;
using Engine.Runtime.Scripting;
using Microsoft.Extensions.Logging.Abstractions;
namespace Engine.Tests;
/// <summary>
/// E4X patterns used by the inbound EDI transformers: childIndex(), building an XMLList with +=,
/// and x.a[i] = v creating the element and its siblings. Values are made up.
/// </summary>
public class MirthXmlEditTests
{
    private static async Task<ScriptContext> Run(string code)
    {
        var runner = new ScriptRunner(new EngineOptions { ScriptTimeoutSeconds = 10 }, NullLogger<ScriptRunner>.Instance);
        var ctx = new ScriptContext { Msg = "x" };
        await runner.TransformAsync(new ScriptConfig { Language = "mirth", Code = code, InType = "raw" }, ctx, default);
        return ctx;
    }

    [Fact]
    public async Task Child_index_gives_the_position_under_the_parent()
    {
        var ctx = await Run("""
            var x = <a><b/><c/><d/></a>;
            channelMap.put('i', String(x.d.childIndex()));
            channelMap.put('top', String(x.childIndex()));
            return msg;
            """);
        Assert.Equal("2", ctx.ChannelMap["i"]?.ToString());
        Assert.Equal("-1", ctx.ChannelMap["top"]?.ToString());
    }

    [Fact]
    public async Task Plus_assign_builds_an_xml_list_and_still_adds_numbers_and_text()
    {
        var ctx = await Run("""
            var list = new XMLList();
            list += <line><no>1</no></line>;
            list += <line><no>2</no></line>;
            var inv = <invoice/>;
            inv.appendChild(list);
            var n = 1; n += 2;
            var s = 'ab'; s += ';cd';
            channelMap.put('xml', inv.toXMLString());
            channelMap.put('n', String(n));
            channelMap.put('s', s);
            return msg;
            """);
        Assert.Equal("<invoice><line><no>1</no></line><line><no>2</no></line></invoice>", ctx.ChannelMap["xml"]?.ToString());
        Assert.Equal("3", ctx.ChannelMap["n"]?.ToString());
        Assert.Equal("ab;cd", ctx.ChannelMap["s"]?.ToString());
    }

    [Fact]
    public async Task Indexed_assignment_creates_the_element_and_its_siblings()
    {
        var ctx = await Run("""
            var h = <header/>;
            h['payment_terms']['disc_amt_1'][0] = 'a';
            h['payment_terms']['disc_amt_1'][1] = 'b';
            h.payment_terms.disc_amt_1[2] = 'c';
            h.payment_terms.disc_amt_1[0] = 'z';
            channelMap.put('r', h.toXMLString());
            return msg;
            """);
        Assert.Equal("<header><payment_terms><disc_amt_1>z</disc_amt_1><disc_amt_1>b</disc_amt_1><disc_amt_1>c</disc_amt_1></payment_terms></header>", ctx.ChannelMap["r"]?.ToString());
    }
}
