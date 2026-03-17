// ============================================
// INVOICES OUTGOING ROUTES
// Extrahiert aus server.js Zeile 1938-1944, 1999-2111
// ============================================
const express = require('express');
const path = require('path');
const fs = require('fs');
const puppeteer = require('puppeteer');

module.exports = function(deps) {
  const router = express.Router();
  const { 
    authenticateToken,
    getTenantDb,
    getTenantDocumentDir,
    io,
    createTenantCrudRoutes,
    createFileOperationsService,
    syncArchiveFolder,
    syncSingleProjectArchive,
    UPLOADS_DIR
  } = deps;

  // File Operations Service
  const fileOps = createFileOperationsService ? createFileOperationsService(deps) : null;

  // Invoice HTML Template laden
  let generateInvoiceHTML;
  try {
    const invoiceTemplate = require('../../invoiceTemplate');
    generateInvoiceHTML = invoiceTemplate.generateInvoiceHTML;
  } catch (e) {
    console.warn('⚠️ invoiceTemplate nicht gefunden');
    generateInvoiceHTML = () => '<html><body>Template nicht verfügbar</body></html>';
  }

  // Puppeteer Browser-Instanz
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

  // PDF-Generierung (aus server.js Zeile 1967-1996)
  const generateOutgoingInvoicePDF = async (invoice, settings, offers = [], projects = [], allInvoices = []) => {
    const startTime = Date.now();
    console.log('📄 PDF-Generierung gestartet...');
    
    const html = await generateInvoiceHTML(invoice, settings, offers, projects, UPLOADS_DIR, allInvoices);
    console.log(`  ✓ HTML generiert (${Date.now() - startTime}ms)`);
    
    const browser = await getBrowser();
    console.log(`  ✓ Browser bereit (${Date.now() - startTime}ms)`);
    
    const page = await browser.newPage();
    
    try {
      await page.setContent(html, { waitUntil: 'domcontentloaded' });
      console.log(`  ✓ HTML geladen (${Date.now() - startTime}ms)`);
      
      const pdfBuffer = await page.pdf({
        format: 'A4',
        printBackground: true,
        margin: { top: '0', right: '0', bottom: '0', left: '0' }
      });
      
      console.log(`  ✅ PDF fertig (${Date.now() - startTime}ms, ${Math.round(pdfBuffer.length/1024)}KB)`);
      return pdfBuffer;
    } finally {
      await page.close();
    }
  };

  // Archiv-Sync nach Speicherung
  const triggerProjectArchiveSyncAfterSave = async (item, action, prefix = 'nexgen_') => {
    console.log(`📦 triggerProjectArchiveSyncAfterSave: action=${action}, projectId=${item?.projectId}`);
    
    let folderType = 'ausgangsrechnungen';
    if (item.fileUrl) {
      if (item.fileUrl.includes('/eingangsrechnungen/')) folderType = 'eingangsrechnungen';
      else if (item.fileUrl.includes('/angebote/')) folderType = 'angebote';
    }
    
    if (syncArchiveFolder) {
      setImmediate(() => {
        syncArchiveFolder(folderType, prefix).then(stats => {
          if (stats.copied > 0) {
            console.log(`📦 ${folderType}-Archiv aktualisiert: ${stats.copied} Datei(en)`);
            io.emit('archive_synced', { folder: folderType, stats, prefix });
          }
        }).catch(err => console.error(`${folderType}-Archiv Sync Fehler:`, err));
      });
    }

    if (item.projectId && syncSingleProjectArchive) {
      setImmediate(() => {
        syncSingleProjectArchive([item.projectId], prefix).then(stats => {
          if (stats && stats.copied > 0) {
            io.emit('archive_synced', { type: 'project', stats, prefix });
          }
        }).catch(err => console.error('Archiv-Sync Fehler:', err));
      });
    }
  };

  // PreDelete
  const preDeleteOutgoingInvoice = fileOps 
    ? fileOps.preDeleteOutgoingInvoice 
    : async (invoice) => console.log(`🗑️ Lösche AR ${invoice.number}`);

  // CRUD Routes registrieren
  createTenantCrudRoutes(router, '/api/invoices/outgoing', 'invoicesOutgoing', { 
    autoNumber: 'invoice_outgoing', 
    createdBy: true, 
    socketType: 'invoice_outgoing',
    auditModule: 'invoices_outgoing',
    postSave: triggerProjectArchiveSyncAfterSave,
    preDelete: preDeleteOutgoingInvoice
  });

  // POST /api/invoices/outgoing/preview-html
  router.post('/api/invoices/outgoing/preview-html', authenticateToken, async (req, res) => {
    try {
      const { invoice } = req.body;
      const prefix = req.prefix;
      
      if (!invoice) {
        return res.status(400).json({ error: 'Rechnungsdaten fehlen' });
      }
      
      const settingsDb = getTenantDb('settings', prefix);
      const settings = settingsDb.get() || {};
      const offersDb = getTenantDb('offers', prefix);
      const projectsDb = getTenantDb('projects', prefix);
      const offers = offersDb.getAll() || [];
      const projects = projectsDb.getAll() || [];
      const invoicesDb = getTenantDb('invoicesOutgoing', prefix);
      const allOutgoingInvoices = invoicesDb.getAll() || [];
      
      const html = await generateInvoiceHTML(invoice, settings, offers, projects, UPLOADS_DIR, allOutgoingInvoices);
      
      res.json({ success: true, html });
    } catch (error) {
      console.error('HTML Preview Fehler:', error);
      res.status(500).json({ error: 'HTML-Generierung fehlgeschlagen', details: error.message });
    }
  });

  // POST /api/invoices/outgoing/generate-pdf
  router.post('/api/invoices/outgoing/generate-pdf', authenticateToken, async (req, res) => {
    try {
      const { invoice } = req.body;
      const prefix = req.prefix;
      const safePrefix = prefix.replace(/[^a-zA-Z0-9_]/g, '').replace(/_$/, '');
      
      if (!invoice) {
        return res.status(400).json({ error: 'Rechnungsdaten fehlen' });
      }
      
      const settingsDb = getTenantDb('settings', prefix);
      const settings = settingsDb.get() || {};
      const offersDb = getTenantDb('offers', prefix);
      const projectsDb = getTenantDb('projects', prefix);
      const offers = offersDb.getAll() || [];
      const projects = projectsDb.getAll() || [];
      const invoicesDb = getTenantDb('invoicesOutgoing', prefix);
      const allOutgoingInvoices = invoicesDb.getAll() || [];
      
      console.log(`📄 Generiere AR-PDF für ${invoice.number || 'Entwurf'} [${prefix}]...`);
      const pdfBuffer = await generateOutgoingInvoicePDF(invoice, settings, offers, projects, allOutgoingInvoices);
      
      // Dateiname erstellen
      const safeCustomer = (invoice.customer || 'Unbekannt').replace(/[^a-zA-Z0-9äöüÄÖÜß]/g, '_').substring(0, 30);
      const safeNumber = (invoice.number || 'ENTWURF').replace(/[^a-zA-Z0-9\-]/g, '_');
      const dateStr = new Date(invoice.date || Date.now()).toISOString().split('T')[0];
      const fileName = `AR_${dateStr}_${safeCustomer}_${safeNumber}.pdf`;
      
      const uploadsDir = getTenantDocumentDir(prefix, 'ausgangsrechnungen');
      const filePath = path.join(uploadsDir, fileName);
      fs.writeFileSync(filePath, pdfBuffer);
      
      const fileUrl = `/uploads/${safePrefix}/ausgangsrechnungen/${fileName}`;
      console.log(`✅ AR-PDF gespeichert: ${fileUrl}`);
      
      // Archiv-Sync
      if (syncArchiveFolder) {
        setImmediate(() => {
          syncArchiveFolder('ausgangsrechnungen', prefix).then(stats => {
            if (stats.copied > 0) {
              io.emit('archive_synced', { folder: 'ausgangsrechnungen', stats, prefix });
            }
          });
          
          if (invoice.projectId && syncSingleProjectArchive) {
            syncSingleProjectArchive([invoice.projectId], prefix).then(stats => {
              if (stats && stats.copied > 0) {
                io.emit('archive_synced', { type: 'project', stats, prefix });
              }
            });
          }
        });
      }
      
      // Invoice automatisch mit fileUrl aktualisieren wenn ID vorhanden
      if (invoice.id) {
        const invoicesDb = getTenantDb('invoicesOutgoing', prefix);
        invoicesDb.update(invoice.id, { fileUrl });
        console.log(`📝 AR ${invoice.id} mit fileUrl aktualisiert`);
        
        // WebSocket Event
        io.emit('data_updated', { 
          type: 'invoice_outgoing', 
          action: 'update', 
          data: { id: invoice.id, fileUrl },
          prefix 
        });
      }
      
      res.json({ 
        success: true, 
        fileUrl,
        fileName,
        size: pdfBuffer.length
      });
      
    } catch (error) {
      console.error('PDF-Generierung Fehler:', error);
      res.status(500).json({ error: 'PDF-Generierung fehlgeschlagen: ' + error.message });
    }
  });

  // ============================================
  // ZUGFERD PDF ENDPOINT
  // Generiert PDF mit eingebettetem ZUGFeRD/Factur-X XML
  // ============================================
  
  // ZUGFeRD Service laden
  let zugferdService = null;
  try {
    zugferdService = require('../../services/zugferd.service');
    console.log('✅ ZUGFeRD Service geladen');
  } catch (e) {
    console.warn('⚠️ ZUGFeRD Service nicht verfügbar:', e.message);
  }

  // POST /api/invoices/outgoing/generate-zugferd
  // Generiert ZUGFeRD-konformes PDF mit eingebettetem XML
  router.post('/api/invoices/outgoing/generate-zugferd', authenticateToken, async (req, res) => {
    if (!zugferdService) {
      return res.status(500).json({ error: 'ZUGFeRD Service nicht verfügbar' });
    }
    
    try {
      const { invoice, design = 'design1' } = req.body;
      const prefix = req.prefix;
      
      if (!invoice || !invoice.number) {
        return res.status(400).json({ error: 'Rechnungsdaten fehlen' });
      }
      
      console.log(`📄 ZUGFeRD PDF Generierung für ${invoice.number}...`);
      
      // Settings holen
      const settings = getTenantDb('settings', prefix).get() || {};
      
      // Für Teilrechnungen/Schlussrechnungen: vorherige Rechnungen laden
      const allInvoices = getTenantDb('invoicesOutgoing', prefix).getAll() || [];
      
      // Angebote und Projekte für Template
      const offers = getTenantDb('offers', prefix).getAll() || [];
      const projects = getTenantDb('projects', prefix).getAll() || [];
      
      // 1. Normales PDF generieren
      console.log('  → Generiere Basis-PDF...');
      const pdfBuffer = await generateOutgoingInvoicePDF(invoice, settings, offers, projects, allInvoices);
      
      // 2. ZUGFeRD XML generieren und in PDF einbetten
      console.log('  → Generiere ZUGFeRD XML und bette ein...');
      const { pdf: zugferdPdf, xml: zugferdXml } = await zugferdService.generateZugferdPdf(
        pdfBuffer, 
        invoice, 
        settings
      );
      
      // 3. PDF speichern
      const safeNumber = invoice.number.replace(/[^a-zA-Z0-9-]/g, '_');
      const fileName = `${safeNumber}_ZUGFeRD.pdf`;
      const outDir = path.join(UPLOADS_DIR, prefix, 'ausgangsrechnungen');
      
      if (!fs.existsSync(outDir)) {
        fs.mkdirSync(outDir, { recursive: true });
      }
      
      const filePath = path.join(outDir, fileName);
      fs.writeFileSync(filePath, zugferdPdf);
      
      const fileUrl = `/uploads/${prefix}/ausgangsrechnungen/${fileName}`;
      console.log(`✅ ZUGFeRD PDF gespeichert: ${fileName}`);
      
      // 4. Archiv-Sync
      if (syncArchiveFolder) {
        setImmediate(() => {
          syncArchiveFolder('ausgangsrechnungen', prefix).catch(err => 
            console.error('Archiv-Sync Fehler:', err)
          );
        });
      }
      
      // 5. Invoice aktualisieren
      if (invoice.id) {
        const invoicesDb = getTenantDb('invoicesOutgoing', prefix);
        invoicesDb.update(invoice.id, { 
          fileUrl, 
          zugferdGenerated: true,
          zugferdGeneratedAt: new Date().toISOString()
        });
        
        io.emit('data_updated', { 
          type: 'invoice_outgoing', 
          action: 'update', 
          data: { id: invoice.id, fileUrl, zugferdGenerated: true },
          prefix 
        });
      }
      
      res.json({ 
        success: true, 
        fileUrl,
        fileName,
        size: zugferdPdf.length,
        zugferd: true,
        xmlIncluded: true,
        message: `ZUGFeRD PDF erstellt: ${fileName}`
      });
      
    } catch (error) {
      console.error('ZUGFeRD Fehler:', error);
      res.status(500).json({ error: 'ZUGFeRD-Generierung fehlgeschlagen: ' + error.message });
    }
  });

  // GET /api/invoices/outgoing/:id/zugferd-xml
  // Gibt nur das ZUGFeRD XML für eine Rechnung zurück (für XRechnung-Portale)
  router.get('/api/invoices/outgoing/:id/zugferd-xml', authenticateToken, async (req, res) => {
    if (!zugferdService) {
      return res.status(500).json({ error: 'ZUGFeRD Service nicht verfügbar' });
    }
    
    try {
      const prefix = req.prefix;
      const invoice = getTenantDb('invoicesOutgoing', prefix).getById(req.params.id);
      
      if (!invoice) {
        return res.status(404).json({ error: 'Rechnung nicht gefunden' });
      }
      
      const settings = getTenantDb('settings', prefix).get() || {};
      const xml = zugferdService.generateZugferdXML(invoice, settings);
      
      res.set('Content-Type', 'application/xml');
      res.set('Content-Disposition', `attachment; filename="factur-x_${invoice.number}.xml"`);
      res.send(xml);
      
    } catch (error) {
      console.error('XML-Generierung Fehler:', error);
      res.status(500).json({ error: 'XML-Generierung fehlgeschlagen: ' + error.message });
    }
  });

  return router;
};
