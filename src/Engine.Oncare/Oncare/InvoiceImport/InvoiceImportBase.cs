using System;
using System.Collections.Generic;
using System.Linq;
using NbOncare.Oncare.Models;
using NbOncare.Oncare.Types;
using NbOncare.Oncare.ViewModels;

// Ported from Oncare.Business.Integration.Invoice.InvoiceImport.InvoiceImportBase.
// Shared post-parse reconciliation pipeline + validation. Behaviour preserved verbatim.
namespace NbOncare.Oncare.InvoiceImport
{
    public interface IInvoiceImport
    {
        List<InvoiceViewModel> ParseFile(string fileContent, int customerId, string[] separator = null);
        List<string> ErrorMessages { get; set; }
        decimal AllowedVariance { get; set; }
    }

    public abstract class InvoiceImportBase : IInvoiceImport
    {
        public int CustomerId { get; set; }
        public List<string> ErrorMessages { get; set; } = new List<string>();
        public decimal AllowedVariance { get; set; }

        protected internal const string TaxVarianceDescription = "Tax Variance";
        protected internal const string AddonTaxDifferenceDescription = "Addon Tax Difference";
        protected internal const string TaxOnOtherChargesDescription = "Tax on Other Charges";

        protected bool IgnoreCreditSignFix;
        protected internal List<InvoiceViewModel> Invoices { get; set; }

        protected abstract void Setup();

        public abstract List<InvoiceViewModel> ParseFile(string fileContent, int customerId, string[] separator = null);

        public virtual void PostParsing()
        {
            RemoveZeroAddons();
            AdjustInvoicesLines();
            AdjustAddons();
            UpdateAddonIgnoreOnGlCodingStatus();
            CreditSignFix();
            UpdateInvoiceHeaderAmountsIfMissing();
            FixDuplicateInvoiceLineNumber();
            FixEmptyNames();
            TrimInvoiceLinesItemNames();
            TrimInvoicLinesVendorItemId();
        }

        public virtual void Validate()
        {
            foreach (var invoice in Invoices)
            {
                invoice.ParserValidationResult = InvoiceParserValidationResult.OK;
                var netAmount = invoice.Lines.Sum(l => l.InvoiceDetail.LineAmount);
                var otherChargesAmount = ResolveOtherChargesAmount(invoice);

                if (string.IsNullOrEmpty(invoice.Invoice.InvoiceNumber))
                {
                    var message = $"Invoice number is missing";
                    ErrorMessages.Add(message);
                    invoice.ParserValidationResult = InvoiceParserValidationResult.Errors;
                }

                if (netAmount != invoice.Invoice.NetAmount)
                {
                    var message = $"Invoice {invoice.Invoice.InvoiceNumber} net amount {invoice.Invoice.NetAmount} is not equal to line amount sum {netAmount}";
                    ErrorMessages.Add(message);
                    invoice.ParserValidationResult = InvoiceParserValidationResult.Errors;
                }

                if (otherChargesAmount != invoice.Invoice.OtherChargesAmount)
                {
                    var message = $"Invoice {invoice.Invoice.InvoiceNumber} other charges amount {invoice.Invoice.OtherChargesAmount} is not equal to addons amount sum {otherChargesAmount}";
                    ErrorMessages.Add(message);
                    invoice.ParserValidationResult = InvoiceParserValidationResult.Errors;
                }

                if (netAmount + otherChargesAmount != invoice.Invoice.TotalAmount)
                {
                    var message = $"Invoice {invoice.Invoice.InvoiceNumber} total amount {invoice.Invoice.TotalAmount} is not equal to net amount + other charges amount {netAmount + otherChargesAmount}";
                    ErrorMessages.Add(message);
                    invoice.ParserValidationResult = InvoiceParserValidationResult.Errors;
                }
            }
        }

        protected internal decimal GetInvoiceAddonsSum(List<InvoiceAddonModel> addons, AddonSubType subType)
        {
            return addons.Where(a => a.AddonSubTypeId == (int)subType).Sum(a => a.Amount);
        }

        protected internal decimal GetLinesAddonsSum(List<InvoiceDetailViewModel> lines, AddonSubType subType)
        {
            return lines.SelectMany(l => l.Addons.Where(a => a.AddonSubTypeId == (int)subType)).Sum(a => a.Amount);
        }

        protected internal decimal GetNonIgnoredOtherChargesTotal(InvoiceViewModel invoice)
        {
            var headerTotal = invoice.Addons
                .Where(a => !a.IgnoreOnGlCoding)
                .Sum(a => a.Amount);
            var lineTotal = invoice.Lines
                .SelectMany(l => l.Addons)
                .Where(a => !a.IgnoreOnGlCoding)
                .Sum(a => a.Amount);

            return headerTotal + lineTotal;
        }

        protected internal decimal ResolveOtherChargesAmount(InvoiceViewModel invoice)
        {
            var withLineAddons = GetNonIgnoredOtherChargesTotal(invoice);

            if (LineAddonsReconcileTotal(invoice, withLineAddons))
            {
                return withLineAddons;
            }

            return invoice.Addons.Sum(a => a.Amount);
        }

        protected internal bool LineAddonsReconcileTotal(InvoiceViewModel invoice, decimal otherChargesWithLineAddons)
        {
            return invoice.Invoice.TotalAmount.HasValue
                && invoice.Invoice.NetAmount.HasValue
                && decimal.Round(invoice.Invoice.NetAmount.Value + otherChargesWithLineAddons, 2)
                    == decimal.Round(invoice.Invoice.TotalAmount.Value, 2);
        }

        protected internal virtual void AdjustAddons()
        {
            var addonSubTypes = Enum.GetValues(typeof(AddonSubType));

            foreach (var invoice in Invoices)
            {
                foreach (AddonSubType subType in addonSubTypes)
                {
                    var invoiceSum = invoice.Addons.Where(a => a.AddonSubTypeId == (int)subType).Sum(a => a.Amount);
                    var linesSum = invoice.Lines.SelectMany(l => l.Addons.Where(a => a.AddonSubTypeId == (int)subType)).Sum(a => a.Amount);

                    if (invoiceSum == 0 && linesSum != 0m)
                    {
                        invoice.Addons.Add(new InvoiceAddonModel
                        {
                            AddonTypeId = (int)AddonType.Invoice,
                            AddonSubTypeId = (int)subType,
                            Amount = linesSum,
                            IgnoreOnGlCoding = true,
                        });
                    }
                }
            }
        }

        protected internal void AdjustInvoicesLines()
        {
            foreach (var invoice in Invoices)
            {
                if (invoice.Lines.Count == 0)
                {
                    var netAmount = invoice.Invoice.NetAmount.HasValue ? invoice.Invoice.NetAmount.Value : 0;

                    var emptyLine = new InvoiceDetailViewModel();
                    emptyLine.InvoiceDetail.LineNumber = 1;
                    emptyLine.InvoiceDetail.InvoiceId = invoice.Invoice.InvoiceId;
                    emptyLine.InvoiceDetail.LineAmount = netAmount;
                    emptyLine.InvoiceDetail.VendorItemId = string.Empty;
                    emptyLine.InvoiceDetail.VendorItemName = string.Empty;
                    emptyLine.InvoiceDetail.Quantity = 1;
                    emptyLine.InvoiceDetail.UnitPrice = netAmount;
                    emptyLine.InvoiceDetail.Uom = string.Empty;

                    invoice.Lines.Add(emptyLine);
                }
            }
        }

        protected internal void RemoveZeroAddons()
        {
            foreach (var invoice in Invoices)
            {
                invoice.Addons.RemoveAll(a => a.Amount == 0);

                foreach (var detail in invoice.Lines)
                {
                    detail.Addons.RemoveAll(a => a.Amount == 0);
                }
            }
        }

        protected internal virtual void UpdateAddonIgnoreOnGlCodingStatus()
        {
            SuppressDuplicateTaxOnOtherCharges();

            foreach (var invoice in Invoices)
            {
                var invoiceTax = invoice.Addons
                    .Where(a => a.AddonSubTypeId == (int)AddonSubType.Tax && a.Description == null)
                    .Sum(a => a.Amount);
                var linesTax = GetLinesAddonsSum(invoice.Lines, AddonSubType.Tax);

                if (invoiceTax == 0m || linesTax == 0m)
                {
                    continue;
                }

                var alreadyProcessedBySubclass = invoice.Addons.Any(a =>
                    a.AddonSubTypeId == (int)AddonSubType.Tax
                    && (a.Description == AddonTaxDifferenceDescription || a.Description == TaxVarianceDescription));

                if (alreadyProcessedBySubclass)
                {
                    continue;
                }

                if (invoiceTax == linesTax)
                {
                    invoice.Addons
                        .Where(a => a.AddonSubTypeId == (int)AddonSubType.Tax && a.Description == null)
                        .ToList()
                        .ForEach(a => a.IgnoreOnGlCoding = true);
                }
                else
                {
                    var difference = Math.Abs(invoiceTax - linesTax);

                    if (difference <= AllowedVariance && invoiceTax > linesTax)
                    {
                        var firstTaxAddon = invoice.Addons
                            .FirstOrDefault(a => a.AddonSubTypeId == (int)AddonSubType.Tax
                                              && a.Amount > difference)
                            ?? invoice.Addons
                                .First(a => a.AddonSubTypeId == (int)AddonSubType.Tax);

                        firstTaxAddon.Amount -= (invoiceTax - linesTax);
                        firstTaxAddon.IgnoreOnGlCoding = true;

                        invoice.Addons.Add(new InvoiceAddonModel
                        {
                            AddonTypeId = (int)AddonType.Invoice,
                            AddonSubTypeId = (int)AddonSubType.Tax,
                            Amount = invoiceTax - linesTax,
                            IgnoreOnGlCoding = false,
                            Description = TaxVarianceDescription
                        });
                    }
                }
            }
        }

        protected internal void SuppressDuplicateTaxOnOtherCharges()
        {
            foreach (var invoice in Invoices)
            {
                var linesTax = GetLinesAddonsSum(invoice.Lines, AddonSubType.Tax);

                if (linesTax == 0m)
                {
                    continue;
                }

                var duplicateTaxAddons = invoice.Addons
                    .Where(a => a.AddonSubTypeId == (int)AddonSubType.Tax
                             && a.Description == TaxOnOtherChargesDescription
                             && !a.IgnoreOnGlCoding
                             && a.Amount >= linesTax
                             && (a.Amount - linesTax) <= AllowedVariance)
                    .ToList();

                foreach (var addon in duplicateTaxAddons)
                {
                    var variance = addon.Amount - linesTax;

                    addon.Amount = linesTax;
                    addon.IgnoreOnGlCoding = true;

                    if (variance > 0m)
                    {
                        invoice.Addons.Add(new InvoiceAddonModel
                        {
                            AddonTypeId = (int)AddonType.Invoice,
                            AddonSubTypeId = (int)AddonSubType.Tax,
                            Amount = variance,
                            IgnoreOnGlCoding = false,
                            Description = TaxVarianceDescription
                        });
                    }
                }
            }
        }

        protected internal virtual void UpdateInvoiceHeaderAmountsIfMissing()
        {
            foreach (var invoice in Invoices)
            {
                if (!invoice.Invoice.NetAmount.HasValue || invoice.Invoice.NetAmount.Value == 0m)
                {
                    invoice.Invoice.NetAmount = invoice.Lines.Sum(l => l.InvoiceDetail.LineAmount);
                }

                var otherChargesWithLineAddons = GetNonIgnoredOtherChargesTotal(invoice);
                if (LineAddonsReconcileTotal(invoice, otherChargesWithLineAddons))
                {
                    invoice.Invoice.OtherChargesAmount = otherChargesWithLineAddons;
                }
                else if (!invoice.Invoice.OtherChargesAmount.HasValue || invoice.Invoice.OtherChargesAmount.Value == 0m)
                {
                    invoice.Invoice.OtherChargesAmount = invoice.Addons.Sum(a => a.Amount);
                }
            }
        }

        protected internal virtual void CreditSignFix()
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
                        addon.Amount = addon.Amount > 0 ? (-1) * addon.Amount : addon.Amount;
                    }
                }

                foreach (var line in invoice.Lines)
                {
                    line.InvoiceDetail.Quantity = line.InvoiceDetail.Quantity > 0 ? (-1) * line.InvoiceDetail.Quantity : line.InvoiceDetail.Quantity;
                    line.InvoiceDetail.LineAmount = line.InvoiceDetail.LineAmount > 0 ? (-1) * line.InvoiceDetail.LineAmount : line.InvoiceDetail.LineAmount;
                    line.InvoiceDetail.UnitPrice = line.InvoiceDetail.UnitPrice < 0 ? (-1) * line.InvoiceDetail.UnitPrice : line.InvoiceDetail.UnitPrice;

                    foreach (var addon in line.Addons)
                    {
                        if (addon.AddonSubTypeId == (int)AddonSubType.Tax ||
                            addon.AddonSubTypeId == (int)AddonSubType.ShippingCharge ||
                            addon.AddonSubTypeId == (int)AddonSubType.DropCharge ||
                            addon.AddonSubTypeId == (int)AddonSubType.OtherCharge)
                        {
                            addon.Amount = addon.Amount > 0 ? (-1) * addon.Amount : addon.Amount;
                        }
                    }
                }
            }
        }

        protected internal void FixDuplicateInvoiceLineNumber()
        {
            foreach (var invoice in Invoices)
            {
                if (invoice.Lines.Count == 0) continue;
                var maxLineNumber = invoice.Lines.Max(l => l.InvoiceDetail.LineNumber);
                var groups = invoice.Lines.GroupBy(l => l.InvoiceDetail.LineNumber).Where(g => g.Count() > 1);

                foreach (var group in groups)
                {
                    foreach (var line in group.Skip(1))
                    {
                        line.InvoiceDetail.LineNumber = ++maxLineNumber;
                    }
                }
            }
        }

        protected internal void FixEmptyNames()
        {
            foreach (var invoice in Invoices)
            {
                if (invoice.Lines != null)
                {
                    foreach (var line in invoice.Lines)
                    {
                        if (line != null && line.InvoiceDetail != null)
                        {
                            if (line.InvoiceDetail.VendorItemName == null)
                            {
                                line.InvoiceDetail.VendorItemName = "";
                            }

                            if (line.InvoiceDetail.VendorItemId == null)
                            {
                                line.InvoiceDetail.VendorItemId = "";
                            }
                        }
                    }
                }
            }
        }

        protected internal void TrimInvoiceLinesItemNames()
        {
            foreach (var invoice in Invoices)
            {
                if (invoice.Lines != null)
                {
                    foreach (var exceedingNameInvoiceLines in invoice.Lines.Where(il => il.InvoiceDetail != null && il.InvoiceDetail.VendorItemName != null
                    && il.InvoiceDetail.VendorItemName.Length > 100))
                    {
                        exceedingNameInvoiceLines.InvoiceDetail.VendorItemName = exceedingNameInvoiceLines.InvoiceDetail.VendorItemName.Substring(0, 100);
                    }
                }
            }
        }

        protected internal void TrimInvoicLinesVendorItemId()
        {
            foreach (var invoice in Invoices)
            {
                if (invoice.Lines != null)
                {
                    foreach (var exceedingVendorItemIdInvoiceLines in invoice.Lines.Where(il =>
                    il.InvoiceDetail != null && il.InvoiceDetail.VendorItemId != null &&
                    il.InvoiceDetail.VendorItemId.Length > 30))
                    {
                        exceedingVendorItemIdInvoiceLines.InvoiceDetail.VendorItemId = exceedingVendorItemIdInvoiceLines.InvoiceDetail.VendorItemId.Substring(0, 30);
                    }
                }
            }
        }
    }
}
