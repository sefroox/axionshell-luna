/**
 * Invoice Templates - 5 verschiedene Rechnungsdesigns
 * Alle Templates verwenden HTML/CSS für WYSIWYG (Vorschau = Druck)
 */

import { Invoice, CompanySettings } from '../types';

// Helper: Datum formatieren
const formatDate = (dateStr: string): string => {
  if (!dateStr) return '-';
  return new Date(dateStr).toLocaleDateString('de-AT');
};

// Helper: Betrag formatieren
const formatCurrency = (amount: number): string => {
  return amount.toLocaleString('de-AT', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
};

// Helper: Einheit formatieren
const formatUnit = (unitType: string): string => {
  const units: Record<string, string> = {
    'piece': 'Stk',
    'hours': 'Std',
    'days': 'Tage',
    'flat': 'pauschal',
    'Stück': 'Stk',
    'Stunden': 'Std',
    'Tage': 'Tage',
    'Pauschale': 'pauschal'
  };
  return units[unitType] || unitType || 'Stk';
};

// Gemeinsame Styles für alle Templates
const getCommonStyles = () => `
  * { margin: 0; padding: 0; box-sizing: border-box; }
  @page { size: A4; margin: 15mm; }
  body { font-family: 'Segoe UI', Arial, sans-serif; font-size: 10pt; line-height: 1.4; color: #1e293b; }
  .page { width: 210mm; min-height: 297mm; padding: 15mm; background: white; }
  .currency { text-align: right; white-space: nowrap; }
  table { border-collapse: collapse; width: 100%; }
  @media print { .page { padding: 0; } }
`;

// ============================================
// DESIGN 1: Klassisch (Aktuelles Design)
// ============================================
export const generateTemplate1 = (invoice: Invoice, settings: CompanySettings, qrCodeDataUrl?: string): string => {
  const items = invoice.items || [];
  const netTotal = items.reduce((sum, item) => sum + (item.totalNet || 0), 0);
  const taxTotal = items.reduce((sum, item) => sum + ((item.totalGross || 0) - (item.totalNet || 0)), 0);
  const grossTotal = netTotal + taxTotal;

  return `
<!DOCTYPE html>
<html lang="de">
<head>
  <meta charset="UTF-8">
  <title>Rechnung ${invoice.number || 'Entwurf'}</title>
  <style>
    ${getCommonStyles()}
    .header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 20px; }
    .title { font-size: 28pt; font-weight: bold; color: #1e293b; }
    .logo { max-width: 120px; max-height: 50px; }
    .meta-section { display: flex; gap: 40px; margin-bottom: 25px; }
    .meta-block { flex: 1; }
    .meta-label { font-size: 8pt; color: #64748b; text-transform: uppercase; margin-bottom: 2px; }
    .meta-value { font-size: 10pt; font-weight: 600; }
    .address-block { background: #f8fafc; padding: 15px; border-radius: 6px; margin-bottom: 20px; }
    .address-label { font-size: 8pt; color: #64748b; text-transform: uppercase; margin-bottom: 5px; }
    .customer-name { font-size: 12pt; font-weight: 600; margin-bottom: 3px; }
    .intro-text { margin: 20px 0; font-style: italic; color: #475569; }
    .items-table { width: 100%; margin: 20px 0; }
    .items-table th { background: #e2e8f0; padding: 10px 8px; text-align: left; font-size: 9pt; text-transform: uppercase; color: #475569; }
    .items-table th:last-child, .items-table th:nth-child(4), .items-table th:nth-child(5) { text-align: right; }
    .items-table td { padding: 10px 8px; border-bottom: 1px solid #e2e8f0; vertical-align: top; }
    .items-table td:last-child, .items-table td:nth-child(4), .items-table td:nth-child(5) { text-align: right; }
    .item-description { font-weight: 500; }
    .totals-section { display: flex; justify-content: flex-end; margin-top: 20px; }
    .totals-table { width: 250px; }
    .totals-table td { padding: 6px 0; }
    .totals-table td:last-child { text-align: right; font-weight: 500; }
    .totals-table .grand-total td { border-top: 2px solid #1e293b; font-size: 14pt; font-weight: bold; padding-top: 10px; }
    .footer-section { display: flex; justify-content: space-between; align-items: flex-end; margin-top: 30px; padding-top: 20px; border-top: 1px solid #e2e8f0; }
    .footer-text { flex: 1; font-size: 9pt; color: #64748b; }
    .qr-code { width: 80px; height: 80px; }
    .bank-footer { margin-top: 20px; padding-top: 15px; border-top: 1px solid #e2e8f0; font-size: 9pt; color: #64748b; display: flex; gap: 30px; }
  </style>
</head>
<body>
  <div class="page">
    <!-- Header -->
    <div class="header">
      <div class="title">RECHNUNG</div>
      ${settings.logoUrl ? `<img src="${settings.logoUrl}" class="logo" alt="Logo">` : `<div style="font-size: 14pt; font-weight: bold;">${settings.name || ''}</div>`}
    </div>

    <!-- Meta Info -->
    <div class="meta-section">
      <div class="meta-block">
        <div class="meta-label">Rechnungsnr.</div>
        <div class="meta-value">${invoice.number || 'ENTWURF'}</div>
      </div>
      <div class="meta-block">
        <div class="meta-label">Datum</div>
        <div class="meta-value">${formatDate(invoice.date)}</div>
      </div>
      <div class="meta-block">
        <div class="meta-label">Fällig am</div>
        <div class="meta-value">${formatDate(invoice.dueDate || invoice.date)}</div>
      </div>
      ${invoice.customerNumber ? `
      <div class="meta-block">
        <div class="meta-label">Kundennr.</div>
        <div class="meta-value">${invoice.customerNumber}</div>
      </div>
      ` : ''}
    </div>

    <!-- Addresses -->
    <div style="display: flex; gap: 30px; margin-bottom: 20px;">
      <div class="address-block" style="flex: 1;">
        <div class="address-label">Rechnungsempfänger</div>
        <div class="customer-name">${invoice.customer || ''}</div>
        <div>${(invoice.customerAddress || '').replace(/\n/g, '<br>')}</div>
        ${invoice.customerUID ? `<div style="margin-top: 5px;">UID: ${invoice.customerUID}</div>` : ''}
      </div>
      ${invoice.locationAddress ? `
      <div class="address-block" style="flex: 1;">
        <div class="address-label">Baustelle / Lieferadresse</div>
        <div>${invoice.locationAddress.replace(/\n/g, '<br>')}</div>
      </div>
      ` : ''}
    </div>

    <!-- Intro Text -->
    ${invoice.introText ? `<div class="intro-text">${invoice.introText.replace(/\n/g, '<br>')}</div>` : ''}

    <!-- Items Table -->
    <table class="items-table">
      <thead>
        <tr>
          <th style="width: 30px;">Pos.</th>
          <th>Beschreibung</th>
          <th style="width: 60px;">Menge</th>
          <th style="width: 90px;">Einzelpreis</th>
          <th style="width: 50px;">MwSt</th>
          <th style="width: 100px;">Gesamt</th>
        </tr>
      </thead>
      <tbody>
        ${items.map((item, idx) => `
        <tr>
          <td>${idx + 1}</td>
          <td class="item-description">${item.description || ''}</td>
          <td>${item.quantity || 0} ${formatUnit(item.unitType)}</td>
          <td class="currency">${formatCurrency(item.unitPriceNet || 0)}</td>
          <td>${item.taxRate || 20}%</td>
          <td class="currency">${formatCurrency(item.totalNet || 0)}</td>
        </tr>
        `).join('')}
      </tbody>
    </table>

    <!-- Totals -->
    <div class="totals-section">
      <table class="totals-table">
        <tr>
          <td>Netto:</td>
          <td class="currency">${formatCurrency(netTotal)}</td>
        </tr>
        <tr>
          <td>MwSt:</td>
          <td class="currency">${formatCurrency(taxTotal)}</td>
        </tr>
        <tr class="grand-total">
          <td>Gesamt:</td>
          <td class="currency">${formatCurrency(grossTotal)}</td>
        </tr>
      </table>
    </div>

    <!-- Footer Text & QR Code -->
    <div class="footer-section">
      <div class="footer-text">
        ${invoice.footerText ? invoice.footerText.replace(/\n/g, '<br>') : 'Bitte überweisen Sie den Betrag innerhalb von 14 Tagen.'}
      </div>
      ${qrCodeDataUrl ? `<img src="${qrCodeDataUrl}" class="qr-code" alt="QR-Code">` : ''}
    </div>

    <!-- Bank Footer -->
    <div class="bank-footer">
      <div><strong>${settings.name || ''}</strong><br>${settings.address || ''}<br>${settings.zip || ''} ${settings.city || ''}</div>
      <div>IBAN: ${settings.iban || ''}<br>BIC: ${settings.bic || ''}<br>Bank: ${settings.bankName || ''}</div>
      ${settings.vatId ? `<div>UID: ${settings.vatId}</div>` : ''}
    </div>
  </div>
</body>
</html>
  `;
};

// ============================================
// DESIGN 2: Minimalistisch
// ============================================
export const generateTemplate2 = (invoice: Invoice, settings: CompanySettings, qrCodeDataUrl?: string): string => {
  const items = invoice.items || [];
  const netTotal = items.reduce((sum, item) => sum + (item.totalNet || 0), 0);
  const taxTotal = items.reduce((sum, item) => sum + ((item.totalGross || 0) - (item.totalNet || 0)), 0);
  const grossTotal = netTotal + taxTotal;

  return `
<!DOCTYPE html>
<html lang="de">
<head>
  <meta charset="UTF-8">
  <title>Rechnung ${invoice.number || 'Entwurf'}</title>
  <style>
    ${getCommonStyles()}
    .header { margin-bottom: 30px; }
    .company-info { font-size: 11pt; margin-bottom: 5px; }
    .title { font-size: 24pt; font-weight: bold; float: right; color: #374151; }
    .section-title { font-size: 9pt; font-weight: bold; text-transform: uppercase; color: #6b7280; border-bottom: 1px solid #e5e7eb; padding-bottom: 5px; margin-bottom: 10px; }
    .info-grid { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 30px; margin-bottom: 30px; }
    .info-block { }
    .label { font-size: 9pt; color: #6b7280; }
    .value { font-size: 10pt; margin-top: 3px; }
    .items-table { width: 100%; margin: 25px 0; }
    .items-table th { border-bottom: 2px solid #374151; padding: 8px 5px; text-align: left; font-size: 9pt; font-weight: 600; }
    .items-table th:last-child, .items-table th:nth-child(3), .items-table th:nth-child(4) { text-align: right; }
    .items-table td { padding: 10px 5px; border-bottom: 1px solid #e5e7eb; }
    .items-table td:last-child, .items-table td:nth-child(3), .items-table td:nth-child(4) { text-align: right; }
    .totals-section { display: flex; justify-content: space-between; margin-top: 30px; }
    .thanks { font-style: italic; color: #6b7280; }
    .totals-table { width: 220px; }
    .totals-table td { padding: 5px 0; font-size: 10pt; }
    .totals-table td:last-child { text-align: right; }
    .totals-table .total-row td { border-top: 2px solid #374151; font-weight: bold; font-size: 12pt; padding-top: 10px; }
    .terms { margin-top: 40px; padding-top: 15px; border-top: 1px solid #e5e7eb; }
    .terms-title { font-size: 9pt; font-weight: bold; color: #6b7280; margin-bottom: 5px; }
    .terms-text { font-size: 9pt; color: #6b7280; }
  </style>
</head>
<body>
  <div class="page">
    <!-- Header -->
    <div class="header">
      <div class="title">RECHNUNG</div>
      <div class="company-info"><strong>${settings.name || ''}</strong></div>
      <div class="company-info">${settings.address || ''}, ${settings.zip || ''} ${settings.city || ''}</div>
      <div class="company-info">${settings.email || ''} · ${settings.phone || ''}</div>
    </div>

    <div style="clear: both;"></div>

    <!-- Info Grid -->
    <div class="info-grid">
      <div class="info-block">
        <div class="section-title">Rechnungsempfänger</div>
        <div class="value"><strong>${invoice.customer || ''}</strong></div>
        <div class="value">${(invoice.customerAddress || '').replace(/\n/g, '<br>')}</div>
      </div>
      <div class="info-block">
        <div class="section-title">Projektdetails</div>
        <div class="value">${invoice.projectName || '-'}</div>
        <div class="value" style="color: #6b7280;">${invoice.locationAddress || ''}</div>
      </div>
      <div class="info-block">
        <div class="label">Rechnungsnr.:</div>
        <div class="value"><strong>${invoice.number || 'ENTWURF'}</strong></div>
        <div class="label" style="margin-top: 8px;">Rechnungsdatum:</div>
        <div class="value">${formatDate(invoice.date)}</div>
        <div class="label" style="margin-top: 8px;">Fällig am:</div>
        <div class="value">${formatDate(invoice.dueDate || invoice.date)}</div>
      </div>
    </div>

    <!-- Items Table -->
    <table class="items-table">
      <thead>
        <tr>
          <th>Beschreibung</th>
          <th style="width: 80px;">Menge</th>
          <th style="width: 100px;">Einzelpreis</th>
          <th style="width: 100px;">Gesamt</th>
        </tr>
      </thead>
      <tbody>
        ${items.map((item) => `
        <tr>
          <td>${item.description || ''}</td>
          <td>${item.quantity || 0} ${formatUnit(item.unitType)}</td>
          <td class="currency">${formatCurrency(item.unitPriceNet || 0)}</td>
          <td class="currency">${formatCurrency(item.totalNet || 0)}</td>
        </tr>
        `).join('')}
      </tbody>
    </table>

    <!-- Totals -->
    <div class="totals-section">
      <div class="thanks">Vielen Dank für Ihren Auftrag!</div>
      <table class="totals-table">
        <tr><td>Zwischensumme:</td><td>${formatCurrency(netTotal)}</td></tr>
        <tr><td>MwSt (${items[0]?.taxRate || 20}%):</td><td>${formatCurrency(taxTotal)}</td></tr>
        <tr class="total-row"><td>Rechnungsbetrag:</td><td>${formatCurrency(grossTotal)}</td></tr>
      </table>
    </div>

    <!-- Terms -->
    <div class="terms">
      <div class="terms-title">Zahlungsbedingungen</div>
      <div class="terms-text">
        ${invoice.footerText || `Bitte überweisen Sie den Betrag auf folgendes Konto: IBAN: ${settings.iban || ''} · BIC: ${settings.bic || ''}`}
      </div>
    </div>
  </div>
</body>
</html>
  `;
};

// ============================================
// DESIGN 3: Eleganz (Breite Ränder)
// ============================================
export const generateTemplate3 = (invoice: Invoice, settings: CompanySettings, qrCodeDataUrl?: string): string => {
  const items = invoice.items || [];
  const netTotal = items.reduce((sum, item) => sum + (item.totalNet || 0), 0);
  const taxTotal = items.reduce((sum, item) => sum + ((item.totalGross || 0) - (item.totalNet || 0)), 0);
  const grossTotal = netTotal + taxTotal;

  return `
<!DOCTYPE html>
<html lang="de">
<head>
  <meta charset="UTF-8">
  <title>Rechnung ${invoice.number || 'Entwurf'}</title>
  <style>
    ${getCommonStyles()}
    .page { padding: 25mm 20mm; }
    .header { margin-bottom: 40px; }
    .title { font-size: 32pt; font-weight: 300; letter-spacing: 3px; color: #1f2937; border-bottom: 3px solid #1f2937; display: inline-block; padding-bottom: 5px; }
    .company-block { margin-top: 20px; line-height: 1.6; }
    .meta-right { position: absolute; right: 20mm; top: 25mm; text-align: right; }
    .meta-label { font-size: 8pt; color: #9ca3af; text-transform: uppercase; letter-spacing: 1px; }
    .meta-value { font-size: 12pt; font-weight: 500; margin-bottom: 15px; }
    .payment-terms { background: #f9fafb; padding: 10px 15px; margin: 20px 0 30px 0; font-size: 10pt; color: #4b5563; border-left: 3px solid #6b7280; }
    .addresses { display: flex; gap: 60px; margin-bottom: 40px; }
    .address-block { flex: 1; }
    .address-title { font-size: 9pt; font-weight: 600; text-transform: uppercase; letter-spacing: 1px; color: #6b7280; margin-bottom: 10px; }
    .items-table { margin: 30px 0; }
    .items-table th { padding: 12px 8px; text-align: left; font-size: 9pt; font-weight: 500; text-transform: uppercase; letter-spacing: 0.5px; color: #6b7280; border-bottom: 1px solid #d1d5db; }
    .items-table th:nth-child(3), .items-table th:nth-child(4), .items-table th:last-child { text-align: right; }
    .items-table td { padding: 15px 8px; border-bottom: 1px solid #e5e7eb; }
    .items-table td:nth-child(3), .items-table td:nth-child(4), .items-table td:last-child { text-align: right; }
    .totals-area { display: flex; justify-content: space-between; margin-top: 30px; }
    .remarks { flex: 1; font-size: 9pt; color: #6b7280; padding-right: 40px; }
    .remarks-title { font-weight: 600; margin-bottom: 5px; }
    .totals-table { width: 200px; }
    .totals-table td { padding: 6px 0; }
    .totals-table td:last-child { text-align: right; font-weight: 500; }
    .totals-table .grand-total td { border-top: 2px solid #1f2937; font-size: 13pt; font-weight: 600; padding-top: 12px; margin-top: 5px; }
  </style>
</head>
<body>
  <div class="page" style="position: relative;">
    <!-- Meta Right -->
    <div class="meta-right">
      <div class="meta-label">Datum</div>
      <div class="meta-value">${formatDate(invoice.date)}</div>
      <div class="meta-label">Rechnungsnr.</div>
      <div class="meta-value">${invoice.number || 'ENTWURF'}</div>
    </div>

    <!-- Header -->
    <div class="header">
      <div class="title">RECHNUNG</div>
      <div class="company-block">
        <strong>${settings.name || ''}</strong><br>
        ${settings.address || ''}<br>
        ${settings.zip || ''} ${settings.city || ''}<br>
        ${settings.phone || ''}<br>
        ${settings.email || ''}
      </div>
    </div>

    <!-- Payment Terms -->
    <div class="payment-terms">
      Zahlungsziel: ${invoice.dueDate ? formatDate(invoice.dueDate) : '14 Tage netto'}
    </div>

    <!-- Addresses -->
    <div class="addresses">
      <div class="address-block">
        <div class="address-title">Rechnungsempfänger</div>
        <strong>${invoice.customer || ''}</strong><br>
        ${(invoice.customerAddress || '').replace(/\n/g, '<br>')}
        ${invoice.customerUID ? `<br>UID: ${invoice.customerUID}` : ''}
      </div>
      <div class="address-block">
        <div class="address-title">Projektdetails</div>
        ${invoice.projectName || '-'}<br>
        <span style="color: #6b7280;">${invoice.locationAddress || ''}</span>
      </div>
    </div>

    <!-- Items Table -->
    <table class="items-table">
      <thead>
        <tr>
          <th>Beschreibung</th>
          <th style="width: 80px;">Menge</th>
          <th style="width: 100px;">Einzelpreis</th>
          <th style="width: 100px;">Gesamt</th>
        </tr>
      </thead>
      <tbody>
        ${items.map((item) => `
        <tr>
          <td>${item.description || ''}</td>
          <td>${item.quantity || 0} ${formatUnit(item.unitType)}</td>
          <td class="currency">${formatCurrency(item.unitPriceNet || 0)}</td>
          <td class="currency">${formatCurrency(item.totalNet || 0)}</td>
        </tr>
        `).join('')}
      </tbody>
    </table>

    <!-- Totals Area -->
    <div class="totals-area">
      <div class="remarks">
        <div class="remarks-title">Anmerkungen / Zahlungshinweise:</div>
        IBAN: ${settings.iban || ''}<br>
        BIC: ${settings.bic || ''}<br>
        Bank: ${settings.bankName || ''}
      </div>
      <table class="totals-table">
        <tr><td>Zwischensumme:</td><td>${formatCurrency(netTotal)}</td></tr>
        <tr><td>MwSt (${items[0]?.taxRate || 20}%):</td><td>${formatCurrency(taxTotal)}</td></tr>
        <tr class="grand-total"><td>Rechnungsbetrag:</td><td>${formatCurrency(grossTotal)}</td></tr>
      </table>
    </div>
  </div>
</body>
</html>
  `;
};

// ============================================
// DESIGN 4: Modern Orange
// ============================================
export const generateTemplate4 = (invoice: Invoice, settings: CompanySettings, qrCodeDataUrl?: string): string => {
  const items = invoice.items || [];
  const netTotal = items.reduce((sum, item) => sum + (item.totalNet || 0), 0);
  const taxTotal = items.reduce((sum, item) => sum + ((item.totalGross || 0) - (item.totalNet || 0)), 0);
  const grossTotal = netTotal + taxTotal;
  
  const accentColor = '#f97316'; // Orange

  return `
<!DOCTYPE html>
<html lang="de">
<head>
  <meta charset="UTF-8">
  <title>Rechnung ${invoice.number || 'Entwurf'}</title>
  <style>
    ${getCommonStyles()}
    .accent { color: ${accentColor}; }
    .accent-bg { background: ${accentColor}; }
    .header { display: flex; justify-content: space-between; margin-bottom: 25px; }
    .title-block { }
    .title { background: ${accentColor}; color: white; font-size: 20pt; font-weight: bold; padding: 12px 25px; display: inline-block; }
    .company-block { text-align: right; font-size: 10pt; line-height: 1.5; }
    .company-name { font-weight: bold; font-size: 12pt; }
    .meta-row { display: flex; justify-content: space-between; align-items: center; margin: 20px 0; padding: 10px 0; border-bottom: 1px solid #e5e7eb; }
    .invoice-no { font-size: 11pt; }
    .invoice-no strong { font-size: 14pt; }
    .date { color: #6b7280; }
    .addresses { display: flex; gap: 40px; margin: 25px 0; }
    .address-block { flex: 1; }
    .address-title { font-size: 9pt; font-weight: bold; text-transform: uppercase; color: ${accentColor}; margin-bottom: 8px; padding-bottom: 5px; border-bottom: 2px solid ${accentColor}; }
    .items-table { margin: 25px 0; }
    .items-table thead { background: ${accentColor}; color: white; }
    .items-table th { padding: 12px 10px; text-align: left; font-size: 9pt; font-weight: 600; text-transform: uppercase; }
    .items-table th:nth-child(2), .items-table th:nth-child(3), .items-table th:last-child { text-align: right; }
    .items-table td { padding: 12px 10px; border-bottom: 1px solid #e5e7eb; }
    .items-table td:nth-child(2), .items-table td:nth-child(3), .items-table td:last-child { text-align: right; }
    .items-table tbody tr:nth-child(even) { background: #fef3e7; }
    .totals-area { display: flex; justify-content: space-between; margin-top: 25px; }
    .remarks { flex: 1; font-size: 9pt; color: #6b7280; }
    .remarks-title { font-weight: 600; color: #374151; margin-bottom: 5px; }
    .totals-table { width: 220px; }
    .totals-table td { padding: 6px 0; }
    .totals-table td:last-child { text-align: right; }
    .totals-table .grand-total td { background: ${accentColor}; color: white; font-weight: bold; font-size: 12pt; padding: 10px 8px; }
  </style>
</head>
<body>
  <div class="page">
    <!-- Header -->
    <div class="header">
      <div class="title-block">
        <div class="title">RECHNUNG</div>
      </div>
      <div class="company-block">
        <div class="company-name">${settings.name || ''}</div>
        <div>${settings.address || ''}</div>
        <div>${settings.zip || ''} ${settings.city || ''}</div>
        <div>${settings.phone || ''} · ${settings.email || ''}</div>
      </div>
    </div>

    <!-- Meta Row -->
    <div class="meta-row">
      <div class="invoice-no">
        <strong>Rechnungsnr. ${invoice.number || 'ENTWURF'}</strong><br>
        <span style="font-size: 9pt; color: #6b7280;">Zahlungsziel: ${invoice.dueDate ? formatDate(invoice.dueDate) : '14 Tage'}</span>
      </div>
      <div class="date">
        <strong>Datum:</strong> ${formatDate(invoice.date)}
      </div>
    </div>

    <!-- Addresses -->
    <div class="addresses">
      <div class="address-block">
        <div class="address-title">Rechnungsempfänger</div>
        <strong>${invoice.customer || ''}</strong><br>
        ${(invoice.customerAddress || '').replace(/\n/g, '<br>')}
        ${invoice.customerUID ? `<br>UID: ${invoice.customerUID}` : ''}
      </div>
      <div class="address-block">
        <div class="address-title">Projekt / Baustelle</div>
        ${invoice.projectName || '-'}<br>
        <span style="color: #6b7280;">${invoice.locationAddress || ''}</span>
      </div>
    </div>

    <!-- Items Table -->
    <table class="items-table">
      <thead>
        <tr>
          <th>Beschreibung</th>
          <th style="width: 70px;">Menge</th>
          <th style="width: 100px;">Einzelpreis</th>
          <th style="width: 100px;">Gesamt</th>
        </tr>
      </thead>
      <tbody>
        ${items.map((item) => `
        <tr>
          <td>${item.description || ''}</td>
          <td>${item.quantity || 0} ${formatUnit(item.unitType)}</td>
          <td class="currency">${formatCurrency(item.unitPriceNet || 0)}</td>
          <td class="currency">${formatCurrency(item.totalNet || 0)}</td>
        </tr>
        `).join('')}
      </tbody>
    </table>

    <!-- Totals Area -->
    <div class="totals-area">
      <div class="remarks">
        <div class="remarks-title">Anmerkungen / Zahlungshinweise:</div>
        IBAN: ${settings.iban || ''}<br>
        BIC: ${settings.bic || ''}<br>
        Bank: ${settings.bankName || ''}
      </div>
      <table class="totals-table">
        <tr><td>Zwischensumme:</td><td>${formatCurrency(netTotal)}</td></tr>
        <tr><td>MwSt (${items[0]?.taxRate || 20}%):</td><td>${formatCurrency(taxTotal)}</td></tr>
        <tr class="grand-total"><td>Rechnungsbetrag:</td><td>${formatCurrency(grossTotal)}</td></tr>
      </table>
    </div>
  </div>
</body>
</html>
  `;
};

// ============================================
// DESIGN 5: Professional (Bcoop-Style)
// ============================================
export const generateTemplate5 = (invoice: Invoice, settings: CompanySettings, qrCodeDataUrl?: string): string => {
  const items = invoice.items || [];
  const netTotal = items.reduce((sum, item) => sum + (item.totalNet || 0), 0);
  const taxTotal = items.reduce((sum, item) => sum + ((item.totalGross || 0) - (item.totalNet || 0)), 0);
  const grossTotal = netTotal + taxTotal;

  return `
<!DOCTYPE html>
<html lang="de">
<head>
  <meta charset="UTF-8">
  <title>Rechnung ${invoice.number || 'Entwurf'}</title>
  <style>
    ${getCommonStyles()}
    body { font-family: 'Segoe UI', 'Helvetica Neue', Arial, sans-serif; }
    .page { padding: 15mm 20mm; position: relative; }
    .sender-line { font-size: 8pt; color: #6b7280; margin-bottom: 15px; }
    .header { display: flex; justify-content: space-between; margin-bottom: 20px; }
    .customer-block { flex: 1; }
    .customer-name { font-weight: 600; margin-bottom: 3px; }
    .meta-table { font-size: 10pt; }
    .meta-table td { padding: 3px 0; }
    .meta-table td:first-child { font-style: italic; color: #6b7280; padding-right: 20px; }
    .meta-table td:last-child { text-align: right; }
    .logo-area { position: absolute; right: 20mm; top: 15mm; }
    .logo { max-width: 100px; max-height: 50px; }
    .invoice-title { font-size: 14pt; font-weight: bold; font-style: italic; margin: 30px 0 15px 0; border-bottom: 1px solid #000; padding-bottom: 5px; }
    .project-line { font-weight: bold; margin-bottom: 20px; }
    .intro-text { margin-bottom: 25px; }
    .items-table { width: 100%; margin: 20px 0; }
    .items-table th { font-style: italic; font-weight: normal; padding: 8px 5px; text-align: left; border-bottom: 1px solid #000; }
    .items-table th:nth-child(3), .items-table th:nth-child(4), .items-table th:last-child { text-align: right; }
    .items-table td { padding: 12px 5px; border-bottom: 1px solid #e5e7eb; vertical-align: top; }
    .items-table td:nth-child(3), .items-table td:nth-child(4), .items-table td:last-child { text-align: right; }
    .item-note { font-size: 9pt; color: #6b7280; margin-top: 3px; }
    .totals-table { width: 280px; margin-left: auto; margin-top: 20px; }
    .totals-table td { padding: 5px 0; }
    .totals-table td:last-child { text-align: right; }
    .totals-table .separator td { border-top: 1px solid #000; padding-top: 8px; }
    .totals-table .grand-total td { font-weight: bold; font-size: 11pt; }
    .footer-text { margin-top: 30px; font-size: 10pt; line-height: 1.6; }
    .signature { margin-top: 20px; }
    .page-footer { position: fixed; bottom: 10mm; left: 20mm; right: 20mm; font-size: 8pt; color: #6b7280; display: flex; justify-content: space-between; border-top: 1px solid #e5e7eb; padding-top: 8px; }
    .page-footer > div { flex: 1; }
  </style>
</head>
<body>
  <div class="page">
    <!-- Logo -->
    <div class="logo-area">
      ${settings.logoUrl ? `<img src="${settings.logoUrl}" class="logo" alt="Logo">` : ''}
    </div>

    <!-- Sender Line -->
    <div class="sender-line">${settings.name || ''} - ${settings.address || ''} - ${settings.zip || ''} ${settings.city || ''}</div>

    <!-- Header -->
    <div class="header">
      <div class="customer-block">
        <div class="customer-name">${invoice.customer || ''}</div>
        <div>${(invoice.customerAddress || '').replace(/\n/g, '<br>')}</div>
      </div>
      <table class="meta-table">
        <tr><td>Rechnungs-Nr.</td><td><strong>${invoice.number || 'ENTWURF'}</strong></td></tr>
        <tr><td>Rechnungsdatum</td><td>${formatDate(invoice.date)}</td></tr>
        ${invoice.deliveryDate ? `<tr><td>Lieferdatum</td><td>${formatDate(invoice.deliveryDate)}</td></tr>` : ''}
        <tr><td></td><td></td></tr>
        ${invoice.customerNumber ? `<tr><td>Ihre Kundennummer</td><td>${invoice.customerNumber}</td></tr>` : ''}
        ${invoice.customerUID ? `<tr><td>Ihre USt-Id.</td><td>${invoice.customerUID}</td></tr>` : ''}
        <tr><td>Ihr Ansprechpartner</td><td>${settings.name || ''}</td></tr>
      </table>
    </div>

    <!-- Invoice Title -->
    <div class="invoice-title">Rechnung Nr. ${invoice.number || 'ENTWURF'}</div>

    <!-- Project Line -->
    ${invoice.locationAddress ? `<div class="project-line">BVH: ${invoice.locationAddress}</div>` : ''}

    <!-- Intro -->
    <div class="intro-text">
      Sehr geehrte Damen und Herren,<br><br>
      ${invoice.introText || 'Hiermit stellen wir Ihnen die folgenden Leistungen in Rechnung:'}
    </div>

    <!-- Items Table -->
    <table class="items-table">
      <thead>
        <tr>
          <th style="width: 35px;">Pos.</th>
          <th>Beschreibung</th>
          <th style="width: 70px;">Menge</th>
          <th style="width: 100px;">Einzelpreis</th>
          <th style="width: 110px;">Gesamtpreis</th>
        </tr>
      </thead>
      <tbody>
        ${items.map((item, idx) => `
        <tr>
          <td>${idx + 1}.</td>
          <td>
            ${item.description || ''}
            ${item.note ? `<div class="item-note">${item.note}</div>` : ''}
          </td>
          <td>${formatUnit(item.unitType)}</td>
          <td class="currency">${formatCurrency(item.unitPriceNet || 0)}</td>
          <td class="currency">${formatCurrency(item.totalNet || 0)}</td>
        </tr>
        `).join('')}
      </tbody>
    </table>

    <!-- Totals -->
    <table class="totals-table">
      <tr><td>Summe Positionen</td><td>${formatCurrency(netTotal)} EUR</td></tr>
      <tr class="separator"><td>Gesamtbetrag netto</td><td>${formatCurrency(netTotal)} EUR</td></tr>
      <tr><td>Enthaltene Umsatzsteuer ${items[0]?.taxRate || 20}%</td><td>${formatCurrency(taxTotal)} EUR</td></tr>
      <tr class="grand-total"><td>Gesamtbetrag brutto</td><td>${formatCurrency(grossTotal)} EUR</td></tr>
    </table>

    <!-- Footer Text -->
    <div class="footer-text">
      ${invoice.footerText || `Bitte überweisen Sie den Rechnungsbetrag unter Angabe der Rechnungsnummer auf das unten angegebene Konto.<br>
      Der Rechnungsbetrag ist sofort fällig.`}
      <div class="signature">
        Mit freundlichen Grüßen<br>
        ${settings.name || ''}
      </div>
    </div>

    <!-- Page Footer -->
    <div class="page-footer">
      <div>${settings.name || ''}<br>${settings.address || ''}<br>${settings.zip || ''} ${settings.city || ''}</div>
      <div>Tel. ${settings.phone || ''}<br>E-Mail ${settings.email || ''}</div>
      <div>${settings.court ? `Amtsgericht ${settings.court}<br>` : ''}USt.-ID ${settings.vatId || ''}<br>${settings.ceo ? `Geschäftsführung ${settings.ceo}` : ''}</div>
      <div>Bank ${settings.bankName || ''}<br>IBAN ${settings.iban || ''}<br>BIC ${settings.bic || ''}</div>
    </div>
  </div>
</body>
</html>
  `;
};

// ============================================
// Template Auswahl
// ============================================
export type InvoiceDesign = 'design_1' | 'design_2';

export const INVOICE_DESIGNS: { id: InvoiceDesign; name: string; description: string }[] = [
  { id: 'design_1', name: 'Modern', description: 'Farbige Akzente, Fortschrittsbalken, QR-Code' },
  { id: 'design_2', name: 'Klassisch', description: 'Traditionell, Arial-Schrift, 4-Spalten-Footer' },
];

export const generateInvoiceHTML = (
  invoice: Invoice, 
  settings: CompanySettings, 
  design: InvoiceDesign = 'design_1',
  qrCodeDataUrl?: string
): string => {
  // Frontend-Vorschau verwendet immer Design 1 Template
  // Das eigentliche Design wird vom Backend basierend auf settings.invoiceDesign gerendert
  return generateTemplate1(invoice, settings, qrCodeDataUrl);
};
