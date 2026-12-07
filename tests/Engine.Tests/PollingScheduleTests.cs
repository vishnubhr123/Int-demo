using Engine.Runtime.Connectors;
using Engine.Runtime.Migration;
namespace Engine.Tests;
/// <summary>Polling windows (days, day of month, hours) and the conversion of Mirth's polling settings.</summary>
public class PollingScheduleTests
{
    private static readonly DateTime Tue1200 = new(2026, 12, 8, 12, 0, 0);   // a Tuesday

    [Fact]
    public void Empty_window_is_always_active()
    {
        Assert.True(PollWindow.Parse(null, null, null, null).IsActive(Tue1200));
    }

    [Fact]
    public void Days_of_week_lists_ranges_and_names()
    {
        Assert.True(PollWindow.Parse("1-5", null, null, null).IsActive(Tue1200));
        Assert.False(PollWindow.Parse("1-5", null, null, null).IsActive(Tue1200.AddDays(5)));   // Sunday
        Assert.True(PollWindow.Parse("tue,thu", null, null, null).IsActive(Tue1200));
        Assert.False(PollWindow.Parse("mon", null, null, null).IsActive(Tue1200));
        Assert.True(PollWindow.Parse("7", null, null, null).IsActive(Tue1200.AddDays(5)));       // 7 = Sunday too
        Assert.True(PollWindow.Parse("fri-mon", null, null, null).IsActive(Tue1200.AddDays(5))); // wraps over the weekend
    }

    [Fact]
    public void Hours_window_including_past_midnight_and_day_of_month()
    {
        var day = PollWindow.Parse(null, null, "08:00", "17:00");
        Assert.True(day.IsActive(Tue1200));
        Assert.False(day.IsActive(Tue1200.AddHours(5)));        // 17:00 is not included
        var night = PollWindow.Parse(null, null, "22:00", "02:00");
        Assert.True(night.IsActive(Tue1200.AddHours(11)));      // 23:00
        Assert.True(night.IsActive(Tue1200.AddHours(13)));      // 01:00
        Assert.False(night.IsActive(Tue1200));
        Assert.True(PollWindow.Parse(null, "8", null, null).IsActive(Tue1200));
        Assert.True(PollWindow.Parse(null, "31", null, null).IsActive(new DateTime(2026, 2, 28, 9, 0, 0)));   // last day of a short month
        Assert.Throws<FormatException>(() => PollWindow.Parse("someday", null, null, null));
    }

    private static string Channel(string poll) => $"""
        <channel><id>p1</id><name>P</name><enabled>true</enabled>
          <sourceConnector><transportName>File Reader</transportName><properties class="com.mirth.connect.connectors.file.FileReceiverProperties">
            {poll}<scheme>FILE</scheme><host>in</host><fileFilter>*</fileFilter></properties></sourceConnector>
          <destinationConnectors/>
        </channel>
        """;
    private const string TueOnly = "<inactiveDays><boolean>false</boolean><boolean>true</boolean><boolean>true</boolean><boolean>false</boolean><boolean>true</boolean><boolean>true</boolean><boolean>true</boolean><boolean>true</boolean></inactiveDays>";

    [Fact]
    public void Mirth_time_polling_on_some_days_becomes_a_schedule_on_those_days()
    {
        var r = MirthImporter.Import(Channel($"<pollConnectorProperties><pollingType>TIME</pollingType><pollOnStart>false</pollOnStart><pollingHour>12</pollingHour><pollingMinute>0</pollingMinute><pollConnectorPropertiesAdvanced><weekly>true</weekly>{TueOnly}<dayOfMonth>1</dayOfMonth><allDay>true</allDay></pollConnectorPropertiesAdvanced></pollConnectorProperties>")).Single();
        Assert.Equal("0 12 * * 2", r.Config.Source.Settings["cron"]);
        Assert.Equal("false", r.Config.Source.Settings["pollOnStart"]);
    }

    [Fact]
    public void Mirth_interval_polling_keeps_its_days_hours_and_monthly_day()
    {
        var r = MirthImporter.Import(Channel($"<pollConnectorProperties><pollingType>INTERVAL</pollingType><pollOnStart>true</pollOnStart><pollingFrequency>300000</pollingFrequency><pollConnectorPropertiesAdvanced><weekly>true</weekly>{TueOnly}<allDay>false</allDay><startingHour>8</startingHour><startingMinute>0</startingMinute><endingHour>17</endingHour><endingMinute>30</endingMinute></pollConnectorPropertiesAdvanced></pollConnectorProperties>")).Single();
        var s = r.Config.Source.Settings;
        Assert.Equal("300", s["pollSeconds"]);
        Assert.Equal("2", s["activeDays"]);
        Assert.Equal("08:00", s["activeFrom"]);
        Assert.Equal("17:30", s["activeTo"]);
        Assert.Equal("true", s["pollOnStart"]);

        var monthly = MirthImporter.Import(Channel("<pollConnectorProperties><pollingType>TIME</pollingType><pollingHour>1</pollingHour><pollingMinute>15</pollingMinute><pollConnectorPropertiesAdvanced><weekly>false</weekly><dayOfMonth>5</dayOfMonth><allDay>true</allDay></pollConnectorPropertiesAdvanced></pollConnectorProperties>")).Single();
        Assert.Equal("15 1 5 * *", monthly.Config.Source.Settings["cron"]);
    }
}
