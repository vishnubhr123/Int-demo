namespace Engine.Runtime.Connectors;

public sealed record FieldDef(string Key, string Label, string Kind = "text", bool Required = false, string? Default = null, string? Help = null, string[]? Options = null);
public sealed record ConnectorDef(string Type, string Label, string Role, string Description, FieldDef[] Fields);

/// <summary>Describes every connector and its settings. The UI renders forms from this, so support staff never edit raw JSON.</summary>
public static class ConnectorCatalog
{
    private static readonly FieldDef Mode = new("contentMode", "Content mode", "select", false, "text", "Use base64 for binary files (PDF, DICOM, images).", ["text", "base64"]);
    private static readonly FieldDef Poll = new("pollSeconds", "Check every (seconds)", "number", false, "5");
    private static readonly FieldDef After = new("afterRead", "After reading", "select", false, "move", "move = keep a copy in a 'processed' folder.", ["move", "delete"]);

    public static readonly ConnectorDef[] All =
    [
        new("file", "File / Folder", "both", "Reads or writes files in your tenant folder.",
        [
            new("directory", "Folder", "text", true, "inbox", "Relative to your tenant folder."),
            new("pattern", "File name pattern", "text", false, "*", "For example *.edi or *.csv (source only)."),
            new("fileName", "Output file name", "text", false, "{{messageId}}.dat", "Destination only. Tokens: {{messageId}} {{timestamp}} {{date}} {{source.filename}} {{map.key}}"),
            new("append", "Append to existing file", "bool", false, "false", "Destination only."),
            Poll, After, Mode
        ]),
        new("sftp", "SFTP", "both", "Poll or upload over SSH.",
        [
            new("host", "Host", "text", true), new("port", "Port", "number", false, "22"),
            new("username", "Username", "text", true), new("password", "Password", "password"),
            new("privateKey", "Private key (PEM)", "textarea"), new("passphrase", "Key passphrase", "password"),
            new("hostKeySha256", "Host key fingerprint (SHA256)", "text", false, null, "Recommended. Leave empty to trust any host key."),
            new("remoteDirectory", "Remote folder", "text", false, "/"), new("pattern", "File name pattern", "text", false, "*"),
            new("fileName", "Output file name", "text", false, "{{messageId}}.dat"),
            Poll, After, Mode
        ]),
        new("ftp", "FTP / FTPS", "both", "Poll or upload over FTP, optionally with TLS.",
        [
            new("host", "Host", "text", true), new("port", "Port", "number", false, "21"),
            new("username", "Username", "text", false), new("password", "Password", "password"),
            new("encryption", "Encryption", "select", false, "explicit", null, ["none", "explicit", "implicit"]),
            new("acceptAnyCertificate", "Accept any TLS certificate", "bool", false, "false", "Only for testing."),
            new("remoteDirectory", "Remote folder", "text", false, "/"), new("pattern", "File name pattern", "text", false, "*"),
            new("fileName", "Output file name", "text", false, "{{messageId}}.dat"),
            Poll, After, Mode
        ]),
        new("http", "HTTP / REST", "both", "Source: receive POSTs on /ingest/{channelId}. Destination: call a URL.",
        [
            new("apiKey", "API key (source)", "password", false, null, "Callers send it in the X-Api-Key header."),
            new("url", "URL (destination)", "text", false, null, "Tokens allowed, e.g. https://host/orders/{{messageId}}"),
            new("method", "Method", "select", false, "POST", null, ["POST", "PUT", "PATCH", "GET", "DELETE"]),
            new("contentType", "Content type", "text", false, "application/json"),
            new("headers", "Extra headers", "textarea", false, null, "One per line: Name: value"),
            new("authType", "Authentication", "select", false, "none", null, ["none", "basic", "bearer"]),
            new("username", "Username", "text"), new("password", "Password", "password"), new("token", "Bearer token", "password"),
            new("timeoutSeconds", "Timeout (seconds)", "number", false, "30")
        ]),
        new("mllp", "HL7 MLLP / TCP", "both", "HL7 v2 over TCP with automatic ACK.",
        [
            new("bindAddress", "Listen address (source)", "text", false, "0.0.0.0"), new("port", "Port", "number", true, "6661"),
            new("host", "Host (destination)", "text"), new("waitForAck", "Wait for ACK (destination)", "bool", false, "true"),
            new("timeoutSeconds", "Timeout (seconds)", "number", false, "30")
        ]),
        new("kafka", "Kafka", "both", "Consume from or produce to a Kafka topic.",
        [
            new("bootstrapServers", "Bootstrap servers", "text", true, "localhost:9092"), new("topic", "Topic", "text", true),
            new("groupId", "Consumer group (source)", "text"), new("offsetReset", "Start from (source)", "select", false, "earliest", null, ["earliest", "latest"]),
            new("key", "Message key (destination)", "text", false, "{{messageId}}"),
            new("username", "SASL username", "text"), new("password", "SASL password", "password")
        ]),
        new("db", "Database (PostgreSQL)", "both", "Poll rows with a query or run a statement per message.",
        [
            new("connectionString", "Connection string", "password", true),
            new("query", "Query (source)", "textarea", false, null, "SELECT id, ... FROM table WHERE processed = false"),
            new("updateStatement", "After-read statement (source)", "textarea", false, null, "UPDATE table SET processed = true WHERE id = @id"),
            new("statement", "Statement (destination)", "textarea", false, null, "INSERT INTO t(payload) VALUES (@msg). Also @messageId, @channel, @map_<key>, @source_<key>"),
            Poll
        ]),
        new("channel", "Another channel", "destination", "Hands the message to another deployed channel of your tenant.",
        [new("targetChannel", "Channel name", "text", true)])
    ];
}
