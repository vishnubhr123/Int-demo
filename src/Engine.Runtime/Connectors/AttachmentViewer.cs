using System.IO.Compression;
using FellowOakDicom;
using FellowOakDicom.Imaging;
namespace Engine.Runtime.Connectors;

public sealed record DicomTagView(string Tag, string Name, string Vr, string Value);
public sealed record AttachmentView(string Kind, string Mime, string? PreviewPng, List<DicomTagView> Tags, string? Note, int? Width = null, int? Height = null, int? Frames = null);

/// <summary>
/// Looks at a stored message body and, when it is a binary file kept as Base64, says what it is: DICOM (tags and a picture of the
/// first frame for uncompressed images), PNG, JPEG, GIF, BMP or PDF. Text messages return null.
/// </summary>
public static class AttachmentViewer
{
    private const int MaxPreview = 512;

    public static AttachmentView? Inspect(string? content)
    {
        if (string.IsNullOrWhiteSpace(content) || content.Length < 16) return null;
        var head = content.AsSpan(0, Math.Min(content.Length, 4096)).Trim();
        foreach (var ch in head) if (!(char.IsAsciiLetterOrDigit(ch) || ch is '+' or '/' or '=' or '\r' or '\n')) return null;
        byte[] bytes;
        try { bytes = Convert.FromBase64String(content.Trim()); } catch (FormatException) { return null; }
        if (bytes.Length >= 132 && bytes[128] == 'D' && bytes[129] == 'I' && bytes[130] == 'C' && bytes[131] == 'M') return Dicom(bytes);
        string? mime = bytes switch
        {
            [0x89, 0x50, 0x4E, 0x47, ..] => "image/png",
            [0xFF, 0xD8, 0xFF, ..] => "image/jpeg",
            [0x47, 0x49, 0x46, 0x38, ..] => "image/gif",
            [0x42, 0x4D, ..] => "image/bmp",
            [0x25, 0x50, 0x44, 0x46, ..] => "application/pdf",
            _ => null
        };
        if (mime is null) return null;
        return new AttachmentView(mime.StartsWith("image/") ? "image" : "pdf", mime, null, [], $"{bytes.Length:N0} bytes");
    }

    private static AttachmentView Dicom(byte[] bytes)
    {
        DicomFile file;
        try { file = DicomFile.Open(new MemoryStream(bytes), FileReadOption.ReadAll); }
        catch (Exception ex) { return new AttachmentView("dicom", "application/dicom", null, [], "The DICOM file could not be read: " + ex.Message); }
        var ds = file.Dataset;
        var tags = new List<DicomTagView>();
        foreach (var t in file.FileMetaInfo.Concat(ds)) tags.Add(View(t, ds.Contains(t.Tag) ? ds : file.FileMetaInfo));
        string? png = null, note = null;
        int? w = null, h = null, frames = null;
        if (!ds.Contains(DicomTag.PixelData)) note = "This DICOM object has no image (for example a structured report).";
        else
        {
            try
            {
                var px = DicomPixelData.Create(ds);
                w = px.Width; h = px.Height; frames = px.NumberOfFrames;
                if (ds.InternalTransferSyntax.IsEncapsulated) note = $"The image is compressed ({ds.InternalTransferSyntax.UID.Name}); only the tags are shown.";
                else png = Convert.ToBase64String(Render(ds, px));
            }
            catch (Exception ex) { note = "The picture could not be drawn: " + ex.Message; }
        }
        return new AttachmentView("dicom", "application/dicom", png, tags, note, w, h, frames);
    }

    private static DicomTagView View(DicomItem item, DicomDataset owner)
    {
        var name = item.Tag.DictionaryEntry?.Name ?? "Private tag";
        var value = item switch
        {
            DicomSequence s => $"({s.Items.Count} item{(s.Items.Count == 1 ? "" : "s")})",
            DicomElement e when item.Tag == DicomTag.PixelData || e.ValueRepresentation == DicomVR.OB || e.ValueRepresentation == DicomVR.OW || e.ValueRepresentation == DicomVR.UN => $"(binary, {e.Buffer.Size:N0} bytes)",
            DicomFragmentSequence f => $"(compressed, {f.Fragments.Count} fragment(s))",
            DicomElement => Safe(() => string.Join("\\", owner.GetValues<string>(item.Tag))),
            _ => ""
        };
        if (value.Length > 200) value = value[..200] + "…";
        return new DicomTagView($"({item.Tag.Group:X4},{item.Tag.Element:X4})", name, item.ValueRepresentation.Code, value);
    }

    private static string Safe(Func<string> f) { try { return f(); } catch { return ""; } }

    /// <summary>Draws the first frame as an 8-bit PNG, scaled down to fit 512 pixels. Grayscale uses the stored window, else min/max.</summary>
    private static byte[] Render(DicomDataset ds, DicomPixelData px)
    {
        int w = px.Width, h = px.Height;
        var data = px.GetFrame(0).Data;
        var scale = Math.Max(1, (int)Math.Ceiling(Math.Max(w, h) / (double)MaxPreview));
        int ow = w / scale, oh = h / scale;
        var samples = px.SamplesPerPixel;
        if (samples == 3)
        {
            if (px.BitsAllocated != 8) throw new NotSupportedException("only 8-bit colour images can be drawn");
            var planar = px.PlanarConfiguration == PlanarConfiguration.Planar;
            var rgb = new byte[ow * oh * 3];
            for (var y = 0; y < oh; y++)
                for (var x = 0; x < ow; x++)
                {
                    var i = y * scale * w + x * scale;
                    for (var c = 0; c < 3; c++) rgb[(y * ow + x) * 3 + c] = planar ? data[c * w * h + i] : data[i * 3 + c];
                }
            return Png.Encode(ow, oh, 3, rgb);
        }
        if (samples != 1) throw new NotSupportedException($"{samples} samples per pixel");
        var signed = px.PixelRepresentation == PixelRepresentation.Signed;
        var bits = px.BitsAllocated;
        double Read(int i) => bits switch
        {
            8 => data[i],
            16 => signed ? BitConverter.ToInt16(data, i * 2) : BitConverter.ToUInt16(data, i * 2),
            32 => signed ? BitConverter.ToInt32(data, i * 4) : BitConverter.ToUInt32(data, i * 4),
            _ => throw new NotSupportedException($"{bits}-bit pixels")
        };
        var slope = ds.GetSingleValueOrDefault(DicomTag.RescaleSlope, 1.0);
        var intercept = ds.GetSingleValueOrDefault(DicomTag.RescaleIntercept, 0.0);
        var vals = new double[ow * oh];
        for (var y = 0; y < oh; y++)
            for (var x = 0; x < ow; x++) vals[y * ow + x] = Read(y * scale * w + x * scale) * slope + intercept;
        double lo, hi;
        if (ds.TryGetValue<double>(DicomTag.WindowCenter, 0, out var wc) && ds.TryGetValue<double>(DicomTag.WindowWidth, 0, out var ww) && ww > 1)
        { lo = wc - ww / 2; hi = wc + ww / 2; }
        else { lo = vals.Min(); hi = vals.Max(); }
        var invert = px.PhotometricInterpretation == PhotometricInterpretation.Monochrome1;
        var gray = new byte[vals.Length];
        var range = Math.Max(1e-9, hi - lo);
        for (var i = 0; i < vals.Length; i++)
        {
            var v = (int)Math.Round(Math.Clamp((vals[i] - lo) / range, 0, 1) * 255);
            gray[i] = (byte)(invert ? 255 - v : v);
        }
        return Png.Encode(ow, oh, 1, gray);
    }
}

/// <summary>Smallest useful PNG writer: 8-bit grayscale or RGB, no filtering.</summary>
public static class Png
{
    private static readonly uint[] Crc = Enumerable.Range(0, 256).Select(n =>
    {
        var c = (uint)n;
        for (var k = 0; k < 8; k++) c = (c & 1) != 0 ? 0xEDB88320u ^ (c >> 1) : c >> 1;
        return c;
    }).ToArray();

    public static byte[] Encode(int width, int height, int channels, byte[] pixels)
    {
        using var raw = new MemoryStream();
        using (var z = new ZLibStream(raw, CompressionLevel.Fastest, leaveOpen: true))
            for (var y = 0; y < height; y++)
            {
                z.WriteByte(0); // no filter
                z.Write(pixels, y * width * channels, width * channels);
            }
        using var png = new MemoryStream();
        png.Write([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);
        var ihdr = new byte[13];
        WriteBe(ihdr, 0, (uint)width); WriteBe(ihdr, 4, (uint)height);
        ihdr[8] = 8; ihdr[9] = (byte)(channels == 3 ? 2 : 0);
        Chunk(png, "IHDR", ihdr);
        Chunk(png, "IDAT", raw.ToArray());
        Chunk(png, "IEND", []);
        return png.ToArray();
    }

    private static void WriteBe(byte[] b, int o, uint v) { b[o] = (byte)(v >> 24); b[o + 1] = (byte)(v >> 16); b[o + 2] = (byte)(v >> 8); b[o + 3] = (byte)v; }

    private static void Chunk(Stream s, string type, byte[] data)
    {
        var len = new byte[4]; WriteBe(len, 0, (uint)data.Length); s.Write(len);
        var t = System.Text.Encoding.ASCII.GetBytes(type);
        s.Write(t); s.Write(data);
        var c = 0xFFFFFFFFu;
        foreach (var b in t) c = Crc[(c ^ b) & 0xFF] ^ (c >> 8);
        foreach (var b in data) c = Crc[(c ^ b) & 0xFF] ^ (c >> 8);
        var crc = new byte[4]; WriteBe(crc, 0, c ^ 0xFFFFFFFFu); s.Write(crc);
    }
}
