// ============================================
// E/A-RECHNUNG PDF ROUTE
// Generiert professionelle Einnahmen-Ausgaben-Rechnung via Puppeteer
// ============================================
const express = require('express');
const puppeteer = require('puppeteer');

module.exports = function(deps) {
  const router = express.Router();
  const { authenticateToken, getTenantDb } = deps;

  let browserInstance = null;
  const getBrowser = async () => {
    if (!browserInstance || !browserInstance.isConnected()) {
      browserInstance = await puppeteer.launch({
        headless: 'new',
        args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage']
      });
    }
    return browserInstance;
  };

  // POST /api/reports/ea-rechnung
  router.post('/api/reports/ea-rechnung', authenticateToken, async (req, res) => {
    try {
      const { year, eaData, companySettings, legalForm, isCapitalCompany, isSmallBusiness } = req.body;
      if (!year || !eaData) return res.status(400).json({ error: 'year und eaData erforderlich' });

      const fmt = (n) => (n || 0).toLocaleString('de-AT', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      const settings = companySettings || {};
      const now = new Date();
      const dateStr = now.toLocaleDateString('de-AT', { day: 'numeric', month: 'long', year: 'numeric' });
      const timeStr = now.toLocaleTimeString('de-AT', { hour: '2-digit', minute: '2-digit' });
      
      const ausgabenTotal = (eaData.ausgabenGesamt || 0) + (eaData.afaGesamt || 0) + (eaData.personalaufwand || 0);
      const gewinnColor = eaData.gewinnVorSteuer >= 0 ? '#0d7a3e' : '#b91c1c';
      const nachSteuerColor = eaData.gewinnNachSteuer >= 0 ? '#0d7a3e' : '#b91c1c';

      // Rechtsform Label
      const formLabels = { einzelunternehmen: 'Einzelunternehmen', gmbh: 'GmbH', kg: 'KG', og: 'OG', ag: 'AG', gesnbr: 'GesbR', verein: 'Verein' };
      const formLabel = formLabels[legalForm] || '';

      // Ausgaben-Kategorien sortiert
      const kategorien = Object.entries(eaData.ausgabenKategorien || {}).sort((a, b) => b[1] - a[1]);

      // Kennzahlen
      const einnahmen = eaData.einnahmenAR || 0;
      const umsatzrendite = einnahmen > 0 ? (eaData.gewinnVorSteuer / einnahmen * 100).toFixed(1) : '0,0';
      const kostenquote = einnahmen > 0 ? (ausgabenTotal / einnahmen * 100).toFixed(1) : '0,0';
      const personalquote = einnahmen > 0 && eaData.personalaufwand > 0 ? (eaData.personalaufwand / einnahmen * 100).toFixed(1) : null;

      const html = `<!DOCTYPE html>
<html><head><meta charset="utf-8">
<style>
  @page { size: A4; margin: 0; }
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif; color: #1a1a1a; font-size: 10pt; line-height: 1.5; }
  
  .page { width: 210mm; min-height: 297mm; padding: 20mm 22mm 25mm 22mm; position: relative; }
  
  /* Header */
  .header { display: flex; justify-content: space-between; align-items: flex-start; padding-bottom: 14px; border-bottom: 2.5px solid #1a3a6e; margin-bottom: 20px; }
  .company-info h1 { font-size: 16pt; font-weight: 700; color: #1a3a6e; margin-bottom: 2px; }
  .company-info .details { font-size: 8pt; color: #666; line-height: 1.6; }
  .doc-title { text-align: right; }
  .doc-title h2 { font-size: 13pt; font-weight: 700; color: #1a3a6e; margin-bottom: 2px; }
  .doc-title .subtitle { font-size: 10pt; color: #444; }
  .doc-title .date { font-size: 8pt; color: #999; margin-top: 3px; }
  
  /* Meta bar */
  .meta-bar { background: #f5f6f8; border-radius: 6px; padding: 10px 16px; margin-bottom: 22px; display: flex; gap: 20px; font-size: 8.5pt; color: #555; }
  .meta-bar .item { display: flex; gap: 5px; }
  .meta-bar .label { font-weight: 600; color: #333; }
  
  /* Sections */
  .section { margin-bottom: 18px; }
  .section-header { display: flex; align-items: center; gap: 8px; padding: 7px 12px; background: #f0f2f7; border-left: 3px solid #1a3a6e; margin-bottom: 2px; }
  .section-header .num { font-weight: 700; font-size: 9pt; color: #1a3a6e; }
  .section-header .title { font-weight: 700; font-size: 9.5pt; color: #1a3a6e; text-transform: uppercase; letter-spacing: 0.5px; }
  
  /* Table rows */
  .row { display: flex; justify-content: space-between; padding: 5px 14px 5px 28px; font-size: 9.5pt; }
  .row:nth-child(even) { background: #fafbfc; }
  .row .label { color: #333; }
  .row .amount { font-weight: 500; text-align: right; min-width: 100px; font-variant-numeric: tabular-nums; }
  
  /* Subtotal */
  .subtotal { display: flex; justify-content: space-between; padding: 8px 14px 8px 28px; border-top: 1.5px solid #1a3a6e; margin-top: 4px; }
  .subtotal .label { font-weight: 700; font-size: 10pt; color: #1a1a1a; }
  .subtotal .amount { font-weight: 700; font-size: 10pt; text-align: right; min-width: 100px; }
  
  /* Result box */
  .result-section { margin-top: 10px; margin-bottom: 18px; }
  .result-box { border: 2px solid #1a3a6e; border-radius: 6px; overflow: hidden; }
  .result-header { background: #1a3a6e; color: white; padding: 8px 14px; font-weight: 700; font-size: 10pt; text-transform: uppercase; letter-spacing: 0.5px; }
  .result-row { display: flex; justify-content: space-between; padding: 8px 14px; font-size: 10pt; }
  .result-row.tax { font-size: 9pt; color: #666; border-bottom: 1px solid #e5e7eb; }
  .result-row.final { background: #f8faf8; padding: 12px 14px; }
  .result-row .label { font-weight: 600; }
  .result-row .amount { font-weight: 700; text-align: right; min-width: 120px; font-variant-numeric: tabular-nums; }
  .result-row.final .label { font-size: 12pt; font-weight: 700; color: #1a1a1a; }
  .result-row.final .amount { font-size: 13pt; }
  
  /* Kennzahlen */
  .kennzahlen { margin-top: 16px; padding-top: 14px; border-top: 1px solid #ddd; }
  .kennzahlen h3 { font-size: 9pt; font-weight: 700; color: #1a3a6e; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 10px; }
  .kpi-grid { display: flex; gap: 12px; }
  .kpi-card { flex: 1; background: #f5f6f8; border-radius: 6px; padding: 10px 14px; text-align: center; }
  .kpi-card .kpi-value { font-size: 16pt; font-weight: 700; color: #1a3a6e; }
  .kpi-card .kpi-label { font-size: 7.5pt; color: #888; margin-top: 2px; text-transform: uppercase; letter-spacing: 0.3px; }
  
  /* Footer */
  .footer { position: fixed; bottom: 0; left: 0; right: 0; padding: 10px 22mm 8mm 22mm; border-top: 1px solid #ddd; }
  .footer-content { display: flex; justify-content: space-between; font-size: 7pt; color: #aaa; }
  .footer-legal { font-size: 7pt; color: #bbb; margin-top: 4px; font-style: italic; }
</style>
</head><body>
<div class="page">
  
  <!-- HEADER -->
  <div class="header">
    <div class="company-info">
      <h1>${settings.name || 'Firma'}</h1>
      <div class="details">
        ${[settings.address || [settings.street, settings.houseNumber].filter(Boolean).join(' '), [settings.zip, settings.city].filter(Boolean).join(' ')].filter(Boolean).join(', ')}<br>
        ${[settings.uid ? 'UID: ' + settings.uid : '', settings.taxNumber ? 'StNr: ' + settings.taxNumber : '', settings.fn ? 'FN: ' + settings.fn : ''].filter(Boolean).join(' &middot; ')}
      </div>
    </div>
    <div class="doc-title">
      <h2>Einnahmen-Ausgaben-Rechnung</h2>
      <div class="subtitle">Geschäftsjahr ${year}</div>
      <div class="date">Stand: ${dateStr}</div>
    </div>
  </div>
  
  <!-- META BAR -->
  <div class="meta-bar">
    <div class="item"><span class="label">Zeitraum:</span> 01.01.${year} – 31.12.${year}</div>
    <div class="item"><span class="label">Methode:</span> Zufluss-/Abflussprinzip (§ 4 Abs. 3 EStG)</div>
    ${formLabel ? '<div class="item"><span class="label">Rechtsform:</span> ' + formLabel + (isSmallBusiness ? ' (Kleinunternehmer)' : '') + '</div>' : ''}
  </div>
  
  <!-- I. EINNAHMEN -->
  <div class="section">
    <div class="section-header">
      <span class="num">I.</span>
      <span class="title">Betriebseinnahmen</span>
    </div>
    <div class="row"><span class="label">Erlöse aus Ausgangsrechnungen (netto)</span><span class="amount">€ ${fmt(einnahmen)}</span></div>
    <div class="subtotal"><span class="label">Summe Betriebseinnahmen</span><span class="amount" style="color: #0d7a3e">€ ${fmt(einnahmen)}</span></div>
  </div>
  
  <!-- II. AUSGABEN -->
  <div class="section">
    <div class="section-header">
      <span class="num">II.</span>
      <span class="title">Betriebsausgaben</span>
    </div>
    ${kategorien.length > 0 ? kategorien.map(([cat, val]) => 
      '<div class="row"><span class="label">' + cat + '</span><span class="amount">€ ' + fmt(val) + '</span></div>'
    ).join('') : '<div class="row"><span class="label" style="color:#aaa">Keine Betriebsausgaben erfasst</span><span class="amount">€ 0,00</span></div>'}
    ${eaData.afaGesamt > 0 ? '<div class="row"><span class="label">Abschreibungen (AfA)</span><span class="amount">€ ' + fmt(eaData.afaGesamt) + '</span></div>' : ''}
    ${eaData.personalaufwand > 0 ? '<div class="row"><span class="label">Personalaufwand (inkl. Lohnnebenkosten)</span><span class="amount">€ ' + fmt(eaData.personalaufwand) + '</span></div>' : ''}
    <div class="subtotal"><span class="label">Summe Betriebsausgaben</span><span class="amount" style="color: #b91c1c">€ ${fmt(ausgabenTotal)}</span></div>
  </div>
  
  <!-- III. ERGEBNIS -->
  <div class="result-section">
    <div class="result-box">
      <div class="result-header">III. Betriebsergebnis</div>
      <div class="result-row">
        <span class="label">Gewinn / Verlust vor Steuern</span>
        <span class="amount" style="color: ${gewinnColor}">€ ${fmt(eaData.gewinnVorSteuer)}</span>
      </div>
      <div class="result-row tax">
        <span class="label">${isCapitalCompany ? 'Körperschaftsteuer (KÖSt 23%)' : 'Einkommensteuer (geschätzt, ESt-Tarif)'}</span>
        <span class="amount">- € ${fmt(eaData.steuer)}</span>
      </div>
      <div class="result-row final">
        <span class="label">Gewinn / Verlust nach Steuern</span>
        <span class="amount" style="color: ${nachSteuerColor}">€ ${fmt(eaData.gewinnNachSteuer)}</span>
      </div>
    </div>
  </div>
  
  <!-- KENNZAHLEN -->
  ${einnahmen > 0 ? `
  <div class="kennzahlen">
    <h3>Kennzahlen</h3>
    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-value">${umsatzrendite}%</div>
        <div class="kpi-label">Umsatzrendite</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-value">${kostenquote}%</div>
        <div class="kpi-label">Kostenquote</div>
      </div>
      ${personalquote ? '<div class="kpi-card"><div class="kpi-value">' + personalquote + '%</div><div class="kpi-label">Personalquote</div></div>' : ''}
      <div class="kpi-card">
        <div class="kpi-value">€ ${fmt(eaData.gewinnNachSteuer)}</div>
        <div class="kpi-label">Nettoergebnis</div>
      </div>
    </div>
  </div>` : ''}
  
  <!-- FOOTER -->
  <div class="footer">
    <div class="footer-content">
      <span>${settings.name || 'Firma'} &middot; ${[settings.address, [settings.zip, settings.city].filter(Boolean).join(' ')].filter(Boolean).join(', ')}</span>
      <span>Erstellt am ${dateStr}, ${timeStr} Uhr &middot; AxionShell ERP</span>
    </div>
    <div class="footer-legal">Diese Einnahmen-Ausgaben-Rechnung wurde nach dem Zufluss-/Abflussprinzip gemäß § 4 Abs. 3 EStG erstellt und dient als betriebswirtschaftliche Übersicht.</div>
  </div>
  
</div>
</body></html>`;

      const browser = await getBrowser();
      const page = await browser.newPage();
      
      try {
        await page.setContent(html, { waitUntil: 'domcontentloaded' });
        const pdfBuffer = await page.pdf({
          format: 'A4',
          printBackground: true,
          margin: { top: '0', right: '0', bottom: '0', left: '0' }
        });
        
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="EA-Rechnung_${year}.pdf"`);
        res.send(pdfBuffer);
      } finally {
        await page.close();
      }
    } catch (error) {
      console.error('❌ E/A-Rechnung PDF Fehler:', error);
      res.status(500).json({ error: error.message });
    }
  });

  return router;
};
