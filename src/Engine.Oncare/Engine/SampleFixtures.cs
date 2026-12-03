namespace NbOncare.Engine;

// Built-in synthetic fixtures that exercise each detector.
// EDI amount conventions (verified against the real Crest/Briggs 810 samples):
//   * IT1 unit price  -> parsed literally (TryParseToDecimal), so use a decimal point: "100.00"
//   * TXI02 tax        -> parsed literally (TryParseToDecimal); a value with no '.' is NOT scaled
//   * SAC05 / TDS01    -> implied 2 decimals (GetAmount); an integer with no '.' is divided by 100
// Field separator '*', segment terminator '~'.
public static class SampleFixtures
{
    public static IEnumerable<(string name, string content)> All()
    {
        yield return ("SAMPLE_balanced_edi810.txt", BalancedEdi);
        yield return ("SAMPLE_dropped_sac_B720.txt", DroppedSac);
        yield return ("SAMPLE_tax_100x_TXI.txt", Tax100x);
        yield return ("SAMPLE_twinmed_tax_reconcile.txt", TwinMed);
        yield return ("SAMPLE_cxml_balanced.xml", CxmlBalanced);
        yield return ("SAMPLE_cxml_outofbalance.xml", CxmlOutOfBalance);
    }

    // 1 line qty1 @100.00 => Net 100.00 ; SAC D200 shipping 5.00 ; TXI header tax 8.00
    // => Net 100 + OtherCharges 13 = Total 113.00 (TDS 11300). BALANCED.
    private const string BalancedEdi =
"ISA*00*          *00*          *ZZ*SENDER         *ZZ*RECEIVER       *260101*1200*U*00401*000000001*0*P*>~" +
"GS*IN*SENDER*RECEIVER*20260101*1200*1*X*004010~" +
"ST*810*0001~" +
"BIG*20260101*INV1001*20260101*PO5001***DI~" +
"N1*ST*CREST FACILITY A*92*ACC100~" +
"IT1*1*1*EA*100.00**VP*ITEM1~" +
"PID*F****Widget A~" +
"SAC*C*D200***500~" +
"TXI*ST*8.00~" +
"TDS*11300~" +
"CTT*1~" +
"SE*10*0001~";

    // Line 100.00 + recognized shipping D200 5.00; B720 (Cooperative Advertising) 10.00
    // is UNRECOGNIZED -> dropped. Vendor TDS includes it (115.00) => OUT OF BALANCE by 10.00.
    private const string DroppedSac =
"ISA*00*          *00*          *ZZ*SENDER         *ZZ*RECEIVER       *260101*1200*U*00401*000000002*0*P*>~" +
"GS*IN*SENDER*RECEIVER*20260101*1200*2*X*004010~" +
"ST*810*0002~" +
"BIG*20260101*INV1002*20260101*PO5002***DI~" +
"N1*ST*LORIEN HEALTH*92*ACC200~" +
"IT1*1*1*EA*100.00**VP*ITEM2~" +
"SAC*C*D200***500~" +
"SAC*C*B720***1000~" +
"TDS*11500~" +
"CTT*1~" +
"SE*9*0002~";

    // Vendor sends TXI tax as "800" with no decimal point. TXI02 is parsed literally
    // (800.00) instead of 8.00 -> the silent 100x bug; invoice is wildly over-balanced.
    private const string Tax100x =
"ISA*00*          *00*          *ZZ*SENDER         *ZZ*RECEIVER       *260101*1200*U*00401*000000003*0*P*>~" +
"GS*IN*SENDER*RECEIVER*20260101*1200*3*X*004010~" +
"ST*810*0003~" +
"BIG*20260101*INV1003*20260101*PO5003***DI~" +
"N1*ST*PARAMOUNT CARE*92*ACC300~" +
"IT1*1*1*EA*100.00**VP*ITEM3~" +
"TXI*ST*800~" +
"TDS*10800~" +
"CTT*1~" +
"SE*8*0003~";

    // TwinMed tax-reconciliation family (the dominant staging signature in the write-up).
    // 2 lines @50.00 => Net 100.00; line tax 8.00; a separate header tax 8.00. TwinMed's
    // override books an "Addon Tax Difference", leaving the invoice out of balance by the
    // tax gap vs vendor Total 108.00 -> a genuine small-variance TwinMed defect row.
    private const string TwinMed =
"ISA*00*          *00*          *ZZ*TWINMED        *ZZ*RECEIVER       *260101*1200*U*00401*000000004*0*P*>~" +
"GS*IN*TWINMED*RECEIVER*20260101*1200*4*X*004010~" +
"ST*810*0004~" +
"BIG*20260101*TM-77001*20260101*PO5004***DI~" +
"N1*ST*BEECAN HEALTHCARE*92*ACC400~" +
"IT1*1*1*EA*50.00**VP*ITEMT1~" +
"TXI*ST*4.00~" +
"IT1*2*1*EA*50.00**VP*ITEMT2~" +
"TXI*ST*4.00~" +
"TXI*ST*8.00~" +
"TDS*10800~" +
"CTT*2~" +
"SE*12*0004~";

    // cXML: Net 50 + Tax 4 + Shipping 6 = Total 60 (GrossAmount). Base reads NetAmount-first
    // for total; here NetAmount(summary) is absent so it falls to GrossAmount 60. BALANCED.
    private const string CxmlBalanced =
@"<?xml version=""1.0"" encoding=""UTF-8""?>
<cXML>
  <Request>
    <InvoiceDetailRequest>
      <InvoiceDetailRequestHeader invoiceID=""CX-900001"" purpose=""standard"" invoiceDate=""2026-01-01T12:00:00+00:00"">
        <InvoicePartner>
          <Contact role=""shipTo"" addressID=""CXACC01"">
            <Name xml:lang=""en"">Northwood Facility</Name>
          </Contact>
        </InvoicePartner>
        <InvoiceDetailOrderInfo>
          <OrderReference orderID=""POCX01"" />
        </InvoiceDetailOrderInfo>
      </InvoiceDetailRequestHeader>
      <InvoiceDetailOrder>
        <InvoiceDetailItem quantity=""2"" invoiceLineNumber=""1"">
          <UnitOfMeasure>EA</UnitOfMeasure>
          <UnitPrice><Money currency=""USD"">25.00</Money></UnitPrice>
          <InvoiceDetailItemReference lineNumber=""1"">
            <ItemID><SupplierPartID>CXITEM1</SupplierPartID></ItemID>
            <Description xml:lang=""en"">cXML Widget</Description>
          </InvoiceDetailItemReference>
          <SubtotalAmount><Money currency=""USD"">50.00</Money></SubtotalAmount>
        </InvoiceDetailItem>
      </InvoiceDetailOrder>
      <InvoiceDetailSummary>
        <SubtotalAmount><Money currency=""USD"">50.00</Money></SubtotalAmount>
        <Tax><Money currency=""USD"">4.00</Money></Tax>
        <ShippingAmount><Money currency=""USD"">6.00</Money></ShippingAmount>
        <GrossAmount><Money currency=""USD"">60.00</Money></GrossAmount>
      </InvoiceDetailSummary>
    </InvoiceDetailRequest>
  </Request>
</cXML>";

    // cXML out-of-balance: summary omits Tax, but the vendor GrossAmount includes it.
    // Net 50 + Shipping 6 = 56 vs vendor Total 60 => OUT OF BALANCE by 4.00 (dropped tax).
    private const string CxmlOutOfBalance =
@"<?xml version=""1.0"" encoding=""UTF-8""?>
<cXML>
  <Request>
    <InvoiceDetailRequest>
      <InvoiceDetailRequestHeader invoiceID=""CX-900002"" purpose=""standard"" invoiceDate=""2026-01-02T12:00:00+00:00"">
        <InvoicePartner>
          <Contact role=""shipTo"" addressID=""CXACC02"">
            <Name xml:lang=""en"">Lionstone Care</Name>
          </Contact>
        </InvoicePartner>
        <InvoiceDetailOrderInfo>
          <OrderReference orderID=""POCX02"" />
        </InvoiceDetailOrderInfo>
      </InvoiceDetailRequestHeader>
      <InvoiceDetailOrder>
        <InvoiceDetailItem quantity=""1"" invoiceLineNumber=""1"">
          <UnitOfMeasure>EA</UnitOfMeasure>
          <UnitPrice><Money currency=""USD"">50.00</Money></UnitPrice>
          <InvoiceDetailItemReference lineNumber=""1"">
            <ItemID><SupplierPartID>CXITEM2</SupplierPartID></ItemID>
            <Description xml:lang=""en"">cXML Widget 2</Description>
          </InvoiceDetailItemReference>
          <SubtotalAmount><Money currency=""USD"">50.00</Money></SubtotalAmount>
        </InvoiceDetailItem>
      </InvoiceDetailOrder>
      <InvoiceDetailSummary>
        <SubtotalAmount><Money currency=""USD"">50.00</Money></SubtotalAmount>
        <ShippingAmount><Money currency=""USD"">6.00</Money></ShippingAmount>
        <GrossAmount><Money currency=""USD"">60.00</Money></GrossAmount>
      </InvoiceDetailSummary>
    </InvoiceDetailRequest>
  </Request>
</cXML>";
}
