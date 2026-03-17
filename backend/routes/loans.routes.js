// ============================================
// LOANS ROUTES
// ============================================
const express = require('express');

module.exports = function(deps) {
  const router = express.Router();
  const { 
    createTenantCrudRoutes,
    syncArchiveFolder,
    io
  } = deps;

  // Archiv-Sync nach Speicherung
  const syncDarlehenArchive = async (item, action, prefix = 'nexgen_') => {
    if (syncArchiveFolder) {
      setImmediate(() => {
        syncArchiveFolder('darlehen', prefix).then(stats => {
          if (stats.copied > 0) {
            console.log(`📦 Darlehen-Archiv aktualisiert (${prefix}): ${stats.copied} Datei(en)`);
            io.emit('archive_synced', { folder: 'darlehen', stats, prefix });
          }
        }).catch(err => console.error('Darlehen Archiv Sync Fehler:', err));
      });
    }
  };

  // Validierung für Darlehen
  const validateLoan = (data, action) => {
    const errors = [];
    
    if (!data.name || data.name.trim() === '') {
      errors.push('name (Bezeichnung) ist erforderlich');
    }
    if (!data.lender || data.lender.trim() === '') {
      errors.push('lender (Kreditgeber) ist erforderlich');
    }
    if (typeof data.amount !== 'number' || data.amount <= 0) {
      errors.push('amount muss eine Zahl > 0 sein');
    }
    
    if (errors.length > 0) {
      return { 
        valid: false, 
        error: errors.join('; '),
        requiredFields: ['name', 'lender', 'amount']
      };
    }
    
    return { valid: true };
  };

  createTenantCrudRoutes(router, '/api/loans', 'loans', { 
    socketType: 'loan',
    auditModule: 'loans',
    validate: validateLoan,
    postSave: syncDarlehenArchive
  });

  return router;
};
