using System;
using System.Collections.Generic;
using System.Linq;

// Ported verbatim from Oncare.Business Integration.Common.Extensions,
// Common.Helpers.GenericExtensions and Integration.Common.MagicValues.
// Only the members the parsers use are retained.
namespace NbOncare.Oncare.Common
{
    public static class MagicValues
    {
        public static string PoBased = "PO based";
        public static string NotAvailable = "N/A";
    }

    public static class Extensions
    {
        public static string ReadField(this string[] strings, int index, string defaultValue = null)
        {
            return strings.Length > index
                ? strings[index].TrimStartEndPair('"')
                : defaultValue;
        }

        public static string TrimStartEndPair(this string source, char trimChar)
        {
            var trimmedWhiteSpace = source.Trim();

            if (string.IsNullOrEmpty(trimmedWhiteSpace))
            {
                return trimmedWhiteSpace;
            }

            var firstChar = trimmedWhiteSpace[0];
            var lastChar = trimmedWhiteSpace[trimmedWhiteSpace.Length - 1];

            if (firstChar == trimChar && lastChar == trimChar)
            {
                return trimmedWhiteSpace.Trim(trimChar).Trim();
            }
            else if (firstChar == trimChar)
            {
                return trimmedWhiteSpace.TrimStart(trimChar).Trim();
            }

            return trimmedWhiteSpace;
        }

        public static decimal TryParseToDecimal(this string value)
        {
            decimal result;
            decimal.TryParse(value, out result);
            return result;
        }

        // Nullable variant — returns null when the string isn't a number (used by Bertram
        // and other flat-file reference parsers for header totals).
        public static decimal? TryParseToNullableDecimal(this string value)
        {
            return decimal.TryParse(value, out var result) ? result : (decimal?)null;
        }

        // Date parser with optional explicit format. Returns null on failure so parsers
        // can fall back through several formats (used by Bertram).
        public static DateTime? TryParseToDatetime(this string value, string format = null)
        {
            if (string.IsNullOrWhiteSpace(value)) return null;

            if (!string.IsNullOrEmpty(format))
            {
                return DateTime.TryParseExact(value, format,
                    System.Globalization.CultureInfo.InvariantCulture,
                    System.Globalization.DateTimeStyles.None, out var exact)
                    ? exact : (DateTime?)null;
            }

            return DateTime.TryParse(value,
                System.Globalization.CultureInfo.InvariantCulture,
                System.Globalization.DateTimeStyles.None, out var parsed)
                ? parsed : (DateTime?)null;
        }

        // EDI implied-decimal helper: if the string has no decimal point, divide by 100.
        public static decimal GetAmount(this string fromString)
        {
            decimal result;

            if (decimal.TryParse(fromString, out result)
                && !fromString.Contains("."))
            {
                return result / 100m;
            }

            return result;
        }

        // Variant used by a few reference parsers: always treat as a whole-number implied
        // decimal (divide by 100) when there's no decimal point.
        public static decimal GetAmountWholeNumber(this string fromString)
        {
            return fromString.GetAmount();
        }

        public static short TryParseToShort(this string value)
        {
            short.TryParse(value, out var result);
            return result;
        }

        public static int TryParseToInt(this string value)
        {
            int.TryParse(value, out var result);
            return result;
        }

        // Fixed-width field reader (1-based inclusive columns) used by fixed-position
        // flat files (NCR, PrairieFarms). Returns the trimmed substring, or "" if out of range.
        public static string ReadFieldBetween(this string line, int startCol, int endCol)
        {
            if (string.IsNullOrEmpty(line)) return string.Empty;
            var start = Math.Max(0, startCol - 1);
            if (start >= line.Length) return string.Empty;
            var length = Math.Min(endCol, line.Length) - start;
            if (length <= 0) return string.Empty;
            return line.Substring(start, length).Trim();
        }
    }

    public static class GenericExtensions
    {
        public static bool In<T>(this T source, params T[] values)
        {
            return values.Contains(source);
        }

        public static bool In<T>(this T source, IEnumerable<T> values)
        {
            return values.Contains(source);
        }

        public static bool NotIn<T>(this T source, params T[] values)
        {
            return !source.In(values);
        }

        public static bool None<T>(this IEnumerable<T> source)
        {
            if (source == null)
            {
                throw new ArgumentNullException(nameof(source));
            }

            return !source.Any();
        }
    }
}
