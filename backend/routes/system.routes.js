// ============================================
// SYSTEM ROUTES
// Swagger, U30 Formular, Invoice Stamp
// ============================================
// Enthält:
// - GET /api-docs.json (Swagger JSON)
// - GET /api/u30-form (U30 PDF Formular)
// - GET /U30_2025.pdf (Legacy U30)
// - POST /api/invoices/incoming/:id/stamp (PDF Stempel)
// ============================================

const express = require('express');
const path = require('path');
const fs = require('fs');

module.exports = function(deps) {
  const router = express.Router();
  const { 
    authenticateToken,
    db,
    getTenantDb,
    UPLOADS_DIR,
    addStampsToPDF,
    swaggerSpec
  } = deps;

  // ════════════════════════════════════════════
  // GET /api-docs.json
  // Swagger JSON Spec
  // ════════════════════════════════════════════
  router.get('/api-docs.json', (req, res) => {
    res.json(swaggerSpec);
  });

  // ════════════════════════════════════════════
  // GET /api/u30-form
  // U30 PDF Formular (österreichisches Steuerformular)
  // ════════════════════════════════════════════
  router.get('/api/u30-form', (req, res) => {
    const pdfPath = path.join(__dirname, '..', 'U30_2025.pdf');
    if (fs.existsSync(pdfPath)) {
      res.header('Access-Control-Allow-Origin', '*');
      res.header('Content-Type', 'application/pdf');
      res.header('Content-Disposition', 'inline; filename="U30_2025.pdf"');
      res.sendFile(pdfPath);
    } else {
      res.status(404).json({ error: 'U30 Formular nicht gefunden' });
    }
  });

  // Legacy-Endpunkt für Kompatibilität
  router.get('/U30_2025.pdf', (req, res) => {
    const pdfPath = path.join(__dirname, '..', 'U30_2025.pdf');
    if (fs.existsSync(pdfPath)) {
      res.header('Access-Control-Allow-Origin', '*');
      res.header('Content-Type', 'application/pdf');
      res.sendFile(pdfPath);
    } else {
      res.status(404).json({ error: 'U30 Formular nicht gefunden' });
    }
  });

  // ════════════════════════════════════════════
  // ════════════════════════════════════════════
  // POST /api/invoices/incoming/:id/approve
  // Komplette Freigabe: Status + Stempel + Audit in einem Call
  // ════════════════════════════════════════════
  router.post('/api/invoices/incoming/:id/approve', authenticateToken, async (req, res) => {
    try {
      const prefix = req.prefix;
      const invoicesDb = getTenantDb('invoicesIncoming', prefix);
      const invoice = invoicesDb.getById(req.params.id);
      if (!invoice) return res.status(404).json({ error: 'Rechnung nicht gefunden' });

      const { approvedBy, approvedAmount, originalAmount } = req.body;
      const amount = approvedAmount || invoice.amount;
      const hasAmountChanged = amount !== invoice.amount;

      // 1. Invoice updaten
      const updateData = {
        status: 'Freigegeben',
        amount,
        approvalData: {
          approvedBy: approvedBy || 'Admin',
          approvedAt: new Date().toISOString(),
          approvedAmount: amount,
          originalAmount: hasAmountChanged ? invoice.amount : undefined
        }
      };

      // Netto & MwSt neu berechnen wenn Betrag geändert
      if (hasAmountChanged && invoice.vatRate) {
        updateData.netAmount = amount / (1 + (invoice.vatRate / 100));
        updateData.taxAmount = amount - updateData.netAmount;
      } else if (hasAmountChanged && invoice.amount && invoice.netAmount) {
        const ratio = amount / invoice.amount;
        updateData.netAmount = invoice.netAmount * ratio;
        updateData.taxAmount = invoice.taxAmount ? invoice.taxAmount * ratio : undefined;
      }

      invoicesDb.update(req.params.id, updateData);
      const updatedInvoice = invoicesDb.getById(req.params.id);

      // 2. Audit-Log
      try {
        const auditDb = getTenantDb('auditLog', prefix.replace(/_$/, '') + '_audit_');
        auditDb.create({
          id: `audit-${Date.now()}`,
          timestamp: new Date().toISOString(),
          action: 'approve',
          module: 'invoices_incoming',
          entityId: req.params.id,
          user: approvedBy || 'Admin',
          details: `Rechnung ${invoice.number || ''} freigegeben (€ ${amount})`
        });
      } catch (auditErr) {
        console.error('Audit-Log Fehler (nicht kritisch):', auditErr.message);
      }

      // 3. PDF-Stempel (async, blockiert Response nicht)
      let stampResult = 'skipped';
      if (invoice.fileUrl?.toLowerCase().endsWith('.pdf')) {
        try {
          let pdfPath = invoice.fileUrl;
          if (pdfPath.startsWith('http://') || pdfPath.startsWith('https://')) {
            const urlMatch = pdfPath.match(/\/uploads\/(.+)$/);
            if (urlMatch) pdfPath = urlMatch[1];
          } else if (pdfPath.startsWith('/uploads/')) {
            pdfPath = pdfPath.replace('/uploads/', '');
          }
          const fullPath = path.join(UPLOADS_DIR, pdfPath);
          if (fullPath.toLowerCase().endsWith('.pdf')) {
            const success = await addStampsToPDF(fullPath, updatedInvoice);
            stampResult = success ? 'success' : 'failed';
          }
        } catch (stampErr) {
          console.error('Stempel-Fehler (Freigabe trotzdem erfolgreich):', stampErr.message);
          stampResult = 'error';
        }
      }

      // 4. Socket-Event für andere Clients
      const io = deps.io;
      if (io) {
        const safePrefix = prefix.replace(/[^a-zA-Z0-9_]/g, '').replace(/_$/, '');
        io.emit(`data:${safePrefix}`, { type: 'invoice_incoming', action: 'update', data: updatedInvoice });
      }

      console.log(`✅ Rechnung ${invoice.number} freigegeben (Stempel: ${stampResult})`);
      res.json({ success: true, invoice: updatedInvoice, stamp: stampResult });

    } catch (error) {
      console.error('❌ Freigabe-Fehler:', error);
      res.status(500).json({ error: error.message });
    }
  });

  // POST /api/invoices/incoming/:id/stamp
  // PDF mit Eingangsstempel versehen
  // ════════════════════════════════════════════
  router.post('/api/invoices/incoming/:id/stamp', authenticateToken, async (req, res) => {
    try {
      const prefix = req.prefix;
      const invoicesDb = getTenantDb('invoicesIncoming', prefix);
      const invoice = invoicesDb.getById(req.params.id);
      if (!invoice) {
        return res.status(404).json({ error: 'Rechnung nicht gefunden' });
      }

      if (!invoice.fileUrl) {
        return res.status(400).json({ error: 'Keine Datei vorhanden' });
      }

      // Pfad zur PDF-Datei ermitteln
      let pdfPath = invoice.fileUrl;
      
      // URL normalisieren
      if (pdfPath.startsWith('http://') || pdfPath.startsWith('https://')) {
        const urlMatch = pdfPath.match(/\/uploads\/(.+)$/);
        if (urlMatch) {
          pdfPath = urlMatch[1];
        } else {
          return res.status(400).json({ error: 'Ungültige Datei-URL' });
        }
      } else if (pdfPath.startsWith('/uploads/')) {
        pdfPath = pdfPath.replace('/uploads/', '');
      }

      const fullPath = path.join(UPLOADS_DIR, pdfPath);

      // Prüfen ob es ein PDF ist
      if (!fullPath.toLowerCase().endsWith('.pdf')) {
        return res.status(400).json({ error: 'Stempel nur für PDF-Dateien möglich' });
      }

      // Stempel hinzufügen
      const success = await addStampsToPDF(fullPath, invoice);

      if (success) {
        res.json({ success: true, message: 'Stempel erfolgreich hinzugefügt' });
      } else {
        res.status(500).json({ error: 'Fehler beim Stempeln' });
      }
    } catch (error) {
      console.error('Stempel-Route Fehler:', error);
      res.status(500).json({ error: error.message });
    }
  });

  console.log('  ✓ System Routes (4 Endpunkte)');
  return router;
};
