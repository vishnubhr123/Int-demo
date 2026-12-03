// Ported verbatim from Apps.Oncare-master Oncare.Objects.Types.
// These enums drive the exact parser behaviour; values must NOT change.
namespace NbOncare.Oncare.Types
{
    public enum AddonType
    {
        Invoice = 1,
        InvoiceDetail = 2
    }

    public enum AddonSubType
    {
        None = 1,
        Tax = 2,
        ShippingCharge = 3,
        DropCharge = 4,
        BottleDeposit = 5,
        OtherCharge = 6,
        Discount = 7
    }

    public enum QualifierPriority
    {
        ST = 1,
        OB = 2,
        EN = 3,
        Lowest = 2147483647
    }

    public enum CustomFieldType
    {
        Other = 0,
        SerialNumber = 1,
    }

    public enum InvoiceParserValidationResult
    {
        OK,
        Errors
    }

    // Authoritative parser inventory — mirrors Oncare.Objects.Types.FileParserIdentifier
    // exactly. IDs are persisted downstream and must never be renumbered.
    public enum FileParserIdentifier
    {
        InvoicePdfReader = 1,
        InvoiceIit = 2,
        InvoiceUsFoods = 3,
        InvoiceEdi810 = 4,
        InvoiceReadTab = 5,
        InvoiceDuso = 6,
        InvoiceCxml = 7,
        InvoiceHpc = 8,
        PriceAce = 9,
        PriceBertram = 10,
        PriceGeriatric = 11,
        PriceGFS = 12,
        PriceHPC = 13,
        PricePollak = 14,
        PriceThurston = 15,
        PriceDuso = 16,
        PriceEDI832 = 17,
        PriceUsFoods = 18,
        InvoiceAce = 19,
        InvoiceMedline = 20,
        InvoiceMcKesson = 21,
        InvoiceTwinmed = 22,
        CxmlInvoiceGrainger = 23,
        ConfirmationEDI855 = 24,
        ConfirmationEDI856 = 25,
        ConfirmationEDI997 = 26,
        InvoiceEdi810Identifier = 27,
        InvoiceTwinmedEdiIdentifier = 28,
        PriceIslandWholesale = 29,
        InvoiceAperionCcStatement = 30,
        MegaDataCensusCsv = 31,
        CxmlOrderConfirmation = 32,
        InvoiceNcr = 33,
        PriceEdi832CatchWeight = 34,
        ConfirmationNcr = 35,
        InvoiceJson = 36,
        InvoiceWBMason = 37,
        InvoiceNcrWithMultipleInvoices = 38,
        PriceAceCatchWeight = 39,
        InvoiceStaples = 40,
        InvoiceBertram = 41,
        InvoiceEdi810SupplyLine = 42,
        PriceOCDefaultCSV = 43,
        InvoiceProfessionalMedical = 44,
        InvoicePennJersey = 45,
        EdiSplit = 46,
        InvoiceTriState = 47,
        InvoiceEcosound = 48,
        CXmlSplit = 49,
        InvoicePrairieFarms = 50,
        InvoiceClark = 51,
        InvoiceBriggs = 52,
        InvoiceDeansFoods = 53,
        EqualLinesFileSplit = 54,
        InvoiceHCSG = 55,
        InvoiceBix = 56,
        InvoiceSMS = 57,
        BixSplit = 58,
        SmsSplit = 59,
        HCSGSplit = 60,
        PrairieFarmsSplit = 61,
        PriceEdi832FeesersCatchWeight = 62,
        InvoiceBeshetIdentifier = 63,
        PriceHPCV2 = 64,
        CXMLIgnoreLineAddons = 65,
        CxmlRemoveAddons = 66,
        InvoiceEdi810Discount = 67,
        InvoiceAmazonCxml = 68,
        InvoiceGFSImportCSV = 70,
        DefaultCensusCsv = 71,
        InvoiceCxmlDirectSupply = 72,
        InvoiceEdi810DecimalPoints = 73,
        CXmlInvoiceImportMaven = 74,
        InvoiceCochran = 75,
        InvoiceMersi = 76,
        InvoiceRonbar = 77,
        InvoiceOCE = 78,
        SourceTechParser = 90,
        SourceTechSplit = 91,
    }
}
