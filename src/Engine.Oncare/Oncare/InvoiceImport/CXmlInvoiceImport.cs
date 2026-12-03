using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Globalization;
using System.Linq;
using System.Xml.Linq;
using NbOncare.Oncare.Common;
using NbOncare.Oncare.Models;
using NbOncare.Oncare.Types;
using NbOncare.Oncare.ViewModels;

// Ported verbatim from Oncare.Business CXmlInvoiceImport.
namespace NbOncare.Oncare.InvoiceImport
{
    public class CXmlInvoiceImport : XmlInvoiceImportBase
    {
        private short _greatestLineNumber;

        public override void ParseLines(XDocument document)
        {
            foreach (var invoiceXml in document.Descendants("InvoiceDetailRequest"))
            {
                _greatestLineNumber = 0;
                Invoices.Add(GetInvoice(invoiceXml));
            }
        }

        public override InvoiceViewModel GetInvoice(XElement document)
        {
            var invoice = new InvoiceViewModel();
            var summary = document.Element("InvoiceDetailSummary");
            var lines = document.Element("InvoiceDetailOrder").Elements("InvoiceDetailItem");

            invoice.Invoice = ParseInvoiceHeader(document);

            invoice.Addons = GetInvoiceAddons(summary);

            foreach (var line in lines)
            {
                invoice.Lines.Add(ParseLine(invoice.Invoice, line));
            }

            AddMissingLineNumbersAfterInvoiceWasParsed(invoice.Lines);

            return invoice;
        }

        public override InvoiceModel ParseInvoiceHeader(XElement document)
        {
            var header = document.Element("InvoiceDetailRequestHeader");
            var summary = document.Element("InvoiceDetailSummary");

            var invoice = new InvoiceModel()
            {
                CustomerId = CustomerId
            };

            PopulateAccountNumberAndFacilityName(invoice, header);

            invoice.InvoiceNumber = GetAttributeValue("invoiceID", header);
            invoice.IsCredit = GetAttributeValue("purpose", header).ToLower().In("creditmemo", "linelevelcreditmemo", "credit");
            invoice.InvoiceDate = GetInvoiceDate(header);
            invoice.DueDate = invoice.InvoiceDate;
            invoice.PoNumber = GetPoNumber(document);
            invoice.CustomerName = string.IsNullOrEmpty(invoice.FacilityName) ? MagicValues.PoBased : invoice.FacilityName;
            invoice.TotalAmount = GetTotalAmount(summary);
            invoice.NetAmount = GetSubTotalAmount(summary);

            return invoice;
        }

        public override InvoiceDetailViewModel ParseLine(InvoiceModel invoice, XElement line)
        {
            if (string.IsNullOrEmpty(invoice.AccountNumber)
                || invoice.AccountNumber.Equals(MagicValues.PoBased, StringComparison.OrdinalIgnoreCase))
            {
                PopulateAccountNumberAndFacilityName(invoice, line);
            }

            var xItemId = GetChildNode("SupplierPartID", GetChildNode("ItemID", GetChildNode("InvoiceDetailItemReference", line)));
            var xItemName = GetChildNode("Description", GetChildNode("InvoiceDetailItemReference", line));
            var unitPrice = GetSubNodeAmount("UnitPrice", line);
            var quantity = GetAttributeValue("quantity", line).TryParseToDecimal();
            var lineAmount = GetLineAmount(line);

            var detail = new InvoiceDetailViewModel
            {
                InvoiceDetail = new InvoiceDetailModel
                {
                    VendorItemId = xItemId != null ? xItemId.Value : string.Empty,
                    VendorItemName = xItemName != null ? (xItemName.Value.Length > 150 ? xItemName.Value.Substring(0, 150) : xItemName.Value) : string.Empty,
                    Quantity = quantity,
                    CatchWeight = GetExtrinsicValue<decimal>("CatchWeight", "Value", line),
                    Uom = GetChildNode("UnitOfMeasure", line)?.Value ?? MagicValues.NotAvailable,
                    UnitPrice = unitPrice,
                    LineAmount = lineAmount == 0m ? unitPrice * quantity : lineAmount,
                    LineNumber = GetLineNumber("invoiceLineNumber", line)
                }
            };

            detail.Addons.AddRange(GetLineAddons(line));

            return detail;
        }

        protected internal virtual List<InvoiceAddonModel> GetInvoiceAddons(XElement summary)
        {
            var invoiceAddon = new List<InvoiceAddonModel>();

            invoiceAddon.AddRange(new[] {
                GetInvoiceAddon(AddonSubType.Tax, GetSubNodeAmount("Tax", summary)),
                GetInvoiceAddon(AddonSubType.ShippingCharge, GetSubNodeAmount("ShippingAmount", summary) + GetSubNodeAmount("SpecialHandlingAmount", summary)),
                GetInvoiceAddon(AddonSubType.BottleDeposit, GetExtrinsicAmount("BottleDeposit", summary)),
                GetInvoiceAddon(AddonSubType.OtherCharge, GetExtrinsicAmount("OtherCharges", summary)),
                GetInvoiceAddon(AddonSubType.Discount, GetDiscountAmount(summary))
            });

            return invoiceAddon;
        }

        protected virtual IEnumerable<InvoiceAddonModel> GetLineAddons(XElement line)
        {
            yield return GetDetailAddon(AddonSubType.Tax, GetSubNodeAmount("Tax", line));
            yield return GetDetailAddon(AddonSubType.BottleDeposit, GetExtrinsicAmount("BottleDeposit", line));
            yield return GetDetailAddon(AddonSubType.OtherCharge, GetExtrinsicAmount("OtherCharges", line));
        }

        protected internal virtual string GetPoNumber(XElement element)
        {
            var poNumber = string.Empty;

            var oinfo = GetChildNode("InvoiceDetailOrderInfo", element);
            if (oinfo != null)
            {
                var orderInfo = GetChildNode("OrderReference", oinfo);
                if (orderInfo != null)
                {
                    var oid = GetAttributeValue("orderID", orderInfo);

                    if (!string.IsNullOrEmpty(oid))
                    {
                        poNumber = oid;
                    }
                    else
                    {
                        var oidd = GetChildNode("DocumentReference", oinfo);
                        if (oidd != null)
                        {
                            oid = GetAttributeValue("payloadID", oidd);
                            if (oid != null)
                            {
                                poNumber = oid;
                            }
                        }
                    }
                }
                else
                {
                    orderInfo = GetChildNode("OrderIDInfo", oinfo);
                    if (orderInfo != null)
                    {
                        var oid = GetAttributeValue("orderID", orderInfo);

                        if (!string.IsNullOrEmpty(oid))
                        {
                            poNumber = oid;
                        }
                        else
                        {
                            var oidd = GetChildNode("SupplierOrderInfo", oinfo);
                            if (oidd != null)
                            {
                                oid = GetAttributeValue("orderID", oidd);
                                if (oid != null)
                                {
                                    poNumber = oid;
                                }
                            }
                        }
                    }
                }
            }

            return poNumber;
        }

        protected internal virtual decimal GetLineAmount(XElement line)
        {
            var at = GetSubNodeAmount("NetAmount", line);

            at = at == 0 ? GetSubNodeAmount("SubtotalAmount", line) : at;
            at = at == 0 ? GetSubNodeAmount("SubtotalAmount", GetChildNode("NetAmount", line)) : at;
            at = at == 0 ? GetSubNodeAmount("SubtotalAmount", GetChildNode("SubtotalAmount", line)) : at;

            return at;
        }

        protected internal virtual decimal GetTotalAmount(XElement summary)
        {
            var netAmount = GetSubNodeAmount("NetAmount", summary);
            return (netAmount != 0 ? netAmount : GetSubNodeAmount("GrossAmount", summary));
        }

        protected internal virtual decimal? GetSubTotalAmount(XElement summary)
        {
            return null;
        }

        protected static decimal GetSubNodeAmount(string nodeName, XElement parentElement)
        {
            decimal amount = 0;
            var node = GetChildNode(nodeName, parentElement);

            if (node != null)
            {
                var moneyElement = GetChildNode("Money", node);

                if (moneyElement != null)
                {
                    decimal.TryParse(moneyElement.Value, out amount);
                }
            }

            return amount;
        }

        protected static XElement GetChildNode(string nodeName, XElement parentElement)
        {
            return parentElement?.Descendants().FirstOrDefault(x => x.Name.ToString().ToLower() == nodeName.ToLower());
        }

        protected virtual string GetAttributeValue(string attributeName, XElement parentElement)
        {
            var attribute = parentElement.Attributes().FirstOrDefault(a => a.Name.ToString().ToLower() == attributeName.ToLower());
            return attribute != null ? attribute.Value.ToLower() : string.Empty;
        }

        protected InvoiceAddonModel GetInvoiceAddon(AddonSubType addonSubType, decimal amount)
        {
            return new InvoiceAddonModel
            {
                AddonTypeId = (int)AddonType.Invoice,
                AddonSubTypeId = (int)addonSubType,
                Amount = amount
            };
        }

        private decimal GetDiscountAmount(XElement summary)
        {
            var discount = GetSubNodeAmount("InvoiceDetailDiscount", summary);
            return discount < 0M
                        ? discount
                        : -discount;
        }

        private void PopulateAccountNumberAndFacilityName(InvoiceModel invoice, XElement element)
        {
            var partners = element.Descendants("InvoicePartner").ToList();

            foreach (var p in partners)
            {
                var ci = p.Descendants("Contact").FirstOrDefault();
                if (ci == null) continue;
                var rol = ci.Attribute("role");

                if (rol != null
                    && rol.Value != null
                    && rol.Value.ToString().ToLower() == "shipto")
                {
                    var account = ci.Attribute("addressID");

                    if (account != null)
                    {
                        invoice.AccountNumber = account.Value;
                    }

                    var facility = ci.Descendants("Name").FirstOrDefault();

                    if (facility != null)
                    {
                        invoice.FacilityName = facility.Value;
                    }
                }
            }

            if (string.IsNullOrEmpty(invoice.AccountNumber)
                || invoice.AccountNumber.Equals(MagicValues.PoBased, StringComparison.OrdinalIgnoreCase))
            {
                var shippingDetail = element.Descendants("InvoiceDetailShipping").ToList();

                if (shippingDetail != null)
                {
                    var contacts = shippingDetail.Descendants("Contact");

                    foreach (var ci in contacts)
                    {
                        var rol = ci.Attribute("role");

                        if (rol != null && rol.Value != null && rol.Value.ToLower() == "shipto")
                        {
                            var value = GetAttributeValue("addressID", ci);

                            if (!string.IsNullOrEmpty(value))
                            {
                                invoice.AccountNumber = value;
                            }

                            var facility = ci.Descendants("Name").FirstOrDefault();

                            if (facility != null)
                            {
                                invoice.FacilityName = facility.Value;
                            }
                        }
                    }
                }
            }

            if (string.IsNullOrEmpty(invoice.AccountNumber)
                || invoice.AccountNumber.In("0", "corp:"))
            {
                invoice.AccountNumber = MagicValues.PoBased;
            }
        }

        private void AddMissingLineNumbersAfterInvoiceWasParsed(List<InvoiceDetailViewModel> invoiceLines)
        {
            foreach (var line in invoiceLines)
            {
                if (line.InvoiceDetail.LineNumber == 0)
                {
                    line.InvoiceDetail.LineNumber = ++_greatestLineNumber;
                }
            }
        }

        private static IEnumerable<XElement> GetDescendants(string name, XElement parentElement)
        {
            return parentElement.Descendants().Where(d => d.Name.ToString().ToLower() == name.ToLower());
        }

        private DateTime GetInvoiceDate(XElement header)
        {
            var date = DateTime.MinValue;
            var xInvoiceDate = GetAttributeValue("invoiceDate", header)?.ToUpperInvariant();
            var supportedOffsetDatetimeFormats = new List<string>
            {
                "yyyy-MM-ddTHH:mm:ss+0000",
                "yyyy-MM-ddTHH:mm:ss 0000",
                "yyyy-MM-ddTHH:mm:ss+00:00",
                "yyyy-MM-ddTHH:mm:ss 00:00"
            };

            foreach (var format in supportedOffsetDatetimeFormats)
            {
                if (DateTime.TryParseExact(xInvoiceDate, format, CultureInfo.InvariantCulture, DateTimeStyles.AdjustToUniversal, out date))
                {
                    return date;
                }
            }

            return DateTime.Parse(xInvoiceDate);
        }

        private T GetExtrinsicValue<T>(string extrinsicName, string innerElementName, XElement parentElement) where T : struct
        {
            var value = default(T);

            foreach (var extrinsicElement in GetDescendants("Extrinsic", parentElement))
            {
                if (GetAttributeValue("name", extrinsicElement).Equals(extrinsicName, StringComparison.OrdinalIgnoreCase))
                {
                    var innerElement = GetChildNode(innerElementName, extrinsicElement);

                    if (innerElement != null && innerElement.Value != null)
                    {
                        var converter = TypeDescriptor.GetConverter(typeof(T));
                        if (converter.IsValid(innerElement.Value))
                        {
                            return (T)converter.ConvertFromString(innerElement.Value);
                        }
                    }
                    break;
                }
            }

            return value;
        }

        protected decimal GetExtrinsicAmount(string extrinsicName, XElement parentElement)
        {
            return GetExtrinsicValue<decimal>(extrinsicName, "Money", parentElement);
        }

        protected InvoiceAddonModel GetDetailAddon(AddonSubType addonSubType, decimal amount)
        {
            return new InvoiceAddonModel
            {
                AddonTypeId = (int)AddonType.InvoiceDetail,
                AddonSubTypeId = (int)addonSubType,
                Amount = amount
            };
        }

        private short GetLineNumber(string nodeName, XElement parentElement)
        {
            var invoiceLineNumber = GetAttributeValue(nodeName, parentElement);
            short lineNumber;
            bool hasLineNumber = short.TryParse(invoiceLineNumber, out lineNumber);
            _greatestLineNumber = hasLineNumber && lineNumber > _greatestLineNumber ? lineNumber : _greatestLineNumber;
            return hasLineNumber ? lineNumber : (short)0;
        }
    }
}
