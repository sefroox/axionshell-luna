/**
 * ZUGFeRD / Factur-X XML Generator
 * Generiert XML nach ZUGFeRD 2.1 / Factur-X 1.0 Standard (BASIC Profil)
 * 
 * Unterstützt:
 * - B2B Rechnungen
 * - B2G Rechnungen (XRechnung-kompatibel)
 * - Teilrechnungen
 * - Schlussrechnungen
 */

const { PDFDocument, PDFName, PDFHexString, PDFString, AFRelationship } = require('pdf-lib');
const fs = require('fs');

// ============================================
// HELPER FUNCTIONS
// ============================================

const escapeXml = (str) => {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
};

const formatDate = (dateStr) => {
  if (!dateStr) return '';
  // Convert YYYY-MM-DD to YYYYMMDD
  return dateStr.replace(/-/g, '');
};

const formatDateDash = (dateStr) => {
  if (!dateStr) return '';
  // Ensure YYYY-MM-DD format
  if (dateStr.includes('-')) return dateStr;
  // Convert YYYYMMDD to YYYY-MM-DD
  return `${dateStr.slice(0,4)}-${dateStr.slice(4,6)}-${dateStr.slice(6,8)}`;
};

const formatAmount = (num) => {
  if (num === null || num === undefined) return '0.00';
  return Number(num).toFixed(2);
};

// ============================================
// ZUGFERD XML GENERATOR
// ============================================

/**
 * Generiert ZUGFeRD 2.1 / Factur-X XML
 * @param {Object} invoice - Rechnungsdaten
 * @param {Object} settings - Firmeneinstellungen
 * @returns {string} XML String
 */
const generateZugferdXML = (invoice, settings) => {
  const now = new Date();
  const invoiceDate = invoice.date || now.toISOString().split('T')[0];
  const dueDate = invoice.dueDate || invoice.paymentDueDate;
  
  // Beträge berechnen
  const netAmount = Number(invoice.netAmount || invoice.totalNet || 0);
  const taxAmount = Number(invoice.taxAmount || 0);
  const grossAmount = Number(invoice.grossAmount || invoice.totalGross || netAmount + taxAmount);
  const taxRate = Number(invoice.taxRate != null ? invoice.taxRate : 20);
  
  // Rechnungstyp-Code (380 = Rechnung, 381 = Gutschrift, 384 = Korrektur)
  let typeCode = '380';
  if (invoice.type === 'credit' || invoice.isCredit) typeCode = '381';
  if (invoice.type === 'correction') typeCode = '384';
  
  // Währung
  const currency = invoice.currency || settings.currency || 'EUR';
  
  // Zahlungsbedingungen
  const paymentTerms = invoice.paymentTerms || settings.paymentTerms || '14 Tage netto';
  
  // XML Namespaces
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rsm:CrossIndustryInvoice xmlns:rsm="urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100"
    xmlns:qdt="urn:un:unece:uncefact:data:standard:QualifiedDataType:100"
    xmlns:ram="urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100"
    xmlns:xs="http://www.w3.org/2001/XMLSchema"
    xmlns:udt="urn:un:unece:uncefact:data:standard:UnqualifiedDataType:100">
    
  <!-- Context: ZUGFeRD 2.1 BASIC -->
  <rsm:ExchangedDocumentContext>
    <ram:GuidelineSpecifiedDocumentContextParameter>
      <ram:ID>urn:factur-x.eu:1p0:basic</ram:ID>
    </ram:GuidelineSpecifiedDocumentContextParameter>
  </rsm:ExchangedDocumentContext>
  
  <!-- Document Header -->
  <rsm:ExchangedDocument>
    <ram:ID>${escapeXml(invoice.number)}</ram:ID>
    <ram:TypeCode>${typeCode}</ram:TypeCode>
    <ram:IssueDateTime>
      <udt:DateTimeString format="102">${formatDate(invoiceDate)}</udt:DateTimeString>
    </ram:IssueDateTime>
    ${invoice.notes ? `<ram:IncludedNote><ram:Content>${escapeXml(invoice.notes)}</ram:Content></ram:IncludedNote>` : ''}
  </rsm:ExchangedDocument>
  
  <!-- Supply Chain Trade Transaction -->
  <rsm:SupplyChainTradeTransaction>
    
    <!-- Line Items -->
    ${generateLineItems(invoice, currency)}
    
    <!-- Trade Agreement (Seller & Buyer) -->
    <ram:ApplicableHeaderTradeAgreement>
      
      <!-- Seller (Our Company) -->
      <ram:SellerTradeParty>
        <ram:Name>${escapeXml(settings.companyName || 'Firma')}</ram:Name>
        ${settings.uid ? `<ram:SpecifiedLegalOrganization><ram:ID schemeID="0204">${escapeXml(settings.uid)}</ram:ID></ram:SpecifiedLegalOrganization>` : ''}
        <ram:PostalTradeAddress>
          <ram:PostcodeCode>${escapeXml(settings.zip || settings.plz || '')}</ram:PostcodeCode>
          <ram:LineOne>${escapeXml(settings.street || settings.address || '')}</ram:LineOne>
          <ram:CityName>${escapeXml(settings.city || settings.ort || '')}</ram:CityName>
          <ram:CountryID>${escapeXml(settings.country || settings.land || 'AT')}</ram:CountryID>
        </ram:PostalTradeAddress>
        ${settings.email ? `<ram:URIUniversalCommunication><ram:URIID schemeID="EM">${escapeXml(settings.email)}</ram:URIID></ram:URIUniversalCommunication>` : ''}
        ${settings.uid ? `<ram:SpecifiedTaxRegistration><ram:ID schemeID="VA">${escapeXml(settings.uid)}</ram:ID></ram:SpecifiedTaxRegistration>` : ''}
      </ram:SellerTradeParty>
      
      <!-- Buyer (Customer) -->
      <ram:BuyerTradeParty>
        <ram:Name>${escapeXml(invoice.customerName || invoice.customer || 'Kunde')}</ram:Name>
        ${invoice.customerUid ? `<ram:SpecifiedLegalOrganization><ram:ID schemeID="0204">${escapeXml(invoice.customerUid)}</ram:ID></ram:SpecifiedLegalOrganization>` : ''}
        <ram:PostalTradeAddress>
          ${invoice.customerZip ? `<ram:PostcodeCode>${escapeXml(invoice.customerZip)}</ram:PostcodeCode>` : ''}
          <ram:LineOne>${escapeXml(invoice.customerAddress || invoice.customerStreet || '')}</ram:LineOne>
          ${invoice.customerCity ? `<ram:CityName>${escapeXml(invoice.customerCity)}</ram:CityName>` : ''}
          <ram:CountryID>${escapeXml(invoice.customerCountry || 'AT')}</ram:CountryID>
        </ram:PostalTradeAddress>
        ${invoice.customerEmail ? `<ram:URIUniversalCommunication><ram:URIID schemeID="EM">${escapeXml(invoice.customerEmail)}</ram:URIID></ram:URIUniversalCommunication>` : ''}
        ${invoice.customerUid ? `<ram:SpecifiedTaxRegistration><ram:ID schemeID="VA">${escapeXml(invoice.customerUid)}</ram:ID></ram:SpecifiedTaxRegistration>` : ''}
      </ram:BuyerTradeParty>
      
      ${invoice.projectId ? `<ram:BuyerOrderReferencedDocument><ram:IssuerAssignedID>${escapeXml(invoice.orderNumber || invoice.projectId)}</ram:IssuerAssignedID></ram:BuyerOrderReferencedDocument>` : ''}
      
    </ram:ApplicableHeaderTradeAgreement>
    
    <!-- Trade Delivery -->
    <ram:ApplicableHeaderTradeDelivery>
      <ram:ActualDeliverySupplyChainEvent>
        <ram:OccurrenceDateTime>
          <udt:DateTimeString format="102">${formatDate(invoice.deliveryDate || invoiceDate)}</udt:DateTimeString>
        </ram:OccurrenceDateTime>
      </ram:ActualDeliverySupplyChainEvent>
    </ram:ApplicableHeaderTradeDelivery>
    
    <!-- Trade Settlement (Payment) -->
    <ram:ApplicableHeaderTradeSettlement>
      <ram:InvoiceCurrencyCode>${currency}</ram:InvoiceCurrencyCode>
      
      <!-- Payment Means (Bank Transfer) -->
      <ram:SpecifiedTradeSettlementPaymentMeans>
        <ram:TypeCode>58</ram:TypeCode>
        ${settings.iban ? `
        <ram:PayeePartyCreditorFinancialAccount>
          <ram:IBANID>${escapeXml(settings.iban.replace(/\s/g, ''))}</ram:IBANID>
          ${settings.accountHolder ? `<ram:AccountName>${escapeXml(settings.accountHolder)}</ram:AccountName>` : ''}
        </ram:PayeePartyCreditorFinancialAccount>
        ${settings.bic ? `
        <ram:PayeeSpecifiedCreditorFinancialInstitution>
          <ram:BICID>${escapeXml(settings.bic)}</ram:BICID>
          ${settings.bankName ? `<ram:Name>${escapeXml(settings.bankName)}</ram:Name>` : ''}
        </ram:PayeeSpecifiedCreditorFinancialInstitution>` : ''}` : ''}
      </ram:SpecifiedTradeSettlementPaymentMeans>
      
      <!-- Tax Summary -->
      <ram:ApplicableTradeTax>
        <ram:CalculatedAmount>${formatAmount(taxAmount)}</ram:CalculatedAmount>
        <ram:TypeCode>VAT</ram:TypeCode>
        <ram:BasisAmount>${formatAmount(netAmount)}</ram:BasisAmount>
        <ram:CategoryCode>S</ram:CategoryCode>
        <ram:RateApplicablePercent>${formatAmount(taxRate)}</ram:RateApplicablePercent>
      </ram:ApplicableTradeTax>
      
      <!-- Payment Terms -->
      <ram:SpecifiedTradePaymentTerms>
        <ram:Description>${escapeXml(paymentTerms)}</ram:Description>
        ${dueDate ? `<ram:DueDateDateTime><udt:DateTimeString format="102">${formatDate(dueDate)}</udt:DateTimeString></ram:DueDateDateTime>` : ''}
      </ram:SpecifiedTradePaymentTerms>
      
      <!-- Monetary Summary -->
      <ram:SpecifiedTradeSettlementHeaderMonetarySummation>
        <ram:LineTotalAmount>${formatAmount(netAmount)}</ram:LineTotalAmount>
        <ram:TaxBasisTotalAmount>${formatAmount(netAmount)}</ram:TaxBasisTotalAmount>
        <ram:TaxTotalAmount currencyID="${currency}">${formatAmount(taxAmount)}</ram:TaxTotalAmount>
        <ram:GrandTotalAmount>${formatAmount(grossAmount)}</ram:GrandTotalAmount>
        <ram:DuePayableAmount>${formatAmount(grossAmount)}</ram:DuePayableAmount>
      </ram:SpecifiedTradeSettlementHeaderMonetarySummation>
      
    </ram:ApplicableHeaderTradeSettlement>
    
  </rsm:SupplyChainTradeTransaction>
  
</rsm:CrossIndustryInvoice>`;

  return xml;
};

/**
 * Generiert Line Items XML
 */
const generateLineItems = (invoice, currency) => {
  const items = invoice.items || [];
  
  if (items.length === 0) {
    // Fallback: Eine Position mit Gesamtbetrag
    const net = Number(invoice.netAmount || invoice.totalNet || invoice.grossAmount || 0);
    const taxRate = Number(invoice.taxRate != null ? invoice.taxRate : 20);
    return `
    <ram:IncludedSupplyChainTradeLineItem>
      <ram:AssociatedDocumentLineDocument>
        <ram:LineID>1</ram:LineID>
      </ram:AssociatedDocumentLineDocument>
      <ram:SpecifiedTradeProduct>
        <ram:Name>${escapeXml(invoice.description || invoice.subject || 'Dienstleistung')}</ram:Name>
      </ram:SpecifiedTradeProduct>
      <ram:SpecifiedLineTradeAgreement>
        <ram:NetPriceProductTradePrice>
          <ram:ChargeAmount>${formatAmount(net)}</ram:ChargeAmount>
        </ram:NetPriceProductTradePrice>
      </ram:SpecifiedLineTradeAgreement>
      <ram:SpecifiedLineTradeDelivery>
        <ram:BilledQuantity unitCode="C62">1</ram:BilledQuantity>
      </ram:SpecifiedLineTradeDelivery>
      <ram:SpecifiedLineTradeSettlement>
        <ram:ApplicableTradeTax>
          <ram:TypeCode>VAT</ram:TypeCode>
          <ram:CategoryCode>S</ram:CategoryCode>
          <ram:RateApplicablePercent>${formatAmount(taxRate)}</ram:RateApplicablePercent>
        </ram:ApplicableTradeTax>
        <ram:SpecifiedTradeSettlementLineMonetarySummation>
          <ram:LineTotalAmount>${formatAmount(net)}</ram:LineTotalAmount>
        </ram:SpecifiedTradeSettlementLineMonetarySummation>
      </ram:SpecifiedLineTradeSettlement>
    </ram:IncludedSupplyChainTradeLineItem>`;
  }
  
  // Mehrere Positionen
  return items.map((item, index) => {
    const quantity = Number(item.quantity || item.amount || 1);
    const unitPrice = Number(item.unitPrice || item.price || 0);
    const lineNet = Number(item.total || item.totalNet || (quantity * unitPrice));
    const taxRate = Number(item.taxRate != null ? item.taxRate : (item.vatRate != null ? item.vatRate : (invoice.taxRate != null ? invoice.taxRate : 20)));
    
    // Unit Code mapping
    const unitCodes = {
      'Stück': 'C62', 'stück': 'C62', 'Stk': 'C62', 'stk': 'C62',
      'Stunden': 'HUR', 'stunden': 'HUR', 'h': 'HUR', 'Std': 'HUR',
      'Tage': 'DAY', 'tage': 'DAY', 'Tag': 'DAY',
      'Pauschal': 'C62', 'pauschal': 'C62', 'pausch': 'C62',
      'kg': 'KGM', 'Kg': 'KGM', 'KG': 'KGM',
      'm': 'MTR', 'Meter': 'MTR', 'meter': 'MTR',
      'm²': 'MTK', 'qm': 'MTK',
      'Liter': 'LTR', 'liter': 'LTR', 'l': 'LTR'
    };
    const unitCode = unitCodes[item.unit] || 'C62';
    
    return `
    <ram:IncludedSupplyChainTradeLineItem>
      <ram:AssociatedDocumentLineDocument>
        <ram:LineID>${index + 1}</ram:LineID>
      </ram:AssociatedDocumentLineDocument>
      <ram:SpecifiedTradeProduct>
        ${item.articleNumber ? `<ram:GlobalID schemeID="0160">${escapeXml(item.articleNumber)}</ram:GlobalID>` : ''}
        <ram:Name>${escapeXml(item.description || item.title || item.name || 'Position')}</ram:Name>
        ${item.details ? `<ram:Description>${escapeXml(item.details)}</ram:Description>` : ''}
      </ram:SpecifiedTradeProduct>
      <ram:SpecifiedLineTradeAgreement>
        <ram:NetPriceProductTradePrice>
          <ram:ChargeAmount>${formatAmount(unitPrice)}</ram:ChargeAmount>
        </ram:NetPriceProductTradePrice>
      </ram:SpecifiedLineTradeAgreement>
      <ram:SpecifiedLineTradeDelivery>
        <ram:BilledQuantity unitCode="${unitCode}">${formatAmount(quantity)}</ram:BilledQuantity>
      </ram:SpecifiedLineTradeDelivery>
      <ram:SpecifiedLineTradeSettlement>
        <ram:ApplicableTradeTax>
          <ram:TypeCode>VAT</ram:TypeCode>
          <ram:CategoryCode>S</ram:CategoryCode>
          <ram:RateApplicablePercent>${formatAmount(taxRate)}</ram:RateApplicablePercent>
        </ram:ApplicableTradeTax>
        <ram:SpecifiedTradeSettlementLineMonetarySummation>
          <ram:LineTotalAmount>${formatAmount(lineNet)}</ram:LineTotalAmount>
        </ram:SpecifiedTradeSettlementLineMonetarySummation>
      </ram:SpecifiedLineTradeSettlement>
    </ram:IncludedSupplyChainTradeLineItem>`;
  }).join('\n');
};

// ============================================
// PDF WITH EMBEDDED XML (ZUGFeRD/Factur-X)
// ============================================

/**
 * Bettet ZUGFeRD XML in ein bestehendes PDF ein
 * @param {Buffer} pdfBuffer - Bestehendes PDF als Buffer
 * @param {string} xmlContent - ZUGFeRD XML String
 * @returns {Promise<Buffer>} PDF mit eingebettetem XML
 */
const embedXmlInPdf = async (pdfBuffer, xmlContent) => {
  try {
    const pdfDoc = await PDFDocument.load(pdfBuffer, { 
      ignoreEncryption: true,
      updateMetadata: false 
    });
    
    // XML als Attachment hinzufügen
    const xmlBytes = Buffer.from(xmlContent, 'utf-8');
    
    // Factur-X/ZUGFeRD Attachment Name
    const attachmentName = 'factur-x.xml';
    
    // Attachment hinzufügen mit AFRelationship
    await pdfDoc.attach(xmlBytes, attachmentName, {
      mimeType: 'application/xml',
      description: 'ZUGFeRD/Factur-X Invoice Data',
      creationDate: new Date(),
      modificationDate: new Date(),
      afRelationship: AFRelationship.Data
    });
    
    // Metadata aktualisieren für ZUGFeRD-Konformität
    pdfDoc.setTitle(pdfDoc.getTitle() || 'Rechnung');
    pdfDoc.setSubject('ZUGFeRD/Factur-X Invoice');
    pdfDoc.setKeywords(['ZUGFeRD', 'Factur-X', 'Invoice', 'Rechnung']);
    pdfDoc.setProducer('Luna ERP - ZUGFeRD Generator');
    pdfDoc.setCreator('Luna ERP');
    
    // PDF speichern
    const pdfBytes = await pdfDoc.save();
    return Buffer.from(pdfBytes);
    
  } catch (error) {
    console.error('❌ Fehler beim Einbetten von XML in PDF:', error);
    throw error;
  }
};

/**
 * Generiert komplettes ZUGFeRD PDF mit eingebettetem XML
 * Verwendet ein extern generiertes PDF und fügt XML hinzu
 */
const generateZugferdPdf = async (pdfBuffer, invoice, settings) => {
  // 1. XML generieren
  const xmlContent = generateZugferdXML(invoice, settings);
  
  // 2. XML in PDF einbetten
  const zugferdPdf = await embedXmlInPdf(pdfBuffer, xmlContent);
  
  console.log(`✅ ZUGFeRD PDF erstellt für Rechnung ${invoice.number}`);
  
  return {
    pdf: zugferdPdf,
    xml: xmlContent
  };
};

// ============================================
// EXPORTS
// ============================================

module.exports = {
  generateZugferdXML,
  embedXmlInPdf,
  generateZugferdPdf,
  escapeXml,
  formatDate,
  formatAmount
};
