// ============================================
// DATEN-MIGRATION
// Extrahiert aus server.js Zeile 359-398
// Migriert alte globale Dateien zu nexgen_ Präfix
// ============================================
const path = require('path');
const fs = require('fs');

const { DATA_DIR } = require('../config/paths.config');

// ============================================
// MIGRATION: Alte globale Dateien zu nexgen_ migrieren
// Aus server.js Zeile 360-395
// ============================================

const migrateGlobalToTenant = () => {
  console.log('🔄 Prüfe Migration globaler Daten zu Mandanten-Struktur...');
  
  const filesToMigrate = [
    'contacts.json', 'projects.json', 'cost_centers.json',
    'invoices_incoming.json', 'invoices_outgoing.json',
    'offers.json', 'orders.json', 'loans.json',
    'bank_accounts.json', 'transactions.json', 'bank_imports.json',
    'tasks.json', 'categories.json', 'services.json',
    'subcontractor_offers.json', 'employees.json', 'payslips.json',
    'payroll_payments.json', 'audit_logs.json', 'notifications.json',
    'backups.json', 'settings.json', 'sequences.json', 'emails.json'
  ];
  
  let migrated = 0;
  for (const filename of filesToMigrate) {
    const oldPath = path.join(DATA_DIR, filename);
    const newPath = path.join(DATA_DIR, `nexgen_${filename}`);
    
    if (fs.existsSync(oldPath) && !fs.existsSync(newPath)) {
      try {
        const data = fs.readFileSync(oldPath, 'utf8');
        fs.writeFileSync(newPath, data, 'utf8');
        fs.renameSync(oldPath, oldPath + '.backup');
        console.log(`  ✅ ${filename} → nexgen_${filename}`);
        migrated++;
      } catch (err) {
        console.error(`  ❌ Fehler bei ${filename}:`, err.message);
      }
    }
  }
  
  if (migrated > 0) {
    console.log(`🔄 Migration abgeschlossen: ${migrated} Dateien migriert`);
  }
};

module.exports = {
  migrateGlobalToTenant
};
