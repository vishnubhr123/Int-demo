using System.Globalization;
using System.Text.RegularExpressions;

namespace Engine.Runtime.Engine;

/// <summary>
/// Message generator (Mirth's commercial Message Generator): realistic test messages with made-up people, items and amounts.
/// Kinds: hl7-adt, hl7-orm, x12-850, x12-810, json-order, or a template with tokens.
/// Template tokens: {{n}} (1, 2, 3...), {{id}} (unique id), {{digits:6}}, {{first}}, {{last}}, {{date}} (yyyyMMdd), {{datetime}} (yyyyMMddHHmmss),
/// {{amount}} (10.00-999.99), {{pick:a|b|c}}.
/// </summary>
public static class MessageGenerator
{
    public static readonly string[] Kinds = ["hl7-adt", "hl7-orm", "x12-850", "x12-810", "json-order", "template"];
    private static readonly string[] First = ["Ann", "Ben", "Carla", "David", "Elena", "Farid", "Grace", "Hiro", "Ines", "Jamal", "Kate", "Luis", "Mei", "Noah", "Olga", "Priya"];
    private static readonly string[] Last = ["Lee", "Patel", "Garcia", "Smith", "Nguyen", "Kowalski", "Okafor", "Rossi", "Muller", "Sato", "Haddad", "Brown"];
    private static readonly (string Sku, string Name, decimal Price)[] Items = [("GLV-100", "Nitrile gloves, medium", 12.50m), ("WIP-200", "Disinfecting wipes", 8.75m), ("SYR-310", "Syringe 10 ml", 0.42m), ("GAU-044", "Gauze pads 4x4", 6.10m), ("MSK-N95", "N95 respirator", 1.95m)];

    public static List<string> Generate(string kind, int count, string? template, int seed)
    {
        var rnd = new Random(seed);
        var now = DateTime.UtcNow;
        return Enumerable.Range(1, Math.Clamp(count, 1, 1000)).Select(n => kind switch
        {
            "hl7-adt" => Adt(rnd, n, now),
            "hl7-orm" => Orm(rnd, n, now),
            "x12-850" => X12(rnd, n, now, "850"),
            "x12-810" => X12(rnd, n, now, "810"),
            "json-order" => Json(rnd, n, now),
            "template" => Template(template ?? "", rnd, n, now),
            _ => throw new ArgumentException($"Choose one of: {string.Join(", ", Kinds)}.")
        }).ToList();
    }

    private static string D(DateTime d) => d.ToString("yyyyMMdd", CultureInfo.InvariantCulture);
    private static string Dt(DateTime d) => d.ToString("yyyyMMddHHmmss", CultureInfo.InvariantCulture);
    private static string Pick(Random r, string[] a) => a[r.Next(a.Length)];

    private static string Adt(Random r, int n, DateTime now)
    {
        var mrn = r.Next(100000, 999999);
        var born = now.AddDays(-r.Next(6000, 30000));
        return string.Join("\r",
            $"MSH|^~\\&|GEN|NEXBRIDGE|ADT|HOSP|{Dt(now)}||ADT^A01^ADT_A01|GEN{n:D6}|T|2.5.1",
            $"EVN|A01|{Dt(now)}",
            $"PID|1||{mrn}^^^HOSP^MR||{Pick(r, Last)}^{Pick(r, First)}||{D(born)}|{Pick(r, ["F", "M"])}|||{r.Next(1, 999)} Main St^^Springfield^IL^{r.Next(60000, 62999)}",
            $"PV1|1|I|W{r.Next(1, 9)}^{r.Next(100, 450)}^{r.Next(1, 3)}||||{r.Next(1000, 9999)}^{Pick(r, Last)}^{Pick(r, First)}|||MED") + "\r";
    }

    private static string Orm(Random r, int n, DateTime now) => string.Join("\r",
        $"MSH|^~\\&|GEN|NEXBRIDGE|LAB|HOSP|{Dt(now)}||ORM^O01^ORM_O01|GEN{n:D6}|T|2.5.1",
        $"PID|1||{r.Next(100000, 999999)}^^^HOSP^MR||{Pick(r, Last)}^{Pick(r, First)}",
        $"ORC|NW|ORD{n:D6}",
        $"OBR|1|ORD{n:D6}||{Pick(r, ["CBC^Complete blood count", "BMP^Basic metabolic panel", "TSH^Thyroid stimulating hormone"])}|||{Dt(now)}") + "\r";

    private static string X12(Random r, int n, DateTime now, string set)
    {
        var lines = Enumerable.Range(1, r.Next(1, 4)).Select(_ => Items[r.Next(Items.Length)]).ToList();
        var qty = lines.Select(_ => r.Next(1, 20)).ToList();
        var segs = new List<string>();
        var ctl = (100000000 + n).ToString(CultureInfo.InvariantCulture)[^9..];
        segs.Add($"ISA*00*          *00*          *ZZ*GENERATOR      *ZZ*NEXBRIDGE      *{now:yyMMdd}*{now:HHmm}*U*00401*{ctl}*0*T*>");
        segs.Add($"GS*{(set == "850" ? "PO" : "IN")}*GENERATOR*NEXBRIDGE*{D(now)}*{now:HHmm}*{n}*X*004010");
        segs.Add($"ST*{set}*0001");
        segs.Add(set == "850" ? $"BEG*00*SA*PO-GEN-{n:D5}**{D(now)}" : $"BIG*{D(now)}*INV-GEN-{n:D5}*{D(now)}*PO-GEN-{n:D5}");
        segs.Add($"N1*ST*{Pick(r, ["SUNRISE CARE CENTER", "LAKESIDE NURSING", "OAK HILL REHAB"])}*92*ACC{r.Next(100, 999)}");
        for (var i = 0; i < lines.Count; i++)
        {
            segs.Add($"{(set == "850" ? "PO1" : "IT1")}*{i + 1}*{qty[i]}*EA*{lines[i].Price.ToString("0.00", CultureInfo.InvariantCulture)}**VP*{lines[i].Sku}");
            segs.Add($"PID*F****{lines[i].Name}");
        }
        if (set == "810")
        {
            var total = lines.Select((l, i) => l.Price * qty[i]).Sum();
            segs.Add($"TDS*{(long)Math.Round(total * 100)}");
        }
        segs.Add($"CTT*{lines.Count}");
        segs.Add($"SE*{segs.Count - 1}*0001");
        segs.Add($"GE*1*{n}");
        segs.Add($"IEA*1*{ctl}");
        return string.Join("~", segs) + "~";
    }

    private static string Json(Random r, int n, DateTime now)
    {
        var lines = Enumerable.Range(1, r.Next(1, 4)).Select(i => { var it = Items[r.Next(Items.Length)]; return new { line = i, sku = it.Sku, description = it.Name, quantity = r.Next(1, 20), unitPrice = it.Price }; }).ToList();
        return System.Text.Json.JsonSerializer.Serialize(new { orderNumber = $"PO-GEN-{n:D5}", orderDate = now.ToString("yyyy-MM-dd"), customer = $"{Pick(r, First)} {Pick(r, Last)}", lines });
    }

    private static string Template(string t, Random r, int n, DateTime now)
    {
        if (string.IsNullOrWhiteSpace(t)) throw new ArgumentException("Write the template of the message.");
        return Regex.Replace(t, @"\{\{(\w+)(?::([^}]*))?\}\}", m => m.Groups[1].Value switch
        {
            "n" => n.ToString(CultureInfo.InvariantCulture),
            "id" => Guid.NewGuid().ToString("N")[..12],
            "digits" => string.Concat(Enumerable.Range(0, Math.Clamp(int.TryParse(m.Groups[2].Value, out var k) ? k : 6, 1, 30)).Select(_ => (char)('0' + r.Next(10)))),
            "first" => Pick(r, First),
            "last" => Pick(r, Last),
            "date" => D(now),
            "datetime" => Dt(now),
            "amount" => (r.Next(1000, 99999) / 100m).ToString("0.00", CultureInfo.InvariantCulture),
            "pick" => Pick(r, m.Groups[2].Value.Split('|')),
            _ => m.Value
        });
    }
}
