using System.Globalization;
using System.Text.Json;
using Engine.Core;
using FellowOakDicom;
using FellowOakDicom.Network;
using FellowOakDicom.Network.Client;
using Microsoft.Extensions.Logging;

namespace Engine.Runtime.Connectors;

/// <summary>DICOM query/retrieve as a client (SCU): C-FIND, C-MOVE and C-GET against a PACS.</summary>
public static class DicomQr
{
    public sealed record Peer(string Host, int Port, string CallingAE, string CalledAE, int TimeoutSeconds);

    public static Peer PeerOf(ConnectorConfig cfg) =>
        new(cfg.Require("host"), cfg.GetInt("port", 104), cfg.Get("callingAE", "NEXBRIDGE"), cfg.Get("calledAE", "ANY-SCP"), Math.Clamp(cfg.GetInt("timeoutSeconds", 60), 5, 3600));

    private static readonly DicomTag[] StudyKeys =
    [
        DicomTag.PatientID, DicomTag.PatientName, DicomTag.PatientBirthDate, DicomTag.PatientSex, DicomTag.StudyInstanceUID, DicomTag.StudyDate, DicomTag.StudyTime,
        DicomTag.AccessionNumber, DicomTag.StudyDescription, DicomTag.ModalitiesInStudy, DicomTag.ReferringPhysicianName, DicomTag.NumberOfStudyRelatedSeries, DicomTag.NumberOfStudyRelatedInstances
    ];
    private static readonly DicomTag[] SeriesKeys = [DicomTag.StudyInstanceUID, DicomTag.SeriesInstanceUID, DicomTag.Modality, DicomTag.SeriesNumber, DicomTag.SeriesDescription, DicomTag.NumberOfSeriesRelatedInstances];
    private static readonly DicomTag[] PatientKeys = [DicomTag.PatientID, DicomTag.PatientName, DicomTag.PatientBirthDate, DicomTag.PatientSex, DicomTag.NumberOfPatientRelatedStudies];
    private static readonly DicomTag[] ImageKeys = [DicomTag.StudyInstanceUID, DicomTag.SeriesInstanceUID, DicomTag.SOPInstanceUID, DicomTag.SOPClassUID, DicomTag.InstanceNumber];

    /// <summary>A DICOM attribute by keyword (PatientID) or by tag (0010,0020).</summary>
    public static DicomTag? Tag(string name)
    {
        name = name.Trim();
        if (System.Text.RegularExpressions.Regex.IsMatch(name, @"^\(?[0-9A-Fa-f]{4},[0-9A-Fa-f]{4}\)?$"))
        {
            var p = name.Trim('(', ')').Split(',');
            return new DicomTag(ushort.Parse(p[0], NumberStyles.HexNumber), ushort.Parse(p[1], NumberStyles.HexNumber));
        }
        return DicomDictionary.Default.FirstOrDefault(e => string.Equals(e.Keyword, name, StringComparison.Ordinal))?.Tag;
    }

    private static DicomQueryRetrieveLevel Level(string level) => level.Trim().ToLowerInvariant() switch
    {
        "patient" => DicomQueryRetrieveLevel.Patient,
        "series" => DicomQueryRetrieveLevel.Series,
        "image" or "instance" => DicomQueryRetrieveLevel.Image,
        _ => DicomQueryRetrieveLevel.Study
    };

    /// <summary>C-FIND. Each match comes back as attribute keyword → value (several values joined with \).</summary>
    public static async Task<List<Dictionary<string, string>>> FindAsync(Peer p, EngineOptions o, string level, IReadOnlyDictionary<string, string> query, int max, CancellationToken ct)
    {
        await NetworkGuard.EnsureAllowedAsync(p.Host, o, ct);
        var lvl = Level(level);
        var req = new DicomCFindRequest(lvl);
        var keys = lvl switch { DicomQueryRetrieveLevel.Patient => PatientKeys, DicomQueryRetrieveLevel.Series => SeriesKeys, DicomQueryRetrieveLevel.Image => ImageKeys, _ => StudyKeys };
        foreach (var t in keys) req.Dataset.AddOrUpdate(t, string.Empty);
        foreach (var (k, v) in query)
        {
            var tag = Tag(k) ?? throw new ArgumentException($"There is no DICOM attribute called '{k}'.");
            req.Dataset.AddOrUpdate(tag, v ?? "");
        }
        var results = new List<Dictionary<string, string>>();
        DicomStatus? final = null;
        req.OnResponseReceived = (_, r) =>
        {
            if (r.Status.State == DicomState.Pending) { if (r.HasDataset && results.Count < max) results.Add(ToDictionary(r.Dataset)); }
            else final = r.Status;
        };
        var client = Client(p);
        await client.AddRequestAsync(req);
        await SendAsync(client, p, ct);
        if (final is null) throw new IOException("The PACS did not answer the query.");
        if (final.State is not (DicomState.Success or DicomState.Cancel)) throw new IOException($"The PACS refused the query: {final}.");
        return results;
    }

    /// <summary>C-MOVE of a study to another AE title (often a NexBridge DICOM listener). Returns the sub-operation counts.</summary>
    public static async Task<(int Completed, int Failed, int Warnings)> MoveAsync(Peer p, EngineOptions o, string destinationAe, string studyUid, CancellationToken ct)
    {
        await NetworkGuard.EnsureAllowedAsync(p.Host, o, ct);
        var req = new DicomCMoveRequest(destinationAe, studyUid);
        DicomCMoveResponse? last = null;
        req.OnResponseReceived = (_, r) => last = r;
        var client = Client(p);
        await client.AddRequestAsync(req);
        await SendAsync(client, p, ct);
        if (last is null) throw new IOException("The PACS did not answer the move.");
        if (last.Status.State == DicomState.Failure) throw new IOException($"The PACS could not move study {studyUid} to {destinationAe}: {last.Status}.");
        return (last.Completed, last.Failures, last.Warnings);
    }

    /// <summary>C-GET of a study: the PACS sends the instances back on the same connection.</summary>
    public static async Task<List<DicomFile>> GetAsync(Peer p, EngineOptions o, string studyUid, CancellationToken ct)
    {
        await NetworkGuard.EnsureAllowedAsync(p.Host, o, ct);
        var files = new List<DicomFile>();
        var client = Client(p);
        client.AdditionalPresentationContexts.AddRange(DicomPresentationContext.GetScpRolePresentationContextsFromStorageUids(
            DicomStorageCategory.Image, DicomTransferSyntax.ExplicitVRLittleEndian, DicomTransferSyntax.ImplicitVRLittleEndian, DicomTransferSyntax.JPEGProcess1, DicomTransferSyntax.JPEG2000Lossless));
        client.OnCStoreRequest = r =>
        {
            files.Add(new DicomFile(r.Dataset));
            return Task.FromResult(new DicomCStoreResponse(r, DicomStatus.Success));
        };
        var req = new DicomCGetRequest(studyUid);
        DicomCGetResponse? last = null;
        req.OnResponseReceived = (_, r) => last = r;
        await client.AddRequestAsync(req);
        await SendAsync(client, p, ct);
        if (last is null) throw new IOException("The PACS did not answer the retrieve.");
        if (last.Status.State == DicomState.Failure) throw new IOException($"The PACS could not send study {studyUid}: {last.Status}.");
        return files;
    }

    private static IDicomClient Client(Peer p)
    {
        var c = DicomClientFactory.Create(p.Host, p.Port, false, p.CallingAE, p.CalledAE);
        c.NegotiateAsyncOps();
        return c;
    }

    private static async Task SendAsync(IDicomClient client, Peer p, CancellationToken ct)
    {
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeout.CancelAfter(TimeSpan.FromSeconds(p.TimeoutSeconds));
        try { await client.SendAsync(timeout.Token, DicomClientCancellationMode.ImmediatelyAbortAssociation); }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested) { throw new TimeoutException($"The PACS {p.Host}:{p.Port} did not finish within {p.TimeoutSeconds} seconds."); }
    }

    public static Dictionary<string, string> ToDictionary(DicomDataset ds)
    {
        var d = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var item in ds)
        {
            if (item is not DicomElement el || item.Tag == DicomTag.SpecificCharacterSet || item.Tag == DicomTag.QueryRetrieveLevel) continue;
            var key = string.IsNullOrEmpty(item.Tag.DictionaryEntry.Keyword) ? item.Tag.ToString() : item.Tag.DictionaryEntry.Keyword;
            try { d[key] = string.Join('\\', ds.GetValues<string>(item.Tag)); } catch (Exception ex) when (ex is DicomDataException or InvalidCastException or FormatException) { }
        }
        return d;
    }

    /// <summary>The C-FIND filters of a query/retrieve source: patient, modality, accession, study date (today, -7 for the last 7 days, or a range) and extra lines Keyword=value.</summary>
    public static Dictionary<string, string> StudyQuery(ConnectorConfig cfg, DateTime today)
    {
        var q = new Dictionary<string, string>(StringComparer.Ordinal);
        void Add(string setting, string keyword) { if (cfg.Get(setting) is { Length: > 0 } v) q[keyword] = v; }
        Add("patientId", "PatientID"); Add("modality", "ModalitiesInStudy"); Add("accessionNumber", "AccessionNumber"); Add("studyDescription", "StudyDescription");
        var date = cfg.Get("studyDate").Trim();
        if (date.Equals("today", StringComparison.OrdinalIgnoreCase)) q["StudyDate"] = today.ToString("yyyyMMdd", CultureInfo.InvariantCulture);
        else if (date.StartsWith('-') && int.TryParse(date[1..], out var days)) q["StudyDate"] = $"{today.AddDays(-days):yyyyMMdd}-{today:yyyyMMdd}";
        else if (date.Length > 0) q["StudyDate"] = date;
        foreach (var line in cfg.Get("query").Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
        {
            var i = line.IndexOf('=');
            if (i > 0) q[line[..i].Trim()] = line[(i + 1)..].Trim();
        }
        return q;
    }
}

/// <summary>
/// DICOM query/retrieve source: asks a PACS with C-FIND on a schedule which studies match, then for each new study
/// sends one message with the study's attributes (retrieve = none), retrieves its images with C-GET (one message per image),
/// or asks the PACS to C-MOVE it to an AE title (one message with the result). Studies are de-duplicated by Study Instance UID.
/// </summary>
public sealed class DicomQrSource(ConnectorContext ctx) : PollingSource(ctx)
{
    private readonly HashSet<string> _seen = new();
    private readonly Queue<string> _order = new();

    protected override async Task PollAsync(MessageSink sink, CancellationToken ct)
    {
        var cfg = Ctx.Config;
        var peer = DicomQr.PeerOf(cfg);
        var mode = cfg.Get("retrieve", "none").ToLowerInvariant();
        var studies = await DicomQr.FindAsync(peer, Ctx.Options, "study", DicomQr.StudyQuery(cfg, DateTime.Today), Math.Clamp(cfg.GetInt("maxResults", 200), 1, 5000), ct);
        foreach (var s in studies)
        {
            ct.ThrowIfCancellationRequested();
            var uid = s.GetValueOrDefault("StudyInstanceUID", "");
            if (uid.Length == 0 || _seen.Contains(uid)) continue;
            var map = new Dictionary<string, string>
            {
                ["source"] = "dicom-qr", ["calledAE"] = peer.CalledAE, ["studyInstanceUid"] = uid, ["patientId"] = s.GetValueOrDefault("PatientID", ""),
                ["studyDate"] = s.GetValueOrDefault("StudyDate", ""), ["accessionNumber"] = s.GetValueOrDefault("AccessionNumber", ""), ["modality"] = s.GetValueOrDefault("ModalitiesInStudy", "")
            };
            var ok = true;
            switch (mode)
            {
                case "get":
                    foreach (var f in await DicomQr.GetAsync(peer, Ctx.Options, uid, ct))
                    {
                        using var ms = new MemoryStream();
                        await f.SaveAsync(ms);
                        if (ms.Length > Ctx.Options.MaxMessageBytes) { Ctx.Logger.LogWarning("DICOM image of study {Study} is larger than the message limit and was skipped", uid); ok = false; continue; }
                        var sop = f.Dataset.GetSingleValueOrDefault(DicomTag.SOPInstanceUID, "");
                        var m = new Dictionary<string, string>(map) { ["sopInstanceUid"] = sop, ["sopClassUid"] = f.Dataset.GetSingleValueOrDefault(DicomTag.SOPClassUID, ""), ["filename"] = sop + ".dcm" };
                        var r = await sink(new InboundMessage(Convert.ToBase64String(ms.ToArray()), m, sop, "sop:" + sop), ct);
                        if (r.Failed) ok = false;
                    }
                    break;
                case "move":
                {
                    var dest = cfg.Require("moveDestinationAE");
                    var (done, failed, warnings) = await DicomQr.MoveAsync(peer, Ctx.Options, dest, uid, ct);
                    var body = new Dictionary<string, object> { ["study"] = s, ["movedTo"] = dest, ["completed"] = done, ["failed"] = failed, ["warnings"] = warnings };
                    var r = await sink(new InboundMessage(JsonSerializer.Serialize(body), map, uid, "study:" + uid), ct);
                    ok = !r.Failed && failed == 0;
                    break;
                }
                default:
                {
                    var r = await sink(new InboundMessage(JsonSerializer.Serialize(s), map, uid, "study:" + uid), ct);
                    ok = !r.Failed;
                    break;
                }
            }
            if (!ok) continue;   // tried again on the next poll
            _seen.Add(uid); _order.Enqueue(uid);
            while (_order.Count > 20_000) _seen.Remove(_order.Dequeue());
        }
    }
}

/// <summary>
/// C-FIND as a destination: the message is a JSON object of attributes to match (for example {"PatientID": "123", "level": "study"}),
/// the response is the JSON array of matches, so a source can reply with it or a response transformer can read it.
/// </summary>
public sealed class DicomFindDestination(ConnectorContext ctx) : IResponseDestination
{
    public Task SendAsync(OutboundMessage m, CancellationToken ct) => SendForResponseAsync(m, ct);

    public async Task<string?> SendForResponseAsync(OutboundMessage m, CancellationToken ct)
    {
        var cfg = ctx.Config;
        var query = new Dictionary<string, string>(StringComparer.Ordinal);
        var level = cfg.Get("level", "study");
        var max = cfg.GetInt("maxResults", 500);
        if (!string.IsNullOrWhiteSpace(m.Content))
        {
            using var doc = JsonDocument.Parse(m.Content);
            if (doc.RootElement.ValueKind != JsonValueKind.Object) throw new InvalidDataException("A C-FIND query is a JSON object of attributes, for example {\"PatientID\": \"123\"}.");
            foreach (var p in doc.RootElement.EnumerateObject())
            {
                var v = p.Value.ValueKind == JsonValueKind.String ? p.Value.GetString() ?? "" : p.Value.ToString();
                if (p.Name == "level") level = v;
                else if (p.Name == "maxResults" && int.TryParse(v, out var n)) max = n;
                else query[p.Name] = v;
            }
        }
        var res = await DicomQr.FindAsync(DicomQr.PeerOf(cfg), ctx.Options, level, query, Math.Clamp(max, 1, 5000), ct);
        return JsonSerializer.Serialize(res);
    }

    public ValueTask DisposeAsync() => ValueTask.CompletedTask;
}
