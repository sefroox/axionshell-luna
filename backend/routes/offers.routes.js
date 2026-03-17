// ============================================
// OFFERS ROUTES
// Extrahiert aus server.js
// ============================================
const express = require('express');

module.exports = function(deps) {
  const router = express.Router();
  const { 
    createTenantCrudRoutes,
    syncArchiveFolder,
    syncSingleProjectArchive,
    io
  } = deps;

  // Validierung für Angebote - verhindert ungültige Daten von API/MCP
  const validateOffer = (data, action) => {
    const errors = [];
    const requiredFields = ['customerName', 'items'];
    
    // Pflichtfelder prüfen
    if (!data.customerName || data.customerName.trim() === '') {
      errors.push('customerName ist erforderlich');
    }
    
    if (!data.items || !Array.isArray(data.items) || data.items.length === 0) {
      errors.push('Mindestens eine Position (items) ist erforderlich');
    } else {
      // Items validieren
      data.items.forEach((item, idx) => {
        if (!item.description || item.description.trim() === '') {
          errors.push(`Position ${idx + 1}: Beschreibung erforderlich`);
        }
        if (typeof item.quantity !== 'number' || item.quantity <= 0) {
          errors.push(`Position ${idx + 1}: Gültige Menge erforderlich (> 0)`);
        }
        if (typeof item.unitPriceNet !== 'number' || item.unitPriceNet < 0) {
          errors.push(`Position ${idx + 1}: Gültiger Einzelpreis erforderlich (>= 0)`);
        }
      });
    }
    
    // Beträge berechnen/validieren wenn items vorhanden
    if (data.items && data.items.length > 0) {
      let calcNet = 0;
      let calcGross = 0;
      data.items.forEach(item => {
        const qty = item.quantity || 1;
        const price = item.unitPriceNet || 0;
        const rate = item.taxRate != null ? item.taxRate : 20;
        const net = qty * price;
        item.totalNet = net;
        item.totalGross = net * (1 + rate / 100);
        calcNet += net;
        calcGross += item.totalGross;
      });
      // Auto-calculate amounts if not provided
      data.netAmount = data.netAmount || calcNet;
      data.grossAmount = data.grossAmount || calcGross;
      data.taxAmount = data.taxAmount || (calcGross - calcNet);
      
      // Auch totalNet/totalGross für Kompatibilität setzen
      data.totalNet = data.netAmount;
      data.totalGross = data.grossAmount;
    }
    
    if (errors.length > 0) {
      return { 
        valid: false, 
        error: errors.join('; '), 
        field: errors[0].split(':')[0],
        requiredFields 
      };
    }
    
    return { valid: true };
  };

  // Archiv-Sync nach Speicherung (wie bei Subcontractor-Offers)
  const triggerProjectArchiveSyncAfterSave = async (item, action, prefix = 'nexgen_') => {
    // Erkenne den Folder-Typ aus der fileUrl
    let folderType = 'angebote';
    if (item.fileUrl) {
      if (item.fileUrl.includes('/eingangsrechnungen/')) folderType = 'eingangsrechnungen';
      else if (item.fileUrl.includes('/ausgangsrechnungen/')) folderType = 'ausgangsrechnungen';
    }

    if (syncArchiveFolder) {
      setImmediate(() => {
        syncArchiveFolder(folderType, prefix).then(stats => {
          if (stats.copied > 0) {
            console.log(`📦 ${folderType}-Archiv aktualisiert (${prefix}): ${stats.copied} Datei(en)`);
            io.emit('archive_synced', { folder: folderType, stats, prefix });
          }
        }).catch(err => console.error('Archiv Sync Fehler:', err));
      });
    }

    if (item.projectId && syncSingleProjectArchive) {
      setImmediate(() => {
        syncSingleProjectArchive([item.projectId], prefix).then(stats => {
          if (stats && stats.copied > 0) {
            console.log(`📦 Projekt-Archiv aktualisiert: ${stats.copied} Dateien`);
            io.emit('archive_synced', { type: 'project', stats, prefix });
          }
        }).catch(err => console.error('Archiv-Sync Fehler:', err));
      });
    }
  };

  // CRUD Routes mit Auto-Nummer, Validierung und Sync
  createTenantCrudRoutes(router, '/api/offers', 'offers', { 
    socketType: 'offer',
    autoNumber: 'offer',
    createdBy: true,
    auditModule: 'offers',
    validate: validateOffer,
    postSave: triggerProjectArchiveSyncAfterSave
  });

  return router;
};
