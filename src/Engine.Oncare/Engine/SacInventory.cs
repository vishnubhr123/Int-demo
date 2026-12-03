using System.Collections.Generic;

namespace NbOncare.Engine
{
    // The authoritative recognized SAC02 set from Edi810InvoiceImport.ParseLine's
    // case "SAC" switch (see "EDI 810 Parser - Supported SAC Codes" PDF).
    // Any SAC02 NOT in this set is dropped by design and surfaces as out-of-balance.
    public static class SacInventory
    {
        public static readonly Dictionary<string, string> Recognized = new(System.StringComparer.OrdinalIgnoreCase)
        {
            ["D200"] = "ShippingCharge - Shipping / Freight",
            ["D220"] = "ShippingCharge - Freight detention",
            ["D240"] = "ShippingCharge - Freight charges",
            ["D260"] = "ShippingCharge - Fuel Charge",
            ["D270"] = "ShippingCharge - Fuel Surcharge",
            ["F050"] = "ShippingCharge - Misc charges",
            ["F000"] = "ShippingCharge - Optional Charge",
            ["H090"] = "ShippingCharge - Delivery Charge",
            ["A010"] = "ShippingCharge - Minimum Delivery Fee",
            ["D500"] = "ShippingCharge - Handling",
            ["G830"] = "ShippingCharge - Shipping and handling",
            ["H740"] = "Tax - Sales and Use tax",
            ["H750"] = "Tax - Sales Tax",
            ["I170"] = "Discount",
            ["C310"] = "Discount",
            ["I530"] = "Discount",
            ["B570"] = "OtherCharge - Container Deposit",
            ["H550"] = "OtherCharge - Surcharge",
            ["AFEE"] = "OtherCharge - Service Charge",
            ["C240"] = "OtherCharge - Ed Don allowance",
            ["D980"] = "OtherCharge - Cintas charge",
            ["9999"] = "OtherCharge - Reinhart Menu Matrix Support",
        };

        public static bool IsRecognized(string sac02) =>
            !string.IsNullOrWhiteSpace(sac02) && Recognized.ContainsKey(sac02.Trim());
    }
}
