// ============================================
// DATABASE MODUL - HAUPT-EXPORT
// Kombiniert alle Datenbank-Komponenten
// ============================================
const path = require('path');
const fs = require('fs');

const JsonDB = require('./JsonDB');
const SettingsDB = require('./SettingsDB');
const { 
  getTenantDb, 
  getEmailDb, 
  getSettingsDb, 
  getSequencesDb,
  getTenantUploadsDir,
  getTenantDocumentDir,
  getTenantArchiveDir,
  initTenantStructure,
  TENANT_DB_TYPES,
  tenantDbCache
} = require('./tenant');
const { migrateGlobalToTenant } = require('./migrations');
const { initDefaults, initAllTenantStructures } = require('./defaults');

const { DATA_DIR, UPLOADS_DIR, DOCUMENT_TYPES } = require('../config/paths.config');

// ============================================
// VERZEICHNISSE ERSTELLEN
// Aus server.js Zeile 86-92
// ============================================
[DATA_DIR, UPLOADS_DIR].forEach(dir => {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
    console.log(`📁 Verzeichnis erstellt: ${dir}`);
  }
});

// ============================================
// GLOBALE DATENBANKEN (mandantenübergreifend)
// Aus server.js Zeile 252-256
// ============================================
const globalDb = {
  users: new JsonDB('users.json'),
  companies: new JsonDB('companies.json'),
};

// ============================================
// KOMPATIBILITÄTS-LAYER: db Objekt
// Aus server.js Zeile 328-357
// ACHTUNG: Sollte nur noch für Migration verwendet werden!
// ============================================
const db = {
  users: globalDb.users,
  companies: globalDb.companies,
  // Legacy-Zugriff auf Default-Mandant (nexgen_)
  get contacts() { return getTenantDb('contacts', 'nexgen_'); },
  get projects() { return getTenantDb('projects', 'nexgen_'); },
  get costCenters() { return getTenantDb('costCenters', 'nexgen_'); },
  get invoicesIncoming() { return getTenantDb('invoicesIncoming', 'nexgen_'); },
  get invoicesOutgoing() { return getTenantDb('invoicesOutgoing', 'nexgen_'); },
  get offers() { return getTenantDb('offers', 'nexgen_'); },
  get orders() { return getTenantDb('orders', 'nexgen_'); },
  get loans() { return getTenantDb('loans', 'nexgen_'); },
  get bankAccounts() { return getTenantDb('bankAccounts', 'nexgen_'); },
  get transactions() { return getTenantDb('transactions', 'nexgen_'); },
  get bankImports() { return getTenantDb('bankImports', 'nexgen_'); },
  get tasks() { return getTenantDb('tasks', 'nexgen_'); },
  get categories() { return getTenantDb('categories', 'nexgen_'); },
  get services() { return getTenantDb('services', 'nexgen_'); },
  get subcontractorOffers() { return getTenantDb('subcontractorOffers', 'nexgen_'); },
  get employees() { return getTenantDb('employees', 'nexgen_'); },
  get payslips() { return getTenantDb('payslips', 'nexgen_'); },
  get payrollPayments() { return getTenantDb('payrollPayments', 'nexgen_'); },
  get auditLogs() { return getTenantDb('auditLogs', 'nexgen_'); },
  get notifications() { return getTenantDb('notifications', 'nexgen_'); },
  get backups() { return getTenantDb('backups', 'nexgen_'); },
  get settings() { return getTenantDb('settings', 'nexgen_'); },
  get sequences() { return getTenantDb('sequences', 'nexgen_'); }
};

// ============================================
// INITIALISIERUNG
// ============================================

// Default-Mandant (nexgen) Ordner erstellen (aus server.js Zeile 124)
initTenantStructure('nexgen_');

// Migration beim Start ausführen (aus server.js Zeile 398)
migrateGlobalToTenant();

// Default-Daten initialisieren (aus server.js Zeile 542)
initDefaults(globalDb, getTenantDb);

// Ordnerstrukturen für alle Firmen (aus server.js Zeile 559)
initAllTenantStructures(globalDb, initTenantStructure);

// ============================================
// EXPORTS
// ============================================
module.exports = {
  // Klassen
  JsonDB,
  SettingsDB,
  
  // Globale DBs
  globalDb,
  db, // Legacy-Kompatibilität
  
  // Tenant-Funktionen
  getTenantDb,
  getEmailDb,
  getSettingsDb,
  getSequencesDb,
  
  // Pfad-Funktionen
  getTenantUploadsDir,
  getTenantDocumentDir,
  getTenantArchiveDir,
  initTenantStructure,
  
  // Konstanten
  TENANT_DB_TYPES,
  tenantDbCache,
  DATA_DIR,
  UPLOADS_DIR,
  DOCUMENT_TYPES
};
