using System;
using System.Collections.Generic;
using NbOncare.Oncare.Types;

// Maps FileParserIdentifier enum -> parser implementation.
// Mirrors Oncare.Business InvoiceImportFactory for the EDI 810 and cXML families.
namespace NbOncare.Oncare.InvoiceImport
{
    public static class InvoiceImportFactory
    {
        public static IInvoiceImport Create(FileParserIdentifier parser, int? decimalPoints = null)
        {
            switch (parser)
            {
                // EDI 810 family
                case FileParserIdentifier.InvoiceEdi810:
                    return new Edi810InvoiceImport();
                case FileParserIdentifier.InvoiceEdi810Discount:
                    return new Edi810InvoiceDiscount();
                case FileParserIdentifier.InvoiceEdi810Identifier:
                    return new Edi810InvoiceIdentifierImport();
                case FileParserIdentifier.InvoiceEdi810DecimalPoints:
                    return new Edi810InvoiceImport_DecimalPoints(decimalPoints);
                case FileParserIdentifier.InvoiceEdi810SupplyLine:
                    return new Edi810SupplyLineInvoiceImport();
                case FileParserIdentifier.InvoiceTwinmed:
                    return new TwinmedEdiInvoiceImport();
                case FileParserIdentifier.InvoiceTwinmedEdiIdentifier:
                    return new TwinmedEdiInvoiceIdentifierImport();
                case FileParserIdentifier.InvoiceBriggs:
                    return new BriggsInvoiceImport();
                case FileParserIdentifier.InvoiceProfessionalMedical:
                    return new ProfessionalMedicalInvoiceImport();

                // cXML family
                case FileParserIdentifier.InvoiceCxml:
                    return new CXmlInvoiceImport();
                case FileParserIdentifier.CXMLIgnoreLineAddons:
                    return new CXmIgnoreLineAddons();
                case FileParserIdentifier.CxmlRemoveAddons:
                    return new CxmlRemoveAddons();
                case FileParserIdentifier.InvoiceAmazonCxml:
                    return new InvoiceAmazonCxml();
                case FileParserIdentifier.CXmlInvoiceImportMaven:
                    return new CXmlInvoiceImportMaven();
                case FileParserIdentifier.CxmlInvoiceGrainger:
                    return new GraingerInvoiceImport();
                case FileParserIdentifier.InvoiceMcKesson:
                    return new McKessonInvoiceImport();
                case FileParserIdentifier.InvoiceClark:
                    return new ClarkInvoiceImport();
                case FileParserIdentifier.InvoiceMedline:
                    return new MedlineInvoiceImport();
                case FileParserIdentifier.InvoiceStaples:
                    return new StaplesInvoiceImport();
                case FileParserIdentifier.InvoiceWBMason:
                    return new WBMasonInvoiceImport();
                case FileParserIdentifier.InvoiceCxmlDirectSupply:
                    return new InvoiceCxmlDirectSupply();

                // Reference (flat-file / CSV) family — used by the PCU page.
                case FileParserIdentifier.InvoiceDuso:
                    return new DusoInvoiceImport();
                case FileParserIdentifier.InvoiceReadTab:
                    return new ReadTabDelimitedInvoiceImport();
                case FileParserIdentifier.InvoiceAce:
                    return new AceInvoiceImport();
                case FileParserIdentifier.InvoiceBertram:
                    return new BertramInvoiceImport();
                case FileParserIdentifier.InvoiceUsFoods:
                    return new UsFoodsInvoiceImport();
                case FileParserIdentifier.InvoiceHpc:
                    return new HpcInvoiceImport();
                case FileParserIdentifier.InvoiceGFSImportCSV:
                    return new GFSInvoiceImport();
                case FileParserIdentifier.InvoiceBeshetIdentifier:
                    return new BeshetInvoiceImport();
                case FileParserIdentifier.InvoiceEcosound:
                    return new EcosoundInvoiceImport();
                case FileParserIdentifier.InvoiceCochran:
                    return new CochranInvoiceImport();
                case FileParserIdentifier.InvoiceTriState:
                    return new TriStateInvoiceImport();
                case FileParserIdentifier.InvoiceMersi:
                    return new MersiInvoiceImport();
                case FileParserIdentifier.InvoiceRonbar:
                    return new RonbarInvoiceImport();
                case FileParserIdentifier.InvoiceOCE:
                    return new OCEInvoiceImport();
                case FileParserIdentifier.InvoiceDeansFoods:
                    return new DeansFoodsInvoiceImport();
                case FileParserIdentifier.InvoiceHCSG:
                    return new HCSGInvoiceImport();
                case FileParserIdentifier.InvoiceSMS:
                    return new SMSInvoiceImport();
                case FileParserIdentifier.InvoiceAperionCcStatement:
                    return new AperionCcStatementInvoiceImport();

                default:
                    throw new NotSupportedException($"Parser {parser} is not supported by the harness yet.");
            }
        }

        // Parsers the harness can currently run, grouped for the UI.
        public static readonly IReadOnlyList<FileParserIdentifier> EdiParsers = new[]
        {
            FileParserIdentifier.InvoiceEdi810,
            FileParserIdentifier.InvoiceEdi810Discount,
            FileParserIdentifier.InvoiceEdi810Identifier,
            FileParserIdentifier.InvoiceEdi810DecimalPoints,
            FileParserIdentifier.InvoiceEdi810SupplyLine,
            FileParserIdentifier.InvoiceTwinmed,
            FileParserIdentifier.InvoiceTwinmedEdiIdentifier,
            FileParserIdentifier.InvoiceBriggs,
            FileParserIdentifier.InvoiceProfessionalMedical,
        };

        public static readonly IReadOnlyList<FileParserIdentifier> CxmlParsers = new[]
        {
            FileParserIdentifier.InvoiceCxml,
            FileParserIdentifier.CXMLIgnoreLineAddons,
            FileParserIdentifier.CxmlRemoveAddons,
            FileParserIdentifier.InvoiceAmazonCxml,
            FileParserIdentifier.CXmlInvoiceImportMaven,
            FileParserIdentifier.CxmlInvoiceGrainger,
            FileParserIdentifier.InvoiceMcKesson,
            FileParserIdentifier.InvoiceClark,
            FileParserIdentifier.InvoiceMedline,
            FileParserIdentifier.InvoiceStaples,
            FileParserIdentifier.InvoiceWBMason,
            FileParserIdentifier.InvoiceCxmlDirectSupply,
        };

        // Reference (flat-file / CSV) parsers the harness can now run. Used ONLY by the
        // PCU page — deliberately NOT added to EdiParsers/CxmlParsers so the Analyze page
        // and its EDI/cXML format detection are completely unchanged.
        public static readonly IReadOnlyList<FileParserIdentifier> ReferenceParsers = new[]
        {
            FileParserIdentifier.InvoiceDuso,
            FileParserIdentifier.InvoiceReadTab,
            FileParserIdentifier.InvoiceAce,
            FileParserIdentifier.InvoiceBertram,
            FileParserIdentifier.InvoiceUsFoods,
            FileParserIdentifier.InvoiceHpc,
            FileParserIdentifier.InvoiceGFSImportCSV,
            FileParserIdentifier.InvoiceBeshetIdentifier,
            FileParserIdentifier.InvoiceEcosound,
            FileParserIdentifier.InvoiceCochran,
            FileParserIdentifier.InvoiceTriState,
            FileParserIdentifier.InvoiceMersi,
            FileParserIdentifier.InvoiceRonbar,
            FileParserIdentifier.InvoiceOCE,
            FileParserIdentifier.InvoiceDeansFoods,
            FileParserIdentifier.InvoiceHCSG,
            FileParserIdentifier.InvoiceSMS,
            FileParserIdentifier.InvoiceAperionCcStatement,
        };
    }
}
