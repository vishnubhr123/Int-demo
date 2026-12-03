using System;
using System.Collections.Generic;
using System.Linq;
using System.Xml.Linq;
using NbOncare.Oncare.Common;
using NbOncare.Oncare.Models;
using NbOncare.Oncare.Types;
using NbOncare.Oncare.ViewModels;

// Ported verbatim from the Oncare.Business cXML subclasses.
namespace NbOncare.Oncare.InvoiceImport
{
    // ID 65 — subtract line tax from line amount when both present.
    public class CXmIgnoreLineAddons : CXmlInvoiceImport
    {
        protected internal override decimal GetLineAmount(XElement line)
        {
            var netAmount = GetSubNodeAmount("NetAmount", line);
            var tax = GetSubNodeAmount("Tax", line);

            if (netAmount > 0 && tax > 0)
            {
                return netAmount - tax;
            }

            return base.GetLineAmount(line);
        }
    }

    // ID 66 — read line amount from SubtotalAmount; strip all line addons.
    public class CxmlRemoveAddons : CXmlInvoiceImport
    {
        protected internal override decimal GetLineAmount(XElement line)
        {
            return GetSubNodeAmount("SubtotalAmount", line);
        }

        protected internal override void AdjustAddons()
        {
            foreach (var invoice in Invoices)
            {
                foreach (var line in invoice.Lines)
                {
                    line.Addons.Clear();
                }
            }
        }
    }

    // ID 68 — Amazon: CxmlRemoveAddons + custom credit sign fix.
    public class InvoiceAmazonCxml : CxmlRemoveAddons
    {
        protected internal override void CreditSignFix()
        {
            foreach (var invoice in Invoices.Where(i => i.Invoice.IsCredit ?? false))
            {
                invoice.Invoice.NetAmount = invoice.Invoice.NetAmount.HasValue && invoice.Invoice.NetAmount.Value > 0
                    ? (-1) * invoice.Invoice.NetAmount : invoice.Invoice.NetAmount;
                invoice.Invoice.TotalAmount = invoice.Invoice.TotalAmount.HasValue && invoice.Invoice.TotalAmount.Value > 0
                    ? (-1) * invoice.Invoice.TotalAmount : invoice.Invoice.TotalAmount;
                invoice.Invoice.OtherChargesAmount = invoice.Invoice.OtherChargesAmount.HasValue && invoice.Invoice.OtherChargesAmount.Value > 0
                    ? (-1) * invoice.Invoice.OtherChargesAmount : invoice.Invoice.OtherChargesAmount;

                foreach (var addon in invoice.Addons)
                {
                    if (addon.AddonSubTypeId.In((int)AddonSubType.Tax, (int)AddonSubType.ShippingCharge, (int)AddonSubType.DropCharge, (int)AddonSubType.OtherCharge))
                    {
                        addon.Amount = addon.Amount > 0 ? (-1) * addon.Amount : addon.Amount;
                    }

                    if (addon.AddonSubTypeId == (int)AddonSubType.Discount)
                    {
                        addon.Amount = addon.Amount < 0 ? (-1) * addon.Amount : addon.Amount;
                    }
                }

                foreach (var line in invoice.Lines)
                {
                    line.InvoiceDetail.Quantity = line.InvoiceDetail.Quantity > 0 ? (-1) * line.InvoiceDetail.Quantity : line.InvoiceDetail.Quantity;
                    line.InvoiceDetail.LineAmount = line.InvoiceDetail.LineAmount > 0 ? (-1) * line.InvoiceDetail.LineAmount : line.InvoiceDetail.LineAmount;
                    line.InvoiceDetail.UnitPrice = line.InvoiceDetail.UnitPrice < 0 ? (-1) * line.InvoiceDetail.UnitPrice : line.InvoiceDetail.UnitPrice;

                    foreach (var addon in line.Addons)
                    {
                        if (addon.AddonSubTypeId.In((int)AddonSubType.Tax, (int)AddonSubType.ShippingCharge, (int)AddonSubType.DropCharge, (int)AddonSubType.OtherCharge))
                        {
                            addon.Amount = addon.Amount > 0 ? (-1) * addon.Amount : addon.Amount;
                        }
                    }
                }
            }
        }
    }

    // ID 74 — Maven: GrossAmount-first total.
    public class CXmlInvoiceImportMaven : CXmlInvoiceImport
    {
        protected internal override decimal GetTotalAmount(XElement summary)
        {
            var grossAmount = GetSubNodeAmount("GrossAmount", summary);
            return grossAmount != 0 ? grossAmount : GetSubNodeAmount("NetAmount", summary);
        }
    }

    // ID 23 — Grainger: GrossAmount only, no fallback.
    public class GraingerInvoiceImport : CXmlInvoiceImport
    {
        protected internal override decimal GetTotalAmount(XElement summary)
        {
            return GetSubNodeAmount("GrossAmount", summary);
        }
    }

    // ID 21 — McKesson: SubtotalAmount lines; no line-level tax.
    public class McKessonInvoiceImport : CXmlInvoiceImport
    {
        protected internal override decimal GetLineAmount(XElement line)
        {
            return GetSubNodeAmount("SubtotalAmount", line);
        }

        protected override IEnumerable<InvoiceAddonModel> GetLineAddons(XElement line)
        {
            yield return GetDetailAddon(AddonSubType.BottleDeposit, GetExtrinsicAmount("BottleDeposit", line));
            yield return GetDetailAddon(AddonSubType.OtherCharge, GetExtrinsicAmount("OtherCharges", line));
        }
    }

    // ID 51 — Clark: SubtotalAmount header NetAmount + line amounts; ShippingTax into header Tax.
    public class ClarkInvoiceImport : CXmlInvoiceImport
    {
        protected internal override decimal? GetSubTotalAmount(XElement summary)
        {
            return GetSubNodeAmount("SubtotalAmount", summary);
        }

        protected internal override decimal GetLineAmount(XElement line)
        {
            return GetSubNodeAmount("SubtotalAmount", line);
        }

        protected internal override List<InvoiceAddonModel> GetInvoiceAddons(XElement summary)
        {
            var addons = base.GetInvoiceAddons(summary);

            var shippingTax = GetSubNodeAmount("ShippingTax", summary);
            if (shippingTax != 0)
            {
                var taxAddon = addons.FirstOrDefault(a => a.AddonSubTypeId == (int)AddonSubType.Tax);
                if (taxAddon != null)
                {
                    taxAddon.Amount += shippingTax;
                }
                else
                {
                    addons.Add(GetInvoiceAddon(AddonSubType.Tax, shippingTax));
                }
            }

            return addons;
        }
    }

    // ID 20 — Medline: no credit sign fix; simplified PO; NetAmount lines; GrossAmount total.
    public class MedlineInvoiceImport : CXmlInvoiceImport
    {
        protected override void Setup()
        {
            IgnoreCreditSignFix = true;
        }

        protected internal override string GetPoNumber(XElement element)
        {
            var oinfo = GetChildNode("InvoiceDetailOrderInfo", element);
            var orderInfo = GetChildNode("OrderIDInfo", oinfo);
            return orderInfo != null ? GetAttributeValue("orderID", orderInfo) : string.Empty;
        }

        protected internal override decimal GetLineAmount(XElement line)
        {
            return GetSubNodeAmount("NetAmount", line);
        }

        protected internal override decimal GetTotalAmount(XElement summary)
        {
            return GetSubNodeAmount("GrossAmount", summary);
        }
    }

    // ID 40 — Staples: line amount = qty x unitPrice.
    public class StaplesInvoiceImport : CXmlInvoiceImport
    {
        protected internal override decimal GetLineAmount(XElement line)
        {
            var quantity = GetAttributeValue("quantity", line).TryParseToDecimal();
            var unitPrice = GetSubNodeAmount("UnitPrice", line);
            var computed = quantity * unitPrice;

            return computed != 0 ? computed : base.GetLineAmount(line);
        }
    }

    // ID 37 — WB Mason: SpecialHandlingAmount into BottleDeposit; raw discount.
    public class WBMasonInvoiceImport : CXmlInvoiceImport
    {
        protected internal override List<InvoiceAddonModel> GetInvoiceAddons(XElement summary)
        {
            var invoiceAddon = new List<InvoiceAddonModel>
            {
                GetInvoiceAddon(AddonSubType.Tax, GetSubNodeAmount("Tax", summary)),
                GetInvoiceAddon(AddonSubType.ShippingCharge, GetSubNodeAmount("ShippingAmount", summary)),
                GetInvoiceAddon(AddonSubType.BottleDeposit, GetExtrinsicAmount("BottleDeposit", summary) + GetSubNodeAmount("SpecialHandlingAmount", summary)),
                GetInvoiceAddon(AddonSubType.OtherCharge, GetExtrinsicAmount("OtherCharges", summary)),
                GetInvoiceAddon(AddonSubType.Discount, -GetSubNodeAmount("InvoiceDetailDiscount", summary))
            };

            return invoiceAddon;
        }
    }

    // ID 72 — Direct Supply: no line addons; no credit sign fix.
    public class InvoiceCxmlDirectSupply : CXmlInvoiceImport
    {
        protected override IEnumerable<InvoiceAddonModel> GetLineAddons(XElement line)
        {
            return Enumerable.Empty<InvoiceAddonModel>();
        }

        protected internal override void CreditSignFix()
        {
        }
    }
}
