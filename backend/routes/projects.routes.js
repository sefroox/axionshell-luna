// ============================================
// PROJECTS ROUTES
// Extrahiert aus server.js Zeile 1288-1312, 1615
// ============================================
const express = require('express');
const path = require('path');
const fs = require('fs');

module.exports = function(deps) {
  const router = express.Router();
  const { 
    authenticateToken, 
    getTenantDb, 
    getTenantArchiveDir,
    io,
    createTenantCrudRoutes,
    syncSingleProjectArchive,  // Für Auto-Sync
    UPLOADS_DIR
  } = deps;

  // Projekt-Unterordner Struktur (wie im Frontend definiert)
  const PROJECT_SUBFOLDERS = [
    'eingangsrechnungen',
    'ausgangsrechnungen', 
    'subangebote',
    'angebote',
    'bautagebuch',
    'dokumente/plaene',
    'dokumente/baugenehmigungen',
    'dokumente/kauf',
    'dokumente/verkauf',
    'dokumente/sonstiges'
  ];

  // Erstellt Projekt-Ordnerstruktur in beiden Locations
  const createProjectFolderStructure = (projectFolderName, prefix = 'nexgen_') => {
    const safePrefix = prefix.replace(/[^a-zA-Z0-9_]/g, '').replace(/_$/, '');
    
    // 1. Quellordner: /uploads/nexgen/projekte/[Projektname]/
    const sourceDir = path.join(UPLOADS_DIR, safePrefix, 'projekte', projectFolderName);
    
    // 2. Archiv-Ordner: /uploads/nexgen/dokumentenarchiv/projekte/[Projektname]/
    const archiveDir = getTenantArchiveDir(prefix);
    const archiveProjectDir = path.join(archiveDir, 'projekte', projectFolderName);
    
    let created = 0;
    
    // Unterordner in beiden Locations erstellen
    [sourceDir, archiveProjectDir].forEach(baseDir => {
      PROJECT_SUBFOLDERS.forEach(subfolder => {
        const fullPath = path.join(baseDir, subfolder);
        if (!fs.existsSync(fullPath)) {
          fs.mkdirSync(fullPath, { recursive: true });
          created++;
        }
      });
    });
    
    if (created > 0) {
      console.log(`📁 Projekt-Ordnerstruktur erstellt: ${projectFolderName} (${created} Ordner)`);
    }
    
    return created;
  };

  // PreDelete für Projekte - löscht den gesamten Projekt-Ordner im Archiv
  const preDeleteProject = async (project, prefix = 'nexgen_') => {
    console.log(`🗑️ Lösche Projekt ${project.name} [${prefix}]`);
    
    const archiveDir = getTenantArchiveDir(prefix);
    const projekteDir = path.join(archiveDir, 'projekte');
    if (fs.existsSync(projekteDir)) {
      const projektOrdner = fs.readdirSync(projekteDir);
      for (const ordner of projektOrdner) {
        if (ordner.includes(project.id) || (project.costCenter && ordner.startsWith(project.costCenter))) {
          const ordnerPath = path.join(projekteDir, ordner);
          if (fs.statSync(ordnerPath).isDirectory()) {
            try {
              fs.rmSync(ordnerPath, { recursive: true, force: true });
              console.log(`🗑️ Projekt-Ordner gelöscht: ${ordnerPath}`);
            } catch (err) {
              console.error(`Fehler beim Löschen von ${ordnerPath}:`, err.message);
            }
          }
        }
      }
    }
  };

  // PostSave für Projekte - Ordnerstruktur erstellen und Archiv synchronisieren
  const postSaveProject = async (project, action, prefix) => {
    // Projekt-Ordnername generieren — EINHEITLICH: costCenterCode zuerst
    const projectFolderName = (project.costCenterCode || project.name || project.id)
      .replace(/[^a-zA-Z0-9äöüÄÖÜß_-]/g, '_')
      .substring(0, 50);
    
    // Bei CREATE: Ordnerstruktur sofort erstellen
    if (action === 'create') {
      try {
        createProjectFolderStructure(projectFolderName, prefix);
        io.emit('project_folder_created', { projectId: project.id, folderName: projectFolderName, prefix });
      } catch (e) {
        console.error('Fehler beim Erstellen der Projekt-Ordnerstruktur:', e.message);
      }
    }
    
    // Archiv synchronisieren (für bestehende Dateien)
    if (syncSingleProjectArchive) {
      setImmediate(() => {
        syncSingleProjectArchive([project.id], prefix).then(stats => {
          if (stats && stats.copied > 0) {
            console.log(`📁 Projekt-Archiv synchronisiert: ${project.name} (${stats.copied} Dateien)`);
            io.emit('archive_synced', { type: 'project', projectId: project.id, stats, prefix });
          }
        }).catch(e => console.log('Projekt-Sync-Fehler:', e.message));
      });
    }
  };

  // Validierung für Projekte
  const validateProject = (data, action) => {
    const errors = [];
    
    // Name prüfen
    if (!data.name || data.name.trim() === '') {
      errors.push('name (Projektname) ist erforderlich');
    }
    
    // Budget prüfen
    if (typeof data.budgetTotal !== 'number' || data.budgetTotal <= 0) {
      errors.push('budgetTotal muss eine Zahl > 0 sein');
    }
    
    if (errors.length > 0) {
      return { 
        valid: false, 
        error: errors.join('; '),
        requiredFields: ['name', 'budgetTotal']
      };
    }
    
    return { valid: true };
  };

  // CRUD Routes registrieren
  createTenantCrudRoutes(router, '/api/projects', 'projects', { 
    socketType: 'project',
    validate: validateProject,
    preDelete: preDeleteProject,
    postSave: postSaveProject
  });

  // Budget-Endpunkte
  router.get('/api/projects/:projectId/budget', authenticateToken, (req, res) => {
    const prefix = req.prefix;
    const projectsDb = getTenantDb('projects', prefix);
    const invoicesDb = getTenantDb('invoicesIncoming', prefix);
    
    const project = projectsDb.getById(req.params.projectId);
    if (!project) {
      return res.status(404).json({ error: 'Projekt nicht gefunden' });
    }
    
    // Berechne Summe aller Rechnungen für dieses Projekt
    const allInvoices = invoicesDb.getAll();
    let totalInvoiced = 0;
    
    allInvoices.forEach(inv => {
      if (inv.projectId === req.params.projectId) {
        totalInvoiced += inv.amount || 0;
      } else if (inv.allocations) {
        inv.allocations.forEach(alloc => {
          if (alloc.entityId === req.params.projectId) {
            totalInvoiced += alloc.amount || 0;
          }
        });
      }
    });
    
    const budgetTotal = project.budgetTotal || 0;
    const remaining = budgetTotal - totalInvoiced;
    const usagePercent = budgetTotal > 0 ? Math.round((totalInvoiced / budgetTotal) * 100) : 0;
    
    res.json({
      projectId: project.id,
      projectName: project.name,
      budgetTotal,
      totalInvoiced,
      remaining,
      usagePercent,
      isOverBudget: totalInvoiced > budgetTotal
    });
  });

  // ════════════════════════════════════════════
  // POST /api/projects/:projectId/check-budget
  // Budget prüfen und ggf. E-Mail-Warnung senden
  // ════════════════════════════════════════════
  router.post('/api/projects/:projectId/check-budget', authenticateToken, async (req, res) => {
    const { projectId } = req.params;
    const prefix = req.prefix;
    
    const projectsDb = getTenantDb('projects', prefix);
    const invoicesDb = getTenantDb('invoicesIncoming', prefix);
    const settingsDb = getTenantDb('settings', prefix);
    
    const project = projectsDb.getById(projectId);
    
    if (!project) {
      return res.status(404).json({ error: 'Projekt nicht gefunden' });
    }
    
    const allInvoices = invoicesDb.getAll();
    
    // Calculate total invoiced for this project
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
    const usagePercent = budgetTotal > 0 ? Math.round((totalInvoiced / budgetTotal) * 100) : 0;
    const remaining = budgetTotal - totalInvoiced;
    const isOverBudget = totalInvoiced > budgetTotal;
    const isNearLimit = usagePercent >= 90 && !isOverBudget;
    
    // Check if we need to send a warning email
    const needsWarning = (isNearLimit || isOverBudget) && !project.budgetWarningNotified;
    
    if (needsWarning) {
      const settings = settingsDb.get();
      const emailConfig = settings?.emailConfig;
      
      if (emailConfig?.outgoingHost && emailConfig?.outgoingUser && emailConfig?.outgoingPass) {
        try {
          const nodemailer = require('nodemailer');
          const transporter = nodemailer.createTransport({
            host: emailConfig.outgoingHost,
            port: parseInt(emailConfig.outgoingPort) || 587,
            secure: emailConfig.outgoingPort === '465',
            auth: { user: emailConfig.outgoingUser, pass: emailConfig.outgoingPass }
          });
          
          const warningType = isOverBudget ? 'ÜBERSCHRITTEN' : 'BALD ERREICHT (≥90%)';
          const warningColor = isOverBudget ? '#ef4444' : '#f59e0b';
          
          const warningHtml = `
            <div style="font-family: sans-serif; max-width: 600px;">
              <h2 style="color: ${warningColor};">⚠️ Projekt-Budget ${warningType}</h2>
              <div style="background: #f8fafc; padding: 20px; border-radius: 8px; margin: 20px 0;">
                <p><strong>Projekt:</strong> ${project.name}</p>
                <p><strong>Budget Gesamt:</strong> € ${budgetTotal.toLocaleString('de-DE')}</p>
                <p><strong>Bereits verbraucht:</strong> € ${totalInvoiced.toLocaleString('de-DE')} (${usagePercent}%)</p>
                <p><strong>Verbleibend:</strong> <span style="color: ${remaining < 0 ? '#ef4444' : '#22c55e'};">€ ${remaining.toLocaleString('de-DE')}</span></p>
              </div>
              <p>Bitte überprüfen Sie das Projektbudget und passen Sie es bei Bedarf an.</p>
              <p style="margin-top: 20px; color: #64748b;">Diese E-Mail wurde automatisch generiert.</p>
            </div>
          `;
          
          await transporter.sendMail({
            from: emailConfig.outgoingUser,
            to: emailConfig.outgoingUser,
            subject: `⚠️ Projekt-Budget ${warningType}: ${project.name}`,
            html: warningHtml
          });
          
          // Mark as notified
          projectsDb.update(projectId, { 
            budgetWarningNotified: true,
            budgetWarningDate: new Date().toISOString()
          });
          
          console.log(`📧 Projekt-Budget-Warnung gesendet für: ${project.name} (${usagePercent}%)`);
          
          res.json({ usagePercent, isOverBudget, isNearLimit, remaining, emailSent: true });
        } catch (emailErr) {
          console.error('Projekt Budget-Warning Email Error:', emailErr.message);
          res.json({ usagePercent, isOverBudget, isNearLimit, remaining, emailSent: false, emailError: emailErr.message });
        }
      } else {
        res.json({ usagePercent, isOverBudget, isNearLimit, remaining, emailSent: false, reason: 'Keine E-Mail-Konfiguration' });
      }
    } else {
      res.json({ usagePercent, isOverBudget, isNearLimit, remaining, alreadyNotified: project.budgetWarningNotified });
    }
  });

  // ════════════════════════════════════════════
  // POST /api/projects/:projectId/reset-budget-warning
  // Budget-Warnung zurücksetzen
  // ════════════════════════════════════════════
  router.post('/api/projects/:projectId/reset-budget-warning', authenticateToken, (req, res) => {
    const { projectId } = req.params;
    const prefix = req.prefix;
    
    const projectsDb = getTenantDb('projects', prefix);
    const project = projectsDb.getById(projectId);
    
    if (!project) {
      return res.status(404).json({ error: 'Projekt nicht gefunden' });
    }
    
    projectsDb.update(projectId, { 
      budgetWarningNotified: false,
      budgetWarningDate: null
    });
    
    res.json({ success: true });
  });

  return router;
};
