// ============================================
// DASHBOARD ROUTES
// Extrahiert aus server.js Zeile 6857-6877
// ============================================
const express = require('express');

module.exports = function(deps) {
  const router = express.Router();
  const { authenticateToken, getTenantDb } = deps;

  // GET /api/dashboard/stats - Übersichts-Statistiken
  router.get('/api/dashboard/stats', authenticateToken, (req, res) => {
    const prefix = req.prefix;
    
    try {
      const invIn = getTenantDb('invoicesIncoming', prefix).getAll();
      const invOut = getTenantDb('invoicesOutgoing', prefix).getAll();
      const offersDb = getTenantDb('offers', prefix);
      const projectsDb = getTenantDb('projects', prefix);
      const tasksDb = getTenantDb('tasks', prefix);
      const contactsDb = getTenantDb('contacts', prefix);
      const loansDb = getTenantDb('loans', prefix);
      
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
          total: offersDb.getAll().length, 
          open: offersDb.getAll().filter(o => ['Entwurf', 'Versendet'].includes(o.status)).length 
        },
        projects: { 
          total: projectsDb.getAll().length, 
          active: projectsDb.getAll().filter(p => p.status === 'Aktiv').length 
        },
        tasks: { 
          total: tasksDb.getAll().length, 
          open: tasksDb.getAll().filter(t => !t.completed).length 
        },
        contacts: contactsDb.getAll().length,
        loans: { 
          total: loansDb.getAll().length, 
          active: loansDb.getAll().filter(l => l.status === 'Active').length 
        }
      });
    } catch (error) {
      console.error('Dashboard Stats Error:', error);
      res.status(500).json({ error: error.message });
    }
  });

  return router;
};
