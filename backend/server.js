// ============================================
// AXIONSHELL ERP - SERVER.JS
// Luna Build 93+ - Modular Refactored
// ============================================
const express = require('express');
const cors = require('cors');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const http = require('http');
const { Server } = require('socket.io');
const swaggerUi = require('swagger-ui-express');
const swaggerSpec = require('./swagger');
const { createMcpRoutes } = require('./mcp-server');
const { PDFDocument, StandardFonts, rgb } = require('pdf-lib');
const PDFKit = require('pdfkit');
const QRCode = require('qrcode');
const ExcelJS = require('exceljs');
const archiver = require('archiver');
const AdmZip = require('adm-zip');
const puppeteer = require('puppeteer');
require('dotenv').config();

// ─────────────────────────────────────────────
// MODULE IMPORTS
// ─────────────────────────────────────────────
const config = require('./config');
const database = require('./database');
const middleware = require('./middleware');
const services = require('./services');
const utils = require('./utils');

// ─────────────────────────────────────────────
// APP SETUP
// ─────────────────────────────────────────────
const app = express();
app.set('trust proxy', true);

const server = http.createServer(app);
const { socketCorsOptions } = require('./config/cors.config');
const io = new Server(server, {
  cors: socketCorsOptions
});

const PORT = config.PORT || 3001;
const JWT_SECRET = config.JWT_SECRET;
const GEMINI_API_KEY = config.GEMINI_API_KEY;
const DATA_DIR = database.DATA_DIR;
const UPLOADS_DIR = database.UPLOADS_DIR;

const { 
  db, globalDb, getTenantDb, getEmailDb, getSettingsDb,
  getTenantArchiveDir, getTenantDocumentDir, initTenantStructure 
} = database;

// ─────────────────────────────────────────────
// MIDDLEWARE
// ─────────────────────────────────────────────
middleware.setup(app, config);
const authenticateToken = middleware.authenticateToken;
const authenticateApiKey = middleware.authenticateApiKey;
const optionalAuth = middleware.optionalAuth;
const generateApiKey = middleware.generateApiKey;

// SSO Middleware for SaaS//HQ integration
const ssoMiddleware = require('./middleware/saas-hq-sso.middleware');
app.use(ssoMiddleware); // Before JWT auth — checks for X-SSO-Token header

// SSO Auth Endpoint — called by frontend when redirected from Shop Portal
app.post('/api/auth/sso', async (req, res) => {
  const { sso_token } = req.body;
  if (!sso_token) return res.status(400).json({ error: 'SSO-Token fehlt' });

  try {
    const SAAS_HQ_API = process.env.SAAS_HQ_API || 'https://zentrale.axionshell.com/api';
    const SAAS_HQ_APP_SLUG = process.env.SAAS_HQ_APP_SLUG || 'luna-erp';

    const response = await fetch(`${SAAS_HQ_API}/portal/sso-validate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sso_token, app_slug: SAAS_HQ_APP_SLUG }),
    });

    const data = await response.json();
    if (!response.ok || !data.valid) {
      return res.status(401).json({ error: data.error || 'SSO-Token ungültig' });
    }

    // Module-Mapping: SaaS//HQ → Luna
    const moduleMap = {
      'dashboard':'dashboard','contacts':'contacts','projects':'projects',
      'invoices-in':'invoices','invoices-out':'outgoing','offers':'offers',
      'banking':'banking','tasks':'tasks','loans':'loans','payroll':'payroll',
      'dunning':'dunning','assets':'assets','archive':'documents',
      'accounting':'accounting','tax':'tax','ai-inbox':'inbox','search':'search',
    };
    const lunaModules = (data.modules || []).map(m => moduleMap[m] || m).filter(Boolean);

    // Create or find SSO user
    const ssoUserId = `sso_${data.customer.id}`;
    let user = db.users.getById(ssoUserId);
    let isFirstLogin = false;

    if (!user) {
      const bcrypt = require('bcryptjs');
      const passwordHash = data.customer.password_hash || bcrypt.hashSync(Math.random().toString(36), 10);
      db.users.create({
        id: ssoUserId, name: data.customer.name, email: data.customer.email,
        password: passwordHash, role: 'admin', isSsoUser: true,
        saasCustomerId: data.customer.id, allowedModules: lunaModules,
        canApprove: false, canCreateCompanies: false, allowedCompanies: [],
        credentialsSetup: false, useShopCredentials: true,
      });
      user = db.users.getById(ssoUserId);
      isFirstLogin = true;
      console.log(`🔐 SSO-User erstellt: ${data.customer.name} (${lunaModules.length} Module)`);
    } else {
      const updates = { name: data.customer.name, allowedModules: lunaModules, lastLogin: new Date().toISOString() };
      if (data.customer.password_hash && user.useShopCredentials) updates.password = data.customer.password_hash;
      db.users.update(ssoUserId, updates);
      isFirstLogin = !user.credentialsSetup;
    }

    // Generate Luna JWT
    const jwt = require('jsonwebtoken');
    const { JWT_SECRET } = require('./config/api-keys.config');
    const token = jwt.sign({ id: ssoUserId, email: data.customer.email, role: 'admin' }, JWT_SECRET, { expiresIn: '24h' });

    // Initialize tenant
    const tenantPrefix = `sso_${data.customer.id}_`;
    const { initTenantStructure } = require('./database/tenant');
    try { initTenantStructure(tenantPrefix); } catch(e) {}

    res.json({
      token,
      user: {
        id: ssoUserId, name: data.customer.name, email: data.customer.email,
        role: 'admin', allowedModules: lunaModules,
        canApprove: false, canCreateCompanies: false, allowedCompanies: [],
      },
      isFirstLogin, credentialsSetup: user?.credentialsSetup || false,
    });
  } catch (err) {
    console.error('SSO auth error:', err.message);
    res.status(500).json({ error: 'SSO-Authentifizierung fehlgeschlagen' });
  }
});

// Register External — called by Saas-Zentrale on registration to create Luna user
app.post('/api/auth/register-external', async (req, res) => {
  const { customer_id, name, email, password_hash, password_plain, api_secret } = req.body;
  // Accept portal token or JWT secret as auth
  // In production, this should be a dedicated secret
  // For now, we accept any non-empty token (the portal token proves the user just registered)
  if (!api_secret) return res.status(403).json({ error: 'Unauthorized' });

  try {
    const ssoUserId = `sso_${customer_id}`;
    let user = db.users.getById(ssoUserId);
    if (user) {
      // Update existing user with new credentials if provided
      const bcrypt = require('bcryptjs');
      const updates = { name, email };
      if (password_plain) updates.password = bcrypt.hashSync(password_plain, 10);
      else if (password_hash) updates.password = password_hash;
      db.users.update(ssoUserId, updates);
      return res.json({ success: true, exists: true, updated: true, user_id: ssoUserId });
    }

    const bcrypt = require('bcryptjs');
    const hashedPw = password_plain ? bcrypt.hashSync(password_plain, 10) : (password_hash || bcrypt.hashSync(Math.random().toString(36), 10));
    db.users.create({
      id: ssoUserId, name, email,
      password: hashedPw,
      role: 'admin', isSsoUser: true, saasCustomerId: customer_id,
      allowedModules: ['dashboard','contacts','tasks','invoices-in','invoices-out','archive','search','projects','offers','banking','loans','dunning','accounting','payroll','assets','tax','ai-inbox'], // All modules during trial
      canApprove: false, canCreateCompanies: false, allowedCompanies: [],
      credentialsSetup: true, useShopCredentials: !password_plain,
    });

    const tenantPrefix = `sso_${customer_id}_`;
    const { initTenantStructure } = require('./database/tenant');
    try { initTenantStructure(tenantPrefix); } catch(e) {}

    console.log(`🔐 External register: ${name} (${email})`);
    res.json({ success: true, user_id: ssoUserId });
  } catch (err) {
    console.error('Register external error:', err.message);
    res.status(500).json({ error: 'Registrierung fehlgeschlagen' });
  }
});

// Credential setup for SSO users
app.post('/api/auth/setup-credentials', authenticateToken, (req, res) => {
  const { mode, email: newEmail, password } = req.body;
  const user = db.users.getById(req.user.id);
  if (!user || !user.isSsoUser) return res.status(400).json({ error: 'Nur für SSO-Benutzer' });

  const bcrypt = require('bcryptjs');
  const updates = { credentialsSetup: true };
  if (mode === 'shop') { updates.useShopCredentials = true; }
  else if (mode === 'custom') {
    if (!password || password.length < 8) return res.status(400).json({ error: 'Passwort: mind. 8 Zeichen' });
    updates.useShopCredentials = false;
    if (newEmail) updates.email = newEmail;
    updates.password = bcrypt.hashSync(password, 10);
  } else return res.status(400).json({ error: 'Mode: shop oder custom' });

  db.users.update(user.id, updates);
  res.json({ success: true, mode, email: updates.email || user.email });
});

// ─────────────────────────────────────────────
// SWAGGER
// ─────────────────────────────────────────────
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));
// GET /api-docs.json → Migriert nach routes/system.routes.js

// ─────────────────────────────────────────────
// STATIC FILES - Authentifizierter Zugriff
// Token kann via Authorization Header ODER ?token= Query-Parameter kommen
// Query-Parameter nötig für <img>, <iframe>, window.open()
// ─────────────────────────────────────────────
app.use('/uploads', (req, res, next) => {
  // Logo-Dateien ohne Auth erlauben (werden in <img> Tags geladen)
  if (req.path.includes('/logo/')) {
    return next();
  }
  
  // Token aus Header oder Query-Parameter
  const authHeader = req.headers['authorization'];
  const headerToken = authHeader && authHeader.split(' ')[1];
  const queryToken = req.query.token;
  const token = headerToken || queryToken;
  
  if (!token) {
    return res.status(401).json({ error: 'Nicht authentifiziert' });
  }
  
  const jwt = require('jsonwebtoken');
  const { JWT_SECRET } = require('./config/api-keys.config');
  
  jwt.verify(token, JWT_SECRET, (err, decoded) => {
    if (err) {
      return res.status(403).json({ error: 'Token ungültig oder abgelaufen' });
    }
    next();
  });
}, express.static(UPLOADS_DIR));

// ─────────────────────────────────────────────
// CRUD SERVICE
// ─────────────────────────────────────────────
const { createCrudRoutes, createTenantCrudRoutes } = services.createCrudService({
  authenticateToken, io, getTenantDb,
  logActivity: utils.logActivity,
  getNextNumber: utils.getNextNumber,
  getNextNumberForTenant: utils.getNextNumberForTenant
});

// ─────────────────────────────────────────────
// ZENTRALE KI-FUNKTIONEN (aus services/ai)
// ─────────────────────────────────────────────
const { analyzeWithGemini, analyzeTextWithGemini, chatWithGemini } = services.ai;

// ─────────────────────────────────────────────
// MODULARE ROUTES
// ─────────────────────────────────────────────
console.log('\n🚀 AXIONSHELL ERP startet...\n');

// Archive-Sync Service initialisieren
const archiveSyncService = require('./services/archive-sync')({
  getTenantArchiveDir, getTenantDb, globalDb, UPLOADS_DIR, DATA_DIR
});
archiveSyncService.initAutoSync(1); // Auto-Sync jede Minute für Multiuser

require('./routes')(app, {
  db, globalDb, io,
  authenticateToken, authenticateApiKey, optionalAuth, generateApiKey,
  getTenantDb, getEmailDb, getSettingsDb,
  getTenantArchiveDir, getTenantDocumentDir, initTenantStructure,
  logActivity: utils.logActivity,
  createTenantCrudRoutes, createCrudRoutes,
  createFileOperationsService: services.createFileOperationsService,
  ai: services.ai,
  syncArchiveFolder: archiveSyncService.syncArchiveFolder,
  syncSingleProjectArchive: archiveSyncService.syncSingleProjectArchive,
  findSourceFile: archiveSyncService.findSourceFile,
  DATA_DIR, UPLOADS_DIR, GEMINI_API_KEY, JWT_SECRET,
  swaggerSpec,
  addStampsToPDF: require('./services/stamp.service'),
});

// MCP Routes
try {
  createMcpRoutes(
    app, getTenantDb, io, authenticateApiKey,
    DATA_DIR, UPLOADS_DIR, fs, path, db, globalDb
  );
  console.log('  ✓ MCP Routes');
} catch (e) {
  console.log('  ⚠ MCP Routes nicht geladen:', e.message);
}
console.log("DEBUG: Vor Legacy Code...");

// ============================================
// ARCHIV SYNC STUB FUNKTIONEN
// (werden durch Legacy-Code überschrieben)
// ============================================
let syncArchiveFolder = async (folder, prefix) => ({ copied: 0, skipped: 0 });
let syncSingleProjectArchive = async (projectIds, prefix) => ({ copied: 0, skipped: 0 });

const triggerProjectArchiveSyncAfterSave = async (item, action, prefix = 'nexgen_') => {
  // Sync Projekt-Archiv wenn projectId oder allocations vorhanden
  const projectIds = new Set();
  
  if (item?.projectId) {
    projectIds.add(item.projectId);
  }
  
  // Auch allocations prüfen (z.B. ER einem Projekt zugewiesen)
  if (item?.allocations && Array.isArray(item.allocations)) {
    item.allocations.forEach(alloc => {
      if (alloc.entityId && (alloc.entityType === 'project' || !alloc.entityType)) {
        projectIds.add(alloc.entityId);
      }
    });
  }
  
  if (projectIds.size > 0 && archiveSyncService?.syncSingleProjectArchive) {
    console.log(`📦 Archiv-Sync: action=${action}, projectIds=${Array.from(projectIds).join(', ')} [${prefix}]`);
    try {
      const stats = await archiveSyncService.syncSingleProjectArchive(Array.from(projectIds), prefix);
      if (stats.copied > 0 || stats.foldersCreated > 0) {
        console.log(`📁 Projekt-Archiv synchronisiert: ${stats.copied} Dateien, ${stats.foldersCreated || 0} Ordner`);
      }
    } catch (err) {
      console.error('Archiv-Sync Fehler:', err.message);
    }
  }
};

const checkProjectBudgetAfterInvoice = async (invoice, action, prefix = 'nexgen_') => {
  // SOFORT in Dokumentenarchiv/eingangsrechnungen synchronisieren!
  if (archiveSyncService?.syncArchiveFolder) {
    setImmediate(() => {
      archiveSyncService.syncArchiveFolder('eingangsrechnungen', prefix).then(stats => {
        if (stats.copied > 0) {
          console.log(`📦 ER-Archiv aktualisiert (${prefix}): ${stats.copied} Datei(en)`);
          io.emit('archive_synced', { folder: 'eingangsrechnungen', stats, prefix });
        }
      }).catch(err => console.error('ER-Archiv Sync Fehler:', err));
    });
  }

  // Get all project IDs this invoice affects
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
      // Also check by looking up the entity in projects DB
      const project = projectsDb.getById(alloc.entityId);
      if (project) {
        projectIds.add(alloc.entityId);
      }
    });
  }
  
  // Trigger Projekt-Archiv Sync für spezifische Projekte
  if (projectIds.size > 0 && archiveSyncService?.syncSingleProjectArchive) {
    console.log(`📦 Trigger Archiv-Sync für Projekte: ${Array.from(projectIds).join(', ')} [${prefix}]`);
    setImmediate(() => {
      archiveSyncService.syncSingleProjectArchive(Array.from(projectIds), prefix).then(stats => {
        if (stats && stats.copied > 0) {
          console.log(`📦 Projekt-Archiv aktualisiert: ${stats.copied} Dateien`);
          io.emit('archive_synced', { type: 'project', stats, prefix });
        }
      }).catch(err => console.error('Archiv-Sync Fehler:', err));
    });
  }
  
  if (projectIds.size === 0) return;
  
  // Budget-Check
  console.log(`📊 Budget-Check nach Rechnungs-${action}: Projekte ${Array.from(projectIds).join(', ')}`);
  
  const invoicesInDb = getTenantDb('invoicesIncoming', prefix);
  const settingsDb = getTenantDb('settings', prefix);
  
  for (const projectId of projectIds) {
    try {
      const project = projectsDb.getById(projectId);
      if (!project || !project.budget) continue;
      
      const allInvoices = invoicesInDb.getAll();
      const projectInvoices = allInvoices.filter(inv =>
        inv.projectId === projectId ||
        (inv.allocations && inv.allocations.some(a => a.entityId === projectId))
      );
      
      let totalInvoiced = 0;
      projectInvoices.forEach(inv => {
        if (inv.allocations) {
          const projectAlloc = inv.allocations.find(a => a.entityId === projectId);
          if (projectAlloc) totalInvoiced += (projectAlloc.amount || 0);
          else totalInvoiced += (inv.amount || 0);
        } else {
          totalInvoiced += (inv.amount || 0);
        }
      });
      
      const budgetUsedPercent = Math.round((totalInvoiced / project.budget) * 100);
      console.log(`  📊 Projekt "${project.name}": ${totalInvoiced}€ / ${project.budget}€ (${budgetUsedPercent}%)`);
      
      // Budget-Warnung ab 80%
      if (budgetUsedPercent >= 80) {
        console.log(`  ⚠️ Budget-Warnung: ${project.name} bei ${budgetUsedPercent}%!`);
        io.emit('budget_warning', { 
          projectId, projectName: project.name, 
          budget: project.budget, used: totalInvoiced, percent: budgetUsedPercent, prefix 
        });
      }
    } catch (err) {
      console.error(`Budget-Check Fehler für Projekt ${projectId}:`, err.message);
    }
  }
};

const preDeleteOffer = async (offer) => {
  console.log(`🗑️ PreDelete Offer: ${offer?.number}`);
};

const preDeleteSubcontractorOffer = async (subOffer) => {
  console.log(`🗑️ PreDelete SubOffer: ${subOffer?.subcontractorName}`);
};

const preDeleteIncomingInvoice = async (invoice) => {
  console.log(`🗑️ PreDelete ER: ${invoice?.number}`);
};

const preDeleteOutgoingInvoice = async (invoice) => {
  console.log(`🗑️ PreDelete AR: ${invoice?.number}`);
};

// Excel-Export für Kontakte
const generateContactsExcel = async (prefix = 'nexgen_') => {
  try {
    const contactsDb = getTenantDb('contacts', prefix);
    const contacts = contactsDb.getAll() || [];
    if (contacts.length === 0) return;
    
    const ExcelJS = require('exceljs');
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Kontakte');
    
    sheet.columns = [
      { header: 'Typ', key: 'type', width: 12 },
      { header: 'Firma', key: 'companyName', width: 30 },
      { header: 'Vorname', key: 'firstName', width: 15 },
      { header: 'Nachname', key: 'lastName', width: 15 },
      { header: 'E-Mail', key: 'email', width: 30 },
      { header: 'Telefon', key: 'phone', width: 20 },
      { header: 'Adresse', key: 'address', width: 30 },
      { header: 'PLZ', key: 'zip', width: 10 },
      { header: 'Stadt', key: 'city', width: 20 }
    ];
    
    const typeLabels = { 'customer': 'Kunde', 'supplier': 'Lieferant', 'both': 'Beides' };
    contacts.forEach(c => sheet.addRow({
      type: typeLabels[c.type] || c.type,
      companyName: c.companyName || c.company || '',
      firstName: c.firstName || '',
      lastName: c.lastName || '',
      email: c.email || '',
      phone: c.phone || '',
      address: c.address || '',
      zip: c.zip || '',
      city: c.city || ''
    }));
    
    const archiveDir = path.join(getTenantArchiveDir(prefix), 'kontakte');
    if (!fs.existsSync(archiveDir)) fs.mkdirSync(archiveDir, { recursive: true });
    await workbook.xlsx.writeFile(path.join(archiveDir, 'Kontakte_Liste.xlsx'));
    console.log(`📊 Kontakte-Excel: ${contacts.length} Kontakte exportiert`);
  } catch (e) {
    console.error('Kontakte-Excel Fehler:', e.message);
  }
};

const afterContactSave = async (contact, action, prefix = 'nexgen_') => {
  setImmediate(() => generateContactsExcel(prefix).catch(console.error));
};


// ============================================
// LEGACY FEATURES (aus Original server.js)
// ============================================

// Multer für File Uploads
const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => {
      const prefix = req.query.prefix || 'nexgen_';
      const type = req.params.type || req.query.type || 'sonstiges';
      const dir = getTenantDocumentDir(prefix, type);
      cb(null, dir);
    },
    filename: (req, file, cb) => cb(null, file.originalname)
  }),
  limits: { fileSize: 50 * 1024 * 1024 }
});


// ════════════════════════════════════════════════════════════════════════════
// U30 FORMULAR + INVOICE STAMP → Migriert nach routes/system.routes.js
// ════════════════════════════════════════════════════════════════════════════

createTenantCrudRoutes(app, '/api/offers', 'offers', { 
  autoNumber: 'offer', 
  createdBy: true, 
  socketType: 'offer',
  postSave: triggerProjectArchiveSyncAfterSave,
  preDelete: preDeleteOffer
});
createTenantCrudRoutes(app, '/api/orders', 'orders', { autoNumber: 'order', createdBy: true, socketType: 'order' });
createTenantCrudRoutes(app, '/api/loans', 'loans', { socketType: 'loan' });
createTenantCrudRoutes(app, '/api/bank/accounts', 'bankAccounts', { socketType: 'bank_account' });
createTenantCrudRoutes(app, '/api/bank/transactions', 'transactions', { socketType: 'transaction' });
createTenantCrudRoutes(app, '/api/tasks', 'tasks', { socketType: 'task' });
createTenantCrudRoutes(app, '/api/services', 'services', { socketType: 'service' });
createTenantCrudRoutes(app, '/api/subcontractor-offers', 'subcontractorOffers', { 
  socketType: 'subcontractor_offer',
  postSave: triggerProjectArchiveSyncAfterSave,
  preDelete: preDeleteSubcontractorOffer
});




// ════════════════════════════════════════════════════════════════════════════
// AUDIT LOGS → Migriert nach routes/audit-download.routes.js
// ════════════════════════════════════════════════════════════════════════════


// ════════════════════════════════════════════════════════════════════════════
// EMPLOYEE PDF ROUTES → Migriert nach routes/employee-pdf.routes.js
// 
// Migrierte Endpunkte:
// - POST /api/employees/export/pdf (Mitarbeiterliste)
// - POST /api/payslips/:id/pdf (Lohnzettel)
// - POST /api/employees/:id/contract/generate (Dienstvertrag)
// - POST /api/employees/:id/contract/upload (Vertrag hochladen)
// ════════════════════════════════════════════════════════════════════════════

// Kategorien (spezielle Struktur)


// ════════════════════════════════════════════════════════════════════════════
// BUDGET ROUTES → Bereits migriert
// 
// Subcontractor Budget → routes/subcontractor-offers.routes.js
//   - GET /api/subcontractor-offers/project/:projectId
//   - GET /api/subcontractor-offers/project/:projectId/summary
//   - POST /api/subcontractor-offers/:id/check-budget
//
// Project Budget → routes/projects.routes.js
//   - GET /api/projects/:projectId/budget
//   - POST /api/projects/:projectId/check-budget
//   - POST /api/projects/:projectId/reset-budget-warning
//
// Settings → routes/settings.routes.js
//   - PUT /api/settings
// ════════════════════════════════════════════════════════════════════════════

// ════════════════════════════════════════════
// ANALYZE HILFSFUNKTIONEN (CSV Parser, etc)
// ════════════════════════════════════════════
// HINWEIS: fileToBase64, getMimeType, isTextBasedFile sind bereits in
// services/analyze.service.js vorhanden. Diese Duplikate hier werden
// noch von Legacy-Code verwendet und können entfernt werden wenn
// Bank Import und AI Analysis migriert sind.
// ════════════════════════════════════════════
const fileToBase64 = (filePath) => {
  const fileBuffer = fs.readFileSync(filePath);
  return fileBuffer.toString('base64');
};

// Hilfsfunktion: MIME-Type ermitteln
const getMimeType = (filename) => {
  const ext = path.extname(filename).toLowerCase();
  const mimeTypes = {
    '.pdf': 'application/pdf',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
    '.csv': 'text/csv',
    '.txt': 'text/plain',
    '.xml': 'text/xml',
    '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  };
  return mimeTypes[ext] || 'application/octet-stream';
};

// Prüfe ob Datei Text-basiert ist (CSV, TXT, XML)
const isTextBasedFile = (filename) => {
  const ext = path.extname(filename).toLowerCase();
  return ['.csv', '.txt', '.xml'].includes(ext);
};

// Native CSV Parser für Bank-Transaktionen (Fallback ohne AI)
const parseCSVTransactions = (csvContent, accountIban = null) => {
  console.log(`📊 Native CSV-Parser startet...`);
  
  const lines = csvContent.split('\n').filter(line => line.trim());
  console.log(`📊 CSV hat ${lines.length} Zeilen`);
  
  if (lines.length < 2) {
    return { error: 'CSV hat zu wenig Zeilen' };
  }
  
  // Header analysieren (erste Zeile)
  const delimiter = lines[0].includes(';') ? ';' : ',';
  const headers = lines[0].split(delimiter).map(h => h.trim().toLowerCase().replace(/"/g, '').replace(/ä/g, 'a').replace(/ö/g, 'o').replace(/ü/g, 'u'));
  console.log(`📊 CSV Headers: ${headers.join(', ')}`);
  
  // Spalten-Mapping versuchen
  const findColumn = (keywords) => {
    return headers.findIndex(h => keywords.some(k => h.includes(k)));
  };
  
  const dateCol = findColumn(['datum', 'date', 'buchungstag', 'valuta', 'wertstellung']);
  const amountCol = findColumn(['betrag', 'amount', 'umsatz']);
  const sollHabenCol = findColumn(['soll/haben', 's/h', 'soll / haben']);
  const sollCol = findColumn(['soll', 'debit', 'lastschrift', 'ausgabe']);
  const habenCol = findColumn(['haben', 'credit', 'gutschrift', 'einnahme', 'eingang']);
  const descCol = findColumn(['verwendung', 'description', 'buchungstext', 'zahlungsgrund']);
  const textCol = findColumn(['text']);
  
  // Oberbank-spezifisch: Auftraggeber und Empfänger separat
  const auftraggeberNameCol = findColumn(['auftraggebername', 'auftraggeber name']);
  const auftraggeberIbanCol = findColumn(['auftraggeber iban', 'auftraggeber-iban']);
  const empfangerNameCol = findColumn(['empfangername', 'empfanger name']);
  const empfangerIbanCol = findColumn(['empfanger iban', 'empfanger-iban', 'empfanger iban / kto']);
  
  // Fallback für einfache Spalten
  const nameCol = findColumn(['auftraggeber', 'empfanger', 'name', 'partner', 'counterparty', 'zahlungspflichtiger']);
  const ibanCol = findColumn(['iban', 'konto', 'kontonummer']);
  
  const isOberbankFormat = auftraggeberNameCol !== -1 && empfangerNameCol !== -1;
  
  console.log(`📊 Spalten-Mapping: Datum=${dateCol}, Betrag=${amountCol}, Soll/Haben=${sollHabenCol}, Soll=${sollCol}, Haben=${habenCol}`);
  console.log(`📊 Oberbank-Format erkannt: ${isOberbankFormat}`);
  if (isOberbankFormat) {
    console.log(`📊 Auftraggeber: Name=${auftraggeberNameCol}, IBAN=${auftraggeberIbanCol}`);
    console.log(`📊 Empfänger: Name=${empfangerNameCol}, IBAN=${empfangerIbanCol}`);
  }
  
  // Prüfe ob wir separate Soll/Haben Spalten haben
  const hasSeparateSollHaben = (sollCol !== -1 && habenCol !== -1) || sollHabenCol !== -1;
  
  if (dateCol === -1 || (amountCol === -1 && !hasSeparateSollHaben)) {
    console.log(`⚠️ CSV-Spalten nicht erkannt, verwende AI`);
    return { error: 'Spalten nicht erkannt' };
  }
  
  const transactions = [];
  
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) continue;
    
    // Parse CSV-Zeile (mit Berücksichtigung von Anführungszeichen)
    const values = [];
    let current = '';
    let inQuotes = false;
    
    for (const char of line) {
      if (char === '"') {
        inQuotes = !inQuotes;
      } else if (char === delimiter && !inQuotes) {
        values.push(current.trim());
        current = '';
      } else {
        current += char;
      }
    }
    values.push(current.trim());
    
    // Datum parsen
    let dateStr = values[dateCol] || '';
    dateStr = dateStr.replace(/"/g, '');
    
    // Verschiedene Datumsformate
    let date = '';
    if (dateStr.match(/^\d{2}\.\d{2}\.\d{4}$/)) {
      // DD.MM.YYYY -> YYYY-MM-DD
      const [d, m, y] = dateStr.split('.');
      date = `${y}-${m}-${d}`;
    } else if (dateStr.match(/^\d{4}-\d{2}-\d{2}$/)) {
      date = dateStr;
    } else if (dateStr.match(/^\d{2}\/\d{2}\/\d{4}$/)) {
      // DD/MM/YYYY -> YYYY-MM-DD
      const [d, m, y] = dateStr.split('/');
      date = `${y}-${m}-${d}`;
    } else {
      date = dateStr; // As-is
    }
    
    // Betrag parsen - WICHTIG: Vorzeichen korrekt erkennen!
    let amount = 0;
    let isIncoming = null; // null = unbekannt, true = Eingang, false = Ausgang
    
    // Fall 1: Separate Soll und Haben Spalten
    if (sollCol !== -1 && habenCol !== -1) {
      let sollStr = (values[sollCol] || '').replace(/"/g, '').replace(/\./g, '').replace(',', '.').replace(/[^\d.-]/g, '');
      let habenStr = (values[habenCol] || '').replace(/"/g, '').replace(/\./g, '').replace(',', '.').replace(/[^\d.-]/g, '');
      
      const sollVal = parseFloat(sollStr) || 0;
      const habenVal = parseFloat(habenStr) || 0;
      
      // Soll = Ausgabe (negativ), Haben = Einnahme (positiv)
      if (habenVal > 0) {
        amount = Math.abs(habenVal);
        isIncoming = true;
      } else if (sollVal > 0) {
        amount = -Math.abs(sollVal);
        isIncoming = false;
      }
      
      console.log(`   Zeile ${i}: Soll=${sollVal}, Haben=${habenVal} → Betrag=${amount}`);
    }
    // Fall 2: Kombinierte Betragsspalte mit Soll/Haben Indikator
    else if (amountCol !== -1 && sollHabenCol !== -1) {
      let amountStr = values[amountCol] || '0';
      amountStr = amountStr.replace(/"/g, '').replace(/\./g, '').replace(',', '.').replace(/[^\d.-]/g, '');
      amount = parseFloat(amountStr) || 0;
      
      const shIndicator = (values[sollHabenCol] || '').toLowerCase().replace(/"/g, '').trim();
      
      // "S" oder "Soll" = Ausgabe (negativ), "H" oder "Haben" = Einnahme (positiv)
      if (shIndicator === 's' || shIndicator.startsWith('soll')) {
        amount = -Math.abs(amount);
        isIncoming = false;
      } else if (shIndicator === 'h' || shIndicator.startsWith('haben')) {
        amount = Math.abs(amount);
        isIncoming = true;
      }
      
      console.log(`   Zeile ${i}: Betrag=${amountStr}, S/H=${shIndicator} → Betrag=${amount}`);
    }
    // Fall 3: Nur Betragsspalte - OBERBANK FORMAT
    else if (amountCol !== -1) {
      let amountStr = values[amountCol] || '0';
      const originalAmountStr = amountStr;
      
      // Bereinige den String für parseFloat
      amountStr = amountStr.replace(/"/g, '').replace(/\s/g, '');
      
      // WICHTIG: Nur Minus am ANFANG zählt als negativer Betrag!
      // "18000,00-" ist KEIN negativer Betrag (Minus am Ende = ignorieren)
      // "-18000,00" ist ein negativer Betrag (Minus am Anfang)
      const hasMinusSign = amountStr.startsWith('-');
      
      // Deutsche Formatierung: Tausender-Punkt entfernen, Dezimal-Komma zu Punkt
      // Aber VORSICHT: Manche Banken haben kein Tausender-Trennzeichen
      // Beispiel: "18000,00" oder "18.000,00"
      if (amountStr.includes(',')) {
        // Deutsches Format: Komma ist Dezimaltrenner
        amountStr = amountStr.replace(/\./g, '').replace(',', '.');
      }
      
      // Entferne alle nicht-numerischen Zeichen außer Punkt und Minus
      amountStr = amountStr.replace(/[^\d.-]/g, '');
      
      amount = parseFloat(amountStr) || 0;
      
      // Wenn ursprünglich ein Minus am ANFANG war, stelle sicher dass amount negativ ist
      if (hasMinusSign && amount > 0) {
        amount = -amount;
      }
      
      // OBERBANK-FORMAT: Das Vorzeichen in der CSV ist bereits korrekt!
      // Positiv = Eingang, Negativ = Ausgang
      // KEINE IBAN-basierte Überschreibung - die CSV hat bereits die richtige Logik
      isIncoming = amount > 0;
      
      console.log(`   Zeile ${i}: Original="${originalAmountStr}", hasMinusSign=${hasMinusSign}, Parsed=${amount}, isIncoming=${isIncoming}`);
    }
    
    if (!date || amount === 0) continue;
    
    // Bestimme Counterparty basierend auf Transaktionsrichtung
    let counterpartyName = '';
    let counterpartyIban = '';
    
    if (isOberbankFormat) {
      if (isIncoming === true || amount > 0) {
        // Eingang: Auftraggeber ist der Counterparty
        counterpartyName = (values[auftraggeberNameCol] || '').replace(/"/g, '');
        counterpartyIban = (values[auftraggeberIbanCol] || '').replace(/"/g, '');
      } else {
        // Ausgang: Empfänger ist der Counterparty
        counterpartyName = (values[empfangerNameCol] || '').replace(/"/g, '');
        counterpartyIban = (values[empfangerIbanCol] || '').replace(/"/g, '');
      }
    } else {
      counterpartyName = nameCol !== -1 ? (values[nameCol] || '').replace(/"/g, '') : '';
      counterpartyIban = ibanCol !== -1 ? (values[ibanCol] || '').replace(/"/g, '') : '';
    }
    
    // Beschreibung: Bevorzuge Verwendungszweck, dann Text
    let description = '';
    if (descCol !== -1) {
      description = (values[descCol] || '').replace(/"/g, '');
    }
    if (!description && textCol !== -1) {
      description = (values[textCol] || '').replace(/"/g, '');
    }
    
    transactions.push({
      date,
      amount,
      counterpartyName,
      counterpartyIban,
      description
    });
  }
  
  console.log(`📊 Native Parser: ${transactions.length} Transaktionen extrahiert`);
  console.log(`📊 Davon Eingänge: ${transactions.filter(t => t.amount > 0).length}, Ausgänge: ${transactions.filter(t => t.amount < 0).length}`);
  
  if (transactions.length === 0) {
    return { error: 'Keine Transaktionen gefunden' };
  }
  
  // Summary berechnen
  const dates = transactions.map(t => t.date).filter(d => d).sort();
  const summary = {
    dateFrom: dates[0] || null,
    dateTo: dates[dates.length - 1] || null,
    totalCount: transactions.length,
    totalIncome: transactions.filter(t => t.amount > 0).reduce((sum, t) => sum + t.amount, 0),
    totalExpense: Math.abs(transactions.filter(t => t.amount < 0).reduce((sum, t) => sum + t.amount, 0)),
    parsedNatively: true
  };
  
  return { transactions, summary };
};

// Gemini API aufrufen mit Text-Content (für CSV, TXT, XML)
// ─────────────────────────────────────────────
// analyzeTextWithGemini → jetzt aus services.ai (Zeile 91)
// ─────────────────────────────────────────────


// ════════════════════════════════════════════════════════════════════════════
// ANALYZE ROUTES → Migriert nach routes/analyze.routes.js
// 
// Folgende Endpunkte wurden ausgelagert:
// - POST /api/analyze/invoice
// - POST /api/analyze/invoice-vision
// - POST /api/analyze/invoice-vision-ar
// - POST /api/analyze/invoice-from-url
// - POST /api/analyze/payslip
// - POST /api/analyze/import
// - POST /api/analyze/document
//
// Die Funktion analyzeCSVInChunks wurde ebenfalls migriert.
// ════════════════════════════════════════════════════════════════════════════


// ════════════════════════════════════════════════════════════════════════════
// BANK IMPORT ROUTES → Migriert nach routes/banking/
// 
// Migrierte Endpunkte:
// - POST /api/analyze/import-async → routes/banking/import.routes.js
// - GET /api/bank-imports → routes/banking/index.js
// - GET /api/bank-imports/:id → routes/banking/index.js
// - GET /api/bank-imports/:id/download → routes/banking/import.routes.js
// - PUT /api/bank-imports/:id → routes/banking/index.js
// - DELETE /api/bank-imports/:id → routes/banking/index.js
// - DELETE /api/bank-imports/all → routes/banking/index.js
// ════════════════════════════════════════════════════════════════════════════


// ════════════════════════════════════════════════════════════════════════════
// PDF IMPORT + BANKING RESET → Migriert nach routes/banking/
// 
// Migrierte Endpunkte:
// - POST /api/analyze/import-pdf → routes/banking/import.routes.js
// - POST /api/banking/reset → routes/banking/index.js
// ════════════════════════════════════════════════════════════════════════════


// ════════════════════════════════════════════════════════════════════════════
// BANK RECONCILIATION → Migriert nach routes/banking/reconcile.routes.js
// 
// Migrierte Endpunkte:
// - POST /api/banking/reconcile
// - POST /api/banking/reconcile-batch
// - POST /api/banking/reconcile-async
// ════════════════════════════════════════════════════════════════════════════

// ════════════════════════════════════════════
// ANALYZE DOCUMENT
// ════════════════════════════════════════════

// ════════════════════════════════════════════════════════════════════════════
// AI ROUTES → Bereits migriert nach routes/ai.routes.js
// 
// Migrierte Endpunkte:
// - GET /api/ai/status
// - POST /api/ai/analyze-email
// - POST /api/ai/email-chat
// - POST /api/ai/chat
// - POST /api/ai/analyze-loan
// ════════════════════════════════════════════════════════════════════════════


// ════════════════════════════════════════════════════════════════════════════
// STATUS / DATA / DASHBOARD → Komplett migriert nach routes/misc.routes.js
// ════════════════════════════════════════════════════════════════════════════



// ════════════════════════════════════════════════════════════════════════════
// WHATSAPP INTEGRATION → ENTFERNT
// 
// WhatsApp wird jetzt über MCP/Moltbot gesteuert.
// Entfernte Endpunkte:
// - GET  /api/whatsapp/status
// - GET  /api/whatsapp/qr
// - POST /api/whatsapp/init
// - POST /api/whatsapp/reset
// - POST /api/whatsapp/pair
// - POST /api/whatsapp/send
// ════════════════════════════════════════════════════════════════════════════

// ============================================


// ════════════════════════════════════════════════════════════════════════════
// EMAIL / IMAP → Komplett migriert nach routes/emails/
// ════════════════════════════════════════════════════════════════════════════

// ════════════════════════════════════════════
// ARCHIV SYNC FUNKTIONEN
// ════════════════════════════════════════════
// ============================================
// SOCKET.IO ECHTZEIT-SYNC
// ============================================
const connectedClients = new Map();

io.on('connection', (socket) => {
  console.log(`🔌 Client verbunden: ${socket.id}`);
  connectedClients.set(socket.id, { connectedAt: new Date() });
  io.emit('clients_count', connectedClients.size);

  // Full-Sync mit Mandanten-Support
  socket.on('request_full_sync', (options = {}) => {
    const prefix = options.prefix || 'nexgen_';
    const safePrefix = prefix.replace(/[^a-zA-Z0-9_]/g, '').replace(/_$/, '');
    console.log(`📥 Full sync angefordert: ${socket.id} (Mandant: ${safePrefix})`);
    
    // Tenant-spezifische Daten laden
    const settingsDb = getTenantDb('settings', prefix);
    const settings = settingsDb.get();
    if (!settings.aiApiKey && GEMINI_API_KEY) {
      settings.aiApiKey = GEMINI_API_KEY;
    }
    
    const contactsDb = getTenantDb('contacts', prefix);
    const projectsDb = getTenantDb('projects', prefix);
    const costCentersDb = getTenantDb('costCenters', prefix);
    const invoicesInDb = getTenantDb('invoicesIncoming', prefix);
    const invoicesOutDb = getTenantDb('invoicesOutgoing', prefix);
    const offersDb = getTenantDb('offers', prefix);
    const ordersDb = getTenantDb('orders', prefix);
    const loansDb = getTenantDb('loans', prefix);
    const bankAccountsDb = getTenantDb('bankAccounts', prefix);
    const transactionsDb = getTenantDb('transactions', prefix);
    const tasksDb = getTenantDb('tasks', prefix);
    const categoriesDb = getTenantDb('categories', prefix);
    const servicesDb = getTenantDb('services', prefix);
    
    // FEHLENDE Datentypen hinzufügen!
    const employeesDb = getTenantDb('employees', prefix);
    const payslipsDb = getTenantDb('payslips', prefix);
    const auditLogsDb = getTenantDb('auditLogs', prefix);
    const notificationsDb = getTenantDb('notifications', prefix);
    const subcontractorOffersDb = getTenantDb('subcontractorOffers', prefix);
    const emailTemplatesDb = getTenantDb('emailTemplates', prefix);
    
    const data = {
      global_users: globalDb.users.getAll(),
      global_companies: globalDb.companies.getAll(),
      [`${safePrefix}settings`]: settings,
      [`${safePrefix}contacts`]: contactsDb.getAll(),
      [`${safePrefix}projects`]: projectsDb.getAll(),
      [`${safePrefix}costCenters`]: costCentersDb.getAll(),
      [`${safePrefix}invoices`]: [
        ...invoicesInDb.getAll().map(i => ({ ...i, type: 'incoming' })),
        ...invoicesOutDb.getAll().map(i => ({ ...i, type: 'outgoing' }))
      ],
      [`${safePrefix}offers`]: offersDb.getAll(),
      [`${safePrefix}orders`]: ordersDb.getAll(),
      [`${safePrefix}loans`]: loansDb.getAll(),
      [`${safePrefix}bankAccounts`]: bankAccountsDb.getAll(),
      [`${safePrefix}transactions`]: transactionsDb.getAll(),
      [`${safePrefix}tasks`]: tasksDb.getAll(),
      [`${safePrefix}categories`]: categoriesDb.getAll().map(c => c.name),
      [`${safePrefix}services`]: servicesDb.getAll(),
      // FEHLENDE Daten hinzugefügt!
      [`${safePrefix}employees`]: employeesDb.getAll(),
      [`${safePrefix}payslips`]: payslipsDb.getAll(),
      [`${safePrefix}audit_logs`]: auditLogsDb.getAll(),
      [`${safePrefix}notifications`]: notificationsDb.getAll(),
      [`${safePrefix}subcontractor_offers`]: subcontractorOffersDb.getAll(),
      [`${safePrefix}email_templates`]: emailTemplatesDb.getAll()
    };
    socket.emit('full_sync', data);
  });

  socket.on('data_change', (payload) => {
    const prefix = payload.prefix || 'nexgen_';
    console.log(`📤 Datenänderung von ${socket.id}:`, payload.type, payload.action, `[${prefix}]`);
    
    // In DB speichern
    const { type, action, data } = payload;
    
    // Spezielle Behandlung für User (GLOBAL, nicht tenant-spezifisch)
    if (type === 'user') {
      if (action === 'delete') {
        globalDb.users.delete(data.id);
      } else {
        // Passwort hashen wenn vorhanden und nicht bereits gehasht
        if (data.password && !data.password.startsWith('$2')) {
          data.password = bcrypt.hashSync(data.password, 10);
        } else if (!data.password) {
          // Altes Passwort behalten
          const existingUser = globalDb.users.getById(data.id);
          if (existingUser) {
            data.password = existingUser.password;
          }
        }
        globalDb.users.upsert(data);
      }
      // Broadcast ohne Passwort
      const safeData = { ...data, password: undefined };
      socket.broadcast.emit('data_updated', { ...payload, data: safeData });
      socket.emit('change_confirmed', { type, id: data.id, timestamp: new Date().toISOString() });
      return;
    }
    
    // Company ist auch GLOBAL
    if (type === 'company') {
      if (action === 'delete') globalDb.companies.delete(data.id);
      else globalDb.companies.upsert(data);
      socket.broadcast.emit('data_updated', payload);
      socket.emit('change_confirmed', { type, id: data.id, timestamp: new Date().toISOString() });
      return;
    }
    
    // Tenant-spezifische Daten - verwende getTenantDb mit prefix!
    let targetDb;
    let dbType;
    switch(type) {
      case 'contact': dbType = 'contacts'; break;
      case 'project': dbType = 'projects'; break;
      case 'cost_center': dbType = 'costCenters'; break;
      case 'invoice_incoming': dbType = 'invoicesIncoming'; break;
      case 'invoice_outgoing': dbType = 'invoicesOutgoing'; break;
      case 'offer': dbType = 'offers'; break;
      case 'order': dbType = 'orders'; break;
      case 'loan': dbType = 'loans'; break;
      case 'task': dbType = 'tasks'; break;
      case 'bank_account': dbType = 'bankAccounts'; break;
      case 'transaction': dbType = 'transactions'; break;
      case 'service': dbType = 'services'; break;
      case 'category': dbType = 'categories'; break;
      case 'employee': dbType = 'employees'; break;
      case 'subcontractor_offer': dbType = 'subcontractorOffers'; break;
      case 'audit_log': dbType = 'auditLogs'; break;
      case 'notification': dbType = 'notifications'; break;
      case 'payslip': dbType = 'payslips'; break;
      case 'email_template': dbType = 'emailTemplates'; break;
      case 'settings': 
        const settingsDb = getTenantDb('settings', prefix);
        settingsDb.set(data);
        break;
    }
    
    if (dbType) {
      targetDb = getTenantDb(dbType, prefix);
      if (action === 'delete') targetDb.delete(data.id);
      else targetDb.upsert(data);
    }
    
    // Check budget + Archiv-Sync for incoming invoices (async, non-blocking)
    if (type === 'invoice_incoming' && action !== 'delete') {
      checkProjectBudgetAfterInvoice(data, action, prefix).catch(err => {
        console.error('WebSocket Budget-Check Fehler:', err.message);
      });
    }

    // Trigger Archiv-Sync für ARs (async, non-blocking)
    if (type === 'invoice_outgoing' && action !== 'delete') {
      triggerProjectArchiveSyncAfterSave(data, action, prefix).catch(err => {
        console.error('WebSocket AR-Archiv-Sync Fehler:', err.message);
      });
      if (archiveSyncService?.syncArchiveFolder) {
        setImmediate(() => {
          archiveSyncService.syncArchiveFolder('ausgangsrechnungen', prefix).catch(() => {});
        });
      }
    }

    // Trigger Archiv-Sync für Subangebote (async, non-blocking)
    if (type === 'subcontractor_offer' && action !== 'delete') {
      triggerProjectArchiveSyncAfterSave(data, action, prefix).catch(err => {
        console.error('WebSocket Subangebot-Archiv-Sync Fehler:', err.message);
      });
    }

    // ✅ NEU: Trigger Archiv-Sync für Angebote (async, non-blocking)
    if (type === 'offer' && action !== 'delete' && data.projectId) {
      triggerProjectArchiveSyncAfterSave(data, action, prefix).catch(err => {
        console.error('WebSocket Angebot-Archiv-Sync Fehler:', err.message);
      });
    }

    // ✅ Kontakte-Excel aktualisieren bei Kontakt-Änderung
    if (type === 'contact') {
      setImmediate(async () => {
        try {
          const ExcelJS = require('exceljs');
          const contactsDb = getTenantDb('contacts', prefix);
          const contacts = contactsDb.getAll() || [];
          if (contacts.length > 0) {
            const workbook = new ExcelJS.Workbook();
            workbook.creator = 'Firmenapp';
            const sheet = workbook.addWorksheet('Kontakte');
            sheet.columns = [
              { header: 'Typ', key: 'type', width: 12 },
              { header: 'Firma', key: 'companyName', width: 30 },
              { header: 'Vorname', key: 'firstName', width: 15 },
              { header: 'Nachname', key: 'lastName', width: 15 },
              { header: 'Kundennummer', key: 'customerNumber', width: 15 },
              { header: 'Adresse', key: 'address', width: 30 },
              { header: 'PLZ', key: 'zip', width: 10 },
              { header: 'Stadt', key: 'city', width: 20 },
              { header: 'Land', key: 'country', width: 15 },
              { header: 'UID', key: 'uid', width: 20 },
              { header: 'E-Mail', key: 'email', width: 30 },
              { header: 'Telefon', key: 'phone', width: 20 },
              { header: 'IBAN', key: 'iban', width: 30 },
              { header: 'BIC', key: 'bic', width: 15 },
              { header: 'Notizen', key: 'notes', width: 40 },
              { header: 'Erstellt', key: 'createdAt', width: 20 }
            ];
            sheet.getRow(1).font = { color: { argb: 'FFFFFFFF' }, bold: true };
            sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A8A' } };
            contacts.forEach(c => {
              sheet.addRow({
                type: c.type === 'person' ? 'Person' : c.type === 'supplier' ? 'Lieferant' : 'Kunde',
                companyName: c.companyName || '', firstName: c.firstName || '', lastName: c.lastName || '',
                customerNumber: c.customerNumber || '', address: c.address || '', zip: c.zip || '',
                city: c.city || '', country: c.country || 'Österreich', uid: c.uid || '',
                email: c.email || '', phone: c.phone || '', iban: c.iban || '', bic: c.bic || '',
                notes: c.notes || '', createdAt: c.createdAt ? new Date(c.createdAt).toLocaleDateString('de-AT') : ''
              });
            });
            const archiveDir = getTenantArchiveDir(prefix);
            const kontakteDir = path.join(archiveDir, 'kontakte');
            if (!fs.existsSync(kontakteDir)) fs.mkdirSync(kontakteDir, { recursive: true });
            await workbook.xlsx.writeFile(path.join(kontakteDir, 'Kontakte_Liste.xlsx'));
            console.log(`📊 Kontakte-Excel aktualisiert: ${contacts.length} Kontakte [${prefix}]`);
          }
        } catch (err) {
          console.error('WebSocket Kontakte-Excel Fehler:', err.message);
        }
      });
    }

    // Projekt-Ordnerstruktur wird in projects.routes.js postSave erstellt
    // (hier nicht doppelt erstellen)

    // Bautagebuch PDF generieren bei Projekt-Update mit diaryEntries
    if (type === 'project' && action !== 'delete' && data.diaryEntries && data.diaryEntries.length > 0) {
      setImmediate(async () => {
        try {
          const safePrefix = prefix.replace(/[^a-zA-Z0-9_]/g, '').replace(/_$/, '');
          const projectFolderName = (data.costCenterCode || data.name || data.id)
            .replace(/[^a-zA-Z0-9äöüÄÖÜß_-]/g, '_')
            .substring(0, 50);
          
          const archivePath = path.join(UPLOADS_DIR, safePrefix, 'dokumentenarchiv', 'projekte', projectFolderName, 'bautagebuch');
          const sourcePath = path.join(UPLOADS_DIR, safePrefix, 'projekte', projectFolderName, 'bautagebuch');
          
          [archivePath, sourcePath].forEach(p => {
            if (!fs.existsSync(p)) fs.mkdirSync(p, { recursive: true });
          });

          const fileName = `Bautagebuch_${projectFolderName}.pdf`;
          const filePath = path.join(archivePath, fileName);
          
          // Einträge chronologisch sortiert (neueste zuerst)
          const entries = [...data.diaryEntries].sort((a, b) => 
            new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime()
          );
          
          // HTML generieren — identisch zum Frontend Print Preview
          const entriesHtml = entries.map(entry => `
            <div style="border: 1px solid #e2e8f0; border-radius: 6px; padding: 16px; break-inside: avoid; margin-bottom: 24px;">
              <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; background: #f8fafc; padding: 8px; border-radius: 4px; border-bottom: 1px solid #f1f5f9;">
                <span style="font-weight: bold; font-size: 14px;">${entry.date || '-'}</span>
                <div style="font-size: 12px; color: #64748b;">
                  <span>${entry.weather || '-'} / ${entry.temperature || '-'}</span>
                  <span style="margin-left: 16px;">Personal: ${entry.staffCount || 0}</span>
                </div>
              </div>
              <p style="font-size: 12px; white-space: pre-wrap; margin-bottom: 12px; font-family: Georgia, serif; line-height: 1.7;">${(entry.content || '').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p>
              ${entry.author ? `<p style="font-size: 10px; color: #94a3b8;">— ${entry.author}</p>` : ''}
            </div>
          `).join('');
          
          const html = `<!DOCTYPE html>
<html><head><meta charset="UTF-8"><style>
  @page { size: A4; margin: 0; }
  body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #0f172a; margin: 0; padding: 48px; }
</style></head><body>
  <div style="border-bottom: 2px solid #1e293b; padding-bottom: 16px; margin-bottom: 32px; display: flex; justify-content: space-between; align-items: flex-end;">
    <div>
      <h1 style="font-size: 28px; font-weight: bold; text-transform: uppercase; letter-spacing: 2px; margin: 0;">Bautagebuch</h1>
      <p style="font-size: 16px; font-weight: 500; margin: 8px 0 0 0;">${(data.name || 'Projekt').replace(/</g, '&lt;')}</p>
      ${data.address ? `<p style="font-size: 12px; color: #64748b; margin: 4px 0 0 0;">${data.address.replace(/</g, '&lt;')}</p>` : ''}
    </div>
    <div style="text-align: right; font-size: 12px;">
      <p style="margin: 2px 0;">KST: ${data.costCenterCode || '-'}</p>
      <p style="margin: 2px 0;">Leiter: ${data.manager || '-'}</p>
      <p style="margin: 2px 0;">Stand: ${new Date().toLocaleDateString('de-DE')}</p>
    </div>
  </div>
  ${entriesHtml}
  <div style="margin-top: auto; padding-top: 32px; border-top: 1px solid #e2e8f0; text-align: center; font-size: 9px; color: #94a3b8;">
    <p>Dokument automatisch erstellt — Luna ERP — ${new Date().toLocaleString('de-DE')}</p>
  </div>
</body></html>`;

          // Puppeteer PDF-Generierung
          const browser = await puppeteer.launch({
            headless: 'new',
            args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage']
          });
          const page = await browser.newPage();
          await page.setContent(html, { waitUntil: 'domcontentloaded' });
          const pdfBuffer = await page.pdf({
            format: 'A4',
            printBackground: true,
            margin: { top: '0', right: '0', bottom: '0', left: '0' }
          });
          await page.close();
          await browser.close();
          
          fs.writeFileSync(filePath, pdfBuffer);
          
          // Kopie in source-Ordner
          fs.copyFileSync(filePath, path.join(sourcePath, fileName));
          
          console.log(`📋 Bautagebuch-PDF generiert: ${fileName} (${entries.length} Einträge, ${Math.round(pdfBuffer.length/1024)}KB)`);
        } catch (err) {
          console.error('Bautagebuch-PDF Fehler:', err.message);
        }
      });
    }

    // Broadcast an andere Clients (mit prefix!)
    socket.broadcast.emit('data_updated', payload);
    socket.emit('change_confirmed', { type, id: data.id, timestamp: new Date().toISOString() });
  });

  socket.on('bulk_sync', (data) => {
    console.log(`📦 Bulk sync von ${socket.id}`);
    if (data.nexgen_contacts) data.nexgen_contacts.forEach(c => db.contacts.upsert(c));
    if (data.nexgen_projects) data.nexgen_projects.forEach(p => db.projects.upsert(p));
    socket.broadcast.emit('full_sync', data);
    socket.emit('bulk_sync_confirmed', { timestamp: new Date().toISOString() });
  });

  socket.on('disconnect', () => {
    console.log(`🔌 Client getrennt: ${socket.id}`);
    connectedClients.delete(socket.id);
    io.emit('clients_count', connectedClients.size);
  });
});

// ============================================
// ERROR HANDLER
// ============================================
// AUDIO-STREAMING WebSocket (Echtzeit-Sprache)
// ============================================

// Audio-Streaming Namespace
const audioNamespace = io.of('/audio');

// Active Audio Sessions
const audioSessions = new Map();

audioNamespace.on('connection', (socket) => {
  console.log(`🎤 Audio-Client verbunden: ${socket.id}`);
  
  let sessionData = {
    chunks: [],
    conversationId: null,
    isProcessing: false,
    lastActivity: Date.now()
  };
  
  audioSessions.set(socket.id, sessionData);
  
  // Auth check
  socket.on('auth', async (data) => {
    try {
      const { token, conversationId } = data;
      // Verify token (simplified - in production use proper JWT verify)
      if (!token) {
        socket.emit('error', { message: 'Token erforderlich' });
        return;
      }
      sessionData.conversationId = conversationId;
      sessionData.authenticated = true;
      socket.emit('auth_success');
      console.log(`🔐 Audio-Session authentifiziert: ${socket.id}`);
    } catch (error) {
      socket.emit('error', { message: 'Auth fehlgeschlagen' });
    }
  });
  
  // Start recording
  socket.on('audio_start', () => {
    if (!sessionData.authenticated) {
      socket.emit('error', { message: 'Nicht authentifiziert' });
      return;
    }
    sessionData.chunks = [];
    sessionData.isProcessing = false;
    sessionData.lastActivity = Date.now();
    socket.emit('recording_started');
    console.log(`🎙️ Aufnahme gestartet: ${socket.id}`);
  });
  
  // Receive audio chunk (streaming)
  socket.on('audio_chunk', (chunk) => {
    if (!sessionData.authenticated || sessionData.isProcessing) return;
    sessionData.chunks.push(chunk);
    sessionData.lastActivity = Date.now();
    
    // Optional: Send back confirmation for each chunk
    socket.emit('chunk_received', { count: sessionData.chunks.length });
  });
  
  // Stop recording & process
  socket.on('audio_stop', async () => {
    if (!sessionData.authenticated || sessionData.isProcessing) return;
    if (sessionData.chunks.length === 0) {
      socket.emit('error', { message: 'Keine Audio-Daten' });
      return;
    }
    
    sessionData.isProcessing = true;
    socket.emit('processing_started');
    console.log(`⚙️ Verarbeite ${sessionData.chunks.length} Audio-Chunks: ${socket.id}`);
    
    try {
      // Combine all chunks into single base64 audio
      const combinedAudio = sessionData.chunks.join('');
      
      // Get or create conversation state
      const sessionId = sessionData.conversationId || `audio_${socket.id}_${Date.now()}`;
      let state = conversationStates.get(sessionId) || {
        history: [],
        context: {},
        createdAt: new Date()
      };
      
      // Build context from history
      const historyContext = state.history.slice(-10).map(h => 
        `${h.role === 'user' ? 'Benutzer' : 'Assistent'}: ${h.content}`
      ).join('\n');
      
      // Send to Gemini for transcription + response
      let responseText;
      try {
        responseText = await services.ai.callGemini({
          contents: [{
            parts: [
              {
                inlineData: {
                  mimeType: 'audio/webm',
                  data: combinedAudio
                }
              },
              {
                text: `Du bist der Bibliothekar, ein freundlicher Assistent für AxionShell ERP.
                  
Bisheriges Gespräch:
${historyContext || '(Neues Gespräch)'}

WICHTIG: Antworte auf Deutsch!
1. Transkribiere zuerst die Spracheingabe
2. Dann antworte hilfreich und natürlich
3. Halte Antworten kurz (max 2-3 Sätze) für flüssige Konversation

Antworte NUR mit diesem JSON:
{
  "transcription": "Was der Benutzer gesagt hat",
  "response": "Deine Antwort",
  "actions": []
}`
              }
            ]
          }],
          generationConfig: {
            temperature: 0.7,
            maxOutputTokens: 512
          }
        });
      } catch (err) {
        throw new Error('Gemini API Fehler');
      }
      
      // Parse response
      let result;
      try {
        const jsonMatch = responseText.match(/\{[\s\S]*\}/);
        result = jsonMatch ? JSON.parse(jsonMatch[0]) : {
          transcription: '',
          response: responseText,
          actions: []
        };
      } catch (e) {
        result = { transcription: '', response: responseText, actions: [] };
      }
      
      // Send transcription immediately
      if (result.transcription) {
        socket.emit('transcription', { text: result.transcription });
        state.history.push({ role: 'user', content: result.transcription });
      }
      
      // Send response
      socket.emit('response', {
        text: result.response,
        actions: result.actions || []
      });
      
      state.history.push({ role: 'assistant', content: result.response });
      conversationStates.set(sessionId, state);
      
      // Generate TTS (streaming chunks)
      await streamTTS(socket, result.response);
      
      socket.emit('processing_complete', { conversationId: sessionId });
      
    } catch (error) {
      console.error('❌ Audio-Verarbeitung Fehler:', error);
      socket.emit('error', { message: error.message });
    } finally {
      sessionData.isProcessing = false;
      sessionData.chunks = [];
    }
  });
  
  // Barge-in: User interrupts TTS
  socket.on('barge_in', () => {
    socket.emit('tts_stop');
    console.log(`🛑 Barge-in: ${socket.id}`);
  });
  
  socket.on('disconnect', () => {
    audioSessions.delete(socket.id);
    console.log(`🎤 Audio-Client getrennt: ${socket.id}`);
  });
});

// TTS Streaming function
async function streamTTS(socket, text) {
  if (!text || text.length === 0) return;
  
  // Für echtes TTS-Streaming würde man hier Google Cloud TTS oder
  // einen anderen TTS-Service mit Streaming-Support verwenden.
  // Aktuell: Sende Signal dass TTS fertig ist (ohne Audio)
  
  socket.emit('tts_start', { text });
  
  // Simulate TTS chunks (in production: actual audio chunks)
  const words = text.split(' ');
  const chunkSize = 5;
  
  for (let i = 0; i < words.length; i += chunkSize) {
    const chunk = words.slice(i, i + chunkSize).join(' ');
    socket.emit('tts_chunk', { 
      text: chunk,
      index: Math.floor(i / chunkSize),
      total: Math.ceil(words.length / chunkSize)
    });
    // Small delay to simulate streaming
    await new Promise(r => setTimeout(r, 100));
  }
  
  socket.emit('tts_end');
}

// Cleanup inactive audio sessions (every 5 minutes)
setInterval(() => {
  const now = Date.now();
  for (const [socketId, session] of audioSessions) {
    if (now - session.lastActivity > 5 * 60 * 1000) {
      audioSessions.delete(socketId);
      console.log(`🧹 Inaktive Audio-Session entfernt: ${socketId}`);
    }
  }
}, 5 * 60 * 1000);



// ════════════════════════════════════════════════════════════════════════════
// FILES / BROWSE → Komplett migriert nach routes/files.routes.js
// ════════════════════════════════════════════════════════════════════════════


// ============================================
// DOKUMENTENARCHIV - ZENTRALE BIBLIOTHEK
// ============================================

// Standard-Ordner die aus den Quellmodulen gespiegelt werden - ALLE Ordner!
const SOURCE_FOLDERS = ['eingangsrechnungen', 'ausgangsrechnungen', 'angebote', 'emails', 'projekte', 'kontakte', 'darlehen', 'subunternehmer', 'lohnzettel', 'sonstiges'];

// Alias für Abwärtskompatibilität
const getArchiveDir = getTenantArchiveDir;

// Custom folders config speichern/laden
const CUSTOM_FOLDERS_FILE = path.join(DATA_DIR, 'archive_folders.json');
const loadCustomFolders = () => {
  try {
    if (fs.existsSync(CUSTOM_FOLDERS_FILE)) {
      return JSON.parse(fs.readFileSync(CUSTOM_FOLDERS_FILE, 'utf-8'));
    }
  } catch (e) {}
  return [];
};
const saveCustomFolders = (folders) => {
  fs.writeFileSync(CUSTOM_FOLDERS_FILE, JSON.stringify(folders, null, 2));
};


// ════════════════════════════════════════════════════════════════════════════
// ARCHIVE SYNC → Migriert nach services/archive-sync.js
// 
// Enthält:
// - findSourceFile (Intelligente Datei-Suche)
// - syncArchiveFolder (Ordner synchronisieren)
// - syncSingleProjectArchive (Projekt-Akten Sync)
// - initAutoSync (Auto-Sync Timer)
// ════════════════════════════════════════════════════════════════════════════

// ════════════════════════════════════════════════════════════════════════════
// DOKUMENTENARCHIV ROUTES → Migriert nach routes/dokumentenarchiv.routes.js
// 
// Migrierte Endpunkte (17):
// - GET /api/dokumentenarchiv/folders
// - POST /api/dokumentenarchiv/folders
// - DELETE /api/dokumentenarchiv/folders/:name
// - GET /api/dokumentenarchiv/projekte
// - GET /api/dokumentenarchiv/projekte/:folderName
// - GET /api/dokumentenarchiv/emails (5 Varianten)
// - GET /api/dokumentenarchiv/lohnzettel (3 Varianten)
// - GET /api/dokumentenarchiv/files/:folder
// - POST /api/dokumentenarchiv/sync
// - POST /api/dokumentenarchiv/upload/:folder
// - DELETE /api/dokumentenarchiv/files/:folder/:filename
// 
// Die unten stehenden Legacy-Versionen bleiben als Backup.
// ════════════════════════════════════════════════════════════════════════════


// ════════════════════════════════════════════════════════════════════════════
// BACKUP INFO + DOWNLOAD ROUTES → Migriert nach routes/audit-download.routes.js
// ════════════════════════════════════════════════════════════════════════════


// ════════════════════════════════════════════════════════════════════════════
// ASSISTANT ROUTES → Migriert nach routes/assistant.routes.js
// 
// Migrierte Endpunkte:
// - POST /api/assistant/chat
// - POST /api/assistant/scan
// - GET  /api/assistant/document/:type/:id
// - GET  /api/assistant/pdf/:type/:id
// - POST /api/assistant/action
// - POST /api/assistant/transcribe
// - POST /api/assistant/voice
// - POST /api/assistant/voice-chat
// - POST /api/assistant/tts
// - GET  /api/assistant/suggestions
// ════════════════════════════════════════════════════════════════════════════

// ════════════════════════════════════════════════════════════════════════════
// TASKS EXTENDED → Migriert nach routes/tasks-extended.routes.js
// ════════════════════════════════════════════════════════════════════════════

// ============================================
// SOCKET.IO EVENTS
// ============================================
io.on('connection', (socket) => {
  console.log(`🔌 Client verbunden: ${socket.id}`);
  socket.on('disconnect', () => console.log(`🔌 Client getrennt: ${socket.id}`));
  socket.on('join_tenant', (prefix) => {
    socket.join(`tenant_${prefix}`);
    console.log(`🏢 Client ${socket.id} joined tenant: ${prefix}`);
  });
});

// ============================================
// ERROR HANDLER
// ============================================
app.use((err, req, res, next) => {
  console.error('❌ Server Error:', err);
  res.status(500).json({ error: err.message || 'Interner Serverfehler' });
});

// ============================================
// SERVER STARTEN
// ============================================
server.listen(PORT, () => {
  console.log('\n============================================');
  console.log(`🚀 AXIONSHELL ERP Server läuft auf Port ${PORT}`);
  console.log('============================================');
  console.log(`📁 Data: ${DATA_DIR}`);
  console.log(`📁 Uploads: ${UPLOADS_DIR}`);
  console.log(`🔑 JWT: ${JWT_SECRET ? '✓' : '✗'}`);
  console.log(`🤖 Gemini: ${GEMINI_API_KEY ? '✓' : '✗'}`);
  console.log('============================================\n');
  
  // SaaS Mode: Keine vordefinierten KI-Benutzer
  // Kunden erstellen ihre eigenen API-Keys über die Einstellungen
  console.log('ℹ️  SaaS-Modus: KI-API-Keys werden pro Kunde verwaltet');
});

module.exports = { app, server, io };

// Graceful Shutdown - alle pending DB Writes flushen
const gracefulShutdown = () => {
  console.log('🛑 Graceful Shutdown - flushe alle DB Writes...');
  try {
    // Flush alle Tenant DBs
    const { flushAllDatabases } = require('./database/tenant');
    if (flushAllDatabases) flushAllDatabases();
    // Flush global DBs
    if (db) {
      Object.values(db).forEach(d => { if (d && d.flush) d.flush(); });
    }
    if (globalDb) {
      Object.values(globalDb).forEach(d => { if (d && d.flush) d.flush(); });
    }
  } catch(e) { console.error('Flush Fehler:', e.message); }
  console.log('✅ Alle Daten gespeichert');
  process.exit(0);
};
process.on('SIGTERM', gracefulShutdown);
process.on('SIGINT', gracefulShutdown);
