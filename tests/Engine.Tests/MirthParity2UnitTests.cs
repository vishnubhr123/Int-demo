using System.IO.Pipelines;
using System.Text;
using Engine.Core;
using Engine.Runtime.Connectors;
using Engine.Runtime.Engine;

namespace Engine.Tests;

public class MirthParity2UnitTests
{
    [Fact]
    public void Astm_frames_are_numbered_split_at_240_characters_and_carry_a_checksum()
    {
        var frames = Astm.Frames("H|\\^&\rR|1|" + new string('7', 300) + "\rL|1");
        Assert.Equal(4, frames.Count);   // H, R (two frames), L
        Assert.Equal((byte)'1', frames[0][1]);
        Assert.Equal((byte)'2', frames[1][1]);
        Assert.Equal(Astm.ETB, frames[1][^5]);
        Assert.Equal(Astm.ETX, frames[2][^5]);
        // checksum: sum of FN..ETX modulo 256, two hex digits
        var f = frames[0];
        var cs = Astm.Checksum(f.AsSpan(1, f.Length - 5));
        Assert.Equal(cs, Encoding.ASCII.GetString(f, f.Length - 4, 2));
        // frame numbers wrap from 7 to 0
        var many = Astm.Frames(string.Join("\r", Enumerable.Range(1, 9).Select(i => $"C|{i}")));
        Assert.Equal((byte)'0', many[7][1]);
    }

    [Fact]
    public async Task Astm_receiver_rejects_a_bad_checksum_and_takes_the_frame_when_it_is_sent_again()
    {
        var toReceiver = new Pipe(); var toSender = new Pipe();
        var receiverSide = new DuplexStream(toReceiver.Reader.AsStream(), toSender.Writer.AsStream());
        var senderIn = toSender.Reader.AsStream(); var senderOut = toReceiver.Writer.AsStream();
        var receive = Astm.ReceiveAsync(receiverSide, 100_000, default);
        async Task<int> Read() { var b = new byte[1]; return await senderIn.ReadAsync(b) == 1 ? b[0] : -1; }
        await senderOut.WriteAsync(new[] { Astm.ENQ });
        Assert.Equal(Astm.ACK, await Read());
        var frame = Astm.Frames("H|1")[0];
        var broken = (byte[])frame.Clone();
        broken[^4] = (byte)'Z';
        await senderOut.WriteAsync(broken);
        Assert.Equal(Astm.NAK, await Read());
        await senderOut.WriteAsync(frame);
        Assert.Equal(Astm.ACK, await Read());
        await senderOut.WriteAsync(new[] { Astm.EOT });
        Assert.Equal("H|1", await receive.WaitAsync(TimeSpan.FromSeconds(5)));
    }

    private sealed class DuplexStream(Stream read, Stream write) : Stream
    {
        public override bool CanRead => true; public override bool CanWrite => true; public override bool CanSeek => false;
        public override long Length => throw new NotSupportedException(); public override long Position { get => 0; set { } }
        public override void Flush() => write.Flush();
        public override Task FlushAsync(CancellationToken ct) => write.FlushAsync(ct);
        public override int Read(byte[] b, int o, int c) => read.Read(b, o, c);
        public override ValueTask<int> ReadAsync(Memory<byte> m, CancellationToken ct = default) => read.ReadAsync(m, ct);
        public override void Write(byte[] b, int o, int c) => write.Write(b, o, c);
        public override ValueTask WriteAsync(ReadOnlyMemory<byte> m, CancellationToken ct = default) => write.WriteAsync(m, ct);
        public override long Seek(long o, SeekOrigin s) => throw new NotSupportedException();
        public override void SetLength(long v) => throw new NotSupportedException();
    }

    [Fact]
    public void Attachment_handler_takes_out_large_parts_and_puts_them_back()
    {
        var big = new string('A', 2000);
        var (msg, list) = AttachmentHandler.Extract(new AttachmentOptions { Mode = "regex", Pattern = "<Doc>([^<]+)</Doc>", MinLength = 100, MimeType = "application/pdf" }, $"<Order><Doc>{big}</Doc><Doc>small</Doc></Order>");
        Assert.Single(list);
        Assert.Contains("<Doc>${ATTACH:", msg);
        Assert.Contains("<Doc>small</Doc>", msg);
        var back = AttachmentHandler.Reattach(msg, list.ToDictionary(a => a.Id, a => a.Content));
        Assert.Equal($"<Order><Doc>{big}</Doc><Doc>small</Doc></Order>", back);

        var (whole, one) = AttachmentHandler.Extract(new AttachmentOptions { Mode = "entire", MinLength = 10, MimeType = "application/pdf" }, big);
        Assert.Equal(AttachmentHandler.TokenFor(one[0].Id), whole);
        var (same, none) = AttachmentHandler.Extract(new AttachmentOptions { Mode = "hl7", MinLength = 10 }, "not hl7");
        Assert.Equal("not hl7", same); Assert.Empty(none);
        // unknown tokens stay; Base64 content downloads as bytes
        Assert.Equal("x ${ATTACH:00000000000000000000000000000000} y", AttachmentHandler.Reattach("x ${ATTACH:00000000000000000000000000000000} y", new Dictionary<Guid, string>()));
        Assert.Equal("%PDF", Encoding.ASCII.GetString(AttachmentHandler.Bytes(Convert.ToBase64String(Encoding.ASCII.GetBytes("%PDF")))));
    }

    [Fact]
    public void Channel_settings_are_checked_for_respond_from_and_attachments()
    {
        var c = new ChannelConfig
        {
            Source = new ConnectorConfig { Type = "http", Settings = { ["respondFrom"] = "missing" } },
            Destinations = [new DestinationConfig { Name = "d", Type = "script" }],
            Attachments = new AttachmentOptions { Mode = "regex", Pattern = "(" }
        };
        var errors = c.Validate();
        Assert.Contains(errors, e => e.Contains("respond", StringComparison.OrdinalIgnoreCase));
        Assert.Contains(errors, e => e.Contains("Attachments: the pattern"));
    }
}
