using Engine.Core;
using Engine.Data;
using Engine.Runtime.Ai;
using Engine.Runtime.Engine;
using Engine.Runtime.Scripting;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace Engine.Runtime;

public static class ServiceRegistration
{
    /// <summary>Everything the engine needs: database, repositories, scripting, channel engine, scheduler, alerts and the AI assistant.</summary>
    public static IServiceCollection AddNexBridgeEngine(this IServiceCollection s, IConfiguration cfg)
    {
        var db = new DbOptions
        {
            App = cfg.GetConnectionString("App") ?? throw new InvalidOperationException("ConnectionStrings:App is missing."),
            Owner = cfg.GetConnectionString("Owner") ?? throw new InvalidOperationException("ConnectionStrings:Owner is missing.")
        };
        var engine = cfg.GetSection("Engine").Get<EngineOptions>() ?? new EngineOptions();
        var ai = cfg.GetSection("Ai").Get<AiOptions>() ?? new AiOptions();
        s.AddSingleton(db).AddSingleton(engine).AddSingleton(ai);
        s.AddSingleton<Db>();
        // encryption of stored secrets (off unless Security:MasterKeyFile or Security:KmsKeyId is set)
        s.AddSingleton(cfg.GetSection("Security").Get<global::Engine.Runtime.Security.EncryptionOptions>() ?? new global::Engine.Runtime.Security.EncryptionOptions());
        s.AddSingleton<SecretKeyRepo>().AddSingleton<global::Engine.Runtime.Security.KeyRing>().AddSingleton<global::Engine.Runtime.Security.SecretResealService>()
         .AddHostedService(sp => sp.GetRequiredService<global::Engine.Runtime.Security.SecretResealService>());
        s.AddSingleton(new BlobOptions { Root = engine.DataRoot, InlineLimit = engine.InlineContentLimit });
        s.AddSingleton<IBlobStore>(sp => string.IsNullOrWhiteSpace(engine.BlobBucket)
            ? new FileBlobStore(sp.GetRequiredService<BlobOptions>())
            : new global::Engine.Runtime.Connectors.S3BlobStore(engine.BlobBucket, engine.BlobRegion));
        s.AddSingleton<LeaseRepo>().AddSingleton<SsoStateRepo>().AddSingleton<ChannelOpsRepo>().AddSingleton<SettingsRepo>().AddSingleton<UserProfileRepo>();
        s.AddSingleton<TenantRepo>().AddSingleton<UserRepo>().AddSingleton<ChannelRepo>().AddSingleton<MessageRepo>().AddSingleton<AuditRepo>()
         .AddSingleton<MappingRepo>().AddSingleton<ControlNumberRepo>().AddSingleton<AlertRepo>().AddSingleton<ScheduleRepo>().AddSingleton<KbRepo>().AddSingleton<CodeTemplateRepo>().AddSingleton<ChannelAccessRepo>().AddSingleton<ArchiveRepo>().AddSingleton<PartnerRepo>().AddSingleton<VendorProfileRepo>().AddSingleton<DocumentRepo>().AddSingleton<FlowRepo>().AddSingleton<HealthRepo>().AddSingleton<ConfigRepo>()
         .AddSingleton<AlertGroupRepo>().AddSingleton<AttachmentRepo>().AddSingleton<CertificateRepo>().AddSingleton<FhirRepo>().AddSingleton<UserColorRepo>().AddSingleton<LegalHoldRepo>().AddSingleton<BreakGlassRepo>();
        s.AddSingleton<MessageArchiver>();
        s.AddSingleton<TemplateLibrary>();
        s.AddSingleton<MappingResolver>();
        s.AddSingleton<IAiProvider>(_ => ai.Provider.ToLowerInvariant() switch
        {
            "bedrock" => new BedrockAiProvider(ai),
            "openai" => new OpenAiCompatibleProvider(ai),
            _ => new NullAiProvider()
        });
        s.AddSingleton<AiAssistant>();
        s.AddSingleton<MonitorRepo>().AddSingleton<InventoryRepo>().AddSingleton<OpsMonitor>().AddSingleton<Copilot>();
        s.AddSingleton(cfg.GetSection("Alerts").Get<AlertOptions>() ?? new AlertOptions());
        s.AddSingleton<ConnectivityMonitor>().AddHostedService(sp => sp.GetRequiredService<ConnectivityMonitor>());
        s.AddSingleton<AlertService>().AddHostedService(sp => sp.GetRequiredService<AlertService>());
        s.AddSingleton<SchedulerService>().AddHostedService(sp => sp.GetRequiredService<SchedulerService>());
        s.AddSingleton<ScriptRunner>();
        s.AddSingleton<ConnectionLog>().AddSingleton<Mailer>();
        // AS2 receipts: the store is set before the engine starts the channels
        s.AddSingleton<As2ReceiptRepo>().AddSingleton<global::Engine.Runtime.Connectors.IAs2ReceiptStore, global::Engine.Runtime.Connectors.As2ReceiptStore>();
        s.AddHostedService<global::Engine.Runtime.Connectors.As2StoreInit>();
        // 997 / 999 reconciliation
        s.AddSingleton<X12AckRepo>().AddSingleton<X12InterchangeRepo>().AddSingleton<IX12AckStore, X12AckStore>().AddHostedService<X12AckInit>().AddHostedService<global::Engine.Runtime.Engine.MailerInit>()
            .AddSingleton<X12OverlayRepo>().AddHostedService<global::Engine.Runtime.Engine.X12OverlayInit>();
        // cluster: node registry, server-to-server calls, graceful drain
        var cluster = cfg.GetSection("Cluster").Get<global::Engine.Runtime.Cluster.ClusterOptions>() ?? new global::Engine.Runtime.Cluster.ClusterOptions();
        cluster.Validate();
        s.AddSingleton(cluster).AddSingleton<global::Engine.Runtime.Cluster.ClusterState>().AddSingleton<NodeRepo>()
            .AddHostedService<global::Engine.Runtime.Cluster.NodeRegistry>();
        s.AddHostedService<global::Engine.Runtime.Cluster.QueueMetrics>();
        s.AddSingleton<PortalPartnerRepo>().AddHostedService<global::Engine.Runtime.Portal.PartnerDirectoryInit>();
        s.AddSingleton<QuotaRepo>().AddSingleton<global::Engine.Runtime.Cluster.QuotaService>().AddHostedService(sp => sp.GetRequiredService<global::Engine.Runtime.Cluster.QuotaService>());
        // business process tracking (order to invoice, claim to payment), off the delivery path
        s.AddSingleton<ProcessRepo>().AddSingleton<global::Engine.Runtime.Tracking.ProcessTracker>().AddHostedService(sp => sp.GetRequiredService<global::Engine.Runtime.Tracking.ProcessTracker>());
        s.AddSingleton<EngineManager>();
        s.AddSingleton<IChannelRouter>(sp => sp.GetRequiredService<EngineManager>());
        s.AddHostedService(sp => sp.GetRequiredService<EngineManager>());
        return s;
    }
}
