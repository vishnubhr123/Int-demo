using System;
using System.Globalization;
using System.Linq;
using NbOncare.Oncare.Common;
using NbOncare.Oncare.Models;
using NbOncare.Oncare.Types;
using NbOncare.Oncare.ViewModels;

// Reference (flat-file / CSV) invoice parsers ported verbatim from the OnCare source
// (Apps.Oncare-master Oncare.Business.Integration.Invoice.InvoiceImport). These are the
// "reference" parsers the PCU page runs. They are pure CSV->model transformers with no
// database / service dependencies. The Analyze page is unaffected — these are only wired
// into the factory's reference list and the PCU grid.
namespace NbOncare.Oncare.InvoiceImport
{
    // ---- InvoiceDuso (FileParserIdentifier.InvoiceDuso = 6) ----
    // H/C header rows + D detail rows, comma-delimited.
    public class DusoInvoiceImport : CsvInvoiceImportBase
    {
        private short _lineCounter;

        public override void ParseLine(string[] line)
        {
            var rowType = line.ReadField(0);

            switch (rowType)
            {
                case "H":
                case "C":
                    var poNumber = line.ReadField(2);
                    DateTime? invoiceDate = DateTime.TryParseExact(line.ReadField(3), "yyyyMMdd",
                        CultureInfo.InvariantCulture, DateTimeStyles.None, out var d) ? d : (DateTime?)null;

                    var header = new InvoiceViewModel
                    {
                        Invoice = new InvoiceModel
                        {
                            CustomerId = CustomerId,
                            CustomerName = string.Empty,
                            AccountNumber = MagicValues.PoBased,
                            InvoiceNumber = line.ReadField(1),
                            PoNumber = poNumber,
                            IsCredit = rowType == "C" || line.ReadField(4).TryParseToDecimal() < 0,
                            InvoiceDate = invoiceDate,
                            DueDate = invoiceDate,
                            TotalAmount = line.ReadField(4).TryParseToDecimal(),
                        }
                    };

                    header.Addons.AddRange(new[]
                    {
                        new InvoiceAddonModel
                        {
                            AddonTypeId = (int)AddonType.Invoice,
                            AddonSubTypeId = (int)AddonSubType.Tax,
                            Amount = line.ReadField(5).TryParseToDecimal()
                        },
                        new InvoiceAddonModel
                        {
                            AddonTypeId = (int)AddonType.Invoice,
                            AddonSubTypeId = (int)AddonSubType.BottleDeposit,
                            Amount = line.ReadField(6).TryParseToDecimal()
                        },
                    });

                    _lineCounter = 1;
                    Invoices.Add(header);
                    break;

                case "D":
                    var invoiceNumber = line.ReadField(1);
                    var pricePerPound = line.ReadField(7).TryParseToDecimal();
                    var catchWeight = line.ReadField(8).TryParseToDecimal();
                    var field4 = line.ReadField(4).TryParseToDecimal();
                    var unitPrice = pricePerPound > 0 ? pricePerPound : field4;
                    var quantity = line.ReadField(5).TryParseToDecimal();

                    var detail = new InvoiceDetailViewModel
                    {
                        InvoiceDetail = new InvoiceDetailModel
                        {
                            VendorItemId = line.ReadField(6),
                            VendorItemName = line.ReadField(3),
                            Quantity = quantity,
                            CatchWeight = catchWeight,
                            UnitPrice = unitPrice,
                            Uom = MagicValues.NotAvailable,
                            LineAmount = catchWeight != 0 ? field4 : (quantity * unitPrice),
                            LineNumber = _lineCounter++,
                        }
                    };

                    var owner = Invoices.FirstOrDefault(i => i.Invoice.InvoiceNumber == invoiceNumber);
                    owner?.Lines.Add(detail);
                    break;
            }
        }
    }

    // ---- InvoiceReadTab (FileParserIdentifier.InvoiceReadTab = 5) ----
    // Generic tab-delimited H/D reader; base for Ace. Defensive date parse (PRO-19080).
    public class ReadTabDelimitedInvoiceImport : CsvInvoiceImportBase
    {
        private InvoiceViewModel _currentRecord;
        private short _lineCounter;

        protected override void Setup()
        {
            DefaultSeparator = new[] { "\t" };
            DefaultLineSeparator = new[] { Environment.NewLine };
        }

        public override void PostParsing()
        {
            FixPositiveTaxesOnCredits();
            base.PostParsing();
        }

        public override void ParseLine(string[] line)
        {
            var firstField = line.ReadField(0);

            switch (firstField)
            {
                case "H":
                    var invoiceNumberForError = line.ReadField(3);
                    if (!DateTime.TryParseExact(line.ReadField(6), "yyyyMMdd",
                            CultureInfo.InvariantCulture, DateTimeStyles.None, out var invoiceDate))
                    {
                        _currentRecord = null;
                        ErrorMessages.Add(
                            $"Invoice {invoiceNumberForError}: invalid or missing invoice date in column 7 " +
                            "(expected format yyyyMMdd). This row was skipped.");
                        break;
                    }

                    _currentRecord = new InvoiceViewModel
                    {
                        Invoice = new InvoiceModel
                        {
                            CustomerId = CustomerId,
                            CustomerName = line.ReadField(2),
                            AccountNumber = line.ReadField(1),
                            FacilityName = line.ReadField(2),
                            InvoiceNumber = line.ReadField(3),
                            PoNumber = line.ReadField(4),
                            IsCredit = line.ReadField(5) == "C",
                            InvoiceDate = invoiceDate,
                            TotalAmount = line.ReadField(11).TryParseToDecimal(),
                        }
                    };

                    _currentRecord.Addons.AddRange(new[]
                    {
                        new InvoiceAddonModel
                        {
                            AddonTypeId = (int)AddonType.Invoice,
                            AddonSubTypeId = (int)AddonSubType.Tax,
                            Amount = line.ReadField(7).TryParseToDecimal()
                        },
                        new InvoiceAddonModel
                        {
                            AddonTypeId = (int)AddonType.Invoice,
                            AddonSubTypeId = (int)AddonSubType.ShippingCharge,
                            Amount = line.ReadField(8).TryParseToDecimal()
                        },
                        new InvoiceAddonModel
                        {
                            AddonTypeId = (int)AddonType.Invoice,
                            AddonSubTypeId = (int)AddonSubType.DropCharge,
                            Amount = line.ReadField(9).TryParseToDecimal()
                        },
                        new InvoiceAddonModel
                        {
                            AddonTypeId = (int)AddonType.Invoice,
                            AddonSubTypeId = (int)AddonSubType.BottleDeposit,
                            Amount = line.ReadField(10).TryParseToDecimal()
                        },
                    });

                    _lineCounter = 1;
                    Invoices.Add(_currentRecord);
                    break;

                case "D":
                    if (_currentRecord == null)
                    {
                        ErrorMessages.Add(
                            "A line-item (D) row was found without a preceding header (H) row and was skipped.");
                        break;
                    }

                    var invoiceDetailVm = new InvoiceDetailViewModel
                    {
                        InvoiceDetail = new InvoiceDetailModel
                        {
                            VendorItemId = line.ReadField(1),
                            VendorItemName = line.ReadField(2),
                            Quantity = line.ReadField(3).TryParseToDecimal(),
                            CatchWeight = line.ReadField(4).TryParseToDecimal(),
                            UnitPrice = line.ReadField(5).TryParseToDecimal(),
                            LineAmount = line.ReadField(6).TryParseToDecimal(),
                            Uom = MagicValues.NotAvailable,
                            LineNumber = _lineCounter++
                        }
                    };

                    invoiceDetailVm.Addons.Add(new InvoiceAddonModel
                    {
                        AddonTypeId = (int)AddonType.InvoiceDetail,
                        AddonSubTypeId = (int)AddonSubType.Tax,
                        Amount = line.ReadField(7).TryParseToDecimal()
                    });

                    _currentRecord.Lines.Add(invoiceDetailVm);
                    break;
            }
        }

        // For credits, invoice-level tax should be negative.
        private void FixPositiveTaxesOnCredits()
        {
            if (Invoices == null) return;
            foreach (var invoice in Invoices.Where(i => i.Invoice.IsCredit ?? false))
            {
                invoice.Addons
                    .Where(a => a.AddonTypeId == (int)AddonType.Invoice && a.AddonSubTypeId == (int)AddonSubType.Tax)
                    .ToList()
                    .ForEach(a => a.Amount = -Math.Abs(a.Amount));
            }
        }
    }

    // ---- InvoiceAce (FileParserIdentifier.InvoiceAce = 19) ----
    // ReadTab with comma separator; removes a FUEL99 line when it equals the shipping charge.
    public class AceInvoiceImport : ReadTabDelimitedInvoiceImport
    {
        protected override void Setup()
        {
            DefaultSeparator = new[] { "," };
        }

        public override void PostParsing()
        {
            try
            {
                foreach (var invoice in Invoices)
                {
                    const string vendorItemId = "FUEL99";
                    var shippingAmount = invoice.Addons
                        .Where(a => a.AddonSubTypeId == (int)AddonSubType.ShippingCharge).Sum(a => a.Amount);
                    var fuel99Amount = invoice.Lines
                        .Where(i => (i.InvoiceDetail.VendorItemId ?? "").Equals(vendorItemId, StringComparison.OrdinalIgnoreCase))
                        .Sum(i => i.InvoiceDetail.LineAmount ?? 0m);

                    if (shippingAmount == fuel99Amount)
                    {
                        invoice.Lines.RemoveAll(i =>
                            (i.InvoiceDetail.VendorItemId ?? "").Equals(vendorItemId, StringComparison.OrdinalIgnoreCase));
                    }
                }
            }
            catch (Exception ex)
            {
                ErrorMessages.Add(ex.ToString());
            }

            base.PostParsing();
        }
    }

    // ---- InvoiceBertram (FileParserIdentifier.InvoiceBertram = 41) ----
    // Tab-delimited H/D with multiple header addons; flexible header-date parsing.
    public class BertramInvoiceImport : CsvInvoiceImportBase
    {
        private short _lineCounter;

        protected override void Setup()
        {
            DefaultSeparator = new[] { "\t" };
            DefaultLineSeparator = new[] { Environment.NewLine };
        }

        public override void ParseLine(string[] line)
        {
            var rowType = line.ReadField(0);

            switch (rowType)
            {
                case "H":
                    var headerDateRaw = line.ReadField(6);
                    var headerDate = headerDateRaw.TryParseToDatetime("M/d/yyyy h:mm:ss tt")
                                     ?? headerDateRaw.TryParseToDatetime("M/d/yyyy")
                                     ?? headerDateRaw.TryParseToDatetime();

                    var header = new InvoiceViewModel
                    {
                        Invoice = new InvoiceModel
                        {
                            CustomerId = CustomerId,
                            CustomerName = string.Empty,
                            AccountNumber = line.ReadField(1),
                            FacilityName = line.ReadField(2),
                            InvoiceNumber = line.ReadField(3),
                            PoNumber = line.ReadField(4),
                            IsCredit = line.ReadField(5).Equals("C", StringComparison.OrdinalIgnoreCase),
                            InvoiceDate = headerDate,
                            DueDate = headerDate,
                            TotalAmount = line.ReadField(11).TryParseToNullableDecimal(),
                        },
                    };

                    header.Addons.AddRange(new[]
                    {
                        new InvoiceAddonModel
                        {
                            AddonTypeId = (int)AddonType.Invoice,
                            AddonSubTypeId = (int)AddonSubType.Tax,
                            Amount = line.ReadField(7).TryParseToDecimal(),
                        },
                        new InvoiceAddonModel
                        {
                            AddonTypeId = (int)AddonType.Invoice,
                            AddonSubTypeId = (int)AddonSubType.ShippingCharge,
                            Amount = line.ReadField(8).TryParseToDecimal(),
                        },
                        new InvoiceAddonModel
                        {
                            AddonTypeId = (int)AddonType.Invoice,
                            AddonSubTypeId = (int)AddonSubType.DropCharge,
                            Amount = line.ReadField(9).TryParseToDecimal(),
                        },
                        new InvoiceAddonModel
                        {
                            AddonTypeId = (int)AddonType.Invoice,
                            AddonSubTypeId = (int)AddonSubType.BottleDeposit,
                            Amount = line.ReadField(10).TryParseToDecimal(),
                        },
                    });

                    _lineCounter = 1;
                    Invoices.Add(header);
                    break;

                case "D":
                    var invoiceDetailVm = new InvoiceDetailViewModel
                    {
                        InvoiceDetail = new InvoiceDetailModel
                        {
                            VendorItemId = line.ReadField(1),
                            VendorItemName = line.ReadField(2),
                            Quantity = line.ReadField(3).TryParseToDecimal(),
                            CatchWeight = line.ReadField(4).TryParseToDecimal(),
                            UnitPrice = line.ReadField(5).TryParseToDecimal(),
                            Uom = MagicValues.NotAvailable,
                            LineAmount = line.ReadField(6).TryParseToDecimal(),
                            LineNumber = _lineCounter++,
                        }
                    };

                    invoiceDetailVm.Addons.Add(new InvoiceAddonModel
                    {
                        AddonTypeId = (int)AddonType.InvoiceDetail,
                        AddonSubTypeId = (int)AddonSubType.Tax,
                        Amount = line.ReadField(7).TryParseToDecimal(),
                    });

                    Invoices.FirstOrDefault()?.Lines.Add(invoiceDetailVm);
                    break;
            }
        }
    }
}

// Additional delimited reference parsers (UsFoods, Hpc, GFS, Beshet).
namespace NbOncare.Oncare.InvoiceImport
{
    using System;
    using System.Collections.Generic;

    // ---- InvoiceUsFoods (3) — '~'-delimited 1/2/3 record types ----
    public class UsFoodsInvoiceImport : CsvInvoiceImportBase
    {
        private short _lineCounter;
        private InvoiceViewModel _currentRecord;

        protected override void Setup()
        {
            base.Setup();
            DefaultSeparator = new[] { "~" };
            IgnoreCreditSignFix = true;
        }

        public override void ParseLine(string[] line)
        {
            switch (line.ReadField(0))
            {
                case "1":
                    DateTime? invoiceDate = DateTime.TryParseExact(line.ReadField(4), "yyyyMMdd",
                        CultureInfo.InvariantCulture, DateTimeStyles.None, out var d) ? d : (DateTime?)null;
                    var isCredit = (line.ReadField(9) ?? "").Equals("CR", StringComparison.OrdinalIgnoreCase);
                    var creditMemoNumber = line.ReadField(21) ?? "";
                    var invoiceNumber = line.ReadField(20);
                    invoiceNumber = isCredit && !string.IsNullOrEmpty(creditMemoNumber.Replace("0", string.Empty))
                        ? creditMemoNumber : invoiceNumber;

                    _currentRecord = new InvoiceViewModel
                    {
                        Invoice = new InvoiceModel
                        {
                            CustomerId = CustomerId,
                            AccountNumber = line.ReadField(81),
                            FacilityName = line.ReadField(2),
                            CustomerName = line.ReadField(2),
                            InvoiceNumber = invoiceNumber,
                            PoNumber = line.ReadField(10),
                            IsCredit = isCredit,
                            InvoiceDate = invoiceDate,
                        }
                    };
                    Invoices.Add(_currentRecord);
                    _lineCounter = 1;
                    break;

                case "2":
                    var priceUom = line.ReadField(29) ?? "";
                    var catchW = priceUom.Equals("PP", StringComparison.InvariantCultureIgnoreCase);
                    _currentRecord?.Lines.Add(new InvoiceDetailViewModel
                    {
                        InvoiceDetail = new InvoiceDetailModel
                        {
                            VendorItemId = line.ReadField(72),
                            VendorItemName = line.ReadField(8),
                            Quantity = line.ReadField(77).TryParseToDecimal(),
                            CatchWeight = catchW ? line.ReadField(20).TryParseToDecimal() : 0m,
                            UnitPrice = line.ReadField(21).TryParseToDecimal(),
                            LineAmount = line.ReadField(23).TryParseToDecimal(),
                            Uom = line.ReadField(28),
                            LineNumber = _lineCounter++,
                        }
                    });
                    break;

                case "3":
                    if (_currentRecord == null) break;
                    var shippingAmount = line.ReadField(14).TryParseToDecimal();
                    if (System.Text.RegularExpressions.Regex.IsMatch(line.ReadField(50) ?? "", @"BluePrint\s\w+"))
                        shippingAmount = 0M;

                    _currentRecord.Addons.AddRange(new[]
                    {
                        new InvoiceAddonModel { AddonTypeId = (int)AddonType.Invoice, AddonSubTypeId = (int)AddonSubType.Tax, Amount = line.ReadField(16).TryParseToDecimal() },
                        new InvoiceAddonModel { AddonTypeId = (int)AddonType.Invoice, AddonSubTypeId = (int)AddonSubType.ShippingCharge, Amount = shippingAmount },
                        new InvoiceAddonModel { AddonTypeId = (int)AddonType.Invoice, AddonSubTypeId = (int)AddonSubType.Discount, Amount = line.ReadField(15).TryParseToDecimal() },
                    });
                    _currentRecord.Invoice.TotalAmount = line.ReadField(13).TryParseToDecimal();
                    break;
            }
        }
    }

    // ---- InvoiceHpc (8) — tab-delimited, one record per line, grouped into invoices ----
    public class HpcInvoiceImport : CsvInvoiceImportBase
    {
        private class HpcLine
        {
            public string AccountNumber, FacilityName, InvoiceNumber, PONumber, InvoiceDate, VendorItemId, VendorItemName;
            public bool IsCredit;
            public decimal Tax, DropCharge, ShippingCharge, BottleDeposit, TotalAmount, Quantity, CatchWeight, UnitPrice, LineAmount, LineTax;
        }

        private readonly List<HpcLine> _hpcLines = new();
        private short _lineCounter;

        protected override void Setup() { DefaultSeparator = new[] { "\t" }; }

        public override void ParseLine(string[] line)
        {
            _hpcLines.Add(new HpcLine
            {
                AccountNumber = line.ReadField(0),
                FacilityName = line.ReadField(1),
                InvoiceNumber = line.ReadField(2),
                PONumber = line.ReadField(3),
                IsCredit = line.ReadField(4) == "C",
                InvoiceDate = line.ReadField(5),
                Tax = line.ReadField(6).TryParseToDecimal(),
                DropCharge = line.ReadField(7).TryParseToDecimal(),
                ShippingCharge = line.ReadField(8).TryParseToDecimal(),
                BottleDeposit = line.ReadField(9).TryParseToDecimal(),
                TotalAmount = line.ReadField(10).TryParseToDecimal(),
                VendorItemId = line.ReadField(11),
                VendorItemName = line.ReadField(12),
                Quantity = line.ReadField(13).TryParseToDecimal(),
                CatchWeight = line.ReadField(14).TryParseToDecimal(),
                UnitPrice = line.ReadField(15).TryParseToDecimal(),
                LineAmount = line.ReadField(16).TryParseToDecimal(),
                LineTax = line.ReadField(17).TryParseToDecimal(),
            });
        }

        public override void PostParsing()
        {
            foreach (var g in _hpcLines.GroupBy(l => new { l.AccountNumber, l.FacilityName, l.InvoiceNumber, l.InvoiceDate, l.PONumber, l.Tax, l.ShippingCharge, l.DropCharge, l.BottleDeposit, l.TotalAmount, l.IsCredit }))
            {
                DateTime? date = DateTime.TryParseExact(g.Key.InvoiceDate, "yyyyMMdd",
                    CultureInfo.InvariantCulture, DateTimeStyles.None, out var d) ? d : (DateTime?)null;
                var vm = new InvoiceViewModel
                {
                    Invoice = new InvoiceModel
                    {
                        CustomerId = CustomerId,
                        CustomerName = g.Key.FacilityName,
                        AccountNumber = g.Key.AccountNumber,
                        FacilityName = g.Key.FacilityName,
                        InvoiceNumber = g.Key.InvoiceNumber,
                        InvoiceDate = date,
                        DueDate = date,
                        PoNumber = g.Key.PONumber ?? string.Empty,
                        TotalAmount = g.Key.TotalAmount,
                        IsCredit = g.Key.IsCredit,
                    }
                };
                vm.Addons.AddRange(new[]
                {
                    new InvoiceAddonModel { AddonTypeId = (int)AddonType.Invoice, AddonSubTypeId = (int)AddonSubType.Tax, Amount = g.Key.Tax },
                    new InvoiceAddonModel { AddonTypeId = (int)AddonType.Invoice, AddonSubTypeId = (int)AddonSubType.ShippingCharge, Amount = g.Key.ShippingCharge },
                    new InvoiceAddonModel { AddonTypeId = (int)AddonType.Invoice, AddonSubTypeId = (int)AddonSubType.DropCharge, Amount = g.Key.DropCharge },
                    new InvoiceAddonModel { AddonTypeId = (int)AddonType.Invoice, AddonSubTypeId = (int)AddonSubType.BottleDeposit, Amount = g.Key.BottleDeposit },
                });
                _lineCounter = 1;
                vm.Lines.AddRange(g.Select(il => new InvoiceDetailViewModel
                {
                    InvoiceDetail = new InvoiceDetailModel
                    {
                        VendorItemId = il.VendorItemId,
                        VendorItemName = il.VendorItemName,
                        Quantity = il.Quantity,
                        CatchWeight = il.CatchWeight,
                        UnitPrice = il.UnitPrice,
                        LineAmount = il.LineAmount,
                        Uom = MagicValues.NotAvailable,
                        LineNumber = _lineCounter++,
                    },
                    Addons = new List<InvoiceAddonModel>
                    {
                        new() { AddonTypeId = (int)AddonType.Invoice, AddonSubTypeId = (int)AddonSubType.Tax, Amount = il.LineTax }
                    }
                }));
                Invoices.Add(vm);
            }
            base.PostParsing();
        }
    }

    // ---- InvoiceGFSImportCSV (70) — ReadTab variant with debit-line credit handling ----
    public class GFSInvoiceImport : ReadTabDelimitedInvoiceImport
    {
        private readonly HashSet<InvoiceDetailViewModel> _debitLines = new();

        public override void ParseLine(string[] line)
        {
            base.ParseLine(line);
            if (line.Length > 8 && line[0] == "D" && Invoices != null && Invoices.Any())
            {
                var lastInvoice = Invoices.Last();
                if (lastInvoice.Lines.Any() && (line[8]?.Trim().ToUpper() == "N"))
                    _debitLines.Add(lastInvoice.Lines.Last());
            }
        }

        protected internal override void CreditSignFix()
        {
            if (IgnoreCreditSignFix) return;
            foreach (var invoice in Invoices.Where(i => i.Invoice.IsCredit ?? false))
            {
                var inv = invoice.Invoice;
                inv.NetAmount = inv.NetAmount > 0 ? -inv.NetAmount : inv.NetAmount;
                inv.TotalAmount = inv.TotalAmount > 0 ? -inv.TotalAmount : inv.TotalAmount;
                inv.OtherChargesAmount = inv.OtherChargesAmount > 0 ? -inv.OtherChargesAmount : inv.OtherChargesAmount;

                foreach (var a in invoice.Addons.Where(a =>
                    a.AddonSubTypeId == (int)AddonSubType.Tax || a.AddonSubTypeId == (int)AddonSubType.ShippingCharge ||
                    a.AddonSubTypeId == (int)AddonSubType.DropCharge || a.AddonSubTypeId == (int)AddonSubType.OtherCharge))
                    a.Amount = a.Amount > 0 ? -a.Amount : a.Amount;

                foreach (var line in invoice.Lines)
                {
                    if (_debitLines.Contains(line)) continue;
                    var dl = line.InvoiceDetail;
                    dl.Quantity = dl.Quantity > 0 ? -dl.Quantity : dl.Quantity;
                    dl.LineAmount = dl.LineAmount > 0 ? -dl.LineAmount : dl.LineAmount;
                    dl.UnitPrice = dl.UnitPrice < 0 ? -dl.UnitPrice : dl.UnitPrice;
                    foreach (var a in line.Addons.Where(a =>
                        a.AddonSubTypeId == (int)AddonSubType.Tax || a.AddonSubTypeId == (int)AddonSubType.ShippingCharge ||
                        a.AddonSubTypeId == (int)AddonSubType.DropCharge || a.AddonSubTypeId == (int)AddonSubType.OtherCharge))
                        a.Amount = a.Amount > 0 ? -a.Amount : a.Amount;
                }

                invoice.Addons
                    .Where(a => a.AddonTypeId == (int)AddonType.Invoice && a.AddonSubTypeId == (int)AddonSubType.ShippingCharge)
                    .ToList().ForEach(a => a.Amount = Math.Abs(a.Amount));
            }
        }
    }

    // ---- InvoiceBeshet (63) — comma CSV, addon-or-line per row, "end" sentinel ----
    public class BeshetInvoiceImport : CsvInvoiceImportBase
    {
        private bool _stop;
        private short _lineNumber;

        protected override void Setup()
        {
            IgnoreFirstLine = true;
            DefaultSeparator = new[] { "," };
            DefaultLineSeparator = new[] { Environment.NewLine };
        }

        public override void ParseLine(string[] line)
        {
            if (_stop) return;
            if ((line.ReadField(0) ?? "").Equals("end", StringComparison.OrdinalIgnoreCase)) { _stop = true; return; }

            var invoiceNumber = line.ReadField(2);
            var rec = Invoices.FirstOrDefault(c => c.Invoice.InvoiceNumber == invoiceNumber);
            if (rec == null) { _lineNumber = 0; rec = CreateInvoice(line); }

            var baseAddon = GetAddon(line, false);
            var extraAddon = GetAddon(line, true);

            if (baseAddon.Item1 != AddonSubType.None)
            {
                if (extraAddon.Item1 != AddonSubType.None)
                    baseAddon = (baseAddon.Item1, baseAddon.Item2 + extraAddon.Item2);
                rec.Addons.Add(new InvoiceAddonModel { AddonTypeId = (int)AddonType.Invoice, AddonSubTypeId = (int)baseAddon.Item1, Amount = baseAddon.Item2 });
                rec.Invoice.TotalAmount = (rec.Invoice.TotalAmount ?? 0m) + baseAddon.Item2;
            }
            else
            {
                var detail = new InvoiceDetailViewModel
                {
                    InvoiceDetail = new InvoiceDetailModel
                    {
                        LineNumber = ++_lineNumber,
                        VendorItemId = line.ReadField(12),
                        VendorItemName = line.ReadField(13),
                        Quantity = line.ReadField(14).TryParseToDecimal(),
                        UnitPrice = line.ReadField(16).TryParseToDecimal(),
                        Uom = line.ReadField(15),
                        LineAmount = line.ReadField(17).TryParseToDecimal(),
                    }
                };
                rec.Invoice.TotalAmount = (rec.Invoice.TotalAmount ?? 0m) + line.ReadField(17).TryParseToDecimal();
                detail.Addons.Add(new InvoiceAddonModel { AddonTypeId = (int)AddonType.InvoiceDetail, AddonSubTypeId = (int)AddonSubType.Tax, Amount = line.ReadField(19).TryParseToDecimal() });
                rec.Lines.Add(detail);
                rec.Invoice.TotalAmount = (rec.Invoice.TotalAmount ?? 0m) + line.ReadField(19).TryParseToDecimal();
            }
        }

        private (AddonSubType, decimal) GetAddon(string[] line, bool add)
        {
            var amt = line.ReadField(add ? 21 : 20).TryParseToDecimal();
            if (amt != 0) return (add ? AddonSubType.Tax : AddonSubType.ShippingCharge, amt);
            return (AddonSubType.None, 0);
        }

        private InvoiceViewModel CreateInvoice(string[] line)
        {
            var rec = new InvoiceViewModel
            {
                Invoice = new InvoiceModel
                {
                    TotalAmount = 0,
                    CustomerId = CustomerId,
                    CustomerName = line.ReadField(5),
                    AccountNumber = line.ReadField(4),
                    FacilityName = line.ReadField(5),
                    InvoiceNumber = line.ReadField(2),
                    PoNumber = line.ReadField(3),
                    IsCredit = !(line.ReadField(0) ?? "").Equals("Invoice", StringComparison.OrdinalIgnoreCase),
                    InvoiceDate = line.ReadField(1).TryParseToDatetime("yyyyMMdd"),
                    DueDate = line.ReadField(1).TryParseToDatetime("yyyyMMdd"),
                }
            };
            Invoices.Add(rec);
            return rec;
        }
    }
}
