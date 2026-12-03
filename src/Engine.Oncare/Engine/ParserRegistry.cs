using System.Collections.Generic;
using System.Linq;
using NbOncare.Oncare.Types;

namespace NbOncare.Engine
{
    public enum ParserFamily { Edi, Cxml, FlatFile, Price, Confirmation, Split, Other }
    public enum DocFormat { Edi, Cxml, Xml, Csv, Xlsx, Json, Pdf, Unknown }

    public class ParserInfo
    {
        public FileParserIdentifier Id { get; set; }
        public int EnumId => (int)Id;
        public string Name { get; set; }
        public ParserFamily Family { get; set; }
        public DocFormat Format { get; set; }
        public bool Executable { get; set; }   // harness can actually run it on an invoice
        public string Description { get; set; }

        public string FamilyLabel => Family switch
        {
            ParserFamily.Edi => "EDI 810",
            ParserFamily.Cxml => "cXML",
            ParserFamily.FlatFile => "Flat file",
            ParserFamily.Price => "Price file",
            ParserFamily.Confirmation => "Confirmation",
            ParserFamily.Split => "Splitter",
            _ => "Other",
        };
    }

    // Full awareness of the OnCare parser inventory. The 21 invoice parsers the harness
    // ports run live (Executable=true); the rest are catalogued with metadata so the tool
    // knows they exist (price files, confirmations, flat-file vendors, splitters).
    public static class ParserRegistry
    {
        private static ParserInfo P(FileParserIdentifier id, string name, ParserFamily fam, DocFormat fmt, bool exec, string desc)
            => new() { Id = id, Name = name, Family = fam, Format = fmt, Executable = exec, Description = desc };

        public static readonly IReadOnlyList<ParserInfo> All = new List<ParserInfo>
        {
            // ---- EDI 810 invoice family (executable) ----
            P(FileParserIdentifier.InvoiceEdi810, "InvoiceEdi810", ParserFamily.Edi, DocFormat.Edi, true, "Base EDI 810 parser. All EDI variants inherit from this; carries the SAC state machine."),
            P(FileParserIdentifier.InvoiceEdi810Discount, "InvoiceEdi810Discount", ParserFamily.Edi, DocFormat.Edi, true, "De-facto standard (~72% of EDI 810). Custom credit sign-fix; B570 assignment instead of accumulation."),
            P(FileParserIdentifier.InvoiceEdi810Identifier, "InvoiceEdi810Identifier", ParserFamily.Edi, DocFormat.Edi, true, "PO-based facility matching (AccountNumber -> IntegrationIdentifier)."),
            P(FileParserIdentifier.InvoiceEdi810DecimalPoints, "InvoiceEdi810DecimalPoints", ParserFamily.Edi, DocFormat.Edi, true, "Configurable line-amount decimal precision (for 3+ decimal unit prices)."),
            P(FileParserIdentifier.InvoiceEdi810SupplyLine, "InvoiceEdi810SupplyLine", ParserFamily.Edi, DocFormat.Edi, true, "First-wins N1 qualifier handling instead of ranked priority."),
            P(FileParserIdentifier.InvoiceTwinmed, "InvoiceTwinmed", ParserFamily.Edi, DocFormat.Edi, true, "TwinMed. Fixes credit tax signs; reconciles header vs line tax differences."),
            P(FileParserIdentifier.InvoiceTwinmedEdiIdentifier, "InvoiceTwinmedEdiIdentifier", ParserFamily.Edi, DocFormat.Edi, true, "TwinMed behaviour + PO-based facility matching."),
            P(FileParserIdentifier.InvoiceBriggs, "InvoiceBriggs", ParserFamily.Edi, DocFormat.Edi, true, "No-op AdjustAddons + strict three-way self-healing validation."),
            P(FileParserIdentifier.InvoiceProfessionalMedical, "InvoiceProfessionalMedical", ParserFamily.Edi, DocFormat.Edi, true, "Strips discounts to informational text instead of financial adjustment."),

            // ---- cXML invoice family (executable) ----
            P(FileParserIdentifier.InvoiceCxml, "InvoiceCxml", ParserFamily.Cxml, DocFormat.Cxml, true, "Base cXML parser. All cXML variants inherit from this."),
            P(FileParserIdentifier.CXMLIgnoreLineAddons, "CXMLIgnoreLineAddons", ParserFamily.Cxml, DocFormat.Cxml, true, "Subtracts line tax from line amount when both present (tax baked into NetAmount)."),
            P(FileParserIdentifier.CxmlRemoveAddons, "CxmlRemoveAddons", ParserFamily.Cxml, DocFormat.Cxml, true, "Reads line amount from SubtotalAmount; strips all line-level addons."),
            P(FileParserIdentifier.InvoiceAmazonCxml, "InvoiceAmazonCxml", ParserFamily.Cxml, DocFormat.Cxml, true, "CxmlRemoveAddons + Amazon credit sign-fix."),
            P(FileParserIdentifier.CXmlInvoiceImportMaven, "CXmlInvoiceImportMaven", ParserFamily.Cxml, DocFormat.Cxml, true, "GrossAmount-first total to avoid double-counted tax (PRO-13765)."),
            P(FileParserIdentifier.CxmlInvoiceGrainger, "CxmlInvoiceGrainger", ParserFamily.Cxml, DocFormat.Cxml, true, "GrossAmount only for total, no fallback."),
            P(FileParserIdentifier.InvoiceMcKesson, "InvoiceMcKesson", ParserFamily.Cxml, DocFormat.Cxml, true, "SubtotalAmount lines; excludes line-level tax addon."),
            P(FileParserIdentifier.InvoiceClark, "InvoiceClark", ParserFamily.Cxml, DocFormat.Cxml, true, "SubtotalAmount header NetAmount + lines; adds ShippingTax to header tax."),
            P(FileParserIdentifier.InvoiceMedline, "InvoiceMedline", ParserFamily.Cxml, DocFormat.Cxml, true, "No credit sign-fix; simplified PO lookup; GrossAmount total."),
            P(FileParserIdentifier.InvoiceStaples, "InvoiceStaples", ParserFamily.Cxml, DocFormat.Cxml, true, "Line amount computed as quantity x unit price."),
            P(FileParserIdentifier.InvoiceWBMason, "InvoiceWBMason", ParserFamily.Cxml, DocFormat.Cxml, true, "SpecialHandling mapped to BottleDeposit; raw (unsigned) discount."),
            P(FileParserIdentifier.InvoiceCxmlDirectSupply, "InvoiceCxmlDirectSupply", ParserFamily.Cxml, DocFormat.Cxml, true, "No line addons; no credit sign-fix."),

            // ---- Splitters (catalogued; not run in v1) ----
            P(FileParserIdentifier.EdiSplit, "EdiSplit", ParserFamily.Split, DocFormat.Edi, false, "Splits a multi-invoice EDI file into standalone documents (needs a real parser downstream)."),
            P(FileParserIdentifier.EqualLinesFileSplit, "EqualLinesFileSplit", ParserFamily.Split, DocFormat.Edi, false, "EDI splitter for non-standard segment terminators."),
            P(FileParserIdentifier.CXmlSplit, "CXmlSplit", ParserFamily.Split, DocFormat.Cxml, false, "Full cXML parse then split into per-invoice documents."),
            P(FileParserIdentifier.BixSplit, "BixSplit", ParserFamily.Split, DocFormat.Csv, false, "Bix multi-invoice CSV splitter."),
            P(FileParserIdentifier.SmsSplit, "SmsSplit", ParserFamily.Split, DocFormat.Csv, false, "SMS multi-invoice splitter."),
            P(FileParserIdentifier.HCSGSplit, "HCSGSplit", ParserFamily.Split, DocFormat.Csv, false, "HCSG multi-invoice splitter."),
            P(FileParserIdentifier.PrairieFarmsSplit, "PrairieFarmsSplit", ParserFamily.Split, DocFormat.Csv, false, "Prairie Farms multi-invoice splitter."),
            P(FileParserIdentifier.SourceTechSplit, "SourceTechSplit", ParserFamily.Split, DocFormat.Xml, false, "SourceTech proprietary-XML splitter."),

            // ---- Flat-file / proprietary invoice parsers (catalogued; not run in v1) ----
            P(FileParserIdentifier.InvoiceUsFoods, "InvoiceUsFoods", ParserFamily.FlatFile, DocFormat.Csv, true, "US Foods '~'-delimited flat-file invoice. Ported reference parser."),
            P(FileParserIdentifier.InvoiceReadTab, "InvoiceReadTab", ParserFamily.FlatFile, DocFormat.Csv, true, "Tab-delimited flat-file base (H/D rows). Ported reference parser."),
            P(FileParserIdentifier.InvoiceDuso, "InvoiceDuso", ParserFamily.FlatFile, DocFormat.Csv, true, "Duso flat-file invoice (H/C/D CSV). Ported reference parser."),
            P(FileParserIdentifier.InvoiceHpc, "InvoiceHpc", ParserFamily.FlatFile, DocFormat.Csv, true, "HPC tab-delimited flat-file invoice. Ported reference parser."),
            P(FileParserIdentifier.InvoiceIit, "InvoiceIit", ParserFamily.FlatFile, DocFormat.Csv, false, "IIT flat-file invoice."),
            P(FileParserIdentifier.InvoiceAce, "InvoiceAce", ParserFamily.FlatFile, DocFormat.Csv, true, "ACE comma-delimited; removes FUEL99 double-count. Ported reference parser."),
            P(FileParserIdentifier.InvoiceAperionCcStatement, "InvoiceAperionCcStatement", ParserFamily.FlatFile, DocFormat.Csv, true, "Aperion credit-card statement CSV; groups rows by facility into invoices/credits. Ported reference parser."),
            P(FileParserIdentifier.InvoiceNcr, "InvoiceNcr", ParserFamily.FlatFile, DocFormat.Csv, false, "NCR flat-file invoice."),
            P(FileParserIdentifier.InvoiceNcrWithMultipleInvoices, "InvoiceNcrWithMultipleInvoices", ParserFamily.FlatFile, DocFormat.Csv, false, "NCR multi-invoice flat file."),
            P(FileParserIdentifier.InvoiceBertram, "InvoiceBertram", ParserFamily.FlatFile, DocFormat.Csv, true, "Bertram H/D tab-delimited; multi-addon header. Ported reference parser."),
            P(FileParserIdentifier.InvoicePennJersey, "InvoicePennJersey", ParserFamily.FlatFile, DocFormat.Csv, false, "Penn Jersey flat-file invoice."),
            P(FileParserIdentifier.InvoiceTriState, "InvoiceTriState", ParserFamily.FlatFile, DocFormat.Csv, true, "Tri-State grouped-CSV invoice. Ported reference parser."),
            P(FileParserIdentifier.InvoiceEcosound, "InvoiceEcosound", ParserFamily.FlatFile, DocFormat.Csv, true, "Ecosound grouped-CSV invoice. Ported reference parser."),
            P(FileParserIdentifier.InvoicePrairieFarms, "InvoicePrairieFarms", ParserFamily.FlatFile, DocFormat.Csv, false, "Prairie Farms flat-file invoice."),
            P(FileParserIdentifier.InvoiceDeansFoods, "InvoiceDeansFoods", ParserFamily.FlatFile, DocFormat.Csv, true, "Deans Foods EDI 810 variant (Qty x UnitPrice line-amount fill). Ported reference parser."),
            P(FileParserIdentifier.InvoiceHCSG, "InvoiceHCSG", ParserFamily.FlatFile, DocFormat.Csv, true, "HCSG grouped-CSV invoice with payment addresses. Ported reference parser."),
            P(FileParserIdentifier.InvoiceBix, "InvoiceBix", ParserFamily.FlatFile, DocFormat.Xlsx, false, "Bix Excel/CSV invoice."),
            P(FileParserIdentifier.InvoiceSMS, "InvoiceSMS", ParserFamily.FlatFile, DocFormat.Csv, true, "SMS fixed-width H/D/S record invoice. Ported reference parser."),
            P(FileParserIdentifier.InvoiceBeshetIdentifier, "InvoiceBeshet", ParserFamily.FlatFile, DocFormat.Csv, true, "Beshet comma-delimited invoice. Ported reference parser."),
            P(FileParserIdentifier.InvoiceCochran, "InvoiceCochran", ParserFamily.FlatFile, DocFormat.Csv, true, "Cochran grouped-CSV invoice. Ported reference parser."),
            P(FileParserIdentifier.InvoiceMersi, "InvoiceMersi", ParserFamily.FlatFile, DocFormat.Csv, true, "Mersi grouped-CSV invoice. Ported reference parser."),
            P(FileParserIdentifier.InvoiceRonbar, "InvoiceRonbar", ParserFamily.FlatFile, DocFormat.Csv, true, "Ronbar grouped-CSV invoice. Ported reference parser."),
            P(FileParserIdentifier.InvoiceOCE, "InvoiceOCE", ParserFamily.FlatFile, DocFormat.Csv, true, "OCE grouped-CSV invoice. Ported reference parser."),
            P(FileParserIdentifier.InvoiceGFSImportCSV, "InvoiceGFSImportCSV", ParserFamily.FlatFile, DocFormat.Csv, true, "GFS tab-delimited CSV invoice with debit-line handling. Ported reference parser."),
            P(FileParserIdentifier.InvoiceJson, "GenericInvoiceJsonParser", ParserFamily.FlatFile, DocFormat.Json, false, "Generic JSON invoice."),
            P(FileParserIdentifier.InvoicePdfReader, "InvoicePdfReader", ParserFamily.FlatFile, DocFormat.Pdf, false, "Generic PDF/XML invoice reader."),
            P(FileParserIdentifier.SourceTechParser, "SourceTechParser", ParserFamily.FlatFile, DocFormat.Xml, false, "SourceTech proprietary XML (not cXML)."),
            P(FileParserIdentifier.MegaDataCensusCsv, "MegaDataCensusCsv", ParserFamily.FlatFile, DocFormat.Csv, false, "MegaData census CSV."),
            P(FileParserIdentifier.DefaultCensusCsv, "DefaultCensusCsv", ParserFamily.FlatFile, DocFormat.Csv, false, "Default census CSV."),

            // ---- Price files (catalogued; not invoices) ----
            P(FileParserIdentifier.PriceAce, "PriceAce", ParserFamily.Price, DocFormat.Csv, false, "ACE price file."),
            P(FileParserIdentifier.PriceBertram, "PriceBertram", ParserFamily.Price, DocFormat.Csv, false, "Bertram price file."),
            P(FileParserIdentifier.PriceGeriatric, "PriceGeriatric", ParserFamily.Price, DocFormat.Csv, false, "Geriatric price file."),
            P(FileParserIdentifier.PriceGFS, "PriceGFS", ParserFamily.Price, DocFormat.Csv, false, "GFS price file."),
            P(FileParserIdentifier.PriceHPC, "PriceHPC", ParserFamily.Price, DocFormat.Csv, false, "HPC price file."),
            P(FileParserIdentifier.PriceHPCV2, "PriceHPCV2", ParserFamily.Price, DocFormat.Csv, false, "HPC price file v2."),
            P(FileParserIdentifier.PricePollak, "PricePollak", ParserFamily.Price, DocFormat.Csv, false, "Pollak price file."),
            P(FileParserIdentifier.PriceThurston, "PriceThurston", ParserFamily.Price, DocFormat.Csv, false, "Thurston price file."),
            P(FileParserIdentifier.PriceDuso, "PriceDuso", ParserFamily.Price, DocFormat.Csv, false, "Duso price file."),
            P(FileParserIdentifier.PriceEDI832, "PriceEDI832", ParserFamily.Price, DocFormat.Edi, false, "EDI 832 price catalog."),
            P(FileParserIdentifier.PriceEdi832CatchWeight, "PriceEdi832CatchWeight", ParserFamily.Price, DocFormat.Edi, false, "EDI 832 catch-weight price."),
            P(FileParserIdentifier.PriceEdi832FeesersCatchWeight, "PriceEdi832FeesersCatchWeight", ParserFamily.Price, DocFormat.Edi, false, "EDI 832 Feesers catch-weight price."),
            P(FileParserIdentifier.PriceUsFoods, "PriceUsFoods", ParserFamily.Price, DocFormat.Csv, false, "US Foods price file."),
            P(FileParserIdentifier.PriceIslandWholesale, "PriceIslandWholesale", ParserFamily.Price, DocFormat.Csv, false, "Island Wholesale price file."),
            P(FileParserIdentifier.PriceAceCatchWeight, "PriceAceCatchWeight", ParserFamily.Price, DocFormat.Csv, false, "ACE catch-weight price file."),
            P(FileParserIdentifier.PriceOCDefaultCSV, "PriceOCDefaultCSV", ParserFamily.Price, DocFormat.Csv, false, "OC default price CSV."),

            // ---- Confirmations / orders (catalogued; not invoices) ----
            P(FileParserIdentifier.ConfirmationEDI855, "ConfirmationEDI855", ParserFamily.Confirmation, DocFormat.Edi, false, "EDI 855 PO acknowledgment (not an invoice)."),
            P(FileParserIdentifier.ConfirmationEDI856, "ConfirmationEDI856", ParserFamily.Confirmation, DocFormat.Edi, false, "EDI 856 advance ship notice (not an invoice)."),
            P(FileParserIdentifier.ConfirmationEDI997, "ConfirmationEDI997", ParserFamily.Confirmation, DocFormat.Edi, false, "EDI 997 functional acknowledgment (not an invoice)."),
            P(FileParserIdentifier.ConfirmationNcr, "ConfirmationNcr", ParserFamily.Confirmation, DocFormat.Csv, false, "NCR confirmation."),
            P(FileParserIdentifier.CxmlOrderConfirmation, "CxmlOrderConfirmation", ParserFamily.Confirmation, DocFormat.Cxml, false, "cXML order confirmation."),
        };

        public static ParserInfo Get(FileParserIdentifier id) => All.FirstOrDefault(p => p.Id == id);

        public static IEnumerable<ParserInfo> Executable => All.Where(p => p.Executable);
        public static IEnumerable<ParserInfo> ExecutableEdi => All.Where(p => p.Executable && p.Family == ParserFamily.Edi);
        public static IEnumerable<ParserInfo> ExecutableCxml => All.Where(p => p.Executable && p.Family == ParserFamily.Cxml);

        public static int TotalCount => All.Count;
        public static int ExecutableCount => All.Count(p => p.Executable);
    }
}
