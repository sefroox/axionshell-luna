// ============================================
// SEARCH ROUTES
// Extrahiert aus server.js Zeile 10680-10745
// ============================================
const express = require('express');
const path = require('path');
const fs = require('fs');

module.exports = function(deps) {
  const router = express.Router();
  const { authenticateToken, getTenantDb, DATA_DIR } = deps;

  // Hilfsfunktion: Daten laden
  const loadData = (filename, prefix = 'nexgen_') => {
    try {
      const db = getTenantDb(filename.replace(/_/g, ''), prefix);
      return db ? db.getAll() : [];
    } catch (e) {
      return [];
    }
  };

  // GET /api/search - Globale Suche über alle Module
  router.get('/api/search', authenticateToken, (req, res) => {
    const { q, modules } = req.query; const prefix = req.prefix;
    
    if (!q || q.length < 2) {
      return res.status(400).json({ error: 'Suchbegriff zu kurz (min. 2 Zeichen)' });
    }
    
    const query = q.toLowerCase();
    const searchModules = modules ? modules.split(',') : ['invoices', 'contacts', 'projects', 'offers', 'orders'];
    const results = {};
    
    // Rechnungen durchsuchen
    if (searchModules.includes('invoices')) {
      try {
        const invoicesIncoming = getTenantDb('invoicesIncoming', prefix).getAll();
        const invoicesOutgoing = getTenantDb('invoicesOutgoing', prefix).getAll();
        const allInvoices = [...invoicesIncoming, ...invoicesOutgoing];
        results.invoices = allInvoices.filter(inv => 
          inv.number?.toLowerCase().includes(query) ||
          inv.supplier?.toLowerCase().includes(query) ||
          inv.customer?.toLowerCase().includes(query)
        ).slice(0, 20);
      } catch (e) {
        results.invoices = [];
      }
    }
    
    // Kontakte durchsuchen
    if (searchModules.includes('contacts')) {
      try {
        const contacts = getTenantDb('contacts', prefix).getAll();
        results.contacts = contacts.filter(c => 
          c.companyName?.toLowerCase().includes(query) ||
          c.firstName?.toLowerCase().includes(query) ||
          c.lastName?.toLowerCase().includes(query) ||
          c.email?.toLowerCase().includes(query)
        ).slice(0, 20);
      } catch (e) { 
        results.contacts = []; 
      }
    }
    
    // Projekte durchsuchen
    if (searchModules.includes('projects')) {
      try {
        const projects = getTenantDb('projects', prefix).getAll();
        results.projects = projects.filter(p => 
          p.name?.toLowerCase().includes(query) ||
          p.number?.toLowerCase().includes(query) ||
          p.client?.toLowerCase().includes(query)
        ).slice(0, 20);
      } catch (e) { 
        results.projects = []; 
      }
    }
    
    // Angebote durchsuchen
    if (searchModules.includes('offers')) {
      try {
        const offers = getTenantDb('offers', prefix).getAll();
        results.offers = offers.filter(o => 
          o.number?.toLowerCase().includes(query) ||
          o.customer?.toLowerCase().includes(query) ||
          o.subject?.toLowerCase().includes(query)
        ).slice(0, 20);
      } catch (e) { 
        results.offers = []; 
      }
    }
    
    // Aufträge durchsuchen
    if (searchModules.includes('orders')) {
      try {
        const orders = getTenantDb('orders', prefix).getAll();
        results.orders = orders.filter(o => 
          o.number?.toLowerCase().includes(query) ||
          o.customer?.toLowerCase().includes(query)
        ).slice(0, 20);
      } catch (e) { 
        results.orders = []; 
      }
    }
    
    res.json(results);
  });

  return router;
};
