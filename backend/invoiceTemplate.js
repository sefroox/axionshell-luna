const path = require('path');
const fs = require('fs');
const QRCode = require('qrcode');

const generateInvoiceHTML = async (invoice, settings, offers = [], projects = [], UPLOADS_DIR, allInvoices = []) => {
  
  const formatNum = (num) => {
    const fixed = Math.abs(num || 0).toFixed(2);
    const parts = fixed.split('.');
    const intPart = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return (num < 0 ? '-' : '') + intPart + ',' + parts[1];
  };
  
  const formatDate = (dateStr) => {
    if (!dateStr) return '-';
    try {
      const d = new Date(dateStr);
      return String(d.getDate()).padStart(2, '0') + '.' + String(d.getMonth() + 1).padStart(2, '0') + '.' + d.getFullYear();
    } catch (e) { return dateStr; }
  };
  
  const unitLabels = { hours: 'Std.', flat: 'Psch.', days: 'Tage', piece: 'Stk.', m2: 'm²', m3: 'm³', lfm: 'lfm', kg: 'kg', t: 't' };
  const getUnitLabel = (type) => unitLabels[type] || type || 'Stk.';
  
  const isPartial = invoice.isPartialInvoice === true;
  const isFinal = invoice.isFinalInvoice === true;
  let previousPartialInvoices = [];
  let previousTotal = 0;
  let contractAmount = 0;
  
  if (isPartial && invoice.offerId) {
    previousPartialInvoices = allInvoices
      .filter(inv => inv.offerId === invoice.offerId && inv.id !== invoice.id && inv.isPartialInvoice === true)
      .sort((a, b) => (a.partialInvoiceNumber || 0) - (b.partialInvoiceNumber || 0));
    previousTotal = previousPartialInvoices.reduce((sum, inv) => sum + (inv.netAmount || 0), 0);
    const offer = offers.find(o => o.id === invoice.offerId);
    contractAmount = invoice.contractAmount || offer?.netAmount || 0;
  }
  
  const partialNumber = invoice.partialInvoiceNumber || (previousPartialInvoices.length + 1);
  const progressPercent = contractAmount > 0 ? Math.round(((previousTotal + (invoice.netAmount || 0)) / contractAmount) * 100) : 0;
  const remainingAmount = Math.max(0, contractAmount - previousTotal - (invoice.netAmount || 0));
  
  const items = invoice.items || [];
  let netTotal = 0, grossTotal = 0;
  const taxByRate = {};
  
  items.forEach(item => {
    const net = item.totalNet || 0;
    const rate = item.taxRate != null ? item.taxRate : 20;
    const gross = item.totalGross || net * (1 + rate / 100);
    const tax = gross - net;
    netTotal += net;
    grossTotal += gross;
    if (!taxByRate[rate]) taxByRate[rate] = { net: 0, tax: 0 };
    taxByRate[rate].net += net;
    taxByRate[rate].tax += tax;
  });
  
  let qrCodeBase64 = '';
  if (invoice.showQrCode !== false && settings.iban && settings.bic) {
    try {
      const epcData = ['BCD', '002', '1', 'SCT', settings.bic || '', (settings.name || 'Empfaenger').substring(0, 70),
        (settings.iban || '').replace(/\s/g, ''), 'EUR' + (invoice.amount || grossTotal || 0).toFixed(2),
        '', (invoice.number || '').substring(0, 25), ('Rechnung ' + (invoice.number || '')).substring(0, 140), ''].join('\n');
      qrCodeBase64 = await QRCode.toDataURL(epcData, { errorCorrectionLevel: 'M', margin: 1, width: 150 });
    } catch (e) { console.warn('QR-Code Fehler:', e.message); }
  }
  
  const project = invoice.projectId ? projects.find(p => p.id === invoice.projectId) : null;
  const offer = invoice.offerId ? offers.find(o => o.id === invoice.offerId) : null;
  const projectLabel = project?.name || invoice.projectName || '';
  const projectCode = project?.costCenterCode || '';
  const offerLabel = offer?.number || invoice.offerNumber || '';
  
  let logoBase64 = '';
  const logoSrc = settings.logo || settings.logoUrl || '';
  if (logoSrc) {
    if (logoSrc.startsWith('data:image')) {
      logoBase64 = logoSrc;
    } else if (logoSrc.startsWith('/uploads/') && UPLOADS_DIR) {
      try {
        // Versuche relativen Pfad (z.B. /uploads/nexgen_/logo.png → nexgen_/logo.png)
        const relativePath = logoSrc.replace(/^\/uploads\/?/, '');
        const logoPath = path.join(UPLOADS_DIR, relativePath);
        const fallbackPath = path.join(UPLOADS_DIR, path.basename(logoSrc));
        const finalPath = fs.existsSync(logoPath) ? logoPath : (fs.existsSync(fallbackPath) ? fallbackPath : null);
        if (finalPath) {
          const ext = path.extname(finalPath).toLowerCase().replace('.', '');
          const mime = ext === 'png' ? 'image/png' : ext === 'svg' ? 'image/svg+xml' : 'image/jpeg';
          logoBase64 = 'data:' + mime + ';base64,' + fs.readFileSync(finalPath).toString('base64');
        }
      } catch (e) { console.warn('Logo laden fehlgeschlagen:', e.message); }
    }
  }
  
  let docTitle = 'Rechnung';
  if (invoice.isStorno) docTitle = 'Stornorechnung';
  else if (isPartial) docTitle = isFinal ? 'Schlussrechnung' : partialNumber + '. Teilrechnung';
  
  const simplePartialInvoice = invoice.simplePartialInvoice === true;
  
  const design = settings.invoiceDesign || 'design_1';
  const logoSize = settings.logoSize || 60;
  const data = { formatNum, formatDate, getUnitLabel, isPartial, isFinal, simplePartialInvoice, previousPartialInvoices, previousTotal, contractAmount,
    partialNumber, progressPercent, remainingAmount, items, netTotal, grossTotal, taxByRate, qrCodeBase64, logoBase64, logoSize,
    project, projectLabel, projectCode, offer, offerLabel, docTitle };
  
  return design === 'design_2' ? generateDesign2(invoice, settings, data) : generateDesign1(invoice, settings, data);
};

const generateDesign1 = (invoice, settings, data) => {
  const { formatNum, formatDate, getUnitLabel, isPartial, isFinal, previousPartialInvoices, previousTotal, contractAmount,
    partialNumber, progressPercent, remainingAmount, items, netTotal, grossTotal, taxByRate, qrCodeBase64, logoBase64, logoSize,
    project, projectLabel, projectCode, offer, offerLabel, docTitle } = data;
  
  let statusBadgeHtml = '';
  if (invoice.status === 'Bezahlt' && invoice.paidDate) {
    statusBadgeHtml = '<div class="status-badge paid">Bezahlt am ' + formatDate(invoice.paidDate) + '</div>';
  }
  
  const metaItems = [];
  metaItems.push('<div class="meta-item"><span class="label">Datum</span><span class="value">' + formatDate(invoice.date) + '</span></div>');
  metaItems.push('<div class="meta-item"><span class="label">Fällig</span><span class="value">' + formatDate(invoice.dueDate) + '</span></div>');
  if (invoice.servicePeriodFrom || invoice.servicePeriodTo) {
    const periodStr = formatDate(invoice.servicePeriodFrom || '') + ' – ' + formatDate(invoice.servicePeriodTo || '');
    metaItems.push('<div class="meta-item"><span class="label">Leistungszeitraum</span><span class="value">' + periodStr + '</span></div>');
  }
  if (offerLabel) metaItems.push('<div class="meta-item"><span class="label">Angebot</span><span class="value">' + offerLabel + '</span></div>');
  
  const showContractBox = isPartial && invoice.showContractDetails !== false && contractAmount > 0;
  let partialInvoiceHtml = '';
  if (showContractBox) {
    const prevInvoicesHtml = previousPartialInvoices.map((inv, idx) => 
      '<div class="partial-item"><span>TR ' + (inv.partialInvoiceNumber || idx + 1) + ' – ' + inv.number + ' (' + formatDate(inv.date) + ')</span><span>€' + formatNum(inv.netAmount || 0) + '</span></div>'
    ).join('');
    partialInvoiceHtml = '<div class="partial-section"><div class="partial-header"><span class="partial-title">Auftragssumme gemäß Angebot ' + offerLabel + '</span><span class="partial-amount">€' + formatNum(contractAmount) + '</span></div>' +
      (previousPartialInvoices.length > 0 ? '<div class="partial-previous"><div class="partial-label">Bisherige Teilrechnungen</div>' + prevInvoicesHtml + '<div class="partial-sum"><span>Summe bisherig</span><span>€' + formatNum(previousTotal) + '</span></div></div>' : '') +
      '<div class="partial-progress"><div class="progress-bar"><div class="progress-fill" style="width: ' + progressPercent + '%"></div></div><div class="progress-labels"><span>Fortschritt: ' + progressPercent + '%</span><span>Offen: €' + formatNum(remainingAmount) + '</span></div></div></div>';
  }
  
  const itemsHtml = items.map((item, idx) => {
    const unit = getUnitLabel(item.unitType);
    const hasNotes = item.notes && item.notes.trim();
    return '<tr><td><div class="item-title">' + (item.description || 'Position ' + (idx + 1)) + '</div>' + (hasNotes ? '<div class="item-sub">' + item.notes + '</div>' : '') + '</td><td>' + (item.quantity || 1) + '</td><td>' + unit + '</td><td>€' + formatNum(item.totalNet || 0) + '</td></tr>';
  }).join('');
  
  const taxLines = Object.keys(taxByRate).map(rate => '<div class="total-line"><span>USt. ' + rate + '%</span><span>€' + formatNum(taxByRate[rate].tax) + '</span></div>').join('');
  
  // Ortstaxe
  const ortstaxeAmount = invoice.ortstaxeAmount || 0;
  const ortstaxeLine = ortstaxeAmount > 0 ? '<div class="total-line"><span>Ortstaxe' + (invoice.ortstaxeType === 'percent' ? ' (' + invoice.ortstaxeValue + '%)' : '') + '</span><span>€' + formatNum(ortstaxeAmount) + '</span></div>' : '';
  
  let qrHtml = qrCodeBase64 ? '<div class="qr-block"><img src="' + qrCodeBase64 + '" class="qr-code" alt="QR-Code"><div class="qr-info"><strong>Schnellzahlung</strong>EPC QR-Code scannen<br>für Banküberweisung</div></div>' : '';
  
  return `<!DOCTYPE html>
<html lang="de">
<head>
  <meta charset="UTF-8">
  <title>${docTitle} ${invoice.number || ''}</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    @page { size: A4; margin: 0; }
    body { font-family: 'Segoe UI', system-ui, sans-serif; font-size: 11px; line-height: 1.5; color: #27272a; background: #fff; padding: 48px; max-width: 210mm; min-height: 297mm; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 32px; }
    .header-left { flex: 1; }
    .doc-type { font-size: 28px; font-weight: 700; letter-spacing: -0.5px; color: #09090b; margin-bottom: 4px; }
    .doc-number { font-size: 14px; color: #71717a; }
    .header-right { text-align: right; }
    .company-name { font-size: 14px; font-weight: 600; color: #09090b; }
    .company-details { font-size: 10px; color: #71717a; margin-top: 4px; line-height: 1.6; }
    .logo { max-width: ${Math.round(logoSize * 2)}px; max-height: ${logoSize}px; object-fit: contain; margin-bottom: 8px; }
    .meta-bar { display: flex; gap: 24px; padding: 16px 20px; background: linear-gradient(135deg, #f8fafc 0%, #f1f5f9 100%); border-radius: 12px; margin-bottom: 28px; border: 1px solid #e2e8f0; }
    .meta-item { display: flex; flex-direction: column; }
    .meta-item .label { font-size: 9px; text-transform: uppercase; letter-spacing: 0.5px; color: #94a3b8; font-weight: 500; }
    .meta-item .value { font-size: 12px; font-weight: 600; color: #1e293b; margin-top: 2px; }
    .recipient-section { display: flex; justify-content: space-between; margin-bottom: 28px; }
    .recipient { flex: 1; }
    .recipient-label { font-size: 9px; text-transform: uppercase; letter-spacing: 0.5px; color: #94a3b8; font-weight: 500; margin-bottom: 6px; }
    .recipient-name { font-size: 15px; font-weight: 600; color: #09090b; margin-bottom: 4px; }
    .recipient-address { font-size: 11px; color: #52525b; white-space: pre-line; line-height: 1.6; }
    .recipient-meta { margin-top: 8px; font-size: 10px; color: #71717a; }
    .project-box { background: #fafafa; border-radius: 8px; padding: 12px 16px; border: 1px solid #e4e4e7; }
    .project-box .label { font-size: 9px; text-transform: uppercase; color: #94a3b8; font-weight: 500; }
    .project-box .value { font-size: 11px; font-weight: 500; color: #09090b; margin-top: 2px; }
    .partial-section { background: linear-gradient(135deg, #fffbeb 0%, #fef3c7 100%); border: 1px solid #fcd34d; border-radius: 12px; padding: 16px 20px; margin-bottom: 24px; }
    .partial-header { display: flex; justify-content: space-between; align-items: center; padding-bottom: 12px; border-bottom: 1px solid #fcd34d; margin-bottom: 12px; }
    .partial-title { font-size: 11px; font-weight: 600; color: #92400e; }
    .partial-amount { font-size: 14px; font-weight: 700; color: #92400e; }
    .partial-previous { margin-bottom: 12px; }
    .partial-label { font-size: 9px; text-transform: uppercase; letter-spacing: 0.5px; color: #b45309; font-weight: 600; margin-bottom: 8px; }
    .partial-item { display: flex; justify-content: space-between; font-size: 10px; color: #78350f; padding: 4px 0; }
    .partial-sum { display: flex; justify-content: space-between; font-size: 11px; font-weight: 600; color: #78350f; padding-top: 8px; margin-top: 8px; border-top: 1px dashed #fbbf24; }
    .partial-progress { margin-top: 8px; }
    .progress-bar { height: 8px; background: #fef3c7; border-radius: 4px; overflow: hidden; }
    .progress-fill { height: 100%; background: linear-gradient(90deg, #22c55e 0%, #eab308 100%); border-radius: 4px; }
    .progress-labels { display: flex; justify-content: space-between; font-size: 9px; color: #a16207; margin-top: 6px; }
    .intro-text { margin-bottom: 24px; font-size: 11px; color: #52525b; line-height: 1.6; white-space: pre-line; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 8px; }
    thead tr { border-bottom: 2px solid #09090b; }
    th { text-align: left; padding: 10px 8px; font-size: 9px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.5px; color: #71717a; }
    th:nth-child(2), th:nth-child(3) { text-align: center; width: 60px; }
    th:nth-child(4) { text-align: right; width: 90px; }
    tbody tr { border-bottom: none; }
    tbody tr + tr { border-top: 1px solid #f4f4f5; }
    tbody tr:first-child td { padding-top: 16px; }
    td { padding: 12px 8px; vertical-align: top; }
    td:nth-child(2), td:nth-child(3) { text-align: center; }
    td:nth-child(4) { text-align: right; font-weight: 500; }
    .item-title { font-weight: 500; color: #09090b; }
    .item-sub { font-size: 10px; color: #71717a; margin-top: 2px; }
    .summary-row { display: flex; justify-content: space-between; align-items: flex-end; padding-top: 20px; border-top: 1px solid #e4e4e7; margin-bottom: 24px; }
    .summary-row.no-qr { justify-content: flex-end; }
    .qr-block { display: flex; align-items: center; gap: 10px; }
    .qr-code { width: 65px; height: 65px; }
    .qr-info { font-size: 10px; color: #a1a1aa; line-height: 1.5; }
    .qr-info strong { display: block; font-size: 11px; color: #52525b; font-weight: 500; }
    .totals-block { text-align: right; min-width: 180px; }
    .total-line { display: flex; justify-content: space-between; padding: 4px 0; font-size: 12px; color: #71717a; }
    .total-line.deduction { color: #dc2626; }
    .total-line.subtotal { padding-top: 6px; margin-top: 4px; border-top: 1px dashed #d4d4d8; font-weight: 500; color: #09090b; }
    .total-line.final { margin-top: 6px; padding-top: 8px; border-top: 2px solid #09090b; font-size: 16px; font-weight: 700; color: #09090b; }
    .footer-text-section { margin-bottom: 24px; font-size: 11px; color: #52525b; line-height: 1.6; white-space: pre-line; }
    .payment-notice { margin-top: 24px; margin-bottom: 24px; font-size: 11px; color: #52525b; line-height: 1.8; white-space: pre-line; }
    .status-badge { display: inline-block; padding: 8px 16px; border-radius: 8px; font-size: 11px; font-weight: 600; margin-bottom: 24px; }
    .status-badge.paid { background: linear-gradient(135deg, #dcfce7 0%, #bbf7d0 100%); color: #166534; border: 1px solid #86efac; }
    .footer { position: fixed; bottom: 0; left: 0; right: 0; padding: 15px 48px; border-top: 1px solid #e4e4e7; display: flex; gap: 24px; font-size: 9px; color: #71717a; background: #fff; }
    .footer-col { flex: 1; }
    .footer-title { font-size: 8px; text-transform: uppercase; letter-spacing: 0.5px; color: #a1a1aa; font-weight: 600; margin-bottom: 4px; }
    .footer-content { line-height: 1.6; }
    body { padding-bottom: 80px; }
    @media print { body { padding: 0; padding-bottom: 80px; } @page { margin: 15mm; margin-bottom: 25mm; } .footer { position: fixed; bottom: 0; } }
  </style>
</head>
<body>
  <header class="header">
    <div class="header-left">
      <div class="doc-type">${docTitle}</div>
      <div class="doc-number">${invoice.number || 'Entwurf'}</div>
      ${invoice.isStorno && invoice.stornoOfInvoiceId ? '<div style="font-size: 11px; color: #dc2626; margin-top: 4px; font-weight: 600;">Storno zu Rechnung: ' + (invoice.description || '').replace('Stornorechnung zu ', '') + '</div>' : ''}
    </div>
    <div class="header-right">
      ${logoBase64 ? '<img src="' + logoBase64 + '" class="logo" alt="Logo">' : ''}
      <div class="company-name">${settings.name || 'Firma'}</div>
      <div class="company-details">${settings.street || ''}<br>${settings.zip || ''} ${settings.city || ''}<br>${settings.phone ? settings.phone + ' · ' : ''}${settings.email || ''}</div>
    </div>
  </header>
  <div class="meta-bar">${metaItems.join('')}</div>
  <div class="recipient-section">
    <div class="recipient">
      <div class="recipient-label">Empfänger</div>
      <div class="recipient-name">${invoice.customer || 'Kunde'}</div>
      <div class="recipient-address">${invoice.customerAddress || ''}</div>
      ${invoice.customerUID ? '<div class="recipient-meta">UID: ' + invoice.customerUID + '</div>' : ''}
      ${invoice.customerNumber ? '<div class="recipient-meta">Kundennr.: ' + invoice.customerNumber + '</div>' : ''}
    </div>
    ${projectLabel || invoice.locationAddress ? '<div class="project-box">' + (projectLabel ? '<div class="label">Projekt</div><div class="value">' + (projectCode ? projectCode + ' – ' : '') + projectLabel + '</div>' : '') + (invoice.locationAddress ? '<div class="label" style="margin-top: 8px;">Leistungsort</div><div class="value">' + invoice.locationAddress + '</div>' : '') + '</div>' : ''}
  </div>
  ${partialInvoiceHtml}
  ${invoice.introText ? '<div class="intro-text">' + invoice.introText + '</div>' : ''}
  <table><thead><tr><th>Beschreibung</th><th>Menge</th><th>Einheit</th><th>Netto</th></tr></thead><tbody>${itemsHtml}</tbody></table>
  <div class="summary-row ${qrHtml ? '' : 'no-qr'}">
    ${qrHtml}
    <div class="totals-block">
      ${isFinal && previousTotal > 0 ? '<div class="total-line"><span>Auftragssumme netto</span><span>€' + formatNum(contractAmount) + '</span></div><div class="total-line deduction"><span>Abzgl. Teilrechnungen</span><span>-€' + formatNum(previousTotal) + '</span></div><div class="total-line subtotal"><span>Restzahlung netto</span><span>€' + formatNum(netTotal) + '</span></div>' + taxLines + ortstaxeLine + '<div class="total-line final"><span>' + (ortstaxeAmount > 0 ? 'Gesamt' : 'Brutto') + '</span><span>€' + formatNum(grossTotal + ortstaxeAmount) + '</span></div>' : '<div class="total-line"><span>Zwischensumme (Netto)</span><span>€' + formatNum(netTotal) + '</span></div>' + taxLines + ortstaxeLine + '<div class="total-line final"><span>' + (ortstaxeAmount > 0 ? 'Rechnungsbetrag' : 'Brutto') + '</span><span>€' + formatNum(grossTotal + ortstaxeAmount) + '</span></div>'}
    </div>
  </div>
  <div class="payment-notice">${invoice.footerText || 'Bitte überweisen Sie den Rechnungsbetrag unter Angabe der Rechnungsnummer auf das unten angegebene Konto.\n\nVielen Dank für Ihren Auftrag!'}</div>
  ${invoice.isReverseCharge ? '<div style="margin-top: 12px; padding: 10px 14px; background: #fffbeb; border: 1px solid #fbbf24; border-radius: 6px; font-size: 10px; color: #92400e; font-weight: 600;">Reverse Charge gemäß § 19 UStG – Steuerschuld geht auf den Leistungsempfänger über.</div>' : ''}
  ${statusBadgeHtml}
  <footer class="footer">
    <div class="footer-col"><div class="footer-title">Bankverbindung</div><div class="footer-content">${settings.bankName ? settings.bankName + '<br>' : ''}${settings.iban || 'IBAN nicht hinterlegt'}${settings.bic ? '<br>BIC: ' + settings.bic : ''}</div></div>
    <div class="footer-col"><div class="footer-title">Firmendaten</div><div class="footer-content">${settings.name || 'Firma'}<br>${settings.street || ''}<br>${settings.zip || ''} ${settings.city || ''}${settings.uid ? '<br>UID: ' + settings.uid : ''}</div></div>
    <div class="footer-col"><div class="footer-title">Kontakt</div><div class="footer-content">${settings.phone || ''}<br>${settings.email || ''}</div></div>
  </footer>
</body>
</html>`;
};

const generateDesign2 = (invoice, settings, data) => {
  const { formatNum, formatDate, getUnitLabel, isPartial, isFinal, simplePartialInvoice, previousPartialInvoices, previousTotal, contractAmount,
    partialNumber, progressPercent, remainingAmount, items, netTotal, grossTotal, taxByRate, qrCodeBase64, logoBase64, logoSize,
    project, projectLabel, projectCode, offer, offerLabel, docTitle } = data;
  
  const senderLine = (settings.name || 'Firma') + ' - ' + (settings.street || settings.address || '') + ' - ' + (settings.zip || '') + ' ' + (settings.city || '');
  
  // Berechne zuerst die Summe bisheriger Teilrechnungen
  let deductionTotal = 0;
  if (previousPartialInvoices.length > 0) {
    deductionTotal = previousPartialInvoices.reduce((sum, inv) => sum + (inv.netAmount || 0), 0);
  }
  
  // Bei Teilrechnungen: Position zeigt kumulativen Wert - AUSSER bei "Einfache Abrechnung"
  // simplePartialInvoice = true → keine kumulative Berechnung, direkt eingegebener Betrag
  const useCumulativeLogic = previousPartialInvoices.length > 0 && !simplePartialInvoice && !isFinal;
  const cumulativeAmount = (isFinal && contractAmount > 0) ? contractAmount : (useCumulativeLogic ? (netTotal + deductionTotal) : netTotal);
  
  const itemsHtml = items.map((item, idx) => {
    const unit = getUnitLabel(item.unitType);
    const unitPrice = item.unitPriceNet || (item.totalNet / (item.quantity || 1));
    // Bei Teilrechnungen mit einer Position: zeige kumulativen Wert (außer bei simplePartialInvoice)
    const displayTotal = (useCumulativeLogic && items.length === 1) ? cumulativeAmount : item.totalNet;
    const displayUnitPrice = (useCumulativeLogic && items.length === 1) ? (cumulativeAmount / (item.quantity || 1)) : unitPrice;
    return '<tr><td class="pos-col">' + (idx + 1) + '.</td><td class="desc-col">' + (item.description || 'Position ' + (idx + 1)) + (item.notes ? '<br><span class="item-notes">' + item.notes + '</span>' : '') + '</td><td class="qty-col">' + (item.quantity || 1) + ' ' + unit + '</td><td class="price-col">' + formatNum(displayUnitPrice) + ' EUR</td><td class="total-col">' + formatNum(displayTotal) + ' EUR</td></tr>';
  }).join('');
  
  // Berechne Restbetrag nach Abzug bisheriger Teilrechnungen
  const taxRate = Object.keys(taxByRate).length > 0 ? parseFloat(Object.keys(taxByRate)[0]) / 100 : 0.20;
  const ortstaxeAmount = invoice.ortstaxeAmount || 0;
  
  let totalsHtml = '';
  
  if (isFinal && previousPartialInvoices.length > 0) {
    // Schlussrechnung: Auftragssumme - alle bisherigen TR (auch einfache) = Restbetrag
    const remainingNet = contractAmount - deductionTotal;
    const remainingTax = remainingNet * taxRate;
    const remainingGross = remainingNet + remainingTax;
    totalsHtml = '<tr class="sum-row"><td colspan="4">Auftragssumme (netto)</td><td>' + formatNum(contractAmount) + ' EUR</td></tr>';
    previousPartialInvoices.forEach((inv, idx) => {
      totalsHtml += '<tr class="deduction-row"><td colspan="4">Abzüglich ' + (inv.partialInvoiceNumber || idx + 1) + '. Teilrechnung - ' + inv.number + '</td><td>-' + formatNum(inv.netAmount || 0) + ' EUR</td></tr>';
    });
    totalsHtml += '<tr class="net-row"><td colspan="4">Gesamtbetrag netto</td><td>' + formatNum(remainingNet) + ' EUR</td></tr>';
    totalsHtml += '<tr class="tax-row"><td colspan="4">Enthaltene Umsatzsteuer ' + (taxRate * 100).toFixed(0) + '%</td><td>' + formatNum(remainingTax) + ' EUR</td></tr>';
    totalsHtml += '<tr class="gross-row"><td colspan="4">Gesamtbetrag brutto</td><td>' + formatNum(remainingGross + ortstaxeAmount) + ' EUR</td></tr>';
  } else if (useCumulativeLogic) {
    // Normale Teilrechnung mit kumulativer Logik
    const remainingNet = cumulativeAmount - deductionTotal;
    const remainingTax = remainingNet * taxRate;
    const remainingGross = remainingNet + remainingTax;
    totalsHtml = '<tr class="sum-row"><td colspan="4">Summe Positionen</td><td>' + formatNum(cumulativeAmount) + ' EUR</td></tr>';
    previousPartialInvoices.forEach((inv, idx) => {
      totalsHtml += '<tr class="deduction-row"><td colspan="4">Abzüglich ' + (inv.partialInvoiceNumber || idx + 1) + '. Teilrechnung - ' + inv.number + '</td><td>-' + formatNum(inv.netAmount || 0) + ' EUR</td></tr>';
    });
    totalsHtml += '<tr class="net-row"><td colspan="4">Gesamtbetrag netto</td><td>' + formatNum(remainingNet) + ' EUR</td></tr>';
    totalsHtml += '<tr class="tax-row"><td colspan="4">Enthaltene Umsatzsteuer ' + (taxRate * 100).toFixed(0) + '%</td><td>' + formatNum(remainingTax) + ' EUR</td></tr>';
    totalsHtml += '<tr class="gross-row"><td colspan="4">Gesamtbetrag brutto</td><td>' + formatNum(remainingGross + ortstaxeAmount) + ' EUR</td></tr>';
  } else {
    // Ohne Abzüge: Netto + MwSt + Ortstaxe = Gesamt
    totalsHtml = '<tr class="net-row"><td colspan="4">Netto</td><td>' + formatNum(netTotal) + ' EUR</td></tr>';
    Object.keys(taxByRate).forEach(rate => {
      totalsHtml += '<tr class="tax-row"><td colspan="4">+ USt. ' + rate + '%</td><td>' + formatNum(taxByRate[rate].tax) + ' EUR</td></tr>';
    });
    if (ortstaxeAmount > 0) {
      totalsHtml += '<tr class="tax-row"><td colspan="4">+ Ortstaxe' + (invoice.ortstaxeType === 'percent' ? ' (' + invoice.ortstaxeValue + '%)' : '') + '</td><td>' + formatNum(ortstaxeAmount) + ' EUR</td></tr>';
    }
    totalsHtml += '<tr class="gross-row"><td colspan="4">' + (ortstaxeAmount > 0 ? 'Rechnungsbetrag' : 'Gesamtbetrag brutto') + '</td><td>' + formatNum(grossTotal + ortstaxeAmount) + ' EUR</td></tr>';
  }

  return `<!DOCTYPE html>
<html lang="de">
<head>
  <meta charset="UTF-8">
  <title>${docTitle} ${invoice.number || ''}</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    @page { size: A4; margin: 15mm 20mm; }
    body { font-family: Arial, Helvetica, sans-serif; font-size: 10pt; line-height: 1.4; color: #000; background: #fff; padding: 15mm 20mm; max-width: 210mm; }
    .header { display: flex; justify-content: flex-end; margin-bottom: 8mm; }
    .logo { max-width: ${Math.round(logoSize * 1.5)}px; max-height: ${logoSize}px; object-fit: contain; }
    .sender-line { font-size: 8pt; color: #000; border-bottom: 1px solid #000; padding-bottom: 2px; margin-bottom: 8mm; display: inline-block; }
    .address-meta-block { display: flex; justify-content: space-between; margin-bottom: 12mm; }
    .recipient { flex: 1; font-size: 10pt; line-height: 1.5; max-width: 50%; }
    .recipient-name { font-weight: bold; }
    .meta-table { width: 48%; min-width: 240px; }
    .meta-table table { width: 100%; border-collapse: collapse; font-size: 10pt; }
    .meta-table td { padding: 2px 0; vertical-align: top; }
    .meta-table td:first-child { color: #000; padding-right: 20px; white-space: nowrap; }
    .meta-table td:last-child { text-align: right; }
    .meta-table tr:first-child td { font-weight: bold; font-style: italic; font-size: 11pt; }
    .invoice-title { font-size: 14pt; font-weight: bold; font-style: italic; margin-bottom: 5mm; }
    .intro-text { margin-bottom: 6mm; font-size: 10pt; white-space: pre-line; }
    .project-line { margin-bottom: 6mm; font-size: 10pt; }
    .partial-label { font-weight: bold; margin-bottom: 4mm; font-size: 10pt; }
    .items-table { width: 100%; border-collapse: collapse; margin-bottom: 2mm; font-size: 10pt; }
    .items-table thead tr { border-bottom: 1px solid #000; }
    .items-table th { text-align: left; padding: 4px 5px; font-weight: normal; font-style: italic; }
    .items-table th.qty-col, .items-table th.price-col, .items-table th.total-col { text-align: right; }
    .items-table td { padding: 5px 5px; vertical-align: top; }
    .items-table .pos-col { width: 35px; }
    .items-table .qty-col { width: 70px; text-align: right; }
    .items-table .price-col { width: 100px; text-align: right; }
    .items-table .total-col { width: 110px; text-align: right; }
    .items-table tbody tr:last-child { border-bottom: 1px solid #000; }
    .item-notes { font-size: 9pt; color: #555; }
    .totals-table { width: 100%; border-collapse: collapse; font-size: 10pt; margin-bottom: 8mm; }
    .totals-table td { padding: 3px 5px; }
    .totals-table td:first-child { text-align: left; }
    .totals-table td:last-child { text-align: right; width: 110px; }
    .totals-table .sum-row td { padding-top: 6px; }
    .totals-table .deduction-row td { color: #000; }
    .totals-table .net-row td { padding-top: 4px; }
    .totals-table .gross-row td { font-weight: bold; padding-top: 4px; }
    .footer-text { margin-top: 8mm; margin-bottom: 8mm; font-size: 10pt; line-height: 1.5; white-space: pre-line; }
    .payment-notice { margin-top: 8mm; margin-bottom: 8mm; font-size: 10pt; line-height: 1.8; white-space: pre-line; }
    .contract-info { background: #f0f9ff; border: 1px solid #0284c7; padding: 3mm 4mm; margin-bottom: 5mm; font-size: 10pt; color: #0369a1; }
    .qr-section { text-align: center; margin: 8mm 0; }
    .qr-code { width: 80px; height: 80px; }
    .qr-label { font-size: 8pt; color: #666; margin-top: 2mm; }
    .signature { margin-top: 5mm; margin-bottom: 10mm; font-size: 10pt; }
    .page-number { text-align: right; font-size: 9pt; margin-bottom: 3mm; }
    .status-badge { display: inline-block; padding: 6px 12px; border: 2px solid #22c55e; color: #166534; font-weight: bold; font-size: 10pt; margin-bottom: 8mm; }
    .footer { position: fixed; bottom: 0; left: 0; right: 0; padding: 4mm 20mm; display: flex; justify-content: space-between; font-size: 8pt; color: #000; border-top: 1px solid #ccc; background: #fff; }
    .footer-col { flex: 1; padding-right: 10px; }
    .footer-col:last-child { padding-right: 0; }
    .footer-title { font-size: 7pt; font-weight: bold; text-transform: uppercase; letter-spacing: 0.5px; color: #666; margin-bottom: 2mm; border-bottom: 1px solid #ddd; padding-bottom: 1mm; }
    .footer-content { font-size: 8pt; line-height: 1.5; }
    body { padding-bottom: 28mm; }
    @media print { body { padding: 0; padding-bottom: 28mm; } @page { margin-bottom: 32mm; } .footer { position: fixed; bottom: 0; } }
  </style>
</head>
<body>
  <div class="header">${logoBase64 ? '<img src="' + logoBase64 + '" class="logo" alt="Logo">' : ''}</div>
  <div class="sender-line">${senderLine}</div>
  <div class="address-meta-block">
    <div class="recipient">
      <div class="recipient-name">${invoice.customer || 'Kunde'}</div>
      <div>${(invoice.customerAddress || '').replace(/\n/g, '<br>')}</div>
      ${invoice.customerUID ? '<div style="margin-top: 3mm;">' + invoice.customerUID + '</div>' : ''}
    </div>
    <div class="meta-table">
      <table>
        <tr><td>Rechnungs-Nr.</td><td>${invoice.number || 'Entwurf'}</td></tr>
        <tr><td>Rechnungsdatum</td><td>${formatDate(invoice.date)}</td></tr>
        <tr><td>Fällig bis</td><td>${formatDate(invoice.dueDate)}</td></tr>
        ${invoice.customerNumber ? '<tr><td>Ihre Kundennummer</td><td>' + invoice.customerNumber + '</td></tr>' : ''}
        ${offerLabel ? '<tr><td>Angebot</td><td>' + offerLabel + '</td></tr>' : ''}
        ${(invoice.servicePeriodFrom || invoice.servicePeriodTo) ? '<tr><td>Leistungszeitraum</td><td>' + formatDate(invoice.servicePeriodFrom || '') + ' – ' + formatDate(invoice.servicePeriodTo || '') + '</td></tr>' : ''}
      </table>
    </div>
  </div>
  <div class="invoice-title">${invoice.isStorno ? 'Stornorechnung' : 'Rechnung'} Nr. ${invoice.number || 'Entwurf'}</div>
  ${invoice.isStorno && invoice.stornoOfInvoiceId ? '<div style="font-size: 11px; color: #dc2626; margin-bottom: 8px; font-weight: 600;">Storno zu Rechnung: ' + (invoice.description || '').replace('Stornorechnung zu ', '') + '</div>' : ''}
  ${invoice.introText ? '<div class="intro-text">' + invoice.introText + '</div>' : '<div class="intro-text">Sehr geehrte Damen und Herren,\nHiermit stellen wir Ihnen die folgenden Leistungen in Rechnung:</div>'}
  ${projectLabel || invoice.locationAddress ? '<div class="project-line">' + (projectLabel ? '<strong>Projekt:</strong> ' + (projectCode ? projectCode + ' - ' : '') + projectLabel : '') + (projectLabel && invoice.locationAddress ? ' | ' : '') + (invoice.locationAddress ? '<strong>Leistungsort:</strong> ' + invoice.locationAddress : '') + '</div>' : ''}
  ${isPartial ? '<div class="partial-label">' + (isFinal ? 'Schlussrechnung' : partialNumber + '. Teilrechnung') + '</div>' : ''}
  ${(isPartial && invoice.showContractDetails !== false && contractAmount > 0) ? '<div class="contract-info"><strong>Auftragssumme gemäß Angebot' + (offerLabel ? ' ' + offerLabel : '') + ':</strong> ' + formatNum(contractAmount) + ' EUR</div>' : ''}
  ${invoice.status === 'Bezahlt' && invoice.paidDate ? '<div class="status-badge">BEZAHLT am ' + formatDate(invoice.paidDate) + '</div>' : ''}
  <table class="items-table">
    <thead><tr><th class="pos-col">Pos.</th><th class="desc-col">Beschreibung</th><th class="qty-col">Menge</th><th class="price-col">Einzelpreis (netto)</th><th class="total-col">Netto</th></tr></thead>
    <tbody>${itemsHtml}</tbody>
  </table>
  <table class="totals-table">${totalsHtml}</table>
  <div class="payment-notice">${invoice.footerText || 'Bitte überweisen Sie den Rechnungsbetrag unter Angabe der Rechnungsnummer auf das unten angegebene Konto.\n\nVielen Dank für Ihren Auftrag!'}</div>
  ${invoice.isReverseCharge ? '<div style="margin-top: 12px; padding: 10px 14px; background: #fffbeb; border: 1px solid #fbbf24; border-radius: 6px; font-size: 10px; color: #92400e; font-weight: 600;">Reverse Charge gemäß § 19 UStG – Steuerschuld geht auf den Leistungsempfänger über.</div>' : ''}
  ${qrCodeBase64 ? '<div class="qr-section"><img src="' + qrCodeBase64 + '" class="qr-code" alt="QR-Code"><div class="qr-label">EPC QR-Code für Schnellzahlung</div></div>' : ''}
  <div class="signature">Mit freundlichen Grüßen<br>${settings.name || 'Firma'}</div>
  <footer class="footer">
    <div class="footer-col"><div class="footer-title">Bankverbindung</div><div class="footer-content">${settings.iban ? (settings.bankName ? settings.bankName + '<br>' : '') + 'IBAN: ' + settings.iban + (settings.bic ? '<br>BIC: ' + settings.bic : '') : 'Keine Bankdaten angegeben'}</div></div>
    <div class="footer-col"><div class="footer-title">Firmendaten</div><div class="footer-content">${settings.name || 'Firma'}<br>${settings.street || settings.address || ''}<br>${settings.zip || ''} ${settings.city || ''}${settings.uid ? '<br>USt.-ID: ' + settings.uid : ''}</div></div>
    <div class="footer-col"><div class="footer-title">Kontakt</div><div class="footer-content">${settings.phone || settings.email ? (settings.phone ? 'Tel.: ' + settings.phone + '<br>' : '') + (settings.email ? 'E-Mail: ' + settings.email : '') : 'Keine Kontaktdaten angegeben'}</div></div>
  </footer>
</body>
</html>`;
};

module.exports = { generateInvoiceHTML };
