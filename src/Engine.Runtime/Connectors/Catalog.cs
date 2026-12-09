namespace Engine.Runtime.Connectors;

public sealed record FieldDef(string Key, string Label, string Kind = "text", bool Required = false, string? Default = null, string? Help = null, string[]? Options = null);
public sealed record ConnectorDef(string Type, string Label, string Role, string Description, FieldDef[] Fields);

/// <summary>Describes every connector and its settings. The UI renders forms from this, so support staff never edit raw JSON.</summary>
public static class ConnectorCatalog
{
    private static readonly FieldDef Mode = new("contentMode", "Content mode", "select", false, "text", "Use base64 for binary files (PDF, DICOM, images).", ["text", "base64"]);
    private static readonly FieldDef Poll = new("pollSeconds", "Check every (seconds)", "number", false, "5", "0 = only when started by a schedule or the Run now button.");
    private static readonly FieldDef Cron = new("cron", "Or check at these times (schedule)", "text", false, null, "Example: 0 6 * * 1-5 = 06:00 on weekdays. Overrides the interval.");
    private static readonly FieldDef Tz = new("timezone", "Time zone for the schedule", "text", false, "UTC", "For example America/New_York.");
    private static readonly FieldDef FileTpl = new("template", "File content", "textarea", false, null, "Destination only. Empty = the message itself. {{content}} inserts it; {{map.key}} inserts a channel map value (Mirth's ${key}).");
    private static readonly FieldDef Batch = new("batchSplit", "One file holds many messages (batch)", "select", false, "none", "Split each file: lines, hl7 (one per MSH), x12 (one per ST..SE with its envelope), csv (one per row, header repeated), xml (one per element), json (one per array item).", ["none", "lines", "hl7", "x12", "csv", "xml", "json"]);
    private static readonly FieldDef BatchEl = new("batchElement", "XML element that repeats (batch xml)", "text", false, null, "For example Order.");
    private static readonly FieldDef ClientCert = new("clientCertificate", "Client certificate (mutual TLS)", "textarea", false, null, "Only when the partner asks for one: the PFX/PKCS#12 file as Base64 (certutil -encode file.pfx out.txt, or base64 file.pfx).");
    private static readonly FieldDef ClientCertPw = new("clientCertificatePassword", "Client certificate password", "password");
    private static readonly FieldDef TrustedCa = new("trustedCaCertificate", "Trust this CA certificate", "textarea", false, null, "For partners whose server certificate comes from a private CA: paste the CA certificate (PEM, -----BEGIN CERTIFICATE-----).");
    private static readonly FieldDef StoreCert = new("clientCertificateName", "Client certificate from the store", "text", false, null, "The name of a client certificate on the Certificates page. Renewing it there updates every channel that uses it.");
    private static readonly FieldDef StoreCa = new("trustedCaName", "Trusted CA from the store", "text", false, null, "The name of a CA certificate on the Certificates page.");
    private static readonly FieldDef RespondFrom = new("respondFrom", "Reply to the caller with (source)", "text", false, "auto", "auto = the usual reply (message id, ACK). Or the name of a destination: the caller waits and gets what that destination's system answered (Mirth: Respond from).");
    private static readonly FieldDef RespondWait = new("responseTimeoutSeconds", "Wait for that reply (seconds)", "number", false, "30");
    private static readonly FieldDef OnStart = new("pollOnStart", "Check as soon as the channel starts", "select", false, null, "Empty = yes for an interval, no for a schedule.", ["", "true", "false"]);
    private static readonly FieldDef Days = new("activeDays", "Only on these days", "text", false, null, "Days of the week, for example 1-5 (Monday to Friday) or tue,thu. 0 = Sunday. Empty = every day.");
    private static readonly FieldDef Dom = new("activeDayOfMonth", "Only on this day of the month", "number", false, null, "1-31; 31 means the last day in shorter months. Empty = any day.");
    private static readonly FieldDef From = new("activeFrom", "Only from (HH:mm)", "text", false, null, "With 'Only until': checks happen only in this window (it may pass midnight). Empty = all day.");
    private static readonly FieldDef To = new("activeTo", "Only until (HH:mm)", "text", false, null, "End of the window (not included).");
    private static readonly FieldDef After = new("afterRead", "After reading", "select", false, "move", "move = keep a copy in a 'processed' folder.", ["move", "delete"]);

    /// <summary>Inbound mutual TLS on listeners: the client certificate must chain to a trusted CA of the store, and may be pinned.</summary>
    private static readonly FieldDef[] InboundMtls =
    [
        new("requireClientCertificate", "Require a client certificate (mutual TLS)", "bool", false, "false", "Callers must present a certificate that chains to the trusted CA below. For HTTP listeners the server must ask for client certificates (an HTTPS endpoint with ClientCertificateMode, or a proxy that forwards the certificate, see docs)."),
        new("trustedCaName", "Trusted CA from the store", "text", false, null, "The CA certificate (Certificates page) that issued the callers' certificates."),
        new("clientCertificateThumbprints", "Allowed certificates (thumbprints)", "text", false, null, "Optional: only these certificates (SHA-1 or SHA-256 thumbprints, comma separated)."),
    ];
    private static readonly FieldDef[] MllpTls =
    [
        new("tls", "TLS", "bool", false, "false", "Listener: encrypt with the server certificate below."),
        new("clientCertificateName", "Server certificate from the store", "text", false, null, "Listener with TLS: our certificate (PFX with private key) from the Certificates page."),
    ];
    private static ConnectorDef[]? _all;
    public static ConnectorDef[] All => _all ??= Raw.Select(d =>
        d.Role != "destination" && d.Type is "http" or "soap" or "fhir" or "as2" ? d with { Fields = [.. d.Fields.Where(f => f.Key != "trustedCaName"), .. InboundMtls] }
        : d.Type == "mllp" ? d with { Fields = [.. d.Fields.Where(f => f.Key is not ("trustedCaName" or "clientCertificateName" or "tls")), .. MllpTls, .. InboundMtls] }
        : d).ToArray();

    private static readonly ConnectorDef[] Raw =
    [
        new("file", "File / Folder", "both", "Reads or writes files in your tenant folder.",
        [
            new("directory", "Folder", "text", true, "inbox", "Relative to your tenant folder."),
            new("pattern", "File name pattern", "text", false, "*", "For example *.edi or *.csv (source only)."),
            new("fileName", "Output file name", "text", false, "{{messageId}}.dat", "Destination only. Tokens: {{messageId}} {{timestamp}} {{date}} {{source.filename}} {{map.key}}"), FileTpl,
            new("append", "Append to existing file", "bool", false, "false", "Destination only."),
            new("parallelism", "Files at the same time (source)", "number", false, "4", "How many files are processed together. Raise it for high volume."),
            new("keepOrder", "Keep arrival order (source)", "bool", false, "false", "Process one file at a time, oldest first."),
            Poll, Cron, Tz, OnStart, Days, Dom, From, To, After, Mode, Batch, BatchEl
        ]),
        new("sftp", "SFTP", "both", "Poll or upload over SSH.",
        [
            new("host", "Host", "text", true), new("port", "Port", "number", false, "22"),
            new("username", "Username", "text", true), new("password", "Password", "password"),
            new("privateKey", "Private key (PEM)", "textarea"), new("passphrase", "Key passphrase", "password"),
            new("hostKeySha256", "Host key fingerprint (SHA256)", "text", false, null, "Recommended. Leave empty to trust any host key."),
            new("remoteDirectory", "Remote folder", "text", false, "/"), new("pattern", "File name pattern", "text", false, "*"),
            new("fileName", "Output file name", "text", false, "{{messageId}}.dat"), FileTpl,
            Poll, Cron, Tz, OnStart, Days, Dom, From, To, After, Mode, Batch, BatchEl
        ]),
        new("ftp", "FTP / FTPS", "both", "Poll or upload over FTP, optionally with TLS.",
        [
            new("host", "Host", "text", true), new("port", "Port", "number", false, "21"),
            new("username", "Username", "text", false), new("password", "Password", "password"),
            new("encryption", "Encryption", "select", false, "explicit", null, ["none", "explicit", "implicit"]),
            new("acceptAnyCertificate", "Accept any TLS certificate", "bool", false, "false", "Only for testing."),
            new("remoteDirectory", "Remote folder", "text", false, "/"), new("pattern", "File name pattern", "text", false, "*"),
            new("fileName", "Output file name", "text", false, "{{messageId}}.dat"), FileTpl,
            Poll, Cron, Tz, OnStart, Days, Dom, From, To, After, Mode, Batch, BatchEl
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
            new("timeoutSeconds", "Timeout (seconds)", "number", false, "30"), RespondFrom, RespondWait,
            new("responseContentType", "Reply content type (source, with Reply to)", "text", false, "text/plain"), StoreCert, StoreCa, ClientCert, ClientCertPw, TrustedCa
        ]),
        new("mllp", "HL7 MLLP / TCP", "both", "HL7 v2 over TCP with automatic ACK.",
        [
            new("bindAddress", "Listen address (source)", "text", false, "0.0.0.0"), new("port", "Port", "number", true, "6661"),
            new("host", "Host (destination)", "text"), new("waitForAck", "Wait for ACK (destination)", "bool", false, "true"),
            new("timeoutSeconds", "Timeout (seconds)", "number", false, "30"), RespondFrom, RespondWait
        ]),
        new("kafka", "Kafka", "both", "Consume from or produce to a Kafka topic.",
        [
            new("bootstrapServers", "Bootstrap servers", "text", true, "localhost:9092"), new("topic", "Topic", "text", true),
            new("groupId", "Consumer group (source)", "text"), new("offsetReset", "Start from (source)", "select", false, "earliest", null, ["earliest", "latest"]),
            new("key", "Message key (destination)", "text", false, "{{messageId}}"),
            new("username", "SASL username", "text"), new("password", "SASL password", "password")
        ]),
        new("db", "Database", "both", "Poll rows with a query or run a statement per message. PostgreSQL, Microsoft SQL Server, MySQL/MariaDB and Oracle.",
        [
            new("dbType", "Database product", "select", false, "postgres", null, ["postgres", "sqlserver", "mysql", "oracle"]),
            new("connectionString", "Connection string", "password", true, null, "PostgreSQL: Host=..;Database=..;Username=..;Password=..   SQL Server: Server=..;Database=..;User Id=..;Password=..;Encrypt=True   MySQL: Server=..;Port=3306;Database=..;User ID=..;Password=..   Oracle: User Id=..;Password=..;Data Source=host:1521/SERVICE   Or a JDBC address as in Mirth (jdbc:mysql://host:3306/db) with the user and password below."),
            new("username", "User (with a JDBC address)", "text"), new("password", "Password (with a JDBC address)", "password"),
            new("query", "Query (source)", "textarea", false, null, "SELECT id, ... FROM table WHERE processed = false"),
            new("updateStatement", "After-read statement (source)", "textarea", false, null, "UPDATE table SET processed = true WHERE id = @id"),
            new("statement", "Statement (destination)", "textarea", false, null, "INSERT INTO t(payload) VALUES (@msg). Also @messageId, @channel, @map_<key>, @source_<key>"),
            Poll
        ]),
        new("api", "REST API (poll)", "source", "Fetches data from a web API on a schedule. Every item of the list found at the path becomes one message.",
        [
            new("url", "URL *", "text", true, null, "Tokens: {{date}} (yyyyMMdd) and {{since}} (time of the last check)."),
            new("method", "Method", "select", false, "GET", null, ["GET", "POST"]), new("body", "Request body", "textarea"),
            new("itemsPath", "Path to the list in the response", "text", false, null, "For example data.orders. Leave empty to use the whole response as one message."),
            new("idPath", "Path to a unique id (avoids duplicates)", "text", false, null, "For example id."),
            new("authType", "Authentication", "select", false, "none", null, ["none", "basic", "bearer", "apikey"]),
            new("username", "Username", "text"), new("password", "Password", "password"), new("token", "Bearer token", "password"),
            new("apiKeyHeader", "API key header name", "text", false, "X-Api-Key"), new("apiKey", "API key", "password"),
            new("headers", "Extra headers", "textarea", false, null, "One per line: Name: value"),
            new("timeoutSeconds", "Timeout (seconds)", "number", false, "30"), Poll, Cron, Tz, OnStart, Days, Dom, From, To, StoreCert, StoreCa, ClientCert, ClientCertPw, TrustedCa
        ]),
        new("s3", "Amazon S3", "both", "Poll a bucket or write objects. Leave keys empty on AWS to use the server role.",
        [
            new("bucket", "Bucket *", "text", true), new("region", "Region", "text", false, "us-east-1"),
            new("prefix", "Folder (prefix) (source)", "text"), new("pattern", "File name pattern (source)", "text", false, "*"),
            new("key", "Object key (destination)", "text", false, "{{date}}/{{messageId}}.dat"), FileTpl,
            new("accessKey", "Access key", "text"), new("secretKey", "Secret key", "password"),
            new("endpoint", "Custom endpoint (MinIO/LocalStack)", "text"), new("kmsKeyId", "KMS key id (encryption)", "text"),
            Poll, Cron, Tz, OnStart, Days, Dom, From, To, After, Mode, Batch, BatchEl
        ]),
        new("smtp", "Email (SMTP)", "destination", "Sends the message as an email, or as a file attached to an email. With a File, SFTP or S3 source it mails every file that arrives, automatically.",
        [
            new("host", "SMTP server", "text", false, null, "Empty = the mail server on the Settings page."), new("port", "Port", "number", false, "587"),
            new("security", "Security", "select", false, "auto", null, ["auto", "starttls", "ssl", "none"]),
            new("username", "Username", "text"), new("password", "Password", "password"),
            new("from", "From", "text", false, null, "Empty = the From address on the Settings page."), new("to", "To * (comma separated)", "text", true),
            new("cc", "Cc", "text"), new("bcc", "Bcc", "text"), new("replyTo", "Reply to", "text"),
            new("subject", "Subject", "text", false, "NexBridge message {{messageId}}", "{{filename}} = the name of the file that arrived; {{channel}}, {{date}}, {{source.x}}, {{map.x}} also work."),
            new("body", "Body", "textarea", false, null, "Empty = the message itself (or 'See attachment.' when attached). {{content}} inserts it."),
            new("attachAs", "Attach as file name", "text", false, null, "For example {{filename}} to keep the name of the file that arrived, or {{messageId}}.edi"),
            new("attachContent", "Attachment content", "select", false, "text", "base64 = the message is Base64 (binary files such as PDF or Excel read in binary mode) and is attached as the original bytes.", ["text", "base64"]),
            new("html", "Body is HTML", "select", false, "false", null, ["false", "true"])
        ]),
        new("soap", "SOAP web service", "destination", "Calls a SOAP service. Plain XML is wrapped in an envelope for you; a SOAP fault makes the delivery retry.",
        [
            new("url", "Service address *", "text", true), new("soapAction", "SOAP action", "text"),
            new("soapVersion", "SOAP version", "select", false, "1.1", null, ["1.1", "1.2"]),
            new("authType", "Authentication", "select", false, "none", null, ["none", "basic", "bearer"]),
            new("username", "Username", "text"), new("password", "Password", "password"), new("token", "Bearer token", "password"),
            new("headers", "Extra headers", "textarea", false, null, "One per line: Name: value"), new("timeoutSeconds", "Timeout (seconds)", "number", false, "60"), StoreCert, StoreCa, ClientCert, ClientCertPw, TrustedCa
        ]),
        new("fhir", "FHIR server", "destination", "Sends FHIR resources (JSON) to a FHIR server: create, update by id, or a transaction Bundle. The server's error text is shown when it refuses.",
        [
            new("baseUrl", "Server address *", "text", true, null, "For example https://fhir.example.com/r4"),
            new("update", "Update when the resource has an id", "select", false, "true", null, ["true", "false"]),
            new("authType", "Authentication", "select", false, "none", null, ["none", "basic", "bearer", "apikey"]),
            new("username", "Username", "text"), new("password", "Password", "password"), new("token", "Bearer token", "password"),
            new("apiKeyHeader", "API key header name", "text", false, "X-Api-Key"), new("apiKey", "API key", "password"),
            new("headers", "Extra headers", "textarea", false, null, "One per line: Name: value"), new("timeoutSeconds", "Timeout (seconds)", "number", false, "60"), StoreCert, StoreCa, ClientCert, ClientCertPw, TrustedCa
        ]),
        new("dicom", "DICOM (images)", "both", "Receive images (Storage SCP) or send them (C-STORE).",
        [
            new("port", "Port", "number", true, "11112"), new("host", "Host (destination)", "text"),
            new("calledAE", "Called AE title (destination)", "text", false, "ANY-SCP"), new("callingAE", "Our AE title (destination)", "text", false, "NEXBRIDGE"),
            new("timeoutSeconds", "Timeout (seconds)", "number", false, "60")
        ]),
        new("dicom-qr", "DICOM query/retrieve (PACS)", "source", "Asks a PACS with C-FIND on a schedule which studies match, then sends each new study once: its attributes as JSON, its images (C-GET, one message per image), or a C-MOVE to an AE title.",
        [
            new("host", "PACS host *", "text", true), new("port", "PACS port", "number", false, "104"),
            new("calledAE", "PACS AE title", "text", false, "ANY-SCP"), new("callingAE", "Our AE title", "text", false, "NEXBRIDGE"),
            new("patientId", "Patient ID", "text"), new("modality", "Modality", "text", false, null, "For example CT or MR"), new("accessionNumber", "Accession number", "text"),
            new("studyDate", "Study date", "text", false, "today", "today, -7 for the last 7 days, or a range such as 20260101-20260131"),
            new("query", "More filters", "textarea", false, null, "One per line: Keyword=value, for example StudyDescription=*CHEST*"),
            new("retrieve", "Retrieve", "select", false, "none", "none: one message per study with its attributes. get: the images (C-GET). move: ask the PACS to send them to an AE title (C-MOVE).", ["none", "get", "move"]),
            new("moveDestinationAE", "Move to AE title", "text", false, null, "For C-MOVE: an AE title the PACS knows, for example a NexBridge DICOM listener."),
            new("maxResults", "Most studies per query", "number", false, "200"),
            new("pollSeconds", "Ask every (seconds)", "number", false, "300"), new("cron", "Or ask at these times (schedule)", "text"), new("timezone", "Time zone", "text", false, "UTC"),
            new("timeoutSeconds", "Timeout (seconds)", "number", false, "60")
        ]),
        new("dicom-find", "DICOM query (C-FIND)", "destination", "Sends the message, a JSON object of attributes such as {\"PatientID\": \"123\"}, as a C-FIND and answers with the matches as JSON.",
        [
            new("host", "PACS host *", "text", true), new("port", "PACS port", "number", false, "104"),
            new("calledAE", "PACS AE title", "text", false, "ANY-SCP"), new("callingAE", "Our AE title", "text", false, "NEXBRIDGE"),
            new("level", "Level", "select", false, "study", null, ["patient", "study", "series", "image"]), new("maxResults", "Most matches", "number", false, "500"),
            new("timeoutSeconds", "Timeout (seconds)", "number", false, "60")
        ]),
        new("soap", "Web Service Listener (SOAP)", "source", "Receives SOAP calls on /ws/{channel id}; the WSDL is at /ws/{channel id}?wsdl. Callers send the API key in X-Api-Key, or as the password with Basic authentication.",
            [new("apiKey", "API key", "password", true), new("operation", "Operation name", "text", false, "acceptMessage", "The method callers invoke."), new("passEnvelope", "Pass the whole envelope", "bool", false, "false", "Off: the message is the content of the SOAP Body."), RespondFrom, RespondWait]),
        new("script", "Script (JavaScript Reader)", "source", "Runs a script on a schedule. Each value the script returns becomes a message (for example rows read with DatabaseConnectionFactory).",
            [new("pollSeconds", "Run every (seconds)", "number", false, "60"), new("cron", "Or run at these times (schedule)", "text", false, null, "Five fields, for example 0 6 * * 1-5"), new("timezone", "Time zone", "text", false, "UTC"), OnStart, Days, Dom, From, To]),
        new("jms", "JMS (ActiveMQ / Amazon MQ)", "both", "Reads from or sends to a JMS queue or topic over OpenWire (ActiveMQ Classic, Artemis, Amazon MQ). Source messages are acknowledged after they are stored.",
        [
            new("brokerUri", "Broker address *", "text", true, "tcp://localhost:61616", "tcp://host:61616, ssl://host:61617 or failover:(tcp://a:61616,tcp://b:61616)"),
            new("username", "Username", "text"), new("password", "Password", "password"),
            new("destinationType", "Queue or topic", "select", false, "queue", null, ["queue", "topic"]),
            new("destinationName", "Queue / topic name *", "text", true),
            new("selector", "Message selector (source)", "text", false, null, "JMS selector, for example type = 'ORDER'"),
            new("subscriptionName", "Durable subscription name (source, topics)", "text", false, null, "Set it so topic messages are kept while the channel is stopped."),
            new("clientId", "Client id", "text", false, null, "Needed for durable topic subscriptions."),
            new("properties", "Message properties (destination)", "textarea", false, null, "One per line: name=value. Tokens allowed, for example channel={{channel}}")
        ]),
        new("document", "Document Writer (PDF / RTF)", "destination", "Writes the message as a PDF or RTF document into a folder of your tenant.",
        [
            new("directory", "Folder *", "text", true, "documents", "Relative to your tenant folder."),
            new("documentType", "Document type", "select", false, "pdf", null, ["pdf", "rtf"]),
            new("fileName", "File name", "text", false, "{{messageId}}.pdf", "Tokens: {{messageId}} {{timestamp}} {{date}} {{source.filename}} {{map.key}}"),
            new("title", "Title", "text", false, null, "Printed in bold at the top. Tokens allowed."),
            new("template", "Template", "textarea", false, null, "Text of the document. {{content}} inserts the message; other tokens allowed. Empty = the message itself."),
            new("pageSize", "Page size (PDF)", "select", false, "A4", null, ["A4", "letter"]),
            new("fontSize", "Font size (PDF)", "number", false, "10")
        ]),
        new("imap", "Email Reader (IMAP)", "source", "Reads a mailbox. Each e-mail becomes a message (its text), or each attachment does (as Base64 by default, for PDF or EDI files sent by mail). The mail is marked read, moved or deleted after its messages are stored.",
        [
            new("host", "Mail server *", "text", true), new("port", "Port", "number", false, "993"),
            new("security", "Security", "select", false, "auto", null, ["auto", "ssl", "starttls", "none"]),
            new("username", "User name *", "text", true), new("password", "Password", "password"),
            new("folder", "Folder", "text", false, "INBOX"),
            new("read", "What becomes a message", "select", false, "body", "body = the text of the mail; attachments = each attachment; both.", ["body", "attachments", "both"]),
            new("attachmentPattern", "Attachment names", "text", false, "*", "For example *.pdf or *.edi."),
            new("contentMode", "Attachment content", "select", false, "base64", "text = read attachments as text (EDI, CSV, XML).", ["base64", "text"]),
            new("unreadOnly", "Only unread mail", "bool", false, "true"),
            new("fromContains", "Only from (contains)", "text"), new("subjectContains", "Only subjects containing", "text"),
            new("afterRead", "After reading", "select", false, "markRead", null, ["markRead", "move", "delete"]),
            new("moveTo", "Move to folder", "text", false, "Processed"),
            new("maxPerPoll", "Mails per check", "number", false, "50"),
            Poll, Cron, Tz, OnStart, Days, Dom, From, To
        ]),
        new("fhir", "FHIR Listener", "source", "Receives FHIR R4 resources: POST /fhir/{channel id}/{type} creates, PUT /fhir/{channel id}/{type}/{id} updates, POST /fhir/{channel id}/Bundle takes a bundle, GET /fhir/{channel id}/metadata describes the server. Errors are returned as OperationOutcome.",
        [
            new("apiKey", "API key *", "password", true, null, "Callers send it in X-Api-Key or as a Bearer token."),
            new("resourceTypes", "Accepted resource types", "text", false, "Patient,Encounter,Observation,Bundle", "Comma separated. Empty = any."),
        ]),
        new("astm", "ASTM (lab instruments, TCP)", "both", "ASTM E1381/E1394 (CLSI LIS01/LIS02) used by laboratory analysers. Source: instruments connect to this port and send results. Destination: send orders to an instrument or middleware. Messages are the ASTM records (H, P, O, R, L) one per line.",
        [
            new("bindAddress", "Listen address (source)", "text", false, "0.0.0.0"), new("port", "Port", "number", true, "5000"),
            new("host", "Host (destination)", "text"), new("timeoutSeconds", "Wait for each acknowledgment (seconds)", "number", false, "15")
        ]),
        new("serial", "Serial port (RS-232)", "both", "Reads from or writes to a serial port of the server, for devices without a network connection. Only on servers where an administrator switched serial ports on (Engine:AllowSerialPorts). Reading runs on one server only.",
        [
            new("portName", "Port *", "text", true, "COM1", "COM3 on Windows, /dev/ttyUSB0 on Linux."),
            new("baudRate", "Speed (baud)", "select", false, "9600", null, ["1200", "2400", "4800", "9600", "19200", "38400", "57600", "115200"]),
            new("dataBits", "Data bits", "select", false, "8", null, ["7", "8"]),
            new("parity", "Parity", "select", false, "None", null, ["None", "Even", "Odd", "Mark", "Space"]),
            new("stopBits", "Stop bits", "select", false, "One", null, ["One", "OnePointFive", "Two"]),
            new("handshake", "Flow control", "select", false, "None", null, ["None", "XOnXOff", "RequestToSend", "RequestToSendXOnXOff"]),
            new("framing", "How messages are framed", "select", false, "astm", "astm = ASTM E1381 (ENQ/ACK, frames, checksums); mllp = HL7 MLLP; line = one message per line; end = a message ends with the character below.", ["astm", "mllp", "line", "end"]),
            new("endChar", "End character (framing end)", "text", false, "\\x03", "A character, or \\xNN in hex. \\x03 = ETX."),
            new("timeoutSeconds", "Timeout (seconds)", "number", false, "15")
        ]),
        new("channel", "Channel Reader", "source", "Receives messages that other channels send to this one with a Channel Writer or router.routeMessage. It has no settings; the sending channel's name and message id arrive in the source map (sourceChannel, sourceMessageId).", []),
        new("as2", "AS2 Listener", "source", "Receives AS2 messages on /as2/{channel id} (signed and/or encrypted, optionally compressed) and answers with a receipt (MDN), on the same connection or posted back to the partner. Set up our certificate (PFX with key) and the partner's certificate on the Certificates page.",
        [
            new("as2Id", "Our AS2 ID *", "text", true, null, "The AS2-To the partner sends to."),
            new("partnerAs2Id", "Partner's AS2 ID *", "text", true, null, "The AS2-From the partner sends; other senders are refused."),
            new("as2OwnCertificateName", "Our certificate (decrypt, sign receipts)", "text", false, null, "A client certificate (PFX with key) from the Certificates page."),
            new("as2PartnerCertificateName", "Partner's certificate (check signatures)", "text", false, null, "The partner's public certificate (PEM) from the Certificates page."),
            new("requireSigned", "Refuse unsigned messages", "bool", false, "true"),
            new("requireEncrypted", "Refuse unencrypted messages", "bool", false, "true"),
            new("contentMode", "Content mode", "select", false, "text", "Use base64 for binary payloads (PDF, images).", ["text", "base64"]),
        ]),
        new("as2", "AS2 Sender", "destination", "Sends to a partner over AS2: signs with our certificate, encrypts for the partner's certificate, and checks the receipt (MDN) and its MIC. A refused receipt or a wrong MIC fails the delivery (it is retried).",
        [
            new("url", "Partner's AS2 URL *", "text", true, null, "For example https://as2.partner.com/as2"),
            new("as2From", "Our AS2 ID *", "text", true), new("as2To", "Partner's AS2 ID *", "text", true),
            new("as2OwnCertificateName", "Our certificate (sign)", "text", false, null, "A client certificate (PFX with key) from the Certificates page."),
            new("as2PartnerCertificateName", "Partner's certificate (encrypt, check receipts)", "text", false, null, "The partner's public certificate (PEM) from the Certificates page."),
            new("sign", "Sign", "bool", false, "true"), new("encrypt", "Encrypt", "bool", false, "true"), new("compress", "Compress", "bool", false, "false"),
            new("signingAlgorithm", "Signing hash", "select", false, "sha-256", null, ["sha-256", "sha-384", "sha-512", "sha1"]),
            new("encryptionAlgorithm", "Encryption", "select", false, "aes256", null, ["aes256", "aes192", "aes128", "3des"]),
            new("mdn", "Receipt (MDN)", "select", false, "sync", "sync = on the same connection; async = the partner posts it to the URL below; none = no receipt.", ["sync", "async", "none"]),
            new("signedMdn", "Ask for a signed receipt", "bool", false, "true"),
            new("asyncMdnUrl", "Our receipt URL (async)", "text", false, null, "Where the partner posts the receipt: https://<this server>/as2/<this channel id>/mdn"),
            new("contentType", "Content type", "text", false, "application/edi-x12", "application/edi-x12, application/edifact, application/xml, application/octet-stream ..."),
            new("fileName", "File name sent", "text", false, "{{messageId}}.edi"),
            new("subject", "Subject", "text", false, "AS2 message {{messageId}}"),
            new("username", "HTTP user (optional)", "text"), new("password", "HTTP password", "password"),
            new("timeoutSeconds", "Timeout (seconds)", "number", false, "60"),
            new("contentMode", "Content mode", "select", false, "text", "base64 = the message is Base64 of a binary file.", ["text", "base64"]),
            new("clientCertificateName", "TLS client certificate", "text", false, null, "Only when the partner's HTTPS server asks for one."),
            new("trustedCaName", "Trusted CA (HTTPS)", "text", false, null, "Only when the partner's HTTPS server uses a private CA."),
        ]),
        new("script", "Script only", "destination", "Delivers nothing. The destination script does the work, for example routing to other channels.", []),
        new("channel", "Channel Writer", "destination", "Hands the message to another deployed channel of your tenant (its source must be a Channel Reader or any source). The delivery succeeds only when the other channel accepted the message.",
        [
            new("targetChannel", "Channel", "text", false, null, "The channel that receives the message. None = this destination sends nothing itself; its script routes with router.routeMessage (Mirth's \"None\")."),
            new("template", "Message to send", "textarea", false, null, "Empty = the message itself. {{content}} inserts it; other tokens such as {{messageId}} and {{map.key}} work too."),
            new("passMaps", "Pass the channel map on", "bool", false, "true", "Values set with channelMap.put(...) arrive in the other channel's source map as map.<key>."),
        ])
    ];
}
