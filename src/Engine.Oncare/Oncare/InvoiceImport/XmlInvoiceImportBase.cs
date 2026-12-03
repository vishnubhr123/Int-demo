using System.Collections.Generic;
using System.Text.RegularExpressions;
using System.Xml.Linq;
using NbOncare.Oncare.Models;
using NbOncare.Oncare.ViewModels;

// Ported verbatim from Oncare.Business XmlInvoiceImportBase.
namespace NbOncare.Oncare.InvoiceImport
{
    public abstract class XmlInvoiceImportBase : InvoiceImportBase
    {
        public abstract InvoiceModel ParseInvoiceHeader(XElement header);
        public abstract InvoiceDetailViewModel ParseLine(InvoiceModel invoice, XElement line);
        public abstract void ParseLines(XDocument document);
        public abstract InvoiceViewModel GetInvoice(XElement document);

        public override List<InvoiceViewModel> ParseFile(string fileContent, int customerId, string[] separator = null)
        {
            CustomerId = customerId;
            Invoices = new List<InvoiceViewModel>();

            if (string.IsNullOrEmpty(fileContent))
            {
                return new List<InvoiceViewModel>();
            }

            fileContent = EncodeInvalidChars(fileContent);
            fileContent = StripExternalDoctype(fileContent);
            var document = XDocument.Parse(fileContent);

            Setup();
            ParseLines(document);
            PostParsing();
            Validate();

            return Invoices;
        }

        protected override void Setup()
        {
        }

        protected string EncodeInvalidChars(string input)
        {
            return Regex.Replace(input, @"&(?!(amp;|gt;|lt;|apos;|quot;))", $"&amp;");
        }

        // Many real cXML invoices carry an external DTD reference
        // (<!DOCTYPE cXML SYSTEM "http://xml.cxml.org/.../InvoiceDetail.dtd">).
        // XDocument.Parse tries to resolve it and throws. The DTD carries no invoice
        // data, so we strip the external DOCTYPE declaration before parsing.
        protected string StripExternalDoctype(string input)
        {
            return Regex.Replace(input, @"<!DOCTYPE[^>\[]*(\[[^\]]*\])?\s*>", string.Empty,
                RegexOptions.IgnoreCase | RegexOptions.Singleline);
        }
    }
}
