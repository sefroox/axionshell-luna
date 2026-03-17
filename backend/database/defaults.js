// ============================================
// DEFAULT-DATEN INITIALISIERUNG
// Extrahiert aus server.js Zeile 400-559
// ============================================
const { v4: uuidv4 } = require('uuid');
const bcrypt = require('bcryptjs');

// ============================================
// INIT DEFAULTS - Wird beim Start aufgerufen
// Aus server.js Zeile 401-541
// ============================================

const initDefaults = (globalDb, getTenantDb) => {
  // SaaS Mode: Keine vordefinierten Benutzer
  // Admin- und KI-Benutzer werden per Shop-Registrierung erstellt
  // KI-API-Keys werden pro Kunde in den Einstellungen verwaltet
  const existingUsers = globalDb.users.getAll();
  if (existingUsers.length === 0) {
    console.log('ℹ️  SaaS-Modus: Keine vordefinierten Benutzer. User werden per Shop-Registrierung angelegt.');
  } else {
    console.log(`✅ ${existingUsers.length} Benutzer in Datenbank`);
  }

  // Default-Firma (GLOBAL)
  if (globalDb.companies.getAll().length === 0) {
    globalDb.companies.create({
      id: 'default',
      name: 'Hauptfirma',
      dbPrefix: 'nexgen_',
      created: new Date().toISOString().split('T')[0]
    });
    console.log('✅ Default-Firma erstellt');
  }

  // Default-Kategorien (pro Mandant - nexgen_ als Default)
  const defaultCategories = getTenantDb('categories', 'nexgen_');
  if (defaultCategories.getAll().length === 0) {
    const defaultCats = ['Sonstiges', 'Material', 'Dienstleistung', 'Miete', 'KFZ-Kosten', 'Büromaterial', 'Werbung', 'Telefon & Internet', 'Versicherung', 'Verpflegung / Repräsentation'];
    defaultCats.forEach(name => defaultCategories.create({ id: uuidv4(), name }));
  }

  // Default Services (pro Mandant)
  const defaultServices = getTenantDb('services', 'nexgen_');
  if (defaultServices.getAll().length === 0) {
    defaultServices.create({ id: uuidv4(), title: 'Regiestunde Facharbeiter', description: 'Facharbeiter inkl. Werkzeug', unitPrice: 65.00, unitType: 'hours', taxRate: 20 });
    defaultServices.create({ id: uuidv4(), title: 'Regiestunde Helfer', description: 'Bauhelfer', unitPrice: 45.00, unitType: 'hours', taxRate: 20 });
    defaultServices.create({ id: uuidv4(), title: 'Anfahrtspauschale', description: 'Zone 1', unitPrice: 55.00, unitType: 'flat', taxRate: 20 });
  }

  // Nummernkreise (pro Mandant)
  const defaultSequences = getTenantDb('sequences', 'nexgen_');
  const seq = defaultSequences.get();
  if (!seq.invoice_incoming) {
    defaultSequences.set({
      invoice_incoming: { prefix: 'ER', current: 0, year: new Date().getFullYear() },
      invoice_outgoing: { prefix: 'AR', current: 0, year: new Date().getFullYear() },
      offer: { prefix: 'AN', current: 0, year: new Date().getFullYear() },
      order: { prefix: 'AU', current: 0, year: new Date().getFullYear() }
    });
  }

  // Firmeneinstellungen (pro Mandant)
  const defaultSettings = getTenantDb('settings', 'nexgen_');
  if (Object.keys(defaultSettings.get()).length === 0) {
    defaultSettings.set({
      name: 'Meine Firma GmbH',
      address: 'Firmenstraße 1',
      zip: '1010',
      city: 'Wien',
      email: 'office@firma.at',
      phone: '+43 1 234 56 78',
      website: 'www.firma.at',
      uid: '', fn: '', court: '', bankName: '', iban: '', bic: '', owner: '', logoUrl: '',
      aiApiKey: '', aiProvider: 'google', aiModel: 'gemini-2.5-flash-lite'
    });
  }
};

// ============================================
// INIT ALL TENANT STRUCTURES
// Aus server.js Zeile 547-559
// ============================================

const initAllTenantStructures = (globalDb, initTenantStructure) => {
  const companies = globalDb.companies.getAll();
  console.log(`🏢 Initialisiere Ordnerstrukturen für ${companies.length} Mandant(en)...`);
  
  companies.forEach(company => {
    if (company.dbPrefix) {
      initTenantStructure(company.dbPrefix);
    }
  });
  
  console.log(`✅ Alle ${companies.length} Mandanten-Ordnerstrukturen initialisiert`);
};

module.exports = {
  initDefaults,
  initAllTenantStructures
};
