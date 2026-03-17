// ============================================
// MISC ROUTES
// Verschiedene kleine Endpunkte
// ============================================
// Enthält:
// - GET /api/status (System-Status)
// - GET /api/health (Health-Check)
// - GET /api/data (Bulk Data Load)
// - POST /api/data (Bulk Data Sync)
// - GET /api/dashboard/stats (Dashboard Statistiken)
// ============================================

const express = require('express');

module.exports = function(deps) {
  const router = express.Router();
  const { 
    authenticateToken,
    getTenantDb,
    globalDb
  } = deps;

  // ════════════════════════════════════════════
  // GET /api/status
  // System-Status
  // ════════════════════════════════════════════
  router.get('/api/status', (req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString(), version: '1.0.0' });
  });

  // ════════════════════════════════════════════
  // GET /api/health
  // Health-Check für Docker/Monitoring
  // ════════════════════════════════════════════
  router.get('/api/health', (req, res) => {
    res.json({ healthy: true, uptime: process.uptime() });
  });


  // ════════════════════════════════════════════
  // GET /api/data
  // Bulk Data Load (alle Daten für einen Mandanten)
  // ════════════════════════════════════════════
  router.get('/api/data', authenticateToken, (req, res) => {
    const prefix = req.prefix;
    // WICHTIG: Underscore NICHT entfernen für API-Keys (nexgen_ bleibt nexgen_)
    const safePrefix = prefix.replace(/[^a-zA-Z0-9_]/g, '');
    
    const settingsDb = getTenantDb('settings', prefix);
    const settings = settingsDb.get() || {};
    
    const data = {
      global_users: globalDb.users.getAll(),
      global_companies: globalDb.companies.getAll(),
      [`${safePrefix}settings`]: settings,
      [`${safePrefix}contacts`]: getTenantDb('contacts', prefix).getAll(),
      [`${safePrefix}projects`]: getTenantDb('projects', prefix).getAll(),
      [`${safePrefix}costCenters`]: getTenantDb('costCenters', prefix).getAll(),
      [`${safePrefix}invoices`]: [
        ...getTenantDb('invoicesIncoming', prefix).getAll().map(i => ({ ...i, type: 'incoming' })),
        ...getTenantDb('invoicesOutgoing', prefix).getAll().map(i => ({ ...i, type: 'outgoing' }))
      ],
      [`${safePrefix}offers`]: getTenantDb('offers', prefix).getAll(),
      [`${safePrefix}orders`]: getTenantDb('orders', prefix).getAll(),
      [`${safePrefix}loans`]: getTenantDb('loans', prefix).getAll(),
      [`${safePrefix}bankAccounts`]: getTenantDb('bankAccounts', prefix).getAll(),
      [`${safePrefix}transactions`]: getTenantDb('transactions', prefix).getAll(),
      [`${safePrefix}tasks`]: getTenantDb('tasks', prefix).getAll(),
      [`${safePrefix}categories`]: getTenantDb('categories', prefix).getAll().map(c => c.name),
      [`${safePrefix}services`]: getTenantDb('services', prefix).getAll()
    };
    res.json(data);
  });


  // ════════════════════════════════════════════
  // POST /api/data
  // Bulk Data Sync (Daten synchronisieren)
  // ════════════════════════════════════════════
  router.post('/api/data', authenticateToken, (req, res) => {
    const data = req.body;
    const prefix = req.prefix;
    // WICHTIG: Underscore NICHT entfernen für API-Keys (nexgen_ bleibt nexgen_)
    const safePrefix = prefix.replace(/[^a-zA-Z0-9_]/g, '');
    
    // SICHERHEIT: Prüfe ob Daten nicht komplett leer sind (verhindert Datenverlust)
    const arrayKeys = Object.keys(data).filter(k => Array.isArray(data[k]));
    const nonEmptyArrays = arrayKeys.filter(k => data[k].length > 0);
    if (arrayKeys.length > 3 && nonEmptyArrays.length === 0) {
      console.log(`⚠️ Save BLOCKIERT: Alle ${arrayKeys.length} Arrays leer — verhindere Datenverlust (${safePrefix})`);
      return res.json({ success: true, blocked: true, reason: 'empty_data_protection' });
    }
    
    console.log(`📥 Daten empfangen (${safePrefix}):`, Object.keys(data).filter(k => data[k]).join(', '));
    
    try {
      // Global data
      if (data.global_users) {
        data.global_users.forEach(u => globalDb.users.upsert(u));
      }
      if (data.global_companies) {
        data.global_companies.forEach(c => globalDb.companies.upsert(c));
      }
      
      // Tenant-specific data
      const dbMappings = {
        [`${safePrefix}settings`]: { db: 'settings', method: 'set' },
        [`${safePrefix}contacts`]: { db: 'contacts', method: 'upsert' },
        [`${safePrefix}projects`]: { db: 'projects', method: 'upsert' },
        [`${safePrefix}costCenters`]: { db: 'costCenters', method: 'upsert' },
        [`${safePrefix}offers`]: { db: 'offers', method: 'upsert' },
        [`${safePrefix}orders`]: { db: 'orders', method: 'upsert' },
        [`${safePrefix}loans`]: { db: 'loans', method: 'upsert' },
        [`${safePrefix}bankAccounts`]: { db: 'bankAccounts', method: 'upsert' },
        [`${safePrefix}transactions`]: { db: 'transactions', method: 'upsert' },
        [`${safePrefix}tasks`]: { db: 'tasks', method: 'upsert' },
        [`${safePrefix}services`]: { db: 'services', method: 'upsert' }
      };
      
      for (const [key, config] of Object.entries(dbMappings)) {
        if (data[key]) {
          const db = getTenantDb(config.db, prefix);
          if (config.method === 'set') {
            db.set(data[key]);
          } else if (Array.isArray(data[key])) {
            // bulkUpsert: alle Items auf einmal, nur ein Disk-Write
            if (db.bulkUpsert) {
              db.bulkUpsert(data[key]);
            } else {
              data[key].forEach(item => db.upsert(item));
            }
          }
        }
      }
      
      // Invoices (special handling) - bulkUpsert für Performance
      const invKey = `${safePrefix}invoices`;
      if (data[invKey]) {
        const invIn = getTenantDb('invoicesIncoming', prefix);
        const invOut = getTenantDb('invoicesOutgoing', prefix);
        const incoming = data[invKey].filter(inv => inv.type !== 'outgoing');
        const outgoing = data[invKey].filter(inv => inv.type === 'outgoing');
        if (incoming.length > 0) invIn.bulkUpsert ? invIn.bulkUpsert(incoming) : incoming.forEach(i => invIn.upsert(i));
        if (outgoing.length > 0) invOut.bulkUpsert ? invOut.bulkUpsert(outgoing) : outgoing.forEach(i => invOut.upsert(i));
      }
      
      res.json({ success: true });
    } catch (error) {
      console.error('❌ Data Sync Fehler:', error);
      res.status(500).json({ error: error.message });
    }
  });


  // ════════════════════════════════════════════
  // GET /api/dashboard/stats
  // Dashboard Statistiken
  // ════════════════════════════════════════════
  router.get('/api/dashboard/stats', authenticateToken, (req, res) => {
    const prefix = req.prefix;
    
    const invIn = getTenantDb('invoicesIncoming', prefix).getAll();
    const invOut = getTenantDb('invoicesOutgoing', prefix).getAll();
    const offers = getTenantDb('offers', prefix).getAll();
    const projects = getTenantDb('projects', prefix).getAll();
    const tasks = getTenantDb('tasks', prefix).getAll();
    const contacts = getTenantDb('contacts', prefix).getAll();
    const loans = getTenantDb('loans', prefix).getAll();
    
    res.json({
      invoicesIncoming: {
        total: invIn.length,
        open: invIn.filter(i => i.status !== 'Bezahlt').length,
        sumOpen: invIn.filter(i => i.status !== 'Bezahlt').reduce((s, i) => s + (i.amount || 0) - (i.paidAmount || 0), 0)
      },
      invoicesOutgoing: {
        total: invOut.length,
        open: invOut.filter(i => i.status !== 'Bezahlt').length,
        sumOpen: invOut.filter(i => i.status !== 'Bezahlt').reduce((s, i) => s + (i.amount || 0) - (i.paidAmount || 0), 0)
      },
      offers: {
        total: offers.length,
        open: offers.filter(o => ['Entwurf', 'Versendet'].includes(o.status)).length
      },
      projects: {
        total: projects.length,
        active: projects.filter(p => p.status === 'Aktiv').length
      },
      tasks: {
        total: tasks.length,
        open: tasks.filter(t => !t.completed).length
      },
      contacts: contacts.length,
      loans: {
        total: loans.length,
        active: loans.filter(l => l.status === 'Active').length
      }
    });
  });

  console.log('  ✓ Misc Routes (5 Endpunkte)');
  return router;
};
