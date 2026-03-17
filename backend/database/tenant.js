// ============================================
// MULTI-TENANT DATENBANK VERWALTUNG
// Extrahiert aus server.js Zeile 258-357
// ============================================
const path = require('path');
const fs = require('fs');

const JsonDB = require('./JsonDB');
const SettingsDB = require('./SettingsDB');
const { DATA_DIR, UPLOADS_DIR, DOCUMENT_TYPES, ARCHIVE_SUBFOLDERS } = require('../config/paths.config');

// ============================================
// MANDANTEN-SPEZIFISCHE PFAD-FUNKTIONEN
// Aus server.js Zeile 49-77
// ============================================

function getTenantUploadsDir(prefix = 'nexgen_') {
  // ORIGINAL: Trailing underscore entfernen (nexgen_ → nexgen)
  const safePrefix = prefix.replace(/[^a-zA-Z0-9_]/g, '').replace(/_$/, '');
  const tenantDir = path.join(UPLOADS_DIR, safePrefix);
  if (!fs.existsSync(tenantDir)) {
    fs.mkdirSync(tenantDir, { recursive: true });
    console.log(`📁 Mandanten-Upload-Ordner erstellt: ${safePrefix}`);
  }
  return tenantDir;
}

function getTenantDocumentDir(prefix = 'nexgen_', docType) {
  const tenantDir = getTenantUploadsDir(prefix);
  const docDir = path.join(tenantDir, docType);
  if (!fs.existsSync(docDir)) {
    fs.mkdirSync(docDir, { recursive: true });
  }
  return docDir;
}

function getTenantArchiveDir(prefix = 'nexgen_') {
  const tenantDir = getTenantUploadsDir(prefix);
  const archiveDir = path.join(tenantDir, 'dokumentenarchiv');
  if (!fs.existsSync(archiveDir)) {
    fs.mkdirSync(archiveDir, { recursive: true });
    console.log(`📁 Mandanten-Archiv erstellt: ${prefix}`);
  }
  return archiveDir;
}

// ============================================
// MANDANTEN ORDNERSTRUKTUR INITIALISIEREN
// Aus server.js Zeile 97-121
// ============================================

const initTenantStructure = (prefix) => {
  // ORIGINAL: Trailing underscore entfernen (nexgen_ → nexgen)
  const safePrefix = prefix.replace(/[^a-zA-Z0-9_]/g, '').replace(/_$/, '');
  console.log(`📁 Initialisiere Ordnerstruktur für Mandant: ${safePrefix}`);
  
  // 1. Haupt-Upload-Ordner für Mandant
  const tenantDir = getTenantUploadsDir(prefix);
  
  // 2. Alle Dokumenttypen-Ordner erstellen
  DOCUMENT_TYPES.forEach(docType => {
    getTenantDocumentDir(prefix, docType);
  });
  
  // 3. Archiv-Ordner mit allen Unterordnern erstellen
  const archiveDir = getTenantArchiveDir(prefix);
  ARCHIVE_SUBFOLDERS.forEach(folder => {
    const folderPath = path.join(archiveDir, folder);
    if (!fs.existsSync(folderPath)) {
      fs.mkdirSync(folderPath, { recursive: true });
    }
  });
  
  console.log(`✅ Mandant ${safePrefix}: ${DOCUMENT_TYPES.length} Dokumentordner + dokumentenarchiv (${ARCHIVE_SUBFOLDERS.length} Unterordner)`);
  return tenantDir;
};

// ============================================
// TENANT DB CACHE UND TYPEN
// Aus server.js Zeile 261-290
// ============================================

const tenantDbCache = {};

// Liste aller mandantenspezifischen Datenbank-Typen
const TENANT_DB_TYPES = {
  contacts: 'contacts.json',
  projects: 'projects.json',
  costCenters: 'cost_centers.json',
  invoicesIncoming: 'invoices_incoming.json',
  invoicesOutgoing: 'invoices_outgoing.json',
  offers: 'offers.json',
  orders: 'orders.json',
  loans: 'loans.json',
  bankAccounts: 'bank_accounts.json',
  transactions: 'transactions.json',
  bankImports: 'bank_imports.json',
  tasks: 'tasks.json',
  categories: 'categories.json',
  services: 'services.json',
  emails: 'emails.json',
  subcontractorOffers: 'subcontractor_offers.json',
  employees: 'employees.json',
  payslips: 'payslips.json',
  payrollPayments: 'payroll_payments.json',
  auditLogs: 'audit_logs.json',
  notifications: 'notifications.json',
  backups: 'backups.json',
  settings: 'settings.json',
  sequences: 'sequences.json',
  emailTemplates: 'email_templates.json'
};

// ============================================
// HAUPT-FUNKTION: TENANT DB LADEN
// Aus server.js Zeile 292-313
// ============================================

function getTenantDb(type, prefix = 'nexgen_') {
  const safePrefix = prefix.replace(/[^a-zA-Z0-9_]/g, '');
  const cacheKey = `${safePrefix}_${type}`;
  
  if (!tenantDbCache[cacheKey]) {
    const baseFilename = TENANT_DB_TYPES[type];
    if (!baseFilename) {
      throw new Error(`Unbekannter Datenbank-Typ: ${type}`);
    }
    const filename = `${safePrefix}${baseFilename}`;
    console.log(`📂 Lade Mandanten-DB: ${filename}`);
    
    // Settings nutzt SettingsDB, alle anderen JsonDB
    if (type === 'settings' || type === 'sequences') {
      tenantDbCache[cacheKey] = new SettingsDB(filename);
    } else {
      tenantDbCache[cacheKey] = new JsonDB(filename);
    }
  }
  return tenantDbCache[cacheKey];
}

// ============================================
// SHORTCUT-FUNKTIONEN
// Aus server.js Zeile 315-326
// ============================================

function getEmailDb(prefix = 'nexgen_') {
  return getTenantDb('emails', prefix);
}

function getSettingsDb(prefix = 'nexgen_') {
  return getTenantDb('settings', prefix);
}

function getSequencesDb(prefix = 'nexgen_') {
  return getTenantDb('sequences', prefix);
}

function flushAllDatabases() {
  console.log(`🔄 Flushe ${Object.keys(tenantDbCache).length} Tenant-DBs...`);
  for (const [key, db] of Object.entries(tenantDbCache)) {
    if (db && db.flush) {
      db.flush();
    }
  }
}

// ============================================
// EXPORTS
// ============================================

module.exports = {
  // Pfad-Funktionen
  getTenantUploadsDir,
  getTenantDocumentDir,
  getTenantArchiveDir,
  initTenantStructure,
  
  // DB-Funktionen
  getTenantDb,
  getEmailDb,
  getSettingsDb,
  getSequencesDb,
  flushAllDatabases,
  
  // Konstanten
  TENANT_DB_TYPES,
  tenantDbCache
};
