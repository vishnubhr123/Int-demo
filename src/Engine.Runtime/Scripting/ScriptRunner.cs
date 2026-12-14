using System.Collections.Concurrent;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Engine.Core;
using Jint;
using Microsoft.CodeAnalysis.CSharp.Scripting;
using Microsoft.CodeAnalysis.Scripting;
using Microsoft.Extensions.Logging;

namespace Engine.Runtime.Scripting;

/// <summary>
/// A script failed. Besides the message it carries what the error e-mail and the message browser show:
/// the line in the user's script, the call frames in that script, and which connector and script it was.
/// </summary>
public sealed class ScriptException(string message, Exception? inner = null) : Exception(message, inner)
{
    /// <summary>Line in the user's script (1 = first line), when known.</summary>
    public int? ScriptLine { get; init; }
    /// <summary>The error itself, without the "JavaScript error:" prefix and line suffix.</summary>
    public string Details { get; init; } = "";
    /// <summary>Frames inside the user's script, innermost first: (function name or "", line).</summary>
    public List<(string Function, int Line)> Frames { get; init; } = [];
    /// <summary>The script that failed (as stored in the channel), for the source code excerpt.</summary>
    public string Code { get; init; } = "";
    /// <summary>"Source" or the destination name. Set by the channel.</summary>
    public string? Connector { get; set; }
    /// <summary>Which script: Preprocessor, Source filter, Source transformer, JavaScript Writer, Response transformer and so on. Set by the channel.</summary>
    public string? ScriptSource { get; set; }
}

/// <summary>Thin wrapper over a dictionary, exposed to scripts as channelMap / globalMap / sourceMap.</summary>
public sealed class MapShim(IDictionary<string, object?> d)
{
    public object? Get(string key) => d.TryGetValue(key, out var v) ? v : null;
    public void Put(string key, object? value) => d[key] = value;
    public bool Contains(string key) => d.ContainsKey(key);
}

public sealed class ScriptLogger(List<string> sink, ILogger log)
{
    public void Info(string m) { sink.Add("INFO " + m); log.LogInformation("script: {M}", m); }
    public void Warn(string m) { sink.Add("WARN " + m); log.LogWarning("script: {M}", m); }
    public void Error(string m) { sink.Add("ERROR " + m); log.LogError("script: {M}", m); }
    public void Debug(string m) { sink.Add("DEBUG " + m); log.LogDebug("script: {M}", m); }
}

public sealed class ScriptUtil
{
    public string Uuid() => Guid.NewGuid().ToString();
    public string Now(string? format) => DateTime.UtcNow.ToString(string.IsNullOrEmpty(format) ? "yyyy-MM-ddTHH:mm:ss" : format);
    public string Base64Encode(string s) => Convert.ToBase64String(Encoding.UTF8.GetBytes(s));
    public string Base64Decode(string s) => Encoding.UTF8.GetString(Convert.FromBase64String(s));
    // Mirth DateUtil: patterns are Java SimpleDateFormat style
    public static string DotNetPattern(string java)
    {
        var sb = new StringBuilder(); var q = false;
        for (var i = 0; i < java.Length; i++)
        {
            var c = java[i];
            if (c == '\'') { q = !q; sb.Append(c); continue; }
            if (q) { sb.Append(c); continue; }
            if (c == 'a') { sb.Append("tt"); continue; }
            if (c == 'S') { sb.Append('f'); continue; }
            if (c == 'E') { var n = 1; while (i + 1 < java.Length && java[i + 1] == 'E') { n++; i++; } sb.Append(n >= 4 ? "dddd" : "ddd"); continue; }
            if (c == 'Z') { sb.Append("zzz"); continue; }
            if (c == 'u') { sb.Append('d'); continue; }
            sb.Append(c);
        }
        return sb.ToString();
    }
    private static readonly System.Globalization.CultureInfo Inv = System.Globalization.CultureInfo.InvariantCulture;
    public string CurrentDate(string pattern) => DateTime.Now.ToString(DotNetPattern(pattern), Inv);
    public string FormatDate(string pattern, double epochMs) => DateTimeOffset.FromUnixTimeMilliseconds((long)epochMs).LocalDateTime.ToString(DotNetPattern(pattern), Inv);
    public double ParseDate(string pattern, string text) => new DateTimeOffset(DateTime.ParseExact(text, DotNetPattern(pattern), Inv)).ToUnixTimeMilliseconds();
    public string ConvertDate(string inPattern, string outPattern, string text)
        => DateTime.ParseExact(text, DotNetPattern(inPattern), Inv).ToString(DotNetPattern(outPattern), Inv);
    public string XmlToTree(string xml) => MessageXml.ToTreeJson(xml, "xml");
    /// <summary>Mirth SerializerFactory: a message (HL7 v2, X12, delimited...) as Mirth-style XML, and back.</summary>
    public string ToXmlString(string text, string type) => MessageXml.ToXml(text, type).ToString(System.Xml.Linq.SaveOptions.DisableFormatting);
    public string FromXmlString(string xml, string type) => MessageXml.FromXml(System.Xml.Linq.XElement.Parse(xml), type);
    private static readonly JsonSerializerOptions DocJson = new(JsonSerializerDefaults.Web);
    /// <summary>NbDoc.info: format, type, key, parties and control number of a document, read from its content.</summary>
    public string DocInfo(string text) => JsonSerializer.Serialize(global::Engine.Runtime.Routing.Documents.Classify(text), DocJson);
    /// <summary>NbDoc.convert: the document as json, xml, csv or unchanged (same).</summary>
    public string ConvertDoc(string text, string to) => global::Engine.Runtime.Routing.Documents.Convert(text, to);
    public string DocExtension(string format) => global::Engine.Runtime.Routing.Documents.Extension(format);
}

public sealed class ScriptContext
{
    public string Msg { get; set; } = "";
    public Dictionary<string, object?> ChannelMap { get; init; } = new();
    public Dictionary<string, object?> SourceMap { get; init; } = new();
    public IDictionary<string, object?> GlobalMap { get; init; } = new ConcurrentDictionary<string, object?>();
    public List<string> Logs { get; } = new();
    /// <summary>Sends text to another channel by name (router.routeMessage). Null when routing is not available.</summary>
    public Action<string, string>? Route { get; set; }
    /// <summary>Destinations this message still goes to; scripts call destinationSet.remove(...) (Mirth Destination Set Filter).</summary>
    public DestinationSet Destinations { get; init; } = new([]);
    /// <summary>Tenant configuration values (configurationMap / $cfg).</summary>
    public IReadOnlyDictionary<string, string> Config { get; init; } = new Dictionary<string, string>();
    /// <summary>Used for file access from scripts (FileUtil). Empty turns it off.</summary>
    public Guid TenantId { get; init; }
    /// <summary>Shared functions from the tenant code library (JavaScript only).</summary>
    public string Library { get; set; } = "";
}

/// <summary>Globals available to C# scripts (lower-case names mirror the JavaScript API).</summary>
public sealed class CsGlobals
{
    public string msg = "";
    public MapShim channelMap = null!;
    public MapShim globalMap = null!;
    public MapShim sourceMap = null!;
    public ScriptLogger logger = null!;
    public ScriptUtil util = new();
}

public sealed class ScriptRunner(EngineOptions options, ILogger<ScriptRunner> log, global::Engine.Runtime.Engine.Mailer? mailer = null)
{
    private readonly ConcurrentDictionary<string, Script<object>> _csCache = new();

    private const string Prelude = """
        var channelMap = { get: function(k){ return __cm.Get(k); }, put: function(k,v){ __cm.Put(k,v); }, containsKey: function(k){ return __cm.Contains(k); } };
        var globalMap  = { get: function(k){ return __gm.Get(k); }, put: function(k,v){ __gm.Put(k,v); }, containsKey: function(k){ return __gm.Contains(k); } };
        var sourceMap  = { get: function(k){ return __sm.Get(k); }, containsKey: function(k){ return __sm.Contains(k); } };
        var $c = function(k,v){ if (arguments.length > 1) { __cm.Put(k,v); return; } return __cm.Get(k); };
        var $g = function(k,v){ if (arguments.length > 1) { __gm.Put(k,v); return; } return __gm.Get(k); };
        var $s = function(k){ return __sm.Get(k); };
        var logger = { info: function(m){ __log.Info(String(m)); }, warn: function(m){ __log.Warn(String(m)); },
                       error: function(m){ __log.Error(String(m)); }, debug: function(m){ __log.Debug(String(m)); } };
        var Hl7 = { parse: function(text){ var m = __hl7.Parse(String(text)); return {
            get: function(p){ return m.Get(p); }, set: function(p, v){ m.Set(p, String(v)); }, has: function(p){ return m.Has(p); },
            count: function(id){ return m.Count(id); }, remove: function(id, i){ m.Remove(id, i === undefined ? -1 : i); },
            addSegment: function(t){ m.AddSegment(t); }, toString: function(){ return m.ToText(); } }; } };
        function uuid(){ return __util.Uuid(); }
        var DateUtil = { now: function(f){ return __util.Now(f); } };
        var Base64 = { encode: function(s){ return __util.Base64Encode(s); }, decode: function(s){ return __util.Base64Decode(s); } };
        var NbDoc = { info: function(t){ return JSON.parse(__util.DocInfo(String(t))); }, convert: function(t, f){ return String(__util.ConvertDoc(String(t), String(f || 'json'))); },
          extension: function(f){ return String(__util.DocExtension(String(f))); } };
        var __dsl = function(x){ return (x !== null && typeof x === 'object' && typeof x.length === 'number') ? Array.prototype.map.call(x, String) : (typeof x === 'object' && x && typeof x.toArray === 'function') ? x.toArray().map(String) : [String(x)]; };
        var destinationSet = { remove: function(x){ return __ds.Remove(__dsl(x)); }, removeAll: function(){ __ds.RemoveAll(); }, removeAllExcept: function(x){ return __ds.RemoveAllExcept(__dsl(x)); },
          contains: function(x){ return __ds.Contains(String(x)); }, isEmpty: function(){ return __ds.Count() === 0; }, size: function(){ return __ds.Count(); } };
        """;

    // parsed once; every run reuses them
    private static readonly Jint.Prepared<Acornima.Ast.Script> PreludeP = Jint.Engine.PrepareScript(Prelude);
    private static readonly Jint.Prepared<Acornima.Ast.Script> MirthP = Jint.Engine.PrepareScript(MirthPrelude.Js);

    /// <summary>Checks that library code loads (syntax and top-level code). Returns an error message, or null when it is fine.</summary>
    public string? CheckLibrary(string code)
    {
        try
        {
            var engine = new Jint.Engine(o => { o.TimeoutInterval(TimeSpan.FromSeconds(2)); o.LimitMemory(32L * 1024 * 1024); o.LimitRecursion(128); });
            engine.SetValue("__cm", new MapShim(new Dictionary<string, object?>())); engine.SetValue("__gm", new MapShim(new Dictionary<string, object?>()));
            engine.SetValue("__sm", new MapShim(new Dictionary<string, object?>())); engine.SetValue("__log", new ScriptLogger(new List<string>(), log)); engine.SetValue("__util", new ScriptUtil()); engine.SetValue("__hl7", new Hl7Factory());
            using var db = Services(engine, new ScriptContext(), CancellationToken.None);
            engine.Execute(PreludeP);
            engine.Execute(MirthP);
            engine.Execute(MirthPrelude.Rewrite(code));
            return null;
        }
        catch (Exception ex) when (ex is not OutOfMemoryException) { return ex.Message; }
    }

    /// <summary>Runs a transformer or preprocessor. Returns the new message text.</summary>
    public async Task<string> TransformAsync(ScriptConfig script, ScriptContext ctx, CancellationToken ct)
    {
        var result = await ExecuteAsync(script, ctx, filter: false, ct);
        return result switch
        {
            null => ctx.Msg,
            string s => s,
            _ => JsonSerializer.Serialize(result)
        };
    }

    /// <summary>Returns true when the message should continue, false when it is filtered out.</summary>
    public async Task<bool> FilterAsync(ScriptConfig script, ScriptContext ctx, CancellationToken ct)
    {
        // Rule Builder: the rules are the filter
        script = FilterRules.Resolve(script, ctx.Msg);
        var result = await ExecuteAsync(script, ctx, filter: true, ct);
        return result switch
        {
            null => true,
            bool b => b,
            string s => !(s.Equals("false", StringComparison.OrdinalIgnoreCase) || s == "0" || s == ""),
            double d => d != 0,
            _ => true
        };
    }

    private Task<object?> ExecuteAsync(ScriptConfig script, ScriptContext ctx, bool filter, CancellationToken ct)
    {
        if (!script.Enabled || string.IsNullOrWhiteSpace(script.Code)) return Task.FromResult<object?>(null);
        return script.Language.ToLowerInvariant() switch
        {
            "javascript" or "js" => Task.FromResult(RunJs(script.Code, ctx, filter, ct)),
            "mirth" => Task.FromResult(RunMirth(script, ctx, filter, ct)),
            "csharp" or "c#" or "cs" => RunCSharpAsync(script.Code, ctx, ct),
            _ => throw new ScriptException($"Unsupported script language '{script.Language}'.")
        };
    }

    private object? RunJs(string code, ScriptContext ctx, bool filter, CancellationToken ct)
    {
        try
        {
            var logger = new ScriptLogger(ctx.Logs, log);
            var engine = new Jint.Engine(o => Limits(o, options.ScriptTimeoutSeconds, 64L * 1024 * 1024, ct));
            engine.SetValue("__cm", new MapShim(ctx.ChannelMap));
            engine.SetValue("__gm", new MapShim(ctx.GlobalMap));
            engine.SetValue("__sm", new MapShim(ctx.SourceMap));
            engine.SetValue("__log", logger);
            engine.SetValue("__util", new ScriptUtil());
            engine.SetValue("__hl7", new Hl7Factory());
            engine.SetValue("__input", ctx.Msg);
            using var db = Services(engine, ctx, ct);
            engine.Execute(PreludeP);
            // shared libraries usually come from Mirth, so they get the Mirth helpers too
            if (ctx.Library.Length > 0) { engine.Execute(MirthP); engine.Execute(ctx.Library, "library"); }

            var defaultUndefined = filter ? "true" : "msg";
            var wrapped = "(function(msg){ var r = (function(){\n" + code + "\n})(); if (r === undefined) r = " + defaultUndefined +
                          "; var t = typeof r; return { t: t, v: (t === 'object' && r !== null) ? JSON.stringify(r) : r }; })(__input)";
            var res = engine.Evaluate(wrapped, "script").AsObject();
            var v = res.Get("v");
            if (v.IsNull() || v.IsUndefined()) return null;
            var value = v.ToObject();
            if (!filter && value is string s) ctx.Msg = s;
            return value;
        }
        catch (Jint.Runtime.JavaScriptException ex)
        {
            throw JsError(ex, code, 1);
        }
        catch (TimeoutException ex)
        {
            throw new ScriptException($"Script exceeded {options.ScriptTimeoutSeconds}s time limit.", ex);
        }
        catch (Jint.Runtime.ExecutionCanceledException ex)
        {
            throw new ScriptException("Script was cancelled.", ex);
        }
        catch (Jint.Runtime.MemoryLimitExceededException ex)
        {
            throw new ScriptException("Script exceeded the memory limit.", ex);
        }
        catch (Jint.Runtime.RecursionDepthOverflowException ex)
        {
            throw new ScriptException("Script exceeded the recursion limit.", ex);
        }
        catch (Jint.Runtime.StatementsCountOverflowException ex)
        {
            throw new ScriptException("Script exceeded the statement limit.", ex);
        }
        catch (Exception ex) when (ex is not ScriptException && ex is not OperationCanceledException)
        {
            throw new ScriptException($"JavaScript error: {ex.Message}", ex);
        }
    }

    /// <summary>Runs a Mirth-style script: msg and tmp are XML objects built from the message and its data type.</summary>
    private object? RunMirth(ScriptConfig script, ScriptContext ctx, bool filter, CancellationToken ct)
    {
        try
        {
            var engine = new Jint.Engine(o => Limits(o, options.ScriptTimeoutSeconds, 64L * 1024 * 1024, ct));
            engine.SetValue("__cm", new MapShim(ctx.ChannelMap));
            engine.SetValue("__gm", new MapShim(ctx.GlobalMap));
            engine.SetValue("__sm", new MapShim(ctx.SourceMap));
            engine.SetValue("__log", new ScriptLogger(ctx.Logs, log));
            engine.SetValue("__util", new ScriptUtil());
            engine.SetValue("__hl7", new Hl7Factory());
            using var db = Services(engine, ctx, ct);
            engine.Execute(PreludeP);
            engine.Execute(MirthP);
            if (ctx.Library.Length > 0) engine.Execute(ctx.Library, "library");
            var inType = MessageXml.Normalize(script.InType);
            var outType = MessageXml.Normalize(script.OutType == "" ? script.InType : script.OutType);
            var raw = inType == "raw";
            engine.SetValue("__inTree", raw ? "" : MessageXml.ToTreeJson(ctx.Msg, inType, script.InSeparators));
            engine.SetValue("__inRaw", ctx.Msg);
            engine.SetValue("__tplTree", string.IsNullOrWhiteSpace(script.OutTemplate) || outType == "raw" ? "" : MessageXml.ToTreeJson(script.OutTemplate, outType, script.OutSeparators));
            var body = MirthPrelude.Rewrite(script.Code);
            var wrapped = "(function(){ var msg = " + (raw ? "__inRaw" : "__X.fromTree(__inTree)") + "; var tmp = (__tplTree === '' ? undefined : __X.fromTree(__tplTree));\n" +
                "var r = (function(){\n" + body + "\n})();\n" +
                (raw ? "var out = (typeof r === 'string') ? r : (tmp !== undefined ? tmp : msg);\n" : "var out = (tmp !== undefined ? tmp : msg);\n") +
                "return { v: (typeof r === 'boolean' || typeof r === 'number') ? r : null, tree: " + (raw ? "String(out)" : "__X.toTree(out)") + " }; })()";
            var res = engine.Evaluate(wrapped, "script").AsObject();
            if (filter)
            {
                var v = res.Get("v");
                return v.IsNull() || v.IsUndefined() ? true : v.ToObject();
            }
            var tree = res.Get("tree").AsString();
            var text = raw ? tree : MessageXml.FromTreeJson(tree, outType, script.OutSeparators);
            ctx.Msg = text;
            return text;
        }
        catch (Jint.Runtime.JavaScriptException ex)
        {
            throw JsError(ex, script.Code, 2);
        }
        catch (Exception ex) when (ex is Jint.Runtime.ExecutionCanceledException or TimeoutException)
        {
            throw new ScriptException($"Script exceeded {options.ScriptTimeoutSeconds}s time limit.", ex);
        }
        catch (Exception ex) when (ex is not ScriptException && ex is not OperationCanceledException)
        {
            throw new ScriptException($"JavaScript error: {ex.Message}", ex);
        }
    }
    private static readonly System.Text.RegularExpressions.Regex FrameRx = new(@"at (?:(?<fn>\S+) \()?(?<src>[A-Za-z]+):(?<line>\d+):\d+", System.Text.RegularExpressions.RegexOptions.Compiled);
    /// <summary>Turns a Jint error into a ScriptException with the line and frames in the user's script. offset = wrapper lines before the user's first line.</summary>
    internal static ScriptException JsError(Jint.Runtime.JavaScriptException ex, string code, int offset)
    {
        var frames = new List<(string, int)>();
        foreach (System.Text.RegularExpressions.Match f in FrameRx.Matches(ex.JavaScriptStackTrace ?? ""))
        {
            if (f.Groups["src"].Value != "script") continue;
            var line = int.Parse(f.Groups["line"].Value, System.Globalization.CultureInfo.InvariantCulture) - offset;
            var userLines = code.Split('\n').Length;
            if (line < 1 || line > userLines) continue;
            var fn = f.Groups["fn"].Value;
            frames.Add((fn is "(anonymous)" or "delegate" ? "" : fn, line));
        }
        int? at = frames.Count > 0 ? frames[0].Item2
            : ex.Location.SourceFile == "script" && ex.Location.Start.Line - offset >= 1 ? ex.Location.Start.Line - offset : null;
        var text = $"JavaScript error: {ex.Message}" + (at is { } l ? $" (line {l})" : "");
        return new ScriptException(text, ex) { ScriptLine = at, Details = ex.Message, Frames = frames, Code = code };
    }
    private static Jint.Options Limits(Jint.Options o, int timeoutSeconds, long memory, CancellationToken ct)
    {
        o.TimeoutInterval(TimeSpan.FromSeconds(timeoutSeconds));
        o.LimitMemory(memory);
        o.LimitRecursion(256);
        o.CancellationToken(ct);
        // errors of host calls (HTTP, database, files) become script errors with a line number, and scripts can catch them like in Mirth
        Jint.OptionsExtensions.CatchClrExceptions(o, e => e is not OperationCanceledException and not ScriptException);
        return o;
    }
    private ScriptDb Services(Jint.Engine engine, ScriptContext ctx, CancellationToken ct)
    {
        var db = new ScriptDb(options, ct);
        db.Http = new ScriptHttp(options, ct);
        engine.SetValue("__http", db.Http);
        engine.SetValue("__route", ctx.Route);
        engine.SetValue("__db", db);
        engine.SetValue("__ds", ctx.Destinations);
        engine.SetValue("__file", new ScriptFiles(options, ctx.TenantId));
        engine.SetValue("__mail", new ScriptMail(mailer, ct));
        engine.SetValue("__cfgm", new MapShim(ctx.Config.ToDictionary(k => k.Key, k => (object?)k.Value, StringComparer.OrdinalIgnoreCase)));
        return db;
    }

    /// <summary>
    /// Runs a JavaScript Reader script. Whatever it returns becomes messages: a string is one message,
    /// an array gives one message per item, XML is sent as XML, objects as JSON, nothing means no message.
    /// </summary>
    public Task<List<string>> ReadAsync(ScriptConfig script, ScriptContext ctx, CancellationToken ct)
    {
        if (!script.Enabled || string.IsNullOrWhiteSpace(script.Code)) return Task.FromResult(new List<string>());
        return Task.Run(() =>
        {
            try
            {
                var engine = new Jint.Engine(o => Limits(o, Math.Max(options.ScriptTimeoutSeconds, 60), 128L * 1024 * 1024, ct));
                engine.SetValue("__cm", new MapShim(ctx.ChannelMap));
                engine.SetValue("__gm", new MapShim(ctx.GlobalMap));
                engine.SetValue("__sm", new MapShim(ctx.SourceMap));
                engine.SetValue("__log", new ScriptLogger(ctx.Logs, log));
                engine.SetValue("__util", new ScriptUtil());
                engine.SetValue("__hl7", new Hl7Factory());
                using var db = Services(engine, ctx, ct);
                engine.Execute(PreludeP);
                engine.Execute(MirthP);
                if (ctx.Library.Length > 0) engine.Execute(ctx.Library, "library");
                var body = MirthPrelude.Rewrite(script.Code);
                var wrapped = "(function(){ var msg = ''; var r = (function(){\n" + body + "\n})(); var out = [];\n" +
                    "function add(v){ if (v === null || v === undefined) return; if (__X.isList(v)) out.push(v.toXMLString()); else if (typeof v === 'object') out.push(JSON.stringify(v)); else out.push(String(v)); }\n" +
                    "if (Array.isArray(r)) r.forEach(add); else if (r && typeof r.size === 'function' && typeof r.get === 'function') { for (var i = 0; i < r.size(); i++) add(r.get(i)); } else add(r);\n" +
                    "return JSON.stringify(out); })()";
                var json = engine.Evaluate(wrapped, "script").AsString();
                return JsonSerializer.Deserialize<List<string>>(json) ?? new List<string>();
            }
            catch (Jint.Runtime.JavaScriptException ex) { throw JsError(ex, script.Code, 1); }
            catch (Exception ex) when (ex is not ScriptException && ex is not OperationCanceledException) { throw new ScriptException($"JavaScript error: {ex.Message}", ex); }
        }, ct);
    }

    /// <summary>Checks that a Mirth-style script parses once Mirth-only syntax is rewritten. Null when it is fine.</summary>
    public static string? CheckMirthSyntax(string code)
    {
        try { Jint.Engine.PrepareScript("(function(){\n" + MirthPrelude.Rewrite(code) + "\n})"); return null; }
        catch (Exception ex) { return ex.Message; }
    }
    private static readonly string[] CsImports =
        ["System", "System.Linq", "System.Text", "System.Collections.Generic", "System.Text.Json", "System.Text.RegularExpressions", "System.Xml.Linq", "System.Globalization"];

    private async Task<object?> RunCSharpAsync(string code, ScriptContext ctx, CancellationToken ct)
    {
        if (!options.AllowCSharpScripts) throw new ScriptException("C# scripts are disabled on this server.");
        var key = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(code)));
        Script<object> script;
        try
        {
            script = _csCache.GetOrAdd(key, _ =>
            {
                var opts = ScriptOptions.Default
                    .WithReferences(
                        typeof(object).Assembly, typeof(Enumerable).Assembly, typeof(JsonSerializer).Assembly,
                        typeof(System.Text.RegularExpressions.Regex).Assembly, typeof(System.Xml.Linq.XDocument).Assembly,
                        typeof(CsGlobals).Assembly, typeof(List<>).Assembly, Assembly.Load("System.Runtime"),
                        Assembly.Load("System.Collections"), Assembly.Load("System.Linq"))
                    .WithImports(CsImports);
                var s = CSharpScript.Create<object>(code, opts, typeof(CsGlobals));
                var errors = s.Compile().Where(d => d.Severity == Microsoft.CodeAnalysis.DiagnosticSeverity.Error).Select(d => d.ToString()).ToList();
                if (errors.Count > 0) throw new ScriptException("C# compile error: " + string.Join("; ", errors.Take(5)));
                return s;
            });
        }
        catch (ScriptException) { throw; }
        catch (Exception ex) { throw new ScriptException("C# compile error: " + ex.Message, ex); }

        var globals = new CsGlobals
        {
            msg = ctx.Msg,
            channelMap = new MapShim(ctx.ChannelMap),
            globalMap = new MapShim(ctx.GlobalMap),
            sourceMap = new MapShim(ctx.SourceMap),
            logger = new ScriptLogger(ctx.Logs, log)
        };
        try
        {
            using var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
            cts.CancelAfter(TimeSpan.FromSeconds(options.ScriptTimeoutSeconds));
            var state = await script.RunAsync(globals, cts.Token);
            ctx.Msg = globals.msg;
            return state.ReturnValue;
        }
        catch (OperationCanceledException ex)
        {
            throw new ScriptException($"Script exceeded {options.ScriptTimeoutSeconds}s time limit.", ex);
        }
        catch (Exception ex) when (ex is not ScriptException)
        {
            throw new ScriptException($"C# runtime error: {ex.Message}", ex);
        }
    }
}
