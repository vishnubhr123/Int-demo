using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace Engine.Tests;

public partial class ApiIntegrationTests
{
    [Fact]
    public async Task Mapping_diff_shows_rule_changes_line_changes_and_tests_for_both_versions()
    {
        var t = await NewTenantAsync("Editor");
        var name = UniqueName("diff");
        object Def(params object[] rules) => new { sourceFormat = "json", targetFormat = "json", rules };
        var m = await Post(t.Http, "/api/mappings", new { name, definition = Def(new { target = "a", constant = "1" }, new { target = "b", sources = new[] { "x" } }) }, HttpStatusCode.Created);
        var id = m.GetProperty("id").GetGuid();
        await Post(t.Http, $"/api/mappings/{id}/tests", new { name = "a is 1", input = "{\"x\":\"q\"}", expected = "{\"a\":\"1\",\"b\":\"q\"}" }, HttpStatusCode.Created);

        // v2: a changes, b is removed, c is added
        var upd = await t.Http.PutAsJsonAsync($"/api/mappings/{id}", new { name, definition = Def(new { target = "a", constant = "2" }, new { target = "c", sources = new[] { "x" }, steps = new object[] { new { op = "upper" } } }) });
        Assert.Equal(HttpStatusCode.OK, upd.StatusCode);
        var rev = (await Body(upd)).GetProperty("revision").GetInt32();

        var d = await Body(await t.Http.GetAsync($"/api/mappings/{id}/diff"));
        Assert.Equal(rev, d.GetProperty("to").GetInt32());
        Assert.True(d.GetProperty("from").GetInt32() < rev);
        var rules = d.GetProperty("rules").EnumerateArray().ToDictionary(r => r.GetProperty("path").GetString()!, r => r.GetProperty("kind").GetString());
        Assert.Equal("changed", rules["a"]);
        Assert.Equal("removed", rules["b"]);
        Assert.Equal("added", rules["c"]);
        Assert.True(d.GetProperty("changedLines").GetInt32() > 0);
        Assert.Contains(d.GetProperty("lines").EnumerateArray(), l => l.GetProperty("kind").GetString() == "+");
        var test = d.GetProperty("tests").EnumerateArray().Single();
        Assert.True(test.GetProperty("from").GetBoolean());    // passed on the old version
        Assert.False(test.GetProperty("to").GetBoolean());     // the edit broke it

        // the same version against itself has no changes
        var same = await Body(await t.Http.GetAsync($"/api/mappings/{id}/diff?from={rev}&to={rev}"));
        Assert.Empty(same.GetProperty("rules").EnumerateArray());
        Assert.Equal(0, same.GetProperty("changedLines").GetInt32());

        Assert.Equal(HttpStatusCode.NotFound, (await t.Http.GetAsync($"/api/mappings/{id}/diff?from=999")).StatusCode);
        var other = await NewTenantAsync();
        Assert.Equal(HttpStatusCode.NotFound, (await other.Http.GetAsync($"/api/mappings/{id}/diff")).StatusCode);
    }
}
