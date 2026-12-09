using System.Net;
using System.Net.Sockets;
using Engine.Core;
using Engine.Runtime.Connectors;
using FellowOakDicom;
using FellowOakDicom.Network;
using FellowOakDicom.Network.Client;
using Microsoft.Extensions.Logging.Abstractions;

namespace Engine.Tests;

/// <summary>DICOM query/retrieve against Orthanc (infra/local: docker compose up -d orthanc; DICOM on 4242).</summary>
public partial class ApiIntegrationTests
{
    private const int OrthancPort = 4242;

    /// <summary>Stores a small study (two secondary-capture images) in Orthanc and returns its ids.</summary>
    private static async Task<(string PatientId, string StudyUid, string[] SopUids)> StoreStudyInOrthancAsync()
    {
        using (var tcp = new TcpClient())
        {
            try { await tcp.ConnectAsync("localhost", OrthancPort).WaitAsync(TimeSpan.FromSeconds(3)); }
            catch (Exception ex) { Assert.Fail($"Orthanc is not running on localhost:{OrthancPort} (cd infra/local; docker compose up -d orthanc): {ex.Message}"); }
        }
        var patient = "NBQR-" + Guid.NewGuid().ToString("N")[..8].ToUpperInvariant();
        var study = DicomUID.Generate().UID;
        var series = DicomUID.Generate().UID;
        var sops = new List<string>();
        var client = DicomClientFactory.Create("localhost", OrthancPort, false, "NBTEST", "ORTHANC");
        for (var i = 1; i <= 2; i++)
        {
            var sop = DicomUID.Generate().UID;
            sops.Add(sop);
            var ds = new DicomDataset
            {
                { DicomTag.SOPClassUID, DicomUID.SecondaryCaptureImageStorage }, { DicomTag.SOPInstanceUID, sop },
                { DicomTag.PatientID, patient }, { DicomTag.PatientName, "Test^Query" }, { DicomTag.StudyInstanceUID, study }, { DicomTag.SeriesInstanceUID, series },
                { DicomTag.StudyDate, DateTime.Today.ToString("yyyyMMdd") }, { DicomTag.StudyTime, "101500" }, { DicomTag.Modality, "OT" }, { DicomTag.AccessionNumber, "ACC" + patient[^4..] },
                { DicomTag.StudyDescription, "NexBridge QR test" }, { DicomTag.InstanceNumber, i.ToString() },
                { DicomTag.SamplesPerPixel, (ushort)1 }, { DicomTag.PhotometricInterpretation, "MONOCHROME2" }, { DicomTag.Rows, (ushort)4 }, { DicomTag.Columns, (ushort)4 },
                { DicomTag.BitsAllocated, (ushort)8 }, { DicomTag.BitsStored, (ushort)8 }, { DicomTag.HighBit, (ushort)7 }, { DicomTag.PixelRepresentation, (ushort)0 },
                { DicomTag.PixelData, new byte[16] }
            };
            DicomStatus? st = null;
            await client.AddRequestAsync(new DicomCStoreRequest(new DicomFile(ds)) { OnResponseReceived = (_, r) => st = r.Status });
            await client.SendAsync();
            Assert.Equal(DicomState.Success, st?.State);
        }
        return (patient, study, sops.ToArray());
    }

    [Fact]
    public async Task Dicom_find_returns_the_study_and_the_find_destination_answers_with_json()
    {
        var (patient, study, _) = await StoreStudyInOrthancAsync();
        var peer = new DicomQr.Peer("localhost", OrthancPort, "NBTEST", "ORTHANC", 30);
        var opts = new EngineOptions { AllowPrivateNetworkTargets = true };
        var found = await DicomQr.FindAsync(peer, opts, "study", new Dictionary<string, string> { ["PatientID"] = patient }, 50, CancellationToken.None);
        var one = Assert.Single(found);
        Assert.Equal(study, one["StudyInstanceUID"]);
        Assert.Equal("NexBridge QR test", one["StudyDescription"]);
        Assert.Equal("2", one["NumberOfStudyRelatedInstances"]);
        var images = await DicomQr.FindAsync(peer, opts, "image", new Dictionary<string, string> { ["StudyInstanceUID"] = study }, 50, CancellationToken.None);
        Assert.Equal(2, images.Count);
        await Assert.ThrowsAsync<ArgumentException>(() => DicomQr.FindAsync(peer, opts, "study", new Dictionary<string, string> { ["NotAnAttribute"] = "x" }, 5, CancellationToken.None));
        // private addresses are refused unless allowed
        await Assert.ThrowsAsync<InvalidOperationException>(() => DicomQr.FindAsync(peer, new EngineOptions(), "study", new Dictionary<string, string>(), 5, CancellationToken.None));

        var cfg = new ConnectorConfig { Type = "dicom-find", Settings = new() { ["host"] = "localhost", ["port"] = OrthancPort.ToString(), ["calledAE"] = "ORTHANC", ["callingAE"] = "NBTEST" } };
        var dest = new DicomFindDestination(new ConnectorContext(Guid.NewGuid(), Guid.NewGuid(), "t", cfg, opts, NullLogger.Instance, null!));
        var json = await dest.SendForResponseAsync(new OutboundMessage(Guid.NewGuid(), Guid.NewGuid(), "find", $"{{\"PatientID\": \"{patient}\", \"level\": \"study\"}}", new Dictionary<string, string>(), new Dictionary<string, string>()), CancellationToken.None);
        Assert.Contains(study, json);
        Assert.StartsWith("[", json);
    }

    [Fact]
    public async Task Dicom_query_retrieve_source_sends_each_new_study_once_and_retrieves_images_with_c_get_and_c_move()
    {
        var (patient, study, sops) = await StoreStudyInOrthancAsync();
        var t = await NewTenantAsync();
        object Channel(string name, Dictionary<string, string> source, string outDir, string sourceType = "dicom-qr") => new
        {
            name, description = "dicom qr",
            config = new
            {
                source = new { type = sourceType, settings = source },
                destinations = new[] { new { name = "keep", type = "file", settings = new Dictionary<string, string> { ["directory"] = outDir, ["fileName"] = "{{messageId}}.txt" } } }
            }
        };
        Dictionary<string, string> Qr(string retrieve) => new() { ["host"] = "localhost", ["port"] = OrthancPort.ToString(), ["calledAE"] = "ORTHANC", ["callingAE"] = "NBTEST", ["patientId"] = patient, ["studyDate"] = "-1", ["retrieve"] = retrieve, ["pollSeconds"] = "1", ["moveDestinationAE"] = "NBTEST" };
        async Task<Guid> Deploy(object body)
        {
            var c = await Post(t.Http, "/api/channels", body, HttpStatusCode.Created);
            var id = c.GetProperty("id").GetGuid();
            var d = await t.Http.PostAsync($"/api/channels/{id}/deploy", null);
            Assert.Equal(HttpStatusCode.OK, d.StatusCode);
            return id;
        }
        int Files(string dir) => Directory.Exists(TenantPath(t.TenantId, dir)) ? Directory.GetFiles(TenantPath(t.TenantId, dir)).Length : 0;

        // retrieve = none: one message with the study's attributes, only once although it polls every second
        var q1 = await Deploy(Channel(UniqueName("qr-find"), Qr("none"), "qr-find-out"));
        await Eventually(async () => { await Task.Yield(); return Files("qr-find-out") >= 1 ? "ok" : null; }, 30);
        await Task.Delay(3500);
        Assert.Equal(1, Files("qr-find-out"));
        var text = File.ReadAllText(Directory.GetFiles(TenantPath(t.TenantId, "qr-find-out")).Single());
        Assert.Contains(study, text); Assert.Contains(patient, text);
        await t.Http.PostAsync($"/api/channels/{q1}/undeploy", null);

        // retrieve = get: one message per image
        var q2 = await Deploy(Channel(UniqueName("qr-get"), Qr("get"), "qr-get-out"));
        await Eventually(async () => { await Task.Yield(); return Files("qr-get-out") >= 2 ? "ok" : null; }, 30);
        await Task.Delay(2500);
        Assert.Equal(2, Files("qr-get-out"));
        var dicomBytes = Convert.FromBase64String(File.ReadAllText(Directory.GetFiles(TenantPath(t.TenantId, "qr-get-out")).First()));
        var got = await DicomFile.OpenAsync(new MemoryStream(dicomBytes));
        Assert.Contains(got.Dataset.GetString(DicomTag.SOPInstanceUID), sops);
        await t.Http.PostAsync($"/api/channels/{q2}/undeploy", null);

        // retrieve = move: Orthanc sends the images to a NexBridge DICOM listener (AE NBTEST on port 11113)
        var listener = await Deploy(Channel(UniqueName("dicom-in"), new Dictionary<string, string> { ["port"] = "11113" }, "qr-move-in", "dicom"));
        var q3 = await Deploy(Channel(UniqueName("qr-move"), Qr("move"), "qr-move-out"));
        await Eventually(async () => { await Task.Yield(); return Files("qr-move-out") >= 1 ? "ok" : null; }, 30);
        var moveResult = File.ReadAllText(Directory.GetFiles(TenantPath(t.TenantId, "qr-move-out")).Single());
        Assert.Contains("\"completed\":2", moveResult);
        await Eventually(async () => { await Task.Yield(); return Files("qr-move-in") >= 2 ? "ok" : null; }, 30);
        await t.Http.PostAsync($"/api/channels/{q3}/undeploy", null);
        await t.Http.PostAsync($"/api/channels/{listener}/undeploy", null);
    }
}
