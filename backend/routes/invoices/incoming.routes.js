// ============================================
// INVOICES INCOMING ROUTES
// Extrahiert aus server.js Zeile 1931-1937, 1618-1768
// ============================================
const express = require('express');

module.exports = function(deps) {
  const router = express.Router();
  const { 
    authenticateToken,
    getTenantDb,
    io,
    createTenantCrudRoutes,
    createFileOperationsService,
    syncArchiveFolder,
    syncSingleProjectArchive
  } = deps;

  // File Operations Service erstellen
  const fileOps = createFileOperationsService ? createFileOperationsService(deps) : null;

  // Budget-Check nach Rechnungs-Speicherung (aus server.js Zeile 1619-1768)
  const checkProjectBudgetAfterInvoice = async (invoice, action, prefix = 'nexgen_') => {
    // Archiv-Sync für eingangsrechnungen
    if (syncArchiveFolder) {
      setImmediate(() => {
        syncArchiveFolder('eingangsrechnungen', prefix).then(stats => {
          if (stats.copied > 0) {
            console.log(`📦 ER-Archiv aktualisiert (${prefix}): ${stats.copied} Datei(en)`);
            io.emit('archive_synced', { folder: 'eingangsrechnungen', stats, prefix });
          }
        }).catch(err => console.error('ER-Archiv Sync Fehler:', err));
      });
    }

    // Projekt-Budget prüfen
    const projectIds = new Set();
    const projectsDb = getTenantDb('projects', prefix);
    
    if (invoice.projectId) {
      projectIds.add(invoice.projectId);
    }
    
    if (invoice.allocations && Array.isArray(invoice.allocations)) {
      invoice.allocations.forEach(alloc => {
        if (alloc.entityId && alloc.entityType === 'project') {
          projectIds.add(alloc.entityId);
        }
        const project = projectsDb.getById(alloc.entityId);
        if (project) {
          projectIds.add(alloc.entityId);
        }
      });
    }
    
    // Trigger Projekt-Archiv Sync
    if (projectIds.size > 0 && syncSingleProjectArchive) {
      console.log(`📦 Trigger Archiv-Sync für Projekte: ${Array.from(projectIds).join(', ')} [${prefix}]`);
      setImmediate(() => {
        syncSingleProjectArchive(Array.from(projectIds), prefix).then(stats => {
          if (stats && stats.copied > 0) {
            console.log(`📦 Projekt-Archiv aktualisiert: ${stats.copied} Dateien`);
            io.emit('archive_synced', { type: 'project', stats, prefix });
          }
        }).catch(err => console.error('Archiv-Sync Fehler:', err));
      });
    }
    
    if (projectIds.size === 0) return;
    
    console.log(`📊 Budget-Check nach Rechnungs-${action}: Projekte ${Array.from(projectIds).join(', ')}`);
    
    const invoicesInDb = getTenantDb('invoicesIncoming', prefix);
    const settingsDb = getTenantDb('settings', prefix);
    
    for (const projectId of projectIds) {
      try {
        const project = projectsDb.getById(projectId);
        if (!project) continue;
        
        // Berechne Summe aller Rechnungen für dieses Projekt
        const allInvoices = invoicesInDb.getAll();
        let totalInvoiced = 0;
        
        allInvoices.forEach(inv => {
          if (inv.projectId === projectId) {
            totalInvoiced += inv.amount || 0;
          } else if (inv.allocations) {
            inv.allocations.forEach(alloc => {
              if (alloc.entityId === projectId) {
                totalInvoiced += alloc.amount || 0;
              }
            });
          }
        });
        
        const budgetTotal = project.budgetTotal || 0;
        if (budgetTotal <= 0) continue;
        
        const usagePercent = Math.round((totalInvoiced / budgetTotal) * 100);
        const isOverBudget = totalInvoiced > budgetTotal;
        const isNearLimit = usagePercent >= 90 && !isOverBudget;
        
        console.log(`📊 Projekt "${project.name}": ${usagePercent}% (${totalInvoiced}€ von ${budgetTotal}€)`);
        
        // WebSocket Event bei Budget-Warnung
        if (isOverBudget || isNearLimit) {
          io.emit('budget_warning', {
            projectId,
            projectName: project.name,
            budgetTotal,
            totalInvoiced,
            usagePercent,
            isOverBudget,
            prefix
          });
        }
      } catch (err) {
        console.error(`Budget-Check Fehler für Projekt ${projectId}:`, err);
      }
    }
  };

  // PreDelete für Eingangsrechnungen
  const preDeleteIncomingInvoice = fileOps 
    ? fileOps.preDeleteIncomingInvoice 
    : async (invoice) => console.log(`🗑️ Lösche ER ${invoice.number}`);

  // CRUD Routes registrieren
  createTenantCrudRoutes(router, '/api/invoices/incoming', 'invoicesIncoming', { 
    autoNumber: 'invoice_incoming', 
    createdBy: true, 
    socketType: 'invoice_incoming',
    auditModule: 'invoices_incoming',
    postSave: checkProjectBudgetAfterInvoice,
    preDelete: preDeleteIncomingInvoice
  });

  return router;
};
