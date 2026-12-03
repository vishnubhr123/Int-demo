using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using NbOncare.Oncare.Common;
using NbOncare.Oncare.Models;
using NbOncare.Oncare.Types;
using NbOncare.Oncare.ViewModels;

// Reference parsers that in OnCare derive from ExcelInvoiceImport (CSV read via
// ExcelDataReader). Ported here with a plain comma-CSV loader instead of ExcelDataReader
// — the source files are comma-delimited text, so a straight split reproduces the same
// rows without taking a NuGet dependency. These are wired ONLY into the PCU page.
namespace NbOncare.Oncare.InvoiceImport
{
    // Base for grouped-row CSV invoice parsers. Mirrors Oncare ExcelInvoiceImport.
    public abstract class ExcelInvoiceImport : InvoiceImportBase
    {
        protected List<string[]> SplittedLines;
        public bool IgnoreFirstLine { get; set; }

        protected abstract IEnumerable<InvoiceDetailViewModel> ParseLines(List<string[]> invoiceLines);
        protected abstract InvoiceViewModel PopulateInvoice(List<string[]> items);
        protected abstract Dictionary<string, List<string[]>> GetInvoiceLines(List<string[]> splittedLines);

        protected override void Setup() { }

        private InvoiceViewModel ParseInvoice(List<string[]> invoiceLines)
        {
            var invoice = PopulateInvoice(invoiceLines);
            if (invoice != null)
            {
                invoice.Lines.AddRange(ParseLines(invoiceLines));
                return invoice;
            }
            return null;
        }

        public override List<InvoiceViewModel> ParseFile(string fileContent, int customerId, string[] separator = null)
        {
            Invoices = new List<InvoiceViewModel>();
            CustomerId = customerId;

            Setup();
            LoadFile(fileContent);
            RemoveFirstLine();
            var grouped = GetInvoiceLines(SplittedLines);

            foreach (var invoice in grouped)
            {
                var parsed = ParseInvoice(invoice.Value);
                if (parsed != null) Invoices.Add(parsed);
            }

            PostParsing();
            return Invoices;
        }

        // Plain comma-CSV loader (replaces ExcelDataReader). Splits lines, strips quotes.
        protected virtual void LoadFile(string fileContent)
        {
            SplittedLines = (fileContent ?? "")
                .Split(new[] { "\r\n", "\n", "\r" }, StringSplitOptions.RemoveEmptyEntries)
                .Select(l => l.Split(',').Select(c => c.Trim().Trim('"')).ToArray())
                .ToList();
        }

        protected void AddTotalAmount()
        {
            foreach (var invoice in Invoices)
            {
                if (invoice.Invoice.TotalAmount == null || invoice.Invoice.TotalAmount == 0M)
                {
                    invoice.Invoice.TotalAmount = (invoice.Invoice.NetAmount ?? 0m) + (invoice.Invoice.OtherChargesAmount ?? 0m);
                }
            }
        }

        protected void RemoveFirstLine()
        {
            if (IgnoreFirstLine && SplittedLines.Count > 0) SplittedLines.RemoveAt(0);
        }
    }

    // ---- InvoiceEcosound (48) ----
    public class EcosoundInvoiceImport : ExcelInvoiceImport
    {
        protected override InvoiceViewModel PopulateInvoice(List<string[]> items)
        {
            var firstLine = items.First();
            DateTime? date = DateTime.TryParseExact(firstLine.ReadField(1), "yyyyMMdd",
                CultureInfo.InvariantCulture, DateTimeStyles.None, out var d) ? d : (DateTime?)null;
            return new InvoiceViewModel
            {
                Invoice = new InvoiceModel
                {
                    CustomerId = CustomerId,
                    InvoiceDate = date,
                    DueDate = date,
                    InvoiceNumber = firstLine.ReadField(2),
                    AccountNumber = firstLine.ReadField(9),
                    PoNumber = firstLine.ReadField(10),
                    CustomerName = firstLine.ReadField(11),
                }
            };
        }

        protected override IEnumerable<InvoiceDetailViewModel> ParseLines(List<string[]> invoiceLines)
        {
            for (var i = 0; i < invoiceLines.Count; i++)
            {
                var l = invoiceLines[i];
                yield return new InvoiceDetailViewModel
                {
                    InvoiceDetail = new InvoiceDetailModel
                    {
                        LineNumber = (short)(i + 1),
                        VendorItemId = l.ReadField(12),
                        VendorItemName = l.ReadField(13),
                        Quantity = l.ReadField(14).GetAmount(),
                        Uom = "EA",
                        UnitPrice = l.ReadField(16).GetAmount(),
                        LineAmount = l.ReadField(17).GetAmount()
                    },
                    Addons = new List<InvoiceAddonModel>
                    {
                        new() { AddonTypeId = (int)AddonType.InvoiceDetail, AddonSubTypeId = (int)AddonSubType.Tax, Amount = l.ReadField(19).GetAmount() },
                        new() { AddonTypeId = (int)AddonType.InvoiceDetail, AddonSubTypeId = (int)AddonSubType.ShippingCharge, Amount = l.ReadField(20).GetAmount() },
                        new() { AddonTypeId = (int)AddonType.InvoiceDetail, AddonSubTypeId = (int)AddonSubType.Tax, Description = "Freight tax", Amount = l.ReadField(21).GetAmount() },
                    }
                };
            }
        }

        protected override Dictionary<string, List<string[]>> GetInvoiceLines(List<string[]> splittedLines)
            => splittedLines.GroupBy(l => l.ReadField(2)).ToDictionary(g => g.Key, g => g.ToList());

        public override void PostParsing() { base.PostParsing(); AddTotalAmount(); }
    }

    // ---- InvoiceCochran (75) ----
    public class CochranInvoiceImport : ExcelInvoiceImport
    {
        protected override InvoiceViewModel PopulateInvoice(List<string[]> items)
        {
            var firstLine = items.First();
            DateTime? date = DateTime.TryParseExact(firstLine.ReadField(1), "MM/dd/yyyy",
                CultureInfo.InvariantCulture, DateTimeStyles.None, out var d) ? d : (DateTime?)null;
            return new InvoiceViewModel
            {
                Invoice = new InvoiceModel
                {
                    CustomerId = CustomerId,
                    InvoiceDate = date,
                    DueDate = date,
                    InvoiceNumber = firstLine.ReadField(2),
                    AccountNumber = firstLine.ReadField(9),
                    PoNumber = firstLine.ReadField(10),
                    CustomerName = firstLine.ReadField(11),
                }
            };
        }

        protected override IEnumerable<InvoiceDetailViewModel> ParseLines(List<string[]> invoiceLines)
        {
            for (var i = 0; i < invoiceLines.Count; i++)
            {
                var l = invoiceLines[i];
                yield return new InvoiceDetailViewModel
                {
                    InvoiceDetail = new InvoiceDetailModel
                    {
                        LineNumber = (short)(i + 1),
                        VendorItemId = l.ReadField(12),
                        VendorItemName = l.ReadField(13),
                        Quantity = l.ReadField(14).TryParseToNullableDecimal(),
                        Uom = l.ReadField(15),
                        UnitPrice = l.ReadField(16).GetAmount(),
                        LineAmount = l.ReadField(17).GetAmount()
                    },
                    Addons = new List<InvoiceAddonModel>
                    {
                        new() { AddonTypeId = (int)AddonType.InvoiceDetail, AddonSubTypeId = (int)AddonSubType.Tax, Amount = l.ReadField(19).GetAmount() },
                        new() { AddonTypeId = (int)AddonType.InvoiceDetail, AddonSubTypeId = (int)AddonSubType.ShippingCharge, Amount = l.ReadField(20).GetAmount() },
                        new() { AddonTypeId = (int)AddonType.InvoiceDetail, AddonSubTypeId = (int)AddonSubType.Tax, Description = "Freight tax", Amount = l.ReadField(21).GetAmount() },
                    }
                };
            }
        }

        protected override Dictionary<string, List<string[]>> GetInvoiceLines(List<string[]> splittedLines)
            => splittedLines.GroupBy(l => l.ReadField(2)).ToDictionary(g => g.Key, g => g.ToList());

        public override void PostParsing() { base.PostParsing(); AddTotalAmount(); Validate(); }
    }

    // ---- InvoiceTriState (47) — grouped by a "Total" sentinel row ----
    public class TriStateInvoiceImport : ExcelInvoiceImport
    {
        protected override InvoiceViewModel PopulateInvoice(List<string[]> items)
        {
            var firstLine = items.First();
            var totalLine = items.Last();
            DateTime? date = DateTime.TryParseExact(firstLine.ReadField(1), "yyyyMMdd",
                CultureInfo.InvariantCulture, DateTimeStyles.None, out var d) ? d : (DateTime?)null;
            var invoice = new InvoiceViewModel
            {
                Invoice = new InvoiceModel
                {
                    CustomerId = CustomerId,
                    InvoiceDate = date,
                    DueDate = date,
                    InvoiceNumber = firstLine.ReadField(2),
                    AccountNumber = firstLine.ReadField(9),
                    PoNumber = firstLine.ReadField(10),
                    CustomerName = firstLine.ReadField(11),
                    TotalAmount = totalLine.ReadField(17).GetAmount(),
                },
                Addons = new List<InvoiceAddonModel>
                {
                    new() { AddonTypeId = (int)AddonType.Invoice, AddonSubTypeId = (int)AddonSubType.Tax, Amount = totalLine.ReadField(19).GetAmount() },
                    new() { AddonTypeId = (int)AddonType.Invoice, AddonSubTypeId = (int)AddonSubType.ShippingCharge, Amount = totalLine.ReadField(20).GetAmount() },
                    new() { AddonTypeId = (int)AddonType.Invoice, AddonSubTypeId = (int)AddonSubType.Tax, Description = "Freight tax", Amount = totalLine.ReadField(21).GetAmount() },
                }
            };
            invoice.Invoice.OtherChargesAmount = invoice.Addons.Sum(a => a.Amount);
            return invoice;
        }

        protected override IEnumerable<InvoiceDetailViewModel> ParseLines(List<string[]> invoiceLines)
        {
            for (var i = 0; i < invoiceLines.Count - 1; i++)
            {
                var l = invoiceLines[i];
                yield return new InvoiceDetailViewModel
                {
                    InvoiceDetail = new InvoiceDetailModel
                    {
                        LineNumber = (short)(i + 1),
                        VendorItemId = l.ReadField(12),
                        VendorItemName = l.ReadField(13),
                        Quantity = l.ReadField(14).GetAmount(),
                        Uom = l.ReadField(15),
                        UnitPrice = l.ReadField(16).GetAmount(),
                        LineAmount = l.ReadField(17).GetAmount()
                    }
                };
            }
        }

        protected override Dictionary<string, List<string[]>> GetInvoiceLines(List<string[]> splittedLines)
        {
            var invoices = new Dictionary<string, List<string[]>>();
            var invoiceLines = new List<string[]>();
            var idx = 0;
            foreach (var line in splittedLines)
            {
                invoiceLines.Add(line);
                if (line.ReadField(0).Equals("Total", StringComparison.OrdinalIgnoreCase))
                {
                    invoices[$"inv{idx++}"] = invoiceLines;
                    invoiceLines = new List<string[]>();
                }
            }
            return invoices;
        }
    }

    // ---- Shared body for the 21-column "group-by-field-2" vendors (Mersi/Ronbar/OCE) ----
    public abstract class GroupedCsvInvoiceImport : ExcelInvoiceImport
    {
        protected abstract string HeaderDateFormat { get; }
        protected virtual bool RequireDate => false;

        protected override InvoiceViewModel PopulateInvoice(List<string[]> items)
        {
            var firstLine = items.First();
            if (RequireDate && string.IsNullOrEmpty(firstLine.ReadField(1))) return null;

            DateTime? date = DateTime.TryParseExact(firstLine.ReadField(1), HeaderDateFormat,
                CultureInfo.InvariantCulture, DateTimeStyles.None, out var d) ? d : (DateTime?)null;

            return new InvoiceViewModel
            {
                Invoice = new InvoiceModel
                {
                    CustomerId = CustomerId,
                    InvoiceDate = date,
                    DueDate = date,
                    InvoiceNumber = firstLine.ReadField(2),
                    AccountNumber = firstLine.ReadField(9),
                    PoNumber = firstLine.ReadField(10),
                    CustomerName = firstLine.ReadField(11),
                }
            };
        }

        protected override IEnumerable<InvoiceDetailViewModel> ParseLines(List<string[]> invoiceLines)
        {
            for (var i = 0; i < invoiceLines.Count; i++)
            {
                var l = invoiceLines[i];
                yield return new InvoiceDetailViewModel
                {
                    InvoiceDetail = new InvoiceDetailModel
                    {
                        LineNumber = (short)(i + 1),
                        VendorItemId = l.ReadField(12),
                        VendorItemName = l.ReadField(13),
                        Quantity = l.ReadField(14).TryParseToNullableDecimal(),
                        Uom = l.ReadField(15),
                        UnitPrice = l.ReadField(16).GetAmount(),
                        LineAmount = l.ReadField(17).GetAmount()
                    },
                    Addons = new List<InvoiceAddonModel>
                    {
                        new() { AddonTypeId = (int)AddonType.InvoiceDetail, AddonSubTypeId = (int)AddonSubType.Tax, Amount = l.ReadField(19).GetAmount() },
                        new() { AddonTypeId = (int)AddonType.InvoiceDetail, AddonSubTypeId = (int)AddonSubType.ShippingCharge, Amount = l.ReadField(20).GetAmount() },
                        new() { AddonTypeId = (int)AddonType.InvoiceDetail, AddonSubTypeId = (int)AddonSubType.Tax, Description = "Freight tax", Amount = l.ReadField(21).GetAmount() },
                    }
                };
            }
        }

        protected override Dictionary<string, List<string[]>> GetInvoiceLines(List<string[]> splittedLines)
            => splittedLines.GroupBy(l => l.ReadField(2)).ToDictionary(g => g.Key, g => g.ToList());

        public override void PostParsing() { base.PostParsing(); AddTotalAmount(); Validate(); }
    }

    // ---- InvoiceMersi (76) ----
    public class MersiInvoiceImport : GroupedCsvInvoiceImport
    {
        protected override string HeaderDateFormat => "MM/dd/yyyy";
        protected override void Setup() { IgnoreFirstLine = true; }
    }

    // ---- InvoiceRonbar (77) ----
    public class RonbarInvoiceImport : GroupedCsvInvoiceImport
    {
        protected override string HeaderDateFormat => "MM/dd/yyyy";
        protected override bool RequireDate => true;
        protected override void Setup() { IgnoreFirstLine = true; }
    }

    // ---- InvoiceOCE (78) ----
    public class OCEInvoiceImport : GroupedCsvInvoiceImport
    {
        protected override string HeaderDateFormat => "yyyyMMdd";
        protected override bool RequireDate => true;
        protected override void Setup() { IgnoreFirstLine = true; }
    }
}
