// ============================================
// SUBCONTRACTOR OFFERS ROUTES
// Extrahiert aus server.js Zeile 2461-2465, 3355-3450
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

  // File Operations Service
  const fileOps = createFileOperationsService ? createFileOperationsService(deps) : null;

  // Archiv-Sync nach Speicherung
  const triggerProjectArchiveSyncAfterSave = async (item, action, prefix = 'nexgen_') => {
    if (syncArchiveFolder) {
      setImmediate(() => {
        syncArchiveFolder('subunternehmer', prefix).then(stats => {
          if (stats.copied > 0) {
            io.emit('archive_synced', { folder: 'subunternehmer', stats, prefix });
          }
        }).catch(err => console.error('Archiv Sync Fehler:', err));
      });
    }

    if (item.projectId && syncSingleProjectArchive) {
      setImmediate(() => {
        syncSingleProjectArchive([item.projectId], prefix).catch(err => console.error('Archiv-Sync Fehler:', err));
      });
    }
  };

  // PreDelete
  const preDeleteSubcontractorOffer = fileOps 
    ? fileOps.preDeleteSubcontractorOffer 
    : async (offer) => console.log(`🗑️ Lösche Subangebot ${offer.subcontractorName}`);

  // CRUD Routes
  createTenantCrudRoutes(router, '/api/subcontractor-offers', 'subcontractorOffers', { 
    socketType: 'subcontractor_offer',
    auditModule: 'subcontractor_offers',
    postSave: triggerProjectArchiveSyncAfterSave,
    preDelete: preDeleteSubcontractorOffer
  });
  // ════════════════════════════════════════════
  // SUBCONTRACTOR BUDGET ENDPOINTS
  // Migriert aus server.js Zeilen 376-619
  // ════════════════════════════════════════════

  // GET /api/subcontractor-offers/project/:projectId
  // Alle SUB offers für ein Projekt mit berechneten Beträgen
  router.get('/api/subcontractor-offers/project/:projectId', authenticateToken, (req, res) => {
    const { projectId } = req.params;
    const prefix = req.prefix;
    
    const subOffersDb = getTenantDb('subcontractorOffers', prefix);
    const invoicesDb = getTenantDb('invoicesIncoming', prefix);
    
    const offers = subOffersDb.getAll().filter(o => o.projectId === projectId);
    const invoices = invoicesDb.getAll();
    
    // Calculate paid/open amounts for each offer
    const enrichedOffers = offers.map(offer => {
      const linkedInvoices = invoices.filter(inv => {
        if (inv.subcontractorOfferId === offer.id) return true;
        if (inv.allocations?.some(a => a.subcontractorOfferId === offer.id)) return true;
        return false;
      });
      
      let totalInvoiced = 0;
      let totalPaid = 0;
      
      linkedInvoices.forEach(inv => {
        const allocation = inv.allocations?.find(a => a.subcontractorOfferId === offer.id);
        const amount = allocation ? allocation.amount : inv.amount;
        
        totalInvoiced += amount;
        
        if (inv.status === 'Bezahlt') {
          totalPaid += amount;
        } else if (inv.paidAmount && inv.paidAmount > 0) {
          const paidRatio = inv.paidAmount / inv.amount;
          totalPaid += amount * paidRatio;
        }
      });
      
      const paidInvoiceCount = linkedInvoices.filter(inv => inv.status === 'Bezahlt').length;
      const openInvoiceCount = linkedInvoices.length - paidInvoiceCount;
      const openAmount = totalInvoiced - totalPaid;
      const budgetExceeded = totalInvoiced > offer.offerAmount;
      
      return {
        ...offer,
        linkedInvoiceIds: linkedInvoices.map(i => i.id),
        invoiceCount: linkedInvoices.length,
        paidInvoiceCount,
        openInvoiceCount,
        totalInvoiced,
        paidAmount: totalPaid,
        openAmount,
        budgetExceeded,
        budgetDifference: offer.offerAmount - totalInvoiced
      };
    });
    
    res.json(enrichedOffers);
  });

  // GET /api/subcontractor-offers/project/:projectId/summary
  // Budget-Zusammenfassung für Projekt
  router.get('/api/subcontractor-offers/project/:projectId/summary', authenticateToken, (req, res) => {
    const { projectId } = req.params;
    const prefix = req.prefix;
    
    const subOffersDb = getTenantDb('subcontractorOffers', prefix);
    const invoicesDb = getTenantDb('invoicesIncoming', prefix);
    
    const offers = subOffersDb.getAll().filter(o => o.projectId === projectId);
    const invoices = invoicesDb.getAll();
    
    let totalOffered = 0;
    let totalCommissioned = 0;
    let totalInvoiced = 0;
    let totalPaid = 0;
    
    offers.forEach(offer => {
      totalOffered += offer.offerAmount || 0;
      
      if (offer.status !== 'Angebot' && offer.status !== 'Storniert') {
        totalCommissioned += offer.offerAmount || 0;
      }
      
      const linkedInvoices = invoices.filter(inv => 
        inv.subcontractorOfferId === offer.id ||
        inv.allocations?.some(a => a.subcontractorOfferId === offer.id)
      );
      
      linkedInvoices.forEach(inv => {
        const allocation = inv.allocations?.find(a => a.subcontractorOfferId === offer.id);
        const amount = allocation ? allocation.amount : inv.amount;
        totalInvoiced += amount;
        
        if (inv.status === 'Bezahlt') {
          totalPaid += amount;
        } else if (inv.paidAmount) {
          const paidRatio = inv.paidAmount / inv.amount;
          totalPaid += amount * paidRatio;
        }
      });
    });
    
    res.json({
      totalOffers: offers.length,
      totalOffered,
      totalCommissioned,
      totalInvoiced,
      totalPaid,
      totalOpen: totalInvoiced - totalPaid,
      budgetRemaining: totalCommissioned - totalInvoiced,
      plannedBudget: totalOffered
    });
  });

  // POST /api/subcontractor-offers/:id/check-budget
  // Budget-Check mit E-Mail Warnung
  router.post('/api/subcontractor-offers/:id/check-budget', authenticateToken, async (req, res) => {
    const prefix = req.prefix;
    
    const subOffersDb = getTenantDb('subcontractorOffers', prefix);
    const invoicesDb = getTenantDb('invoicesIncoming', prefix);
    const settingsDb = getTenantDb('settings', prefix);
    const projectsDb = getTenantDb('projects', prefix);
    
    const offer = subOffersDb.getById(req.params.id);
    if (!offer) {
      return res.status(404).json({ error: 'Angebot nicht gefunden' });
    }
    
    const invoices = invoicesDb.getAll();
    
    let totalInvoiced = 0;
    const linkedInvoices = invoices.filter(inv => 
      inv.subcontractorOfferId === offer.id ||
      inv.allocations?.some(a => a.subcontractorOfferId === offer.id)
    );
    
    linkedInvoices.forEach(inv => {
      const allocation = inv.allocations?.find(a => a.subcontractorOfferId === offer.id);
      totalInvoiced += allocation ? allocation.amount : inv.amount;
    });
    
    const budgetExceeded = totalInvoiced > offer.offerAmount;
    const excessAmount = totalInvoiced - offer.offerAmount;
    
    if (budgetExceeded && !offer.budgetExceededNotified) {
      const settings = settingsDb.get();
      const emailConfig = settings.emailConfig;
      const project = projectsDb.getById(offer.projectId);
      
      if (emailConfig?.outgoingHost && emailConfig?.outgoingUser) {
        try {
          const nodemailer = require('nodemailer');
          const transporter = nodemailer.createTransport({
            host: emailConfig.outgoingHost,
            port: parseInt(emailConfig.outgoingPort) || 587,
            secure: emailConfig.outgoingSecure === true,
            auth: { user: emailConfig.outgoingUser, pass: emailConfig.outgoingPass },
            tls: { rejectUnauthorized: false }
          });
          
          const warningHtml = `
            <h2 style="color: #dc2626;">⚠️ Budget-Überschreitung</h2>
            <p>Das Subunternehmer-Angebot hat das Budget überschritten:</p>
            <table style="border-collapse: collapse; width: 100%; max-width: 500px;">
              <tr style="background: #f1f5f9;">
                <td style="padding: 10px; border: 1px solid #e2e8f0;"><strong>Projekt:</strong></td>
                <td style="padding: 10px; border: 1px solid #e2e8f0;">${project?.name || 'Unbekannt'}</td>
              </tr>
              <tr>
                <td style="padding: 10px; border: 1px solid #e2e8f0;"><strong>Subunternehmer:</strong></td>
                <td style="padding: 10px; border: 1px solid #e2e8f0;">${offer.subcontractorName}</td>
              </tr>
              <tr style="background: #f1f5f9;">
                <td style="padding: 10px; border: 1px solid #e2e8f0;"><strong>Angebotssumme:</strong></td>
                <td style="padding: 10px; border: 1px solid #e2e8f0;">€ ${offer.offerAmount?.toLocaleString('de-DE')}</td>
              </tr>
              <tr>
                <td style="padding: 10px; border: 1px solid #e2e8f0;"><strong>Rechnungssumme:</strong></td>
                <td style="padding: 10px; border: 1px solid #e2e8f0; color: #dc2626; font-weight: bold;">€ ${totalInvoiced.toLocaleString('de-DE')}</td>
              </tr>
              <tr style="background: #fef2f2;">
                <td style="padding: 10px; border: 1px solid #e2e8f0;"><strong>Überschreitung:</strong></td>
                <td style="padding: 10px; border: 1px solid #e2e8f0; color: #dc2626; font-weight: bold;">€ ${excessAmount.toLocaleString('de-DE')}</td>
              </tr>
            </table>
          `;
          
          await transporter.sendMail({
            from: emailConfig.outgoingUser,
            to: emailConfig.outgoingUser,
            subject: `⚠️ Budget-Überschreitung: ${offer.subcontractorName} - ${project?.name || 'Projekt'}`,
            html: warningHtml
          });
          
          subOffersDb.update(offer.id, { budgetExceeded: true, budgetExceededNotified: true });
          console.log(`📧 Budget-Warnung gesendet für: ${offer.subcontractorName}`);
          
          res.json({ budgetExceeded: true, excessAmount, emailSent: true });
        } catch (emailErr) {
          console.error('Budget-Warning Email Error:', emailErr.message);
          res.json({ budgetExceeded: true, excessAmount, emailSent: false, emailError: emailErr.message });
        }
      } else {
        res.json({ budgetExceeded: true, excessAmount, emailSent: false, reason: 'Keine E-Mail-Konfiguration' });
      }
    } else {
      res.json({ budgetExceeded, excessAmount: budgetExceeded ? excessAmount : 0, alreadyNotified: offer.budgetExceededNotified });
    }
  });

  return router;
};
