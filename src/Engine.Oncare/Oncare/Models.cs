using System;
using System.Collections.Generic;
using System.Linq;
using NbOncare.Oncare.Types;

// Slimmed, self-contained port of the Oncare.Objects invoice models.
// Only the members the parsers actually read/write are retained; field names and
// types match the originals exactly so the ported parser logic is byte-identical.
namespace NbOncare.Oncare.Models
{
    public class InvoiceModel
    {
        public int? InvoiceId { get; set; }
        public int? CustomerId { get; set; }
        public string InvoiceNumber { get; set; }
        public string PoNumber { get; set; }
        public bool? IsCredit { get; set; }
        public DateTime? InvoiceDate { get; set; }
        public DateTime? DueDate { get; set; }
        // Used by HCSG (invoice "from" date) and SMS (ship/received date).
        public DateTime? CreatedDatetime { get; set; }
        public DateTime? ReceivedDatetime { get; set; }
        public string AccountNumber { get; set; }
        public string FacilityName { get; set; }
        public string CustomerName { get; set; }
        public decimal? NetAmount { get; set; }
        public decimal? OtherChargesAmount { get; set; }
        public decimal? TotalAmount { get; set; }
        public string Description { get; set; }
        public string IntegrationIdentifier { get; set; }
        public int? VendorId { get; set; }
        public string VendorName { get; set; }
    }

    // Minimal payment-address model used by some reference (flat-file) parsers.
    public class FacilityAddressModel
    {
        public string AddressName { get; set; }
        public string AddressLine1 { get; set; }
        public string AddressLine2 { get; set; }
        public string City { get; set; }
        public string State { get; set; }
        public string Zip { get; set; }
    }

    public class InvoiceDetailModel
    {
        public short LineNumber { get; set; }
        public int? InvoiceId { get; set; }
        public string VendorItemId { get; set; }
        public string VendorItemName { get; set; }
        public decimal? Quantity { get; set; }
        public decimal? CatchWeight { get; set; }
        public string Uom { get; set; }
        public decimal? UnitPrice { get; set; }
        public decimal? LineAmount { get; set; }
        // GL code captured per line by AperionCcStatement.
        public string LineGLCode { get; set; }
    }

    public class InvoiceAddonModel
    {
        public int CustomerId { get; set; }
        public int? InvoiceAddonId { get; set; }
        public int InvoiceId { get; set; }
        public int? InvoiceDetailId { get; set; }
        public int AddonTypeId { get; set; }
        public int AddonSubTypeId { get; set; }
        public decimal Amount { get; set; }
        public string Description { get; set; }
        public bool IgnoreOnGlCoding { get; set; }
    }

    public class InvoiceCustomFieldModel
    {
        public CustomFieldType CustomFieldTypeId { get; set; }
        public string Value { get; set; }
    }
}

namespace NbOncare.Oncare.ViewModels
{
    using NbOncare.Oncare.Models;

    public class InvoiceDetailViewModel
    {
        public InvoiceDetailModel InvoiceDetail { get; set; }
        public List<InvoiceAddonModel> Addons { get; set; }
        public IEnumerable<InvoiceCustomFieldModel> CustomFields { get; set; }

        public InvoiceDetailViewModel()
        {
            InvoiceDetail = new InvoiceDetailModel();
            Addons = new List<InvoiceAddonModel>();
            CustomFields = new List<InvoiceCustomFieldModel>();
        }
    }

    public class InvoiceViewModel
    {
        public InvoiceModel Invoice { get; set; }
        public List<InvoiceAddonModel> Addons { get; set; }
        public List<InvoiceDetailViewModel> Lines { get; set; }
        public InvoiceParserValidationResult? ParserValidationResult { get; set; }
        public string Content { get; set; }
        public string FileType { get; set; }
        public List<FacilityAddressModel> PaymentAddresses { get; set; }

        public InvoiceViewModel()
        {
            Invoice = new InvoiceModel();
            Addons = new List<InvoiceAddonModel>();
            Lines = new List<InvoiceDetailViewModel>();
            PaymentAddresses = new List<FacilityAddressModel>();
        }
    }
}
