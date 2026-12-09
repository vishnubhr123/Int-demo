using System.Text.Json;
using System.Text.Json.Serialization;

namespace Engine.Core;

public static class Roles
{
    public const string SuperAdmin = "SuperAdmin";
    public const string TenantAdmin = "TenantAdmin";
    public const string Editor = "Editor";
    public const string Viewer = "Viewer";
    /// <summary>A trading partner's portal user: only the partner portal, never staff screens. Not in <see cref="All"/>.</summary>
    public const string Partner = "Partner";
    public static readonly string[] All = [SuperAdmin, TenantAdmin, Editor, Viewer];
}

public static class MessageStatus
{
    public const string Received = "RECEIVED";
    public const string Filtered = "FILTERED";
    public const string Queued = "QUEUED";
    public const string Sent = "SENT";
    public const string Error = "ERROR";
    public const string Processed = "PROCESSED";
    /// <summary>Waiting with a reason code (vendor profile check failed); nothing was delivered. Never removed by pruning.</summary>
    public const string Held = "HELD";
    /// <summary>A held message that support decided not to process.</summary>
    public const string Rejected = "REJECTED";
}

public static class DestStatus
{
    /// <summary>Waits for the destinations before it (Wait for previous destination).</summary>
    public const string Waiting = "WAITING";
    public const string Queued = "QUEUED";
    public const string Sending = "SENDING";
    public const string Retry = "RETRY";
    public const string Sent = "SENT";
    public const string Error = "ERROR";
    public const string Filtered = "FILTERED";
}

public sealed class ScriptConfig
{
    public string Language { get; set; } = "javascript";
    public string Code { get; set; } = "";
    public bool Enabled { get; set; } = true;
    /// <summary>Language "mirth": JavaScript that reads msg/tmp as XML, the way Mirth Connect scripts do.</summary>
    public string InType { get; set; } = "";
    public string OutType { get; set; } = "";
    /// <summary>Element, sub-element and segment separator characters, in that order (for example "*:~"). Empty means detect.</summary>
    public string InSeparators { get; set; } = "";
    public string OutSeparators { get; set; } = "";
    /// <summary>Mirth outbound template: tmp starts as this message.</summary>
    public string OutTemplate { get; set; } = "";
    /// <summary>
    /// Rule Builder (no code): when the list is not empty this filter is these rules, and Code is generated from them.
    /// Each rule is joined to the one before with its Operator (AND binds before OR, as in Mirth).
    /// </summary>
    public List<FilterRule>? Rules { get; set; }
}
public sealed class FilterRule
{
    /// <summary>AND or OR (ignored on the first rule).</summary>
    public string Operator { get; set; } = "AND";
    /// <summary>
    /// What to test: a field path (BIG.02 or ST.01 for X12, PID.5.1 for HL7, order/id for XML and JSON), map:key for a map value
    /// (channel map, then source map, then configuration), or empty for the whole message.
    /// </summary>
    public string Field { get; set; } = "";
    /// <summary>exists, notExists, equals, notEquals, contains, notContains, startsWith, matches, greaterThan, lessThan, empty, notEmpty.</summary>
    public string Condition { get; set; } = "equals";
    /// <summary>Compared values; any one of them matches (equals, contains, startsWith, matches).</summary>
    public List<string> Values { get; set; } = [];
    public bool IgnoreCase { get; set; }
    public string Name { get; set; } = "";
    public bool Enabled { get; set; } = true;
}

public sealed class MappingRef
{
    public Guid MappingId { get; set; }
    public bool Enabled { get; set; } = true;
}
/// <summary>
/// OnCare invoice rule: reads vendor invoices (EDI 810, cXML or a vendor flat file) the way OnCare does and turns them into
/// OnCare invoices (JSON with header, lines, charges and a balance check).
/// </summary>
/// <summary>Runs an approved vendor profile: format -> canonical document -> routines -> check. Documents that fail the check are held with a reason code.</summary>
public sealed class ProfileRef
{
    public Guid ProfileId { get; set; }
    public bool Enabled { get; set; } = true;
}
public sealed class InvoiceRuleRef
{
    public bool Enabled { get; set; } = true;
    /// <summary>OnCare parser name, for example InvoiceEdi810Discount, or "auto" to pick the best fitting rule per file.</summary>
    public string Rule { get; set; } = "";
    public int CustomerId { get; set; }
    public string VendorName { get; set; } = "";
    /// <summary>Largest tax difference (in currency) that OnCare reconciles automatically.</summary>
    public decimal AllowedVariance { get; set; } = 0.01m;
    public int? DecimalPoints { get; set; }
    /// <summary>"error" = an invoice that does not balance stops the message; "flag" = it is sent on and marked.</summary>
    public string WhenNotBalanced { get; set; } = "error";
}

public sealed class X12Options
{
    public bool Enabled { get; set; }
    /// <summary>none, 997, 999 or auto (999 for HIPAA 005010X files, else 997)</summary>
    public string AckKind { get; set; } = "997";
    /// <summary>Implementation guide: empty = base X12 checks only (as before), auto = from ST03/GS08, or a guide id such as 005010X222A1 (optionally @version).</summary>
    public string Guide { get; set; } = "";
    /// <summary>When true a file with validation errors is stopped (status ERROR) and a rejecting acknowledgment is produced.</summary>
    public bool RejectInvalid { get; set; } = true;
}

public class ConnectorConfig
{
    public string Type { get; set; } = "";
    public Dictionary<string, string> Settings { get; set; } = new();

    public string Get(string key, string fallback = "")
    {
        if (Settings.TryGetValue(key, out var v)) return v;
        foreach (var kv in Settings)
            if (string.Equals(kv.Key, key, StringComparison.OrdinalIgnoreCase)) return kv.Value;
        return fallback;
    }

    public int GetInt(string key, int fallback)
        => int.TryParse(Get(key), out var n) ? n : fallback;

    public bool GetBool(string key, bool fallback)
        => bool.TryParse(Get(key), out var b) ? b : fallback;

    public string Require(string key)
    {
        var v = Get(key);
        if (string.IsNullOrWhiteSpace(v)) throw new ArgumentException($"Setting '{key}' is required for connector type '{Type}'.");
        return v;
    }
}

public sealed class DestinationConfig : ConnectorConfig
{
    public string Name { get; set; } = "";
    public bool Enabled { get; set; } = true;
    public ScriptConfig? Filter { get; set; }
    public ScriptConfig? Transformer { get; set; }
    public MappingRef? Mapping { get; set; }
    /// <summary>When true this destination receives the X12 acknowledgment instead of the message.</summary>
    public bool SendsAck { get; set; }
    /// <summary>Routing by configuration (vendor profile channels): only documents whose field matches one of the values go here.</summary>
    public RouteRule? Route { get; set; }
    /// <summary>Mirth "Wait for previous destination": sent only after every destination above it was delivered (or filtered).</summary>
    public bool WaitForPrevious { get; set; }
    /// <summary>Mirth response transformer: runs on what the destination answered (HTTP body, SOAP reply, HL7 ACK...). msg is the response.</summary>
    public ScriptConfig? ResponseTransformer { get; set; }
    /// <summary>Attachment handler: put the attachments taken out of the message back before sending. Default on.</summary>
    public bool Reattach { get; set; } = true;
}
/// <summary>
/// Mirth attachment handler: large parts of the message (Base64 PDFs, images) are taken out when the message arrives and stored
/// separately; the message keeps a token ${ATTACH:id}. Destinations put them back when sending, unless switched off.
/// </summary>
public sealed class AttachmentOptions
{
    /// <summary>none, regex (each match, or its first group), hl7 (OBX-5 data of ED/RP observations) or entire (the whole message).</summary>
    public string Mode { get; set; } = "none";
    public string Pattern { get; set; } = "";
    public string MimeType { get; set; } = "application/octet-stream";
    /// <summary>Shorter values stay in the message.</summary>
    public int MinLength { get; set; } = 1024;
    public static readonly string[] Modes = ["none", "regex", "hl7", "entire"];
}
/// <summary>Mirth custom metadata column: a value taken from each message, shown and searchable in the message list.</summary>
public sealed class MetadataColumn
{
    public string Name { get; set; } = "";
    /// <summary>raw (as received) or transformed.</summary>
    public string From { get; set; } = "raw";
    /// <summary>hl7 (PID.3.1), x12 (BIG02), json (a.b[0].c), xml (Order/Id or @attr), regex (first group).</summary>
    public string Kind { get; set; } = "regex";
    public string Path { get; set; } = "";
}
public sealed class RouteRule
{
    /// <summary>customer.platform, customer.customerCode, customer.tenantId, shipTo.id or documentType.</summary>
    public string Field { get; set; } = "customer.platform";
    public List<string> Values { get; set; } = [];
    public static readonly string[] Fields = ["customer.platform", "customer.customerCode", "customer.tenantId", "shipTo.id", "documentType"];
}

public sealed class ChannelConfig
{
    public ConnectorConfig Source { get; set; } = new();
    public ScriptConfig? Preprocessor { get; set; }
    public ScriptConfig? Filter { get; set; }
    public ScriptConfig? Transformer { get; set; }
    public MappingRef? Mapping { get; set; }
    public InvoiceRuleRef? InvoiceRule { get; set; }
    public ProfileRef? Profile { get; set; }
    /// <summary>Mirth channel dependencies: channels (by name) that must be running before this one starts.</summary>
    public List<string> DependsOn { get; set; } = [];
    /// <summary>Mirth custom metadata columns.</summary>
    public List<MetadataColumn> Metadata { get; set; } = [];
    public AttachmentOptions? Attachments { get; set; }
    public X12Options? X12 { get; set; }
    public List<DestinationConfig> Destinations { get; set; } = new();
    /// <summary>Script that produces messages when the source type is "script" (Mirth JavaScript Reader).</summary>
    public ScriptConfig? SourceScript { get; set; }
    /// <summary>Runs once when the channel starts (Mirth deploy script).</summary>
    public ScriptConfig? DeployScript { get; set; }
    /// <summary>Runs once when the channel stops (Mirth undeploy script).</summary>
    public ScriptConfig? UndeployScript { get; set; }
    /// <summary>Runs after each message has been processed and its deliveries queued (Mirth postprocessor).</summary>
    public ScriptConfig? Postprocessor { get; set; }
    public int MaxRetries { get; set; } = 5;
    public int RetryBackoffSeconds { get; set; } = 5;
    /// <summary>Data pruning: days to keep this channel's messages. null = the server setting (Engine:RetentionDays), 0 = never remove.</summary>
    public int? RetentionDays { get; set; }
    /// <summary>Days to keep message content (bodies). After that only the status and delivery history remain. null or 0 = keep content as long as the message.</summary>
    public int? ContentRetentionDays { get; set; }
    /// <summary>Archive messages before removing them. null = the server setting (Engine:ArchiveBeforePrune).</summary>
    public bool? ArchiveBeforePrune { get; set; }

    public static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull
    };

    public string ToJson() => JsonSerializer.Serialize(this, Json);
    /// <summary>JSON for the database: secret settings sealed when encryption of stored secrets is on.</summary>
    public string ToStorageJson() => SecretBox.Enabled ? SecretBox.SealedCopy(this).ToJson() : ToJson();
    /// <summary>Reads a configuration; sealed secret settings (as stored) are decrypted.</summary>
    public static ChannelConfig FromJson(string json)
    {
        var c = JsonSerializer.Deserialize<ChannelConfig>(json, Json) ?? new();
        if (json.Contains(SecretBox.Prefix, StringComparison.Ordinal)) SecretBox.OpenSettings(c);
        return c;
    }

    /// <summary>Returns validation errors, empty when the config is usable.</summary>
    public List<string> Validate()
    {
        var errors = new List<string>();
        if (string.IsNullOrWhiteSpace(Source.Type)) errors.Add("Source connector type is required.");
        if (Source.Type == "script" && string.IsNullOrWhiteSpace(SourceScript?.Code)) errors.Add("A script source needs a script that returns the messages.");
        if (Destinations.Count == 0) errors.Add("At least one destination is required.");
        if (InvoiceRule is { Enabled: true } ir)
        {
            if (string.IsNullOrWhiteSpace(ir.Rule)) errors.Add("Choose an invoice rule, or switch the invoice rule off.");
            if (ir.WhenNotBalanced is not ("error" or "flag")) errors.Add("When an invoice does not balance: choose error or flag.");
            if (ir.AllowedVariance is < 0 or > 100) errors.Add("Allowed tax difference must be between 0 and 100.");
            if (ir.DecimalPoints is < 0 or > 6) errors.Add("Decimal places must be between 0 and 6.");
        }
        var metaNames = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var m in Metadata)
        {
            if (!System.Text.RegularExpressions.Regex.IsMatch(m.Name ?? "", @"^[A-Za-z][A-Za-z0-9_]{0,39}$")) errors.Add($"Metadata column '{m.Name}': use letters, digits and _ (max 40), starting with a letter.");
            else if (!metaNames.Add(m.Name)) errors.Add($"Metadata column '{m.Name}' appears twice.");
            if (m.Kind is not ("hl7" or "x12" or "json" or "xml" or "regex")) errors.Add($"Metadata column '{m.Name}': choose hl7, x12, json, xml or regex.");
            if (string.IsNullOrWhiteSpace(m.Path)) errors.Add($"Metadata column '{m.Name}' needs a path.");
            if (m.Kind == "regex") { try { _ = new System.Text.RegularExpressions.Regex(m.Path ?? ""); } catch (ArgumentException) { errors.Add($"Metadata column '{m.Name}': the pattern is not valid."); } }
        }
        if (Metadata.Count > 20) errors.Add("At most 20 metadata columns.");
        if (Attachments is { } att && att.Mode != "none")
        {
            if (!AttachmentOptions.Modes.Contains(att.Mode)) errors.Add("Attachments: choose none, regex, hl7 or entire.");
            if (att.Mode == "regex")
            {
                if (string.IsNullOrWhiteSpace(att.Pattern)) errors.Add("Attachments: a pattern is needed.");
                else { try { _ = new System.Text.RegularExpressions.Regex(att.Pattern); } catch (ArgumentException) { errors.Add("Attachments: the pattern is not valid."); } }
            }
            if (att.MinLength is < 0 or > 100_000_000) errors.Add("Attachments: the minimum size must be 0 or more.");
        }
        var respondFrom = Source.Get("respondFrom");
        if (respondFrom is not ("" or "auto" or "none") && !Destinations.Any(d => d.Name.Equals(respondFrom, StringComparison.OrdinalIgnoreCase)))
            errors.Add($"The source responds with destination '{respondFrom}', but there is no destination with that name.");
        if (DependsOn.Any(string.IsNullOrWhiteSpace)) errors.Add("A dependency needs a channel name.");
        if (RetentionDays is < 0 or > 3650) errors.Add("Keep messages for 0 (forever) to 3650 days.");
        if (ContentRetentionDays is < 0 or > 3650) errors.Add("Keep message content for 0 to 3650 days.");
        if (ContentRetentionDays > 0 && RetentionDays > 0 && ContentRetentionDays > RetentionDays) errors.Add("Message content cannot be kept longer than the message itself.");
        var names = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var d in Destinations)
        {
            if (string.IsNullOrWhiteSpace(d.Name)) errors.Add("Every destination needs a name.");
            else if (!names.Add(d.Name)) errors.Add($"Duplicate destination name '{d.Name}'.");
            if (string.IsNullOrWhiteSpace(d.Type)) errors.Add($"Destination '{d.Name}' needs a type.");
        }
        if (Destinations.Any(d => d.SendsAck) && (X12 is null || !X12.Enabled || X12.AckKind == "none"))
            errors.Add("A destination is marked to receive acknowledgments, but X12 acknowledgments are not switched on.");
        if (MaxRetries is < 0 or > 100) errors.Add("MaxRetries must be between 0 and 100.");
        if (RetryBackoffSeconds is < 1 or > 3600) errors.Add("RetryBackoffSeconds must be between 1 and 3600.");
        return errors;
    }

    public IEnumerable<ScriptConfig> AllScripts()
    {
        foreach (var s in new[] { Preprocessor, Filter, Transformer, SourceScript, DeployScript, UndeployScript, Postprocessor }) if (s is not null) yield return s;
        foreach (var d in Destinations)
        {
            if (d.Filter is not null) yield return d.Filter;
            if (d.Transformer is not null) yield return d.Transformer;
            if (d.ResponseTransformer is not null) yield return d.ResponseTransformer;
        }
    }
}

/// <summary>Masks and restores secret-looking connector settings so they never leave the server in clear text.</summary>
public static class SecretMasker
{
    public const string Mask = "********";
    private static readonly string[] SecretKeys = ["password", "privatekey", "apikey", "connectionstring", "token", "secret", "passphrase", "clientcertificate"];

    public static bool IsSecret(string key)
        => SecretKeys.Any(s => key.Contains(s, StringComparison.OrdinalIgnoreCase));

    public static ChannelConfig MaskCopy(ChannelConfig cfg)
    {
        var copy = ChannelConfig.FromJson(cfg.ToJson());
        foreach (var c in Connectors(copy))
            foreach (var k in c.Settings.Keys.ToList())
                if (IsSecret(k) && !string.IsNullOrEmpty(c.Settings[k])) c.Settings[k] = Mask;
        return copy;
    }

    /// <summary>Where the client sent the mask back unchanged, keep the stored secret.</summary>
    public static void RestoreMasked(ChannelConfig incoming, ChannelConfig? existing)
    {
        if (existing is null) return;
        var oldSource = existing.Source;
        Restore(incoming.Source, oldSource);
        foreach (var d in incoming.Destinations)
        {
            var old = existing.Destinations.FirstOrDefault(x => string.Equals(x.Name, d.Name, StringComparison.OrdinalIgnoreCase));
            if (old is not null) Restore(d, old);
        }
    }

    private static void Restore(ConnectorConfig now, ConnectorConfig old)
    {
        foreach (var k in now.Settings.Keys.ToList())
            if (now.Settings[k] == Mask && old.Settings.TryGetValue(k, out var v)) now.Settings[k] = v;
    }

    private static IEnumerable<ConnectorConfig> Connectors(ChannelConfig c)
    {
        yield return c.Source;
        foreach (var d in c.Destinations) yield return d;
    }
}
