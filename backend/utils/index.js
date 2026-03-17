// ============================================
// UTILS MODUL - HAUPT-EXPORT
// Kombiniert alle Hilfsfunktionen
// ============================================

const { logActivity, setIo } = require('./audit-log');
const { getNextNumber, getNextNumberForTenant, getNextNumberWithPrefix } = require('./sequences');
const { 
  generateSafeFilename, 
  fileToBase64, 
  getMimeType, 
  isTextBasedFile,
  generateSafeFolderName 
} = require('./file-helpers');

module.exports = {
  // Audit-Log
  logActivity,
  setIo,
  
  // Nummernkreise
  getNextNumber,
  getNextNumberForTenant,
  getNextNumberWithPrefix,
  
  // Datei-Hilfsfunktionen
  generateSafeFilename,
  fileToBase64,
  getMimeType,
  isTextBasedFile,
  generateSafeFolderName
};
