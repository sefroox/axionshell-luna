// ============================================
// BANKING ROUTES
// Extrahiert aus server.js Zeile 2457-2458, 5573-5977
// ============================================
const express = require('express');

module.exports = function(deps) {
  const router = express.Router();
  const { 
    authenticateToken,
    getTenantDb,
    io,
    createTenantCrudRoutes
  } = deps;

  // CRUD Routes für Bank-Konten und Transaktionen
  createTenantCrudRoutes(router, '/api/bank/accounts', 'bankAccounts', { 
    socketType: 'bank_account',
    auditModule: 'banking'
  });
  
  createTenantCrudRoutes(router, '/api/bank/transactions', 'transactions', { 
    socketType: 'transaction',
    auditModule: 'banking'
  });

  // Bank Imports CRUD
  router.get('/api/bank-imports', authenticateToken, (req, res) => {
    const prefix = req.prefix;
    const bankImportsDb = getTenantDb('bankImports', prefix);
    const imports = bankImportsDb.getAll();
    res.json(imports.sort((a, b) => new Date(b.importDate).getTime() - new Date(a.importDate).getTime()));
  });

  router.get('/api/bank-imports/:id', authenticateToken, (req, res) => {
    const prefix = req.prefix;
    const bankImportsDb = getTenantDb('bankImports', prefix);
    const item = bankImportsDb.getById(req.params.id);
    res.json(item || null);
  });

  router.put('/api/bank-imports/:id', authenticateToken, (req, res) => {
    const prefix = req.prefix;
    const bankImportsDb = getTenantDb('bankImports', prefix);
    const item = bankImportsDb.update(req.params.id, req.body);
    io.emit('data_updated', { type: 'bank_import', action: 'update', data: item, prefix });
    res.json(item || { success: false });
  });

  router.delete('/api/bank-imports/:id', authenticateToken, (req, res) => {
    const prefix = req.prefix;
    const bankImportsDb = getTenantDb('bankImports', prefix);
    const deleted = bankImportsDb.delete(req.params.id);
    io.emit('data_updated', { type: 'bank_import', action: 'delete', data: { id: req.params.id }, prefix });
    res.json({ success: !!deleted });
  });

  router.delete('/api/bank-imports/all', authenticateToken, (req, res) => {
    const prefix = req.prefix;
    const bankImportsDb = getTenantDb('bankImports', prefix);
    const all = bankImportsDb.getAll();
    let deleted = 0;
    all.forEach(item => {
      if (bankImportsDb.delete(item.id)) deleted++;
    });
    io.emit('data_updated', { type: 'bank_import', action: 'delete_all', prefix });
    res.json({ success: true, deleted });
  });

  // ════════════════════════════════════════════
  // POST /api/banking/reset
  // Komplettes Banking zurücksetzen (nur Admin)
  // ════════════════════════════════════════════
  router.post('/api/banking/reset', authenticateToken, async (req, res) => {
    try {
      const { globalDb, UPLOADS_DIR } = deps;
      const path = require('path');
      const fs = require('fs');
      
      // Admin-Check
      const user = globalDb.users.getById(req.user.id);
      if (!user || user.role !== 'admin') {
        return res.status(403).json({ error: 'Nur Admins können das Banking zurücksetzen' });
      }
      
      const prefix = req.prefix;
      const safePrefix = prefix.replace(/[^a-zA-Z0-9_]/g, '').replace(/_$/, '');
      
      console.log(`🔄 Banking Reset gestartet von ${user.username} für Mandant ${safePrefix}`);
      
      // Tenant-spezifische Datenbanken
      const transactionsDb = getTenantDb('transactions', prefix);
      const bankImportsDb = getTenantDb('bankImports', prefix);
      const invoicesIncomingDb = getTenantDb('invoicesIncoming', prefix);
      const invoicesOutgoingDb = getTenantDb('invoicesOutgoing', prefix);
      
      let stats = { transactionsDeleted: 0, importsDeleted: 0, invoicesReset: 0 };
      
      // 1. Alle Transaktionen löschen
      const transactions = transactionsDb.getAll();
      const txIds = transactions.map(tx => tx.id);
      for (const id of txIds) {
        transactionsDb.delete(id);
        stats.transactionsDeleted++;
      }
      console.log(`  ✅ ${stats.transactionsDeleted} Transaktionen gelöscht`);
      
      // 2. Alle Bank-Importe löschen
      const imports = bankImportsDb.getAll();
      const importData = imports.map(imp => ({ id: imp.id, savedFile: imp.savedFile }));
      for (const imp of importData) {
        const cleanPrefix = safePrefix;
        let filePath = path.join(UPLOADS_DIR, cleanPrefix, 'bank_imports', imp.savedFile || '');
        if (!fs.existsSync(filePath)) {
          filePath = path.join(UPLOADS_DIR, 'bank_imports', imp.savedFile || '');
        }
        if (imp.savedFile && fs.existsSync(filePath)) {
          try { fs.unlinkSync(filePath); } catch (e) {}
        }
        bankImportsDb.delete(imp.id);
        stats.importsDeleted++;
      }
      console.log(`  ✅ ${stats.importsDeleted} Importe gelöscht`);
      
      // 3. Eingangsrechnungen zurücksetzen (inkl. alle Reconciliation-Felder)
      const incomingInvoices = invoicesIncomingDb.getAll();
      for (const inv of incomingInvoices) {
        if (inv.status === 'Bezahlt' || inv.status === 'Teilbezahlt' || inv.status === 'paid' || inv.paidAmount > 0 || inv.paidVia || inv.statusBeforeAssignment != null) {
          invoicesIncomingDb.update(inv.id, { 
            status: inv.statusBeforeAssignment || 'Offen', 
            paidAmount: 0, 
            paidDate: null,
            paidVia: null,
            statusBeforeAssignment: null,
            paidAmountBeforeAssignment: null
          });
          stats.invoicesReset++;
        }
      }
      
      // 4. Ausgangsrechnungen zurücksetzen (inkl. alle Reconciliation-Felder)
      const outgoingInvoices = invoicesOutgoingDb.getAll();
      let outgoingReset = 0;
      for (const inv of outgoingInvoices) {
        if (inv.status === 'Bezahlt' || inv.status === 'Teilbezahlt' || inv.status === 'paid' || inv.paidAmount > 0 || inv.paidVia || inv.statusBeforeAssignment != null) {
          invoicesOutgoingDb.update(inv.id, { 
            status: inv.statusBeforeAssignment || 'Offen', 
            paidAmount: 0, 
            paidDate: null,
            paidVia: null,
            statusBeforeAssignment: null,
            paidAmountBeforeAssignment: null
          });
          outgoingReset++;
        }
      }
      stats.invoicesReset += outgoingReset;
      console.log(`  ✅ ${stats.invoicesReset} Rechnungen zurückgesetzt`);
      
      console.log(`🔄 Banking Reset abgeschlossen: ${JSON.stringify(stats)}`);
      
      // WebSocket Events
      io.emit('banking:reset', { success: true, stats, prefix: safePrefix });
      io.emit('data_updated', { type: 'transaction', action: 'reset', prefix: safePrefix });
      
      res.json({ success: true, message: 'Banking wurde zurückgesetzt', stats });
      
    } catch (error) {
      console.error('❌ Banking Reset Fehler:', error);
      res.status(500).json({ error: error.message });
    }
  });

  // Import Routes laden (import-async, download, import-pdf)
  const importRoutes = require('./import.routes')(deps);
  router.use(importRoutes);


  // ════════════════════════════════════════════
  // POST /api/bank/transactions/bulk
  // Mehrere Transaktionen auf einmal speichern (fuer Import)
  // Sendet nur EIN WebSocket-Event statt eines pro Transaktion
  // ════════════════════════════════════════════
  router.post('/api/bank/transactions/bulk', authenticateToken, (req, res) => {
    try {
      const prefix = req.prefix;
      const { transactions: txList } = req.body;
      
      if (!txList || !Array.isArray(txList) || txList.length === 0) {
        return res.status(400).json({ error: 'Keine Transaktionen' });
      }
      
      const transactionsDb = getTenantDb('transactions', prefix);
      const saved = [];
      
      for (const tx of txList) {
        const item = transactionsDb.create(tx);
        saved.push(item);
      }
      
      // EIN WebSocket-Event fuer alle
      io.emit('data_updated', { type: 'transaction', action: 'bulk', data: saved, prefix });
      
      console.log(`📦 Bulk-Import: ${saved.length} Transaktionen gespeichert`);
      res.json({ success: true, count: saved.length, transactions: saved });
    } catch (error) {
      console.error('Bulk-Import Fehler:', error);
      res.status(500).json({ error: error.message });
    }
  });

  // Reconcile Routes laden (reconcile, reconcile-batch, reconcile-async)
  const reconcileRoutes = require('./reconcile.routes')(deps);
  router.use(reconcileRoutes);

  // FinAPI Routes laden (test, connect, callback, accounts, transactions, sync)
  const finapiRoutes = require('./finapi.routes')(deps);
  router.use(finapiRoutes);

  return router;
};
