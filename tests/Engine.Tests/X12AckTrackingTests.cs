using Engine.Runtime.Engine;
namespace Engine.Tests;
/// <summary>997 / 999 reconciliation: groups read from sent X12 and acknowledgments read from 997 and 999. Made-up ids.</summary>
public class X12AckTrackingTests
{
    private static string Isa(string from, string to) => $"ISA*00*          *00*          *ZZ*{from,-15}*ZZ*{to,-15}*261207*1200*U*00401*000000001*0*T*>~";
    private static readonly string Sent = Isa("US", "PARTNER") + "GS*IN*US*PARTNER*20261207*1200*4711*X*004010~ST*810*0001~BIG*20261207*INV1~SE*3*0001~ST*810*0002~BIG*20261207*INV2~SE*3*0002~GE*2*4711~"
        + "GS*SH*US*PARTNER*20261207*1200*4712*X*004010~ST*856*0001~SE*2*0001~GE*1*4712~IEA*2*000000001~";

    [Fact]
    public void Groups_of_a_sent_file_with_their_transaction_counts()
    {
        var g = X12AckTracking.Groups(Sent);
        Assert.Equal(2, g.Count);
        Assert.Equal(new X12AckTracking.Group("IN", "US", "PARTNER", "4711", 2), g[0]);
        Assert.Equal(new X12AckTracking.Group("SH", "US", "PARTNER", "4712", 1), g[1]);
        // an acknowledgment we send is not itself waiting for one
        Assert.Empty(X12AckTracking.Groups(Isa("US", "PARTNER") + "GS*FA*US*PARTNER*20261207*1200*9*X*004010~ST*997*0001~AK1*IN*1~AK9*A*1*1*1~SE*4*0001~GE*1*9~IEA*1*000000001~"));
        Assert.Empty(X12AckTracking.Groups("not x12"));
    }

    [Fact]
    public void Accepted_997_and_rejected_999_with_details()
    {
        var a = X12AckTracking.Acks(Isa("PARTNER", "US") + "GS*FA*PARTNER*US*20261207*1300*77*X*004010~ST*997*0001~AK1*IN*000004711~AK2*810*0001~AK5*A~AK2*810*0002~AK5*A~AK9*A*2*2*2~SE*8*0001~GE*1*77~IEA*1*000000002~");
        var one = Assert.Single(a);
        Assert.Equal(("PARTNER", "US", "IN", "000004711", "A", "997"), (one.AckSender, one.AckReceiver, one.FunctionalId, one.Control, one.Status, one.Kind));
        Assert.Contains("2 of 2", one.Detail);

        var r = Assert.Single(X12AckTracking.Acks(Isa("PARTNER", "US") + "GS*FA*PARTNER*US*20261207*1300*78*X*005010X231A1~ST*999*0001*005010X231A1~AK1*SH*4712*005010~AK2*856*0001~IK3*HL*3**8~IK5*R*5~AK9*R*1*1*0~SE*7*0001~GE*1*78~IEA*1*000000003~"));
        Assert.Equal("R", r.Status);
        Assert.Equal("999", r.Kind);
        Assert.Contains("segment HL at position 3", r.Detail);
        Assert.Contains("1 rejected", r.Detail);
    }

    [Fact]
    public void Segment_terminator_followed_by_new_lines()
    {
        var text = Sent.Replace("~", "~\r\n");
        Assert.Equal(2, X12AckTracking.Groups(text).Count);
    }
}
