using Engine.Core;
namespace Engine.Runtime.Connectors;
/// <summary>
/// When a polling source may check for data (Mirth's advanced polling settings): activeDays (days of the week, cron style,
/// for example 1-5 or mon,wed), activeDayOfMonth (1-31) and activeFrom / activeTo (HH:mm; a window past midnight is allowed).
/// Empty settings mean always. Times are in the source's time zone.
/// </summary>
public sealed class PollWindow
{
    private static readonly string[] Names = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
    private readonly bool[]? _days;
    private readonly int? _dom;
    private readonly TimeSpan? _from, _to;

    private PollWindow(bool[]? days, int? dom, TimeSpan? from, TimeSpan? to) { _days = days; _dom = dom; _from = from; _to = to; }

    public static PollWindow From(ConnectorConfig cfg) => Parse(cfg.Get("activeDays"), cfg.Get("activeDayOfMonth"), cfg.Get("activeFrom"), cfg.Get("activeTo"));

    public static PollWindow Parse(string? days, string? dayOfMonth, string? from, string? to)
    {
        bool[]? set = null;
        if (!string.IsNullOrWhiteSpace(days) && days.Trim() != "*")
        {
            set = new bool[7];
            foreach (var part in days.ToLowerInvariant().Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
            {
                var ends = part.Split('-');
                int a = Day(ends[0]), b = ends.Length > 1 ? Day(ends[1]) : a;
                if (ends.Length > 2) throw new FormatException($"Invalid days '{days}'.");
                for (var d = a; ; d = (d + 1) % 7) { set[d] = true; if (d == b) break; }
            }
        }
        int? dom = null;
        if (!string.IsNullOrWhiteSpace(dayOfMonth))
            dom = int.TryParse(dayOfMonth, out var n) && n is >= 1 and <= 31 ? n : throw new FormatException($"Invalid day of the month '{dayOfMonth}'.");
        return new PollWindow(set, dom, Time(from), Time(to));
    }

    private static int Day(string s)
    {
        var i = Array.IndexOf(Names, s.Length >= 3 ? s[..3] : s);
        if (i >= 0) return i;
        return int.TryParse(s, out var n) && n is >= 0 and <= 7 ? n % 7 : throw new FormatException($"Invalid day '{s}'. Use 0-6 (0 = Sunday) or sun..sat.");
    }

    private static TimeSpan? Time(string? s)
    {
        if (string.IsNullOrWhiteSpace(s)) return null;
        return TimeSpan.TryParse(s.Trim(), out var t) && t >= TimeSpan.Zero && t < TimeSpan.FromDays(1) ? t : throw new FormatException($"Invalid time '{s}'. Use HH:mm.");
    }

    /// <summary>True when <paramref name="local"/> (in the source's time zone) is inside the window.</summary>
    public bool IsActive(DateTime local)
    {
        if (_days is not null && !_days[(int)local.DayOfWeek]) return false;
        if (_dom is { } d && local.Day != Math.Min(d, DateTime.DaysInMonth(local.Year, local.Month))) return false;
        if (_from is null && _to is null) return true;
        var t = local.TimeOfDay;
        var from = _from ?? TimeSpan.Zero;
        var to = _to ?? TimeSpan.FromDays(1);
        return from <= to ? t >= from && t < to : t >= from || t < to;
    }
}
