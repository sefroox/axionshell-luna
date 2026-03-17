const express = require('express');
const router = express.Router();
const puppeteer = require('puppeteer');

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

// SVG Wetter-Icons für PDF (identisch mit Frontend Frost-Design)
const weatherSvgIcon = (weatherCode) => {
  const c = weatherCode ?? -1;
  const s = 'width="20" height="20" viewBox="0 0 32 32"';
  const col = '#475569';
  // Klar (0-1)
  if (c >= 0 && c <= 1) return `<svg ${s}><circle cx="16" cy="16" r="6" fill="${col}"/><g stroke="${col}" stroke-width="2.2" stroke-linecap="round"><line x1="16" y1="3" x2="16" y2="6"/><line x1="16" y1="26" x2="16" y2="29"/><line x1="3" y1="16" x2="6" y2="16"/><line x1="26" y1="16" x2="29" y2="16"/><line x1="6.8" y1="6.8" x2="8.9" y2="8.9"/><line x1="23.1" y1="23.1" x2="25.2" y2="25.2"/><line x1="6.8" y1="25.2" x2="8.9" y2="23.1"/><line x1="23.1" y1="8.9" x2="25.2" y2="6.8"/></g></svg>`;
  // Teilweise bewölkt (2-3)
  if (c >= 2 && c <= 3) return `<svg ${s}><circle cx="13" cy="11" r="5" fill="${col}"/><g stroke="${col}" stroke-width="2" stroke-linecap="round"><line x1="13" y1="1.5" x2="13" y2="4"/><line x1="4.5" y1="11" x2="2" y2="11"/><line x1="7.3" y1="5.3" x2="5.5" y2="3.5"/><line x1="18.7" y1="5.3" x2="20.5" y2="3.5"/></g><path d="M10 26h15a4.5 4.5 0 0 0 .5-8.97 6 6 0 0 0-11.38-1.5A3.5 3.5 0 0 0 10 19V26z" fill="${col}"/></svg>`;
  // Nebel (45-48)
  if (c >= 45 && c <= 48) return `<svg ${s}><g stroke="${col}" stroke-width="2.2" stroke-linecap="round"><line x1="5" y1="10" x2="27" y2="10"/><line x1="3" y1="15" x2="29" y2="15"/><line x1="6" y1="20" x2="26" y2="20"/><line x1="8" y1="25" x2="24" y2="25"/></g></svg>`;
  // Schnee (71-77)
  if (c >= 71 && c <= 77) return `<svg ${s}><path d="M8 19h16a4.5 4.5 0 0 0 .5-8.97 6 6 0 0 0-11.38-1.5A3.5 3.5 0 0 0 8 12V19z" fill="${col}"/><circle cx="11" cy="23.5" r="1.2" fill="${col}"/><circle cx="16" cy="23" r="1.2" fill="${col}"/><circle cx="21" cy="24" r="1.2" fill="${col}"/><circle cx="13.5" cy="26.5" r="1.2" fill="${col}"/><circle cx="18.5" cy="27" r="1.2" fill="${col}"/></svg>`;
  // Regen (51-67, 80-82)
  if ((c >= 51 && c <= 67) || (c >= 80 && c <= 82)) return `<svg ${s}><path d="M8 19h16a4.5 4.5 0 0 0 .5-8.97 6 6 0 0 0-11.38-1.5A3.5 3.5 0 0 0 8 12V19z" fill="${col}"/><g stroke="${col}" stroke-width="1.8" stroke-linecap="round"><line x1="11" y1="22" x2="10" y2="26"/><line x1="16" y1="22" x2="15" y2="26"/><line x1="21" y1="22" x2="20" y2="26"/></g></svg>`;
  // Gewitter (95+)
  if (c >= 95) return `<svg ${s}><path d="M8 17h16a4.5 4.5 0 0 0 .5-8.97 6 6 0 0 0-11.38-1.5A3.5 3.5 0 0 0 8 10V17z" fill="${col}"/><polygon points="17,18.5 13,24 15.5,24 14,28.5 20,22 17.5,22 19,18.5" fill="${col}"/></svg>`;
  // Default: Wolke
  return `<svg ${s}><path d="M8 24h16a5 5 0 0 0 .5-9.97 6.5 6.5 0 0 0-12.38-1.5A4 4 0 0 0 8 16.5V24z" fill="${col}"/></svg>`;
};

module.exports = (deps) => {
  const { getTenantDb, authenticateToken } = deps;

  // POST /api/reports/project-file
  router.post('/api/reports/project-file', authenticateToken, async (req, res) => {
    try {
      const prefix = req.tenantPrefix || 'nexgen_';
      const { projectId, sections } = req.body;

      if (!projectId) return res.status(400).json({ error: 'projectId required' });

      // Load data
      const project = (getTenantDb('projects', prefix).getAll() || []).find(p => p.id === projectId);
      if (!project) return res.status(404).json({ error: 'Project not found' });

      const allInvoices = [
        ...(getTenantDb('invoicesIncoming', prefix).getAll() || []).map(i => ({ ...i, type: 'incoming' })),
        ...(getTenantDb('invoicesOutgoing', prefix).getAll() || []).map(i => ({ ...i, type: 'outgoing' }))
      ];
      const projectInvoices = allInvoices.filter(i => i.projectId === projectId);
      const incomingInvoices = projectInvoices.filter(i => i.type === 'incoming');
      const outgoingInvoices = projectInvoices.filter(i => i.type === 'outgoing');

      const offers = (getTenantDb('offers', prefix).getAll() || []).filter(o => o.projectId === projectId);
      const subOffers = (getTenantDb('subcontractorOffers', prefix).getAll() || []).filter(o => o.projectId === projectId);
      const tasks = (getTenantDb('tasks', prefix).getAll() || []).filter(t => t.relatedEntityId === projectId);
      const settings = getTenantDb('settings', prefix).get() || {};

      // Default sections
      const sec = sections || {
        cover: true,
        budget: true,
        incoming: true,
        outgoing: true,
        offers: true,
        subOffers: true,
        diary: true,
        tasks: true
      };

      const html = buildProjectFileHTML(project, incomingInvoices, outgoingInvoices, offers, subOffers, tasks, settings, sec);

      const browser = await getBrowser();
      const page = await browser.newPage();
      await page.setContent(html, { waitUntil: 'networkidle0' });
      const pdfBuffer = await page.pdf({
        format: 'A4',
        printBackground: true,
        margin: { top: 0, right: 0, bottom: 0, left: 0 }
      });
      await page.close();

      res.set({
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="Projektakte_${project.costCenterCode || project.name}.pdf"`
      });
      res.send(pdfBuffer);
    } catch (err) {
      console.error('Project file PDF error:', err);
      res.status(500).json({ error: 'PDF generation failed' });
    }
  });

  // ════════════════════════════════════════════
  // POST /api/reports/diary-pdf
  // Bautagebuch als Frost-Design PDF (Puppeteer)
  // ════════════════════════════════════════════
  router.post('/api/reports/diary-pdf', authenticateToken, async (req, res) => {
    try {
      const prefix = req.prefix;
      const { projectId } = req.body;
      console.log(`📄 Bautagebuch PDF für Projekt ${projectId} [${prefix}]`);
      
      const projectsDb = getTenantDb('projects', prefix);
      const project = projectsDb.getAll().find(p => p.id === projectId);
      if (!project) return res.status(404).json({ error: 'Projekt nicht gefunden' });
      
      const entries = [...(project.diaryEntries || [])].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
      const address = project.street 
        ? `${project.street}, ${project.zipCode} ${project.city}` 
        : project.address || '';

      const entryRows = entries.map(entry => {
        const dateFormatted = new Date(entry.date).toLocaleDateString('de-DE', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' });
        
        let weatherHtml = '';
        if (entry.weatherData) {
          const slots = [
            { key: 'morning', label: '08:00' },
            { key: 'noon', label: '13:00' },
            { key: 'evening', label: '18:00' }
          ];
          weatherHtml = `<div style="display:flex;gap:20px;margin-bottom:8px;padding:6px 0;">` +
            slots.map(s => {
              const wd = entry.weatherData[s.key];
              return `<span style="color:#64748b;font-size:11px;display:flex;align-items:center;gap:4px;">${weatherSvgIcon(wd?.weatherCode)} ${s.label}: ${wd?.temp != null ? '<strong>' + wd.temp + '°C</strong>' : '-'} ${wd?.code || ''}</span>`;
            }).join('') + `</div>`;
        } else if (entry.weather) {
          const cleanWeather = (entry.temperature || '').replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/gu, '').trim();
          weatherHtml = cleanWeather ? `<div style="color:#64748b;font-size:11px;margin-bottom:6px;">${cleanWeather}</div>` : '';
        }
        
        const imagesHtml = (entry.images && entry.images.length > 0) 
          ? `<div style="display:flex;gap:6px;margin-top:8px;">${entry.images.map(img => 
              `<img src="${img}" style="width:80px;height:60px;object-fit:cover;border-radius:4px;border:1px solid #e2e8f0;" />`
            ).join('')}</div>` 
          : '';

        return `
          <div style="border-left:3px solid #3b82f6;padding-left:12px;margin-bottom:20px;page-break-inside:avoid;">
            <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #e2e8f0;padding-bottom:6px;margin-bottom:6px;">
              <span style="font-weight:700;font-size:13px;color:#1e293b;">${dateFormatted}</span>
              <span style="font-size:11px;color:#94a3b8;">Personal: <strong>${entry.staffCount || 0}</strong> · ${entry.author || ''}</span>
            </div>
            ${weatherHtml}
            <div style="font-size:12px;color:#334155;white-space:pre-wrap;line-height:1.6;">${(entry.content || '').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</div>
            ${imagesHtml}
          </div>`;
      }).join('');

      const html = `<!DOCTYPE html>
<html lang="de">
<head>
<meta charset="UTF-8">
<style>
  @page { margin: 20mm 15mm; }
  body { font-family: 'Segoe UI', 'Inter', Arial, sans-serif; color: #1e293b; margin: 0; padding: 0; }
</style>
</head>
<body>
  <div style="border-bottom:3px solid #3b82f6;padding-bottom:16px;margin-bottom:24px;display:flex;justify-content:space-between;align-items:flex-start;">
    <div>
      <h1 style="margin:0;font-size:22px;font-weight:700;letter-spacing:0.5px;color:#1e293b;">BAUTAGEBUCH</h1>
      <p style="margin:4px 0 0;font-size:16px;font-weight:600;color:#3b82f6;">${project.name}</p>
      <p style="margin:2px 0 0;font-size:12px;color:#94a3b8;">${address}</p>
    </div>
    <div style="text-align:right;font-size:11px;color:#94a3b8;">
      <p style="margin:0;font-weight:600;color:#475569;">KSt: ${project.costCenterCode || ''}</p>
      <p style="margin:2px 0 0;">Projektleiter: ${project.manager || ''}</p>
      <p style="margin:2px 0 0;">Druck: ${new Date().toLocaleDateString('de-DE')}</p>
      <p style="margin:2px 0 0;">${entries.length} Einträge</p>
    </div>
  </div>
  ${entries.length === 0 ? '<p style="text-align:center;color:#94a3b8;font-style:italic;padding:40px 0;">Keine Einträge vorhanden.</p>' : entryRows}
  <div style="margin-top:40px;padding-top:12px;border-top:1px solid #e2e8f0;text-align:center;font-size:9px;color:#94a3b8;">
    Bautagebuch — ${project.name} — Erstellt mit AxionShell — ${new Date().toLocaleDateString('de-DE')}
  </div>
</body>
</html>`;

      const browser = await getBrowser();
      const page = await browser.newPage();
      await page.setContent(html, { waitUntil: 'networkidle0' });
      const pdfBuffer = await page.pdf({
        format: 'A4',
        printBackground: true,
        margin: { top: '15mm', bottom: '15mm', left: '12mm', right: '12mm' }
      });
      await page.close();

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="Bautagebuch_${project.name.replace(/[^a-zA-Z0-9]/g, '_')}.pdf"`);
      res.send(pdfBuffer);

    } catch (error) {
      console.error('Diary PDF Error:', error);
      res.status(500).json({ error: 'PDF-Erstellung fehlgeschlagen' });
    }
  });

  return router;
};

function formatDate(d) {
  if (!d) return '–';
  const parts = d.split('-');
  if (parts.length === 3) return `${parts[2]}.${parts[1]}.${parts[0]}`;
  return d;
}

function formatNum(n) {
  return (Number(n) || 0).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatCurrency(n) {
  return '€ ' + formatNum(n);
}

function statusColor(status) {
  const s = (status || '').toLowerCase();
  if (s.includes('bezahlt') || s.includes('paid') || s.includes('beauftragt') || s.includes('abgeschlossen')) return '#34c759';
  if (s.includes('überfällig') || s.includes('overdue') || s.includes('storniert') || s.includes('legal')) return '#ff3b30';
  return '#ff9f0a';
}

function buildProjectFileHTML(project, incoming, outgoing, offers, subOffers, tasks, settings, sec) {
  const budgetUsedPct = project.budgetTotal > 0 ? Math.min(100, (project.budgetUsed / project.budgetTotal) * 100) : 0;
  const remaining = project.budgetTotal - project.budgetUsed;
  const diaryEntries = project.diaryEntries || [];
  const today = new Date().toLocaleDateString('de-DE', { day: '2-digit', month: 'long', year: 'numeric' });

  const pageBreak = '<div class="page-break"></div>';

  // ==================== STYLES ====================
  const styles = `
    * { margin: 0; padding: 0; box-sizing: border-box; }
    @page { size: A4; margin: 0; }
    body { font-family: -apple-system, 'Helvetica Neue', 'Segoe UI', sans-serif; font-size: 11px; color: #1a1a1a; background: #fff; }
    .page-break { page-break-after: always; }

    /* Cover */
    .cover {
      width: 210mm; min-height: 297mm;
      display: flex; flex-direction: column; justify-content: space-between;
      padding: 48px 56px;
      background: linear-gradient(175deg, #fafafa 0%, #f0f0f0 100%);
    }
    .cover-top { display: flex; justify-content: space-between; align-items: flex-start; }
    .firm-name { font-size: 10px; font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; color: #999; }
    .doc-type { font-size: 8px; font-weight: 500; letter-spacing: 0.1em; text-transform: uppercase; color: #bbb; text-align: right; line-height: 1.6; }
    .cover-center { flex: 1; display: flex; flex-direction: column; justify-content: center; }
    .project-name { font-size: 42px; font-weight: 700; line-height: 1.05; letter-spacing: -0.03em; color: #1a1a1a; margin-bottom: 12px; }
    .project-address { font-size: 13px; font-weight: 400; color: #888; }
    .cover-bottom { display: grid; grid-template-columns: repeat(4, 1fr); border-top: 1px solid #e0e0e0; padding-top: 20px; }
    .cover-stat .label { font-size: 7px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.1em; color: #aaa; margin-bottom: 3px; }
    .cover-stat .value { font-size: 15px; font-weight: 700; color: #1a1a1a; letter-spacing: -0.02em; }

    /* Content pages */
    .content-page {
      width: 210mm; min-height: 297mm;
      padding: 40px 56px;
      background: #fff;
    }
    .section-title {
      font-size: 8px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.15em;
      color: #aaa; margin-bottom: 14px; padding-bottom: 7px; border-bottom: 1px solid #eee;
      margin-top: 28px;
    }
    .section-title:first-child { margin-top: 0; }

    /* Budget */
    .budget-box { background: #f5f5f5; border-radius: 6px; padding: 20px 24px; margin-bottom: 4px; }
    .budget-row { display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px; }
    .budget-row .blabel { font-size: 10px; color: #888; font-weight: 500; }
    .budget-row .bvalue { font-size: 12px; font-weight: 700; color: #1a1a1a; }
    .budget-row .bvalue.green { color: #34c759; }
    .budget-row .bvalue.red { color: #ff3b30; }
    .bar-track { height: 5px; background: #e8e8e8; border-radius: 3px; overflow: hidden; margin-top: 10px; }
    .bar-fill { height: 100%; background: #1a1a1a; border-radius: 3px; }

    /* Tables */
    table { width: 100%; border-collapse: collapse; margin-bottom: 8px; }
    th { font-size: 7px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.1em; color: #aaa; text-align: left; padding: 7px 0; border-bottom: 1px solid #eee; }
    td { font-size: 10px; padding: 8px 0; border-bottom: 1px solid #f5f5f5; color: #444; }
    td:last-child, th:last-child { text-align: right; }
    td:last-child { font-weight: 600; color: #1a1a1a; }
    .table-summary { margin-top: -4px; margin-bottom: 0; }
    .table-summary td { border-bottom: none; font-size: 10px; font-weight: 600; color: #1a1a1a; padding: 4px 0; }
    .table-summary td:first-child { color: #888; }

    /* Status dot */
    .dot { display: inline-block; width: 5px; height: 5px; border-radius: 50%; margin-right: 5px; vertical-align: middle; }

    /* Diary */
    .diary-entry { padding: 12px 0; border-bottom: 1px solid #f5f5f5; }
    .diary-entry:last-child { border-bottom: none; }
    .diary-date { font-size: 10px; font-weight: 700; color: #1a1a1a; margin-bottom: 2px; }
    .diary-meta { font-size: 8px; color: #aaa; margin-bottom: 4px; }
    .diary-text { font-size: 10px; color: #555; line-height: 1.5; }

    /* Tasks */
    .task-row { display: flex; align-items: center; padding: 8px 0; border-bottom: 1px solid #f5f5f5; }
    .task-check { width: 14px; height: 14px; border-radius: 50%; border: 1.5px solid #ccc; margin-right: 10px; flex-shrink: 0; display: flex; align-items: center; justify-content: center; }
    .task-check.done { background: #1a1a1a; border-color: #1a1a1a; }
    .task-check.done::after { content: '✓'; color: #fff; font-size: 8px; }
    .task-title { font-size: 10px; color: #444; flex: 1; }
    .task-title.done { text-decoration: line-through; color: #bbb; }
    .task-due { font-size: 9px; color: #aaa; margin-left: 12px; }
    .task-prio { font-size: 7px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; padding: 2px 6px; border-radius: 3px; margin-left: 8px; }
    .task-prio.High { background: #ffe5e5; color: #ff3b30; }
    .task-prio.Medium { background: #fff3e0; color: #ff9f0a; }
    .task-prio.Low { background: #e8f5e9; color: #34c759; }

    /* Footer */
    .page-footer { position: fixed; bottom: 16px; left: 56px; right: 56px; font-size: 7px; color: #ccc; display: flex; justify-content: space-between; }

    /* Offer sub-section */
    .sub-label { font-size: 8px; font-weight: 600; color: #bbb; text-transform: uppercase; letter-spacing: 0.08em; margin-top: 16px; margin-bottom: 8px; }

    /* Summary cards */
    .summary-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 4px; }
    .summary-card { background: #f5f5f5; border-radius: 6px; padding: 14px 16px; }
    .summary-card .sc-label { font-size: 7px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.08em; color: #aaa; margin-bottom: 4px; }
    .summary-card .sc-value { font-size: 16px; font-weight: 700; color: #1a1a1a; }
    .summary-card .sc-value.green { color: #34c759; }
  `;

  // ==================== COVER ====================
  let pages = '';
  if (sec.cover !== false) {
    pages += `
    <div class="cover">
      <div class="cover-top">
        <div class="firm-name">${settings.name || 'Firma'}</div>
        <div class="doc-type">Projektakte<br>${today}</div>
      </div>
      <div class="cover-center">
        <div class="project-name">${project.name || 'Projekt'}</div>
        <div class="project-address">${project.address || ''}</div>
      </div>
      <div class="cover-bottom">
        <div class="cover-stat"><div class="label">Budget</div><div class="value">${formatCurrency(project.budgetTotal)}</div></div>
        <div class="cover-stat"><div class="label">Verbraucht</div><div class="value">${budgetUsedPct.toFixed(0)} %</div></div>
        <div class="cover-stat"><div class="label">Status</div><div class="value">${project.status || '–'}</div></div>
        <div class="cover-stat"><div class="label">Projektleiter</div><div class="value">${project.manager || '–'}</div></div>
      </div>
    </div>
    ${pageBreak}`;
  }

  // ==================== BUDGET ====================
  let contentSections = '';
  if (sec.budget !== false) {
    const totalIncoming = incoming.reduce((s, i) => s + (Number(i.amount) || 0), 0);
    const totalOutgoing = outgoing.reduce((s, i) => s + (Number(i.amount) || 0), 0);
    const paidIncoming = incoming.filter(i => (i.status || '').toLowerCase().includes('bezahlt') || (i.status || '').toLowerCase().includes('paid')).reduce((s, i) => s + (Number(i.amount) || 0), 0);
    const openIncoming = totalIncoming - paidIncoming;

    contentSections += `
    <div class="section-title">Stammdaten & Budget</div>
    <div class="summary-grid">
      <div class="summary-card"><div class="sc-label">Projekt-ID</div><div class="sc-value">${project.costCenterCode || '–'}</div></div>
      <div class="summary-card"><div class="sc-label">Startdatum</div><div class="sc-value">${formatDate(project.startDate)}</div></div>
      <div class="summary-card"><div class="sc-label">Rechnungen</div><div class="sc-value">${incoming.length + outgoing.length}</div></div>
      <div class="summary-card"><div class="sc-label">Aufgaben</div><div class="sc-value">${tasks.length}</div></div>
    </div>
    <div class="budget-box">
      <div class="budget-row"><span class="blabel">Gesamtbudget</span><span class="bvalue">${formatCurrency(project.budgetTotal)}</span></div>
      <div class="budget-row"><span class="blabel">Verbraucht</span><span class="bvalue">${formatCurrency(project.budgetUsed)}</span></div>
      <div class="budget-row"><span class="blabel">Verfügbar</span><span class="bvalue ${remaining >= 0 ? 'green' : 'red'}">${formatCurrency(remaining)}</span></div>
      <div class="bar-track"><div class="bar-fill" style="width:${budgetUsedPct}%"></div></div>
    </div>`;
  }

  // ==================== EINGANGSRECHNUNGEN ====================
  if (sec.incoming !== false && incoming.length > 0) {
    const totalIn = incoming.reduce((s, i) => s + (Number(i.amount) || 0), 0);
    contentSections += `
    <div class="section-title">Eingangsrechnungen (${incoming.length})</div>
    <table>
      <thead><tr><th>Datum</th><th>Lieferant</th><th>Nr.</th><th>Kategorie</th><th>Status</th><th>Betrag</th></tr></thead>
      <tbody>
        ${incoming.map(inv => `<tr>
          <td>${formatDate(inv.date)}</td>
          <td>${(inv.supplier || '').substring(0, 28)}</td>
          <td>${inv.number || ''}</td>
          <td>${(inv.category || '').substring(0, 18)}</td>
          <td><span class="dot" style="background:${statusColor(inv.status)}"></span>${inv.status || ''}</td>
          <td>${formatCurrency(inv.amount)}</td>
        </tr>`).join('')}
      </tbody>
    </table>
    <table class="table-summary"><tr><td>Gesamt Eingangsrechnungen</td><td>${formatCurrency(totalIn)}</td></tr></table>`;
  }

  // ==================== AUSGANGSRECHNUNGEN ====================
  if (sec.outgoing !== false && outgoing.length > 0) {
    const totalOut = outgoing.reduce((s, i) => s + (Number(i.amount) || 0), 0);
    contentSections += `
    <div class="section-title">Ausgangsrechnungen (${outgoing.length})</div>
    <table>
      <thead><tr><th>Datum</th><th>Kunde</th><th>Nr.</th><th>Status</th><th>Betrag</th></tr></thead>
      <tbody>
        ${outgoing.map(inv => `<tr>
          <td>${formatDate(inv.date)}</td>
          <td>${(inv.customer || '').substring(0, 30)}</td>
          <td>${inv.number || ''}</td>
          <td><span class="dot" style="background:${statusColor(inv.status)}"></span>${inv.status || ''}</td>
          <td>${formatCurrency(inv.amount)}</td>
        </tr>`).join('')}
      </tbody>
    </table>
    <table class="table-summary"><tr><td>Gesamt Ausgangsrechnungen</td><td>${formatCurrency(totalOut)}</td></tr></table>`;
  }

  // ==================== EIGENE ANGEBOTE ====================
  if (sec.offers !== false && offers.length > 0) {
    const totalOffers = offers.reduce((s, o) => s + (Number(o.grossAmount) || 0), 0);

    contentSections += `
    <div class="section-title">Eigene Angebote (${offers.length})</div>
    <table>
      <thead><tr><th>Nr.</th><th>Kunde</th><th>Datum</th><th>Status</th><th>Betrag</th></tr></thead>
      <tbody>
        ${offers.map(o => `<tr>
          <td>${o.number || ''}</td>
          <td>${(o.customerName || '').substring(0, 28)}</td>
          <td>${formatDate(o.date)}</td>
          <td><span class="dot" style="background:${statusColor(o.status)}"></span>${o.status || ''}</td>
          <td>${formatCurrency(o.grossAmount)}</td>
        </tr>`).join('')}
      </tbody>
    </table>
    <table class="table-summary"><tr><td>Gesamt Angebote</td><td>${formatCurrency(totalOffers)}</td></tr></table>`;
  }

  // ==================== SUBUNTERNEHMER-ANGEBOTE ====================
  if (sec.subOffers !== false && subOffers.length > 0) {
    const totalSub = subOffers.reduce((s, o) => s + (Number(o.offerAmount) || 0), 0);
    contentSections += `
    <div class="section-title">Subunternehmer-Angebote (${subOffers.length})</div>
    <table>
      <thead><tr><th>Firma</th><th>Gewerk</th><th>Nr.</th><th>Status</th><th>Betrag</th></tr></thead>
      <tbody>
        ${subOffers.map(o => `<tr>
          <td>${(o.subcontractorName || '').substring(0, 25)}</td>
          <td>${(o.category || o.description || '').substring(0, 22)}</td>
          <td>${o.offerNumber || ''}</td>
          <td><span class="dot" style="background:${statusColor(o.status)}"></span>${o.status || ''}</td>
          <td>${formatCurrency(o.offerAmount)}</td>
        </tr>`).join('')}
      </tbody>
    </table>
    <table class="table-summary"><tr><td>Gesamt Subunternehmer</td><td>${formatCurrency(totalSub)}</td></tr></table>`;
  }

  // ==================== BAUTAGEBUCH ====================
  if (sec.diary !== false && diaryEntries.length > 0) {
    const entries = diaryEntries.slice(-10); // Last 10
    contentSections += `
    <div class="section-title">Bautagebuch (letzte ${entries.length} Einträge)</div>
    ${entries.map(e => {
      let weatherText = '';
      if (e.weatherData) {
        const slots = [
          { key: 'morning', label: '08:00' },
          { key: 'noon', label: '13:00' },
          { key: 'evening', label: '18:00' }
        ];
        weatherText = slots.map(s => {
          const wd = e.weatherData[s.key];
          if (!wd) return '';
          return `<span style="display:inline-flex;align-items:center;gap:2px;">${weatherSvgIcon(wd.weatherCode)} ${wd.temp != null ? wd.temp + '°' : '-'} ${wd.code || ''}</span>`;
        }).filter(Boolean).join(' <span style="color:#ccc;">|</span> ');
      } else if (e.temperature) {
        weatherText = (e.temperature || '').replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/gu, '').trim();
      }
      return `
      <div class="diary-entry">
        <div class="diary-date">${formatDate(e.date)}</div>
        <div class="diary-meta">${weatherText ? weatherText + ' · ' : ''}${e.staffCount || 0} Personen · ${e.author || ''}</div>
        <div class="diary-text">${(e.content || '').substring(0, 300)}</div>
      </div>`;
    }).join('')}`; 
  }

  // ==================== AUFGABEN ====================
  if (sec.tasks !== false && tasks.length > 0) {
    const openTasks = tasks.filter(t => !t.completed);
    const doneTasks = tasks.filter(t => t.completed);
    contentSections += `
    <div class="section-title">Aufgaben (${openTasks.length} offen / ${doneTasks.length} erledigt)</div>
    ${tasks.map(t => `
      <div class="task-row">
        <div class="task-check ${t.completed ? 'done' : ''}"></div>
        <div class="task-title ${t.completed ? 'done' : ''}">${t.title || ''}</div>
        <div class="task-due">${formatDate(t.dueDate)}</div>
        ${t.priority ? `<div class="task-prio ${t.priority}">${t.priority}</div>` : ''}
      </div>
    `).join('')}`;
  }

  // ==================== ASSEMBLE ====================
  if (contentSections) {
    pages += `<div class="content-page">${contentSections}</div>`;
  }

  return `<!DOCTYPE html>
<html lang="de">
<head><meta charset="UTF-8"><style>${styles}</style></head>
<body>${pages}</body>
</html>`;
}
