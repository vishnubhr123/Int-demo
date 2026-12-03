using System;
using System.Collections.Generic;
using System.Linq;
using NbOncare.Oncare.Common;
using NbOncare.Oncare.Models;
using NbOncare.Oncare.Types;
using NbOncare.Oncare.ViewModels;

// Ported verbatim from the Oncare.Business EDI 810 subclasses.
namespace NbOncare.Oncare.InvoiceImport
{
    // ID 67 — de-facto standard (~72% of EDI 810 traffic).
    public class Edi810InvoiceDiscount : Edi810InvoiceImport
    {
        protected internal override void CreditSignFix()
        {
            if (IgnoreCreditSignFix)
            {
                return;
            }

            foreach (var invoice in Invoices)
            {
                var isCredit = invoice.Invoice.IsCredit ?? false;

                if (!isCredit)
                {
                    continue;
                }

                var hasMixedLineSigns = HasMixedLineSigns(invoice);

                invoice.Invoice.NetAmount = invoice.Invoice.NetAmount.HasValue && invoice.Invoice.NetAmount.Value > 0
                    ? (-1) * invoice.Invoice.NetAmount
                    : invoice.Invoice.NetAmount;

                invoice.Invoice.TotalAmount = invoice.Invoice.TotalAmount.HasValue && invoice.Invoice.TotalAmount.Value > 0
                    ? (-1) * invoice.Invoice.TotalAmount
                    : invoice.Invoice.TotalAmount;

                invoice.Invoice.OtherChargesAmount = invoice.Invoice.OtherChargesAmount.HasValue && invoice.Invoice.OtherChargesAmount.Value > 0
                    ? (-1) * invoice.Invoice.OtherChargesAmount
                    : invoice.Invoice.OtherChargesAmount;

                foreach (var addon in invoice.Addons)
                {
                    if (addon.AddonSubTypeId == (int)AddonSubType.Tax ||
                        addon.AddonSubTypeId == (int)AddonSubType.ShippingCharge ||
                        addon.AddonSubTypeId == (int)AddonSubType.DropCharge ||
                        addon.AddonSubTypeId == (int)AddonSubType.OtherCharge)
                    {
                        if (hasMixedLineSigns && addon.AddonSubTypeId == (int)AddonSubType.Tax)
                        {
                            continue;
                        }

                        addon.Amount = addon.Amount > 0 ? (-1) * addon.Amount : addon.Amount;
                    }
                }

                foreach (var line in invoice.Lines)
                {
                    var lineSign = GetLineSign(line);

                    line.InvoiceDetail.Quantity = line.InvoiceDetail.Quantity > 0 ? line.InvoiceDetail.Quantity : line.InvoiceDetail.Quantity;
                    line.InvoiceDetail.LineAmount = line.InvoiceDetail.LineAmount > 0 ? line.InvoiceDetail.LineAmount : line.InvoiceDetail.LineAmount;
                    line.InvoiceDetail.UnitPrice = line.InvoiceDetail.UnitPrice < 0 ? (-1) * line.InvoiceDetail.UnitPrice : line.InvoiceDetail.UnitPrice;

                    foreach (var addon in line.Addons)
                    {
                        if (addon.AddonSubTypeId == (int)AddonSubType.Tax ||
                            addon.AddonSubTypeId == (int)AddonSubType.ShippingCharge ||
                            addon.AddonSubTypeId == (int)AddonSubType.DropCharge ||
                            addon.AddonSubTypeId == (int)AddonSubType.OtherCharge)
                        {
                            if (hasMixedLineSigns && addon.AddonSubTypeId == (int)AddonSubType.Tax && lineSign != 0)
                            {
                                addon.Amount = Math.Abs(addon.Amount) * lineSign;
                                continue;
                            }

                            addon.Amount = addon.Amount > 0 ? (-1) * addon.Amount : addon.Amount;
                        }
                    }
                }

                if (hasMixedLineSigns)
                {
                    var totalLineTax = invoice.Lines
                        .SelectMany(line => line.Addons)
                        .Where(addon => addon.AddonSubTypeId == (int)AddonSubType.Tax)
                        .Sum(addon => addon.Amount);

                    var invoiceTax = invoice.Addons.FirstOrDefault(addon => addon.AddonSubTypeId == (int)AddonSubType.Tax);

                    if (invoiceTax != null)
                    {
                        invoiceTax.Amount = totalLineTax;
                    }
                }
            }
        }

        public override void DiscountCharge(string[] line)
        {
            InvoiceAddonModel otherCharges;
            otherCharges = _currentRecord.Addons.FirstOrDefault(a => a.AddonSubTypeId == (int)AddonSubType.OtherCharge);
            otherCharges.Amount = line.ReadField(5).GetAmount();
            otherCharges.Description = line.ReadField(15);
        }

        private static bool HasMixedLineSigns(InvoiceViewModel invoice)
        {
            var signs = invoice.Lines
                .Select(GetLineSign)
                .Where(sign => sign != 0)
                .Distinct()
                .ToList();

            return signs.Count > 1;
        }

        private static int GetLineSign(InvoiceDetailViewModel line)
        {
            var lineAmount = line.InvoiceDetail.LineAmount;

            if (lineAmount.HasValue && lineAmount.Value != 0)
            {
                return lineAmount.Value > 0 ? 1 : -1;
            }

            var quantity = line.InvoiceDetail.CatchWeight.HasValue && line.InvoiceDetail.CatchWeight.Value != 0
                ? line.InvoiceDetail.CatchWeight
                : line.InvoiceDetail.Quantity;

            var unitPrice = line.InvoiceDetail.UnitPrice;
            var calculatedAmount = quantity * unitPrice;

            if (calculatedAmount > 0)
            {
                return 1;
            }

            if (calculatedAmount < 0)
            {
                return -1;
            }

            return 0;
        }
    }

    // ID 27 — PO-based facility matching.
    public class Edi810InvoiceIdentifierImport : Edi810InvoiceImport
    {
        public override void PostParsing()
        {
            PopulateIntegrationIdentifier();
            base.PostParsing();
        }

        private void PopulateIntegrationIdentifier()
        {
            foreach (var invoice in Invoices)
            {
                invoice.Invoice.IntegrationIdentifier = invoice.Invoice.AccountNumber;
                invoice.Invoice.AccountNumber = MagicValues.PoBased;
            }
        }
    }

    // ID 73 — configurable decimal precision.
    public class Edi810InvoiceImport_DecimalPoints : Edi810InvoiceImport
    {
        private readonly int decimalPoints;

        public Edi810InvoiceImport_DecimalPoints(int? decimalPoints)
        {
            this.decimalPoints = (decimalPoints.HasValue && decimalPoints.Value > 0) ? decimalPoints.Value : 2;
        }

        protected override int DecimalPlace => decimalPoints;
    }

    // ID 42 — first-wins N1 qualifier handling.
    public class Edi810SupplyLineInvoiceImport : Edi810InvoiceImport
    {
        protected override void ExtractN1(string[] line)
        {
            if (!line.ReadField(1).In("ST", "OB", "EN"))
            {
                return;
            }

            _currentRecord.Invoice.AccountNumber = _currentRecord.Invoice.AccountNumber ?? line.ReadField(4);
            _currentRecord.Invoice.FacilityName = _currentRecord.Invoice.FacilityName ?? line.ReadField(2);
            _currentRecord.Invoice.CustomerName = _currentRecord.Invoice.CustomerName ?? line.ReadField(2);
        }
    }

    // ID 22 — TwinMed.
    public class TwinmedEdiInvoiceImport : Edi810InvoiceImport
    {
        public override void PostParsing()
        {
            FixPositiveTaxesOnCredits();
            base.PostParsing();
        }

        private void FixPositiveTaxesOnCredits()
        {
            foreach (var invoice in Invoices.Where(i => i.Invoice.IsCredit ?? false))
            {
                invoice.Addons.Where(a => a.AddonTypeId == (int)AddonType.Invoice && a.AddonSubTypeId == (int)AddonSubType.Tax).ToList().ForEach(a => a.Amount = -Math.Abs(a.Amount));
            }
        }

        protected internal override void UpdateAddonIgnoreOnGlCodingStatus()
        {
            base.UpdateAddonIgnoreOnGlCodingStatus();

            foreach (var invoice in Invoices)
            {
                var invoiceAddonsTax = GetInvoiceAddonsSum(invoice.Addons, AddonSubType.Tax);
                var invoiceLinesAddonsTax = GetLinesAddonsSum(invoice.Lines, AddonSubType.Tax);

                if (invoice.Addons.Any(a => a.AddonSubTypeId == (int)AddonSubType.Tax
                    && (a.Description == TaxVarianceDescription || a.Description == AddonTaxDifferenceDescription)))
                {
                    continue;
                }

                if (invoiceAddonsTax != invoiceLinesAddonsTax)
                {
                    var difference = invoiceAddonsTax - invoiceLinesAddonsTax;

                    if (invoiceAddonsTax != 0)
                    {
                        var firstTaxAddon = invoice.Addons.FirstOrDefault(a => a.AddonTypeId == (int)AddonType.Invoice
                                                                    && a.AddonSubTypeId == (int)AddonSubType.Tax
                                                                    && a.Amount > difference);
                        if (firstTaxAddon == null)
                        {
                            firstTaxAddon = invoice.Addons.First(a => a.AddonTypeId == (int)AddonType.Invoice
                                                                   && a.AddonSubTypeId == (int)AddonSubType.Tax);
                        }
                        firstTaxAddon.Amount -= difference;
                        firstTaxAddon.IgnoreOnGlCoding = true;
                    }

                    invoice.Addons.Add(CreateInvoiceTaxAddon(difference));
                }
            }
        }

        private InvoiceAddonModel CreateInvoiceTaxAddon(decimal amount)
        {
            return new InvoiceAddonModel
            {
                AddonSubTypeId = (int)AddonSubType.Tax,
                AddonTypeId = (int)AddonType.Invoice,
                Amount = amount,
                IgnoreOnGlCoding = false,
                Description = AddonTaxDifferenceDescription
            };
        }
    }

    // ID 28 — TwinMed + PO-based matching.
    public class TwinmedEdiInvoiceIdentifierImport : TwinmedEdiInvoiceImport
    {
        public override void PostParsing()
        {
            PopulateIntegrationIdentifier();
            base.PostParsing();
        }

        private void PopulateIntegrationIdentifier()
        {
            foreach (var invoice in Invoices)
            {
                invoice.Invoice.IntegrationIdentifier = invoice.Invoice.AccountNumber;
                invoice.Invoice.AccountNumber = MagicValues.PoBased;
            }
        }
    }

    // ID 52 — Briggs: no-op AdjustAddons + strict three-way validation.
    public class BriggsInvoiceImport : Edi810InvoiceImport
    {
        protected internal override void AdjustAddons()
        {
        }

        protected internal override void UpdateInvoiceHeaderAmountsIfMissing()
        {
            foreach (var invoice in Invoices)
            {
                if (!invoice.Invoice.NetAmount.HasValue || invoice.Invoice.NetAmount.Value == 0m)
                {
                    invoice.Invoice.NetAmount = invoice.Lines.Sum(l => l.InvoiceDetail.LineAmount);
                }

                if (!invoice.Invoice.OtherChargesAmount.HasValue || invoice.Invoice.OtherChargesAmount.Value == 0m)
                {
                    invoice.Invoice.OtherChargesAmount = invoice.Addons.Sum(a => a.Amount)
                     + invoice.Lines.SelectMany(line => line.Addons).Sum(lineAddons => lineAddons.Amount);
                }
            }
        }

        public override void Validate()
        {
            foreach (var invoice in Invoices)
            {
                invoice.ParserValidationResult = InvoiceParserValidationResult.OK;
                var netAmount = invoice.Lines.Sum(l => l.InvoiceDetail.LineAmount);
                var otherChargesAmount = invoice.Addons.Sum(a => a.Amount)
                     + invoice.Lines.SelectMany(line => line.Addons).Sum(lineAddons => lineAddons.Amount);

                if (netAmount != invoice.Invoice.NetAmount)
                {
                    ErrorMessages.Add($"Invoice {invoice.Invoice.InvoiceNumber} net amount {invoice.Invoice.NetAmount} is not equal to line amount sum {netAmount}");
                    invoice.ParserValidationResult = InvoiceParserValidationResult.Errors;
                }

                if (otherChargesAmount != invoice.Invoice.OtherChargesAmount)
                {
                    ErrorMessages.Add($"Invoice {invoice.Invoice.InvoiceNumber} other charges amount {invoice.Invoice.OtherChargesAmount} is not equal to addons amount sum {otherChargesAmount}");
                    invoice.ParserValidationResult = InvoiceParserValidationResult.Errors;
                }

                if (netAmount + otherChargesAmount != invoice.Invoice.TotalAmount)
                {
                    ErrorMessages.Add($"Invoice {invoice.Invoice.InvoiceNumber} total amount {invoice.Invoice.TotalAmount} is not equal to net amount + other charges amount {netAmount + otherChargesAmount}");
                    invoice.ParserValidationResult = InvoiceParserValidationResult.Errors;
                }
            }
        }
    }

    // ID 44 — Professional Medical: discounts become informational.
    public class ProfessionalMedicalInvoiceImport : Edi810InvoiceImport
    {
        public override void PostParsing()
        {
            RemoveDiscount();
            base.PostParsing();
        }

        private void RemoveDiscount()
        {
            foreach (var invoice in Invoices)
            {
                var discount = invoice.Addons.FirstOrDefault(a => a.AddonSubTypeId == (int)AddonSubType.Discount);

                if (discount != null && discount.Amount != 0)
                {
                    invoice.Invoice.Description = $"{discount.Amount};{discount.Description}";
                    discount.Amount = 0;
                }
            }
        }
    }
}
