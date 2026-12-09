using Engine.Runtime.Connectors;

namespace Engine.Api.Auth;

/// <summary>Inbound mutual TLS for the HTTP, SOAP, FHIR and AS2 listeners: refuses callers whose certificate is missing, expired, untrusted or not pinned.</summary>
public static class ClientCertGate
{
    /// <summary>The refusal reason (already logged), or null when the call may go on.</summary>
    public static async Task<string?> ProblemAsync(HttpContext http, HttpSource src, Guid channelId)
    {
        if (!src.RequiresClientCertificate) return null;
        var cert = http.Connection.ClientCertificate ?? await http.Connection.GetClientCertificateAsync(http.RequestAborted);
        var why = src.ClientCertificateProblem(cert);
        if (why is not null)
            http.RequestServices.GetRequiredService<ILoggerFactory>().CreateLogger("NexBridge.Mtls")
                .LogWarning("Call to channel {Channel} from {Remote} refused: {Reason}", channelId, http.Connection.RemoteIpAddress, why);
        return why;
    }
}
