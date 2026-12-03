using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.RegularExpressions;
using NbOncare.Oncare.Common;
using NbOncare.Oncare.Models;
using NbOncare.Oncare.Types;
using NbOncare.Oncare.ViewModels;

// Ported verbatim from Oncare.Business Edi810InvoiceImport.
// The case "SAC" state machine, TXI routing and amount-conversion helpers are the
// authoritative source of parser behaviour. Do not alter logic.
namespace NbOncare.Oncare.InvoiceImport
{
    public class Edi810InvoiceImport : CsvInvoiceImportBase
    {
        protected short _lineCounter;
        protected InvoiceViewModel _currentRecord;

        private QualifierPriority _currentPriority;
        private InvoiceDetailViewModel _currentDetail;

        private bool _afterChargeTypeSac;

        public override void ParseLine(string[] line)
        {
            var firstField = line.ReadField(0);

            switch (firstField)
            {
                case "BIG":
                    var invoiceDate = DateTime.ParseExact(line.ReadField(1), "yyyyMMdd", null);
                    _currentRecord = new InvoiceViewModel
                    {
                        Invoice = new InvoiceModel
                        {
                            CustomerId = CustomerId,
                            InvoiceNumber = line.ReadField(2),
                            PoNumber = line.ReadField(4, string.Empty),
                            IsCredit = !(line.ReadField(7, "DI").StartsWith("DI") || line.ReadField(7, "DR").StartsWith("DR")),
                            InvoiceDate = invoiceDate,
                            DueDate = invoiceDate
                        }
                    };

                    _currentRecord.Addons.AddRange(new[] {
                        new InvoiceAddonModel { AddonTypeId = (int)AddonType.Invoice, AddonSubTypeId = (int)AddonSubType.ShippingCharge, Amount = 0m },
                        new InvoiceAddonModel { AddonTypeId = (int)AddonType.Invoice, AddonSubTypeId = (int)AddonSubType.DropCharge, Amount = 0m },
                        new InvoiceAddonModel { AddonTypeId = (int)AddonType.Invoice, AddonSubTypeId = (int)AddonSubType.BottleDeposit, Amount = 0m },
                        new InvoiceAddonModel { AddonTypeId = (int)AddonType.Invoice, AddonSubTypeId = (int)AddonSubType.Discount, Amount = 0m },
                        new InvoiceAddonModel { AddonTypeId = (int)AddonType.Invoice, AddonSubTypeId = (int)AddonSubType.OtherCharge, Amount = 0m },
                        new InvoiceAddonModel { AddonTypeId = (int)AddonType.Invoice, AddonSubTypeId = (int)AddonSubType.Tax, Amount = 0m }
                    });

                    _lineCounter = 1;
                    Invoices.Add(_currentRecord);
                    ResetPriority();
                    _afterChargeTypeSac = false;
                    break;

                case "N1":
                    ExtractN1(line);
                    break;

                case "IT1":
                    _currentDetail = new InvoiceDetailViewModel
                    {
                        InvoiceDetail = new InvoiceDetailModel
                        {
                            VendorItemId = line.ReadField(7) ?? string.Empty,
                            Quantity = line.ReadField(2).TryParseToDecimal(),
                            CatchWeight = 0m,
                            Uom = line.ReadField(3),
                            UnitPrice = line.ReadField(4).TryParseToDecimal(),
                            LineNumber = _lineCounter++,
                        }
                    };

                    _currentRecord.Lines.Add(_currentDetail);
                    break;

                case "TXI":
                    var tax = line.ReadField(2);
                    var taxType = line.ReadField(1).ToUpper();

                    if (_currentDetail != null)
                    {
                        _currentDetail.Addons.Add(new InvoiceAddonModel
                        {
                            AddonTypeId = (int)AddonType.InvoiceDetail,
                            AddonSubTypeId = (int)AddonSubType.Tax,
                            Amount = tax.TryParseToDecimal(),
                        });
                    }
                    else if (_afterChargeTypeSac && taxType != "TX")
                    {
                        _currentRecord.Addons.Add(new InvoiceAddonModel
                        {
                            AddonTypeId = (int)AddonType.Invoice,
                            AddonSubTypeId = (int)AddonSubType.Tax,
                            Amount = tax.TryParseToDecimal(),
                            Description = TaxOnOtherChargesDescription
                        });
                    }
                    else
                    {
                        var taxes = _currentRecord.Addons.FirstOrDefault(a => a.AddonSubTypeId == (int)AddonSubType.Tax);
                        taxes.Amount += tax.TryParseToDecimal();
                    }

                    _afterChargeTypeSac = false;
                    break;

                case "QTY":
                    var quantity = line.ReadField(2).TryParseToDecimal();

                    if (quantity != _currentDetail.InvoiceDetail.Quantity)
                    {
                        _currentDetail.InvoiceDetail.CatchWeight = _currentDetail.InvoiceDetail.Quantity;
                        _currentDetail.InvoiceDetail.Quantity = quantity;
                    }
                    break;

                case "CTP":
                    _currentDetail.InvoiceDetail.LineAmount = line.ReadField(8).TryParseToDecimal();

                    var catchWeight = line.ReadField(4).TryParseToDecimal();

                    if (catchWeight != _currentDetail.InvoiceDetail.Quantity
                        && catchWeight != 0)
                    {
                        _currentDetail.InvoiceDetail.CatchWeight = catchWeight;
                    }
                    break;

                case "PID":
                    _currentDetail.InvoiceDetail.VendorItemName = string.Concat(
                        _currentDetail.InvoiceDetail.VendorItemName ?? string.Empty,
                        string.IsNullOrEmpty(_currentDetail.InvoiceDetail.VendorItemName) ? string.Empty : " ",
                        line.ReadField(5)
                    );
                    break;

                case "TDS":
                    _currentDetail = null;
                    _afterChargeTypeSac = false;
                    _currentRecord.Invoice.TotalAmount = line.ReadField(1).GetAmount();
                    break;

                case "SLN":
                    var serialNumber = line.ReadField(10);
                    _currentDetail.CustomFields = new List<InvoiceCustomFieldModel>
                    {
                        new InvoiceCustomFieldModel
                        {
                            CustomFieldTypeId = CustomFieldType.SerialNumber,
                            Value = serialNumber,
                        }
                    };
                    break;

                case "SAC":
                    _currentDetail = null;
                    _afterChargeTypeSac = false;
                    var sacChargeType = line.ReadField(2).ToUpper();
                    InvoiceAddonModel otherCharges;

                    switch (sacChargeType)
                    {
                        // Charges
                        case "D200":
                        case "D220":
                        case "D240":
                        case "D260":
                        case "D270":
                        case "F050":
                        case "F000":
                        case "H090":
                        case "A010":
                        case "D500":
                        case "G830":
                            var shippingCharges = _currentRecord.Addons.FirstOrDefault(a => a.AddonSubTypeId == (int)AddonSubType.ShippingCharge);
                            shippingCharges.Amount += line.ReadField(5).GetAmount();
                            _afterChargeTypeSac = true;
                            break;
                        // Taxes
                        case "H740":
                        case "H750":
                            var taxes = _currentRecord.Addons.FirstOrDefault(a => a.AddonSubTypeId == (int)AddonSubType.Tax);
                            taxes.Amount += line.ReadField(5).GetAmount();
                            break;

                        // Discounts
                        case "I170":
                        case "C310":
                        case "I530":
                            var discount = _currentRecord.Addons.FirstOrDefault(a => a.AddonSubTypeId == (int)AddonSubType.Discount);
                            discount.Amount += (Math.Abs(line.ReadField(5).GetAmount())
                                                    * (_currentRecord.Invoice.IsCredit ?? false ? 1 : -1));
                            discount.Description = line.ReadField(15) != null ? $"{line.ReadField(15)}" : null;
                            break;

                        // Container Deposits (Ginsberg/NCR)
                        case "B570":
                            if (_currentDetail == null)
                            {
                                DiscountCharge(line);
                            }
                            _afterChargeTypeSac = true;
                            break;
                        case "H550":
                            var sacDescription = line.ReadField(15);
                            otherCharges = _currentRecord.Addons.FirstOrDefault(a => a.AddonSubTypeId == (int)AddonSubType.OtherCharge);
                            otherCharges.Amount += line.ReadField(5).GetAmount();
                            otherCharges.Description = string.IsNullOrEmpty(sacDescription) ? "Surcharge" : sacDescription;
                            _afterChargeTypeSac = true;
                            break;
                        case "AFEE":
                            var serviceChargeDescription = line.ReadField(15);
                            otherCharges = _currentRecord.Addons.FirstOrDefault(a => a.AddonSubTypeId == (int)AddonSubType.OtherCharge);
                            otherCharges.Amount += line.ReadField(5).GetAmount();
                            otherCharges.Description = string.IsNullOrEmpty(serviceChargeDescription) ? "Service Charge" : serviceChargeDescription;
                            _afterChargeTypeSac = true;
                            break;

                        case "C240":
                        case "D980":
                        case "9999":
                            var sacOtherChargeDescription = line.ReadField(15);
                            otherCharges = _currentRecord.Addons.FirstOrDefault(a => a.AddonSubTypeId == (int)AddonSubType.OtherCharge);
                            otherCharges.Amount += line.ReadField(5).GetAmount();
                            otherCharges.Description = string.IsNullOrEmpty(sacOtherChargeDescription) ? "Other Charge" : sacOtherChargeDescription;
                            _afterChargeTypeSac = true;
                            break;
                        // Unrecognized SAC codes: silently dropped by design (no default branch).
                    }
                    break;
            }
        }

        public virtual void DiscountCharge(string[] line)
        {
            InvoiceAddonModel otherCharges;
            otherCharges = _currentRecord.Addons.FirstOrDefault(a => a.AddonSubTypeId == (int)AddonSubType.OtherCharge);
            otherCharges.Amount += line.ReadField(5).GetAmount();
            otherCharges.Description = line.ReadField(15);
        }

        public override void PostParsing()
        {
            PopulateMissingLineAmounts();
            IsCreditTotalPriceValidation();
            SuppressTaxOnOtherChargesNotInVendorTotal();
            base.PostParsing();
        }

        private void SuppressTaxOnOtherChargesNotInVendorTotal()
        {
            foreach (var invoice in Invoices)
            {
                var total = invoice.Invoice.TotalAmount;
                if (!total.HasValue)
                {
                    continue;
                }

                var taxOnOtherCharges = invoice.Addons
                    .Where(a => a.AddonSubTypeId == (int)AddonSubType.Tax
                                && a.Description == TaxOnOtherChargesDescription
                                && !a.IgnoreOnGlCoding)
                    .ToList();

                if (taxOnOtherCharges.Count == 0)
                {
                    continue;
                }

                var netAmount = invoice.Lines.Sum(l => l.InvoiceDetail.LineAmount ?? 0m);

                var baseAddons = invoice.Addons
                    .Where(a => !a.IgnoreOnGlCoding && !taxOnOtherCharges.Contains(a))
                    .Sum(a => a.Amount)
                    + invoice.Lines.SelectMany(l => l.Addons)
                        .Where(a => !a.IgnoreOnGlCoding)
                        .Sum(a => a.Amount);

                if (decimal.Round(netAmount + baseAddons, 2) == decimal.Round(total.Value, 2))
                {
                    foreach (var addon in taxOnOtherCharges)
                    {
                        addon.IgnoreOnGlCoding = true;
                    }
                }
            }
        }

        protected override void LoadFile(string fileContent)
        {
            SplittedFileLines =
                fileContent
                .Split(LineSeparator, StringSplitOptions.RemoveEmptyEntries)
                .Select(l => Regex.Replace(l, @"[\r\n]+", string.Empty)
                .Split(Separator, StringSplitOptions.None))
                .ToList();
        }

        protected override void Setup()
        {
            DefaultSeparator = new[] { "*", "|" };
            LineSeparator = new[] { "~", "\u001c", "", "\n" };
            SeparatorSearchString = "ISA";
        }

        protected override void DetectSeparator(string fileContent)
        {
            var firstLine = fileContent.Split(LineSeparator, StringSplitOptions.RemoveEmptyEntries).First();
            var separatorIndex = firstLine.IndexOf(SeparatorSearchString) + SeparatorSearchString.Length;
            var fieldSeparator = firstLine.Substring(separatorIndex)
                                          .First(c => !char.IsWhiteSpace(c) && !char.IsLetterOrDigit(c))
                                          .ToString();

            if (DefaultSeparator.Contains(fieldSeparator))
            {
                Separator = new[] { fieldSeparator };
            }
        }

        protected virtual int DecimalPlace
        {
            get { return 2; }
        }

        protected virtual void PopulateMissingLineAmounts()
        {
            foreach (var invoice in Invoices)
            {
                foreach (var line in invoice.Lines.Where(l => !l.InvoiceDetail.LineAmount.HasValue
                                                              || l.InvoiceDetail.LineAmount == 0m)
                                                  .Select(l => l.InvoiceDetail))
                {
                    line.LineAmount = Math.Round((line.CatchWeight.HasValue && line.CatchWeight.Value != 0 ? line.CatchWeight.Value : line.Quantity.Value) * line.UnitPrice.Value, DecimalPlace);
                }
            }
        }

        protected virtual void ExtractN1(string[] line)
        {
            var priorities = ((QualifierPriority[])Enum.GetValues(typeof(QualifierPriority))).AsEnumerable().Reverse().Skip(1).ToList();
            priorities.ForEach(p => HandleQualifier(line, p));
        }

        protected void ResetPriority()
        {
            _currentPriority = QualifierPriority.Lowest;
        }

        private void HandleQualifier(string[] line, QualifierPriority qualifierPriority)
        {
            if (line.ReadField(1).Equals(qualifierPriority.ToString())
                && _currentPriority >= qualifierPriority)
            {
                _currentPriority = qualifierPriority;
                _currentRecord.Invoice.AccountNumber = line.ReadField(4);
                _currentRecord.Invoice.FacilityName = line.ReadField(2);
                _currentRecord.Invoice.CustomerName = line.ReadField(2);
            }
        }

        private void IsCreditTotalPriceValidation()
        {
            foreach (var invoice in Invoices)
            {
                foreach (var line in invoice.Lines)
                {
                    var lineAddonAmount = line.Addons.Sum(x => x.Amount);

                    if (lineAddonAmount == 0m)
                    {
                        continue;
                    }

                    var calculatedLineAmount = line.InvoiceDetail.CatchWeight.HasValue && line.InvoiceDetail.CatchWeight.NotIn(0, 1)
                        ? line.InvoiceDetail.CatchWeight.Value * line.InvoiceDetail.UnitPrice.Value
                        : line.InvoiceDetail.Quantity.Value * line.InvoiceDetail.UnitPrice.Value;

                    if (line.InvoiceDetail.LineAmount != calculatedLineAmount
                        && Math.Abs((decimal)line.InvoiceDetail.LineAmount) == Math.Abs(calculatedLineAmount) + Math.Abs(lineAddonAmount))
                    {
                        line.InvoiceDetail.LineAmount = Math.Round(calculatedLineAmount, 2);
                    }
                }
            }
        }
    }
}
