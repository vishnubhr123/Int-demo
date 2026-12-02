namespace Engine.Core;

/// <summary>Standard 5-field cron (minute hour day-of-month month day-of-week) with lists, ranges and steps. Evaluated in a time zone.</summary>
public sealed class CronExpression
{
    private readonly bool[] _min = new bool[60], _hour = new bool[24], _dom = new bool[32], _mon = new bool[13], _dow = new bool[7];
    private readonly bool _domStar, _dowStar;
    public string Text { get; }

    private CronExpression(string text, string[] f)
    {
        Text = text;
        Fill(_min, f[0], 0, 59, null);
        Fill(_hour, f[1], 0, 23, null);
        Fill(_dom, f[2], 1, 31, null);
        Fill(_mon, f[3], 1, 12, ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]);
        Fill(_dow, f[4].Replace("7", "0"), 0, 6, ["sun", "mon", "tue", "wed", "thu", "fri", "sat"]);
        _domStar = f[2] == "*" || f[2].StartsWith("*/");
        _dowStar = f[4] == "*" || f[4].StartsWith("*/");
    }

    public static CronExpression Parse(string text)
    {
        var f = (text ?? "").Trim().Split(' ', StringSplitOptions.RemoveEmptyEntries);
        if (f.Length != 5) throw new FormatException("A schedule needs 5 parts: minute hour day-of-month month day-of-week. Example: 0 6 * * 1-5 means 06:00 on weekdays.");
        return new CronExpression(text.Trim(), f.Select(x => x.ToLowerInvariant()).ToArray());
    }

    public static bool TryParse(string text, out CronExpression? cron, out string? error)
    {
        try { cron = Parse(text); error = null; return true; }
        catch (Exception ex) when (ex is FormatException or OverflowException) { cron = null; error = ex.Message; return false; }
    }

    private static void Fill(bool[] set, string field, int lo, int hi, string[]? names)
    {
        foreach (var part in field.Split(','))
        {
            var step = 1;
            var range = part;
            var slash = part.IndexOf('/');
            if (slash >= 0)
            {
                if (!int.TryParse(part[(slash + 1)..], out step) || step < 1) throw new FormatException($"Invalid step in '{field}'.");
                range = part[..slash];
            }
            int a, b;
            if (range == "*") { a = lo; b = hi; }
            else if (range.Contains('-'))
            {
                var p = range.Split('-');
                a = Val(p[0], names, lo); b = Val(p[1], names, lo);
            }
            else { a = Val(range, names, lo); b = slash >= 0 ? hi : a; }
            if (a < lo || b > hi || a > b) throw new FormatException($"'{part}' is outside the allowed range {lo}-{hi}.");
            for (var i = a; i <= b; i += step) set[i] = true;
        }
    }

    private static int Val(string s, string[]? names, int lo)
    {
        if (names is not null)
        {
            var i = Array.IndexOf(names, s);
            if (i >= 0) return i + (names.Length == 12 ? 1 : 0);
        }
        return int.TryParse(s, out var n) ? n : throw new FormatException($"'{s}' is not a number.");
    }

    private bool Matches(DateTime t)
    {
        if (!_min[t.Minute] || !_hour[t.Hour] || !_mon[t.Month]) return false;
        var domOk = _dom[t.Day];
        var dowOk = _dow[(int)t.DayOfWeek];
        return _domStar || _dowStar ? domOk && dowOk : domOk || dowOk;
    }

    /// <summary>Next match strictly after <paramref name="afterUtc"/>, as UTC. Null if none within 5 years.</summary>
    public DateTime? Next(DateTime afterUtc, TimeZoneInfo? tz = null)
    {
        tz ??= TimeZoneInfo.Utc;
        var local = TimeZoneInfo.ConvertTimeFromUtc(DateTime.SpecifyKind(afterUtc, DateTimeKind.Utc), tz);
        var t = new DateTime(local.Year, local.Month, local.Day, local.Hour, local.Minute, 0, DateTimeKind.Unspecified).AddMinutes(1);
        var limit = t.AddYears(5);
        while (t < limit)
        {
            if (!_mon[t.Month]) { t = new DateTime(t.Year, t.Month, 1).AddMonths(1); continue; }
            if (!(_domStar || _dowStar ? _dom[t.Day] && _dow[(int)t.DayOfWeek] : _dom[t.Day] || _dow[(int)t.DayOfWeek])) { t = t.Date.AddDays(1); continue; }
            if (!_hour[t.Hour]) { t = new DateTime(t.Year, t.Month, t.Day, t.Hour, 0, 0).AddHours(1); continue; }
            if (!_min[t.Minute]) { t = t.AddMinutes(1); continue; }
            if (tz.IsInvalidTime(t)) { t = t.AddMinutes(1); continue; }
            return TimeZoneInfo.ConvertTimeToUtc(t, tz);
        }
        return null;
    }

    public static TimeZoneInfo Zone(string? id)
    {
        if (string.IsNullOrWhiteSpace(id)) return TimeZoneInfo.Utc;
        try { return TimeZoneInfo.FindSystemTimeZoneById(id); }
        catch (TimeZoneNotFoundException) { throw new FormatException($"Unknown time zone '{id}'. Use names like UTC, America/New_York or Europe/London."); }
    }
}
