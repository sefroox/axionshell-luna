// ============================================
// PFAD KONFIGURATION
// Extrahiert aus server.js Zeile 46-84
// ============================================
const path = require('path');

const DATA_DIR = path.join(__dirname, '..', 'data');
const UPLOADS_DIR = path.join(__dirname, '..', 'uploads');

// Dokument-Typen für Upload (aus server.js Zeile 80-84)
const DOCUMENT_TYPES = [
  'eingangsrechnungen', 'ausgangsrechnungen', 'angebote', 'emails', 
  'projekte', 'kontakte', 'darlehen', 'subunternehmer', 'lohnzettel', 
  'dienstvertraege', 'sonstiges'
];

// Archiv-Unterordner (aus server.js Zeile 111)
const ARCHIVE_SUBFOLDERS = [
  'eingangsrechnungen', 'ausgangsrechnungen', 'angebote', 'emails', 
  'projekte', 'kontakte', 'darlehen', 'subunternehmer', 'lohnzettel', 'sonstiges'
];

module.exports = {
  DATA_DIR,
  UPLOADS_DIR,
  DOCUMENT_TYPES,
  ARCHIVE_SUBFOLDERS
};
