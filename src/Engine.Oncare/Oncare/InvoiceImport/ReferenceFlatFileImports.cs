using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using NbOncare.Oncare.Common;
using NbOncare.Oncare.Models;
using NbOncare.Oncare.Types;
using NbOncare.Oncare.ViewModels;

// Additional reference parsers ported from Oncare.Business that are flat-file
// (fixed-width / grouped-CSV / EDI variant) rather than the comma-grouped family in
// ReferenceExcelImports.cs. Logic matches the OnCare originals; the only adaptation is
// HCSG's loader uses the harness plain-CSV reader instead of ExcelDataReader (the HCSG
// source files are comma-delimited text, so the rows are identical). PCU-page only.
namespace NbOncare.Oncare.InvoiceImport
{
    // ---- InvoiceDeansFoods (53) — EDI 810 variant ----
    // Only difference from Edi810: when a line amount is missing/zero it is computed as
    // Quantity * UnitPrice (ignoring catch-weight) rounded away-from-zero.
    public class DeansFoodsInvoiceImport : Edi810InvoiceImport
    {
        protected override void PopulateMissingLineAmounts()
        {
            foreach (var invoice in Invoices)
            {
                foreach (var line in invoice.Lines
                             .Where(l => !l.InvoiceDetail.LineAmount.HasValue || l.InvoiceDetail.LineAmount == 0m)
                             .Select(l => l.InvoiceDetail))
                {
                    line.LineAmount = Math.Round(
                        (line.Quantity ?? 0m) * (line.UnitPrice ?? 0m),
                        2, MidpointRounding.AwayFromZero);
                }
            }
        }
    }

    // ---- InvoiceHCSG (55) — grouped CSV (invoice no. in field 2) ----
    public class HCSGInvoiceImport : ExcelInvoiceImport
    {
        protected override Dictionary<string, List<string[]>> GetInvoiceLines(List<string[]> splittedLines)
            => splittedLines.GroupBy(l => l.ReadField(2)).ToDictionary(g => g.Key, g => g.ToList());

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

        protected override InvoiceViewModel PopulateInvoice(List<string[]> items)
        {
            var line = items.First();
            DateTime? date = TryDate(line.ReadField(1));
            DateTime? dueDate = TryDate(line.ReadField(23));
            DateTime? fromDate = TryDate(line.ReadField(22));

            return new InvoiceViewModel
            {
                Invoice = new InvoiceModel
                {
                    CustomerId = CustomerId,
                    InvoiceDate = date,
                    DueDate = dueDate,
                    CreatedDatetime = fromDate,
                    InvoiceNumber = line.ReadField(2),
                    AccountNumber = line.ReadField(9),
                    PoNumber = line.ReadField(10),
                    FacilityName = line.ReadField(11),
                },
                PaymentAddresses = new List<FacilityAddressModel>
                {
                    new FacilityAddressModel
                    {
                        AddressName = line.ReadField(3),
                        AddressLine1 = line.ReadField(4),
                        AddressLine2 = line.ReadField(5),
                        City = line.ReadField(6),
                        State = line.ReadField(7),
                        Zip = line.ReadField(8)
                    }
                }
            };
        }

        private static DateTime? TryDate(string value)
            => DateTime.TryParseExact(value, "MM-dd-yyyy", CultureInfo.InvariantCulture,
                DateTimeStyles.None, out var d) ? d : (DateTime?)null;

        public override void PostParsing()
        {
            base.PostParsing();
            foreach (var invoice in Invoices)
            {
                if (!invoice.Invoice.TotalAmount.HasValue || invoice.Invoice.TotalAmount == 0M)
                {
                    invoice.Invoice.TotalAmount = (invoice.Invoice.NetAmount ?? 0m) + (invoice.Invoice.OtherChargesAmount ?? 0m);
                }
            }
        }
    }

    // ---- InvoiceSMS (57) — fixed-width H/D/S record stream ----
    public class SMSInvoiceImport : CsvInvoiceImportBase
    {
        private InvoiceViewModel _invoice;
        private InvoiceDetailViewModel _invoiceDetail;

        public override void ParseLine(string[] line)
        {
            var invoiceLine = string.Join(", ", line);
            // Pad so fixed-position reads past a trimmed tail still succeed (item name up to 80 chars).
            invoiceLine = invoiceLine.PadRight(invoiceLine.Length + 80, ' ');
            var rowType = invoiceLine.ReadFieldBetween(1, 1);

            switch (rowType)
            {
                case "H":
                    var shipToDate = DateTime.ParseExact(invoiceLine.ReadFieldBetween(84, 91), "yyyyMMdd", null);
                    var invoiceDate = DateTime.ParseExact(invoiceLine.ReadFieldBetween(92, 99), "yyyyMMdd", null);

                    var totalItemCost = invoiceLine.ReadFieldBetween(100, 110).GetAmount();
                    var totalTaxes = invoiceLine.ReadFieldBetween(111, 121).TryParseToDecimal();
                    var totalFreight = invoiceLine.ReadFieldBetween(122, 132).TryParseToDecimal();
                    var totalFreightTax = invoiceLine.ReadFieldBetween(133, 143).TryParseToDecimal();
                    var totalOtherSAC = invoiceLine.ReadFieldBetween(144, 154).TryParseToDecimal();
                    var totalOtherSACTax = invoiceLine.ReadFieldBetween(155, 164).TryParseToDecimal();

                    _invoice = new InvoiceViewModel
                    {
                        Invoice = new InvoiceModel
                        {
                            CustomerId = CustomerId,
                            AccountNumber = invoiceLine.ReadFieldBetween(10, 24),
                            PoNumber = invoiceLine.ReadFieldBetween(25, 39),
                            IsCredit = invoiceLine.ReadFieldBetween(40, 40) == "C",
                            InvoiceNumber = invoiceLine.ReadFieldBetween(64, 83),
                            ReceivedDatetime = shipToDate,
                            InvoiceDate = invoiceDate,
                        },
                        Addons = new List<InvoiceAddonModel>
                        {
                            new() { AddonTypeId = (int)AddonType.Invoice, AddonSubTypeId = (int)AddonSubType.ShippingCharge, Amount = Math.Round(totalFreight, 2) },
                            new() { AddonTypeId = (int)AddonType.Invoice, AddonSubTypeId = (int)AddonSubType.ShippingCharge, Amount = Math.Round(totalFreightTax, 2), Description = "Freight Tax" },
                            new() { AddonTypeId = (int)AddonType.Invoice, AddonSubTypeId = (int)AddonSubType.OtherCharge, Amount = Math.Round(totalOtherSAC, 2) },
                            new() { AddonTypeId = (int)AddonType.Invoice, AddonSubTypeId = (int)AddonSubType.OtherCharge, Amount = Math.Round(totalOtherSACTax, 2), Description = "Other SAC Tax" },
                        }
                    };

                    _invoice.Invoice.TotalAmount = totalItemCost + totalTaxes + totalFreight +
                                                   totalFreightTax + totalOtherSAC + totalOtherSACTax;
                    break;

                case "D":
                    var vendorProductNumber = invoiceLine.ReadFieldBetween(15, 44);
                    var qty = invoiceLine.ReadFieldBetween(45, 55).GetAmount();
                    var uom = invoiceLine.ReadFieldBetween(56, 57);
                    var price = invoiceLine.ReadFieldBetween(58, 68).GetAmount();
                    var itemTax = invoiceLine.ReadFieldBetween(69, 79).TryParseToDecimal();
                    var itemName = invoiceLine.ReadFieldBetween(91, 170);
                    var netAmount = qty * price;

                    _invoiceDetail = new InvoiceDetailViewModel
                    {
                        InvoiceDetail = new InvoiceDetailModel
                        {
                            LineNumber = (short)(_invoice.Lines.Count + 1),
                            VendorItemId = vendorProductNumber,
                            Quantity = qty,
                            Uom = uom,
                            UnitPrice = price,
                            VendorItemName = itemName,
                            LineAmount = netAmount
                        },
                    };

                    _invoiceDetail.Addons.Add(new InvoiceAddonModel
                    {
                        AddonTypeId = (int)AddonType.InvoiceDetail,
                        AddonSubTypeId = (int)AddonSubType.Tax,
                        Amount = Math.Round(itemTax, 2),
                    });

                    _invoice.Lines.Add(_invoiceDetail);
                    break;

                case "S":
                    Invoices.Add(_invoice);
                    break;
            }
        }
    }

    // ---- InvoiceAperionCcStatement (30) — CC-statement aggregator ----
    // Overrides ParseFile entirely: groups rows into invoices/credits by facility,
    // synthesises invoice numbers, and tallies line GL codes.
    public class AperionCcStatementInvoiceImport : CsvInvoiceImportBase
    {
        public override List<InvoiceViewModel> ParseFile(string fileContent, int customerId, string[] separator = null)
        {
            var invoices = new Dictionary<string, InvoiceViewModel>();
            var credits = new Dictionary<string, InvoiceViewModel>();

            Invoices = new List<InvoiceViewModel>();
            Separator = separator;
            CustomerId = customerId;
            Initialize(fileContent);

            short invoiceIndex = 1;
            foreach (var line in SplittedFileLines)
            {
                ValidateLine(line);

                var facility = $"{line.ReadField(13)?.ToLowerInvariant()}-{line.ReadField(12)?.ToLowerInvariant()}";
                var unitPrice = line.ReadField(10).TryParseToDecimal();

                var list = unitPrice < 0 ? credits : invoices;

                if (!list.ContainsKey(facility))
                {
                    list.Add(facility, new InvoiceViewModel
                    {
                        Invoice = new InvoiceModel
                        {
                            CustomerId = CustomerId,
                            DueDate = null,
                            InvoiceDate = null,
                            CustomerName = facility,
                            InvoiceNumber = $"I{DateTime.Now:yyMMddHHmm}{invoiceIndex.ToString().PadLeft(3, '0')}",
                            TotalAmount = 0,
                            IsCredit = unitPrice < 0
                        }
                    });
                    invoiceIndex++;
                }

                DateTime? lineDate = line.ReadField(1).TryParseToDatetime();
                if (!list[facility].Invoice.DueDate.HasValue || (lineDate.HasValue && lineDate > list[facility].Invoice.DueDate))
                {
                    list[facility].Invoice.DueDate = list[facility].Invoice.InvoiceDate = lineDate;
                }

                var quantity = unitPrice < 0 ? -1 : 1;
                unitPrice = Math.Abs(unitPrice);
                var lineAmount = unitPrice * quantity;

                var glCode = line.ReadField(9);
                var vendorItemName = $"{line.ReadField(1)} - {line.ReadField(2)} - {line.ReadField(11)}";

                list[facility].Lines.Add(new InvoiceDetailViewModel
                {
                    InvoiceDetail = new InvoiceDetailModel
                    {
                        LineAmount = lineAmount,
                        VendorItemId = glCode,
                        LineGLCode = glCode,
                        VendorItemName = vendorItemName.Length > 100 ? vendorItemName.Substring(0, 100) : vendorItemName,
                        UnitPrice = unitPrice,
                        Quantity = quantity
                    }
                });

                list[facility].Invoice.TotalAmount += lineAmount;
            }

            Invoices = invoices.Values.Concat(credits.Values)
                .OrderBy(i => i.Invoice.InvoiceNumber).ToList();

            PostParsing();
            Validate();

            return Invoices;
        }

        public override void ParseLine(string[] line) => throw new NotImplementedException();

        public override void PostParsing()
        {
            foreach (var invoice in Invoices)
            {
                short lineNumber = 1;
                foreach (var line in invoice.Lines)
                {
                    line.InvoiceDetail.LineNumber = lineNumber++;
                }
            }

            base.PostParsing();
        }

        protected override void Setup()
        {
            base.Setup();
            ExpectedFieldCount = 14;
            IgnoreFirstLine = true;
        }
    }
}
