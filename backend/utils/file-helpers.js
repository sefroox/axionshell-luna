// ============================================
// FILE HILFSFUNKTIONEN
// Extrahiert aus server.js
// ============================================
const path = require('path');
const fs = require('fs');

/**
 * Sicheren Dateinamen generieren
 * Aus server.js Zeile 665-670
 */
const generateSafeFilename = (prefix, date, name, number) => {
  const dateStr = date || new Date().toISOString().split('T')[0];
  const safeName = (name || 'Unbekannt').replace(/[^a-zA-Z0-9äöüÄÖÜß]/g, '_').substring(0, 30);
  const safeNumber = (number || '').replace(/[^a-zA-Z0-9]/g, '_').substring(0, 20);
  return `${dateStr}_${safeName}${safeNumber ? '_' + safeNumber : ''}`;
};

/**
 * Datei zu Base64 konvertieren
 * Aus server.js Zeile 3941-3944
 */
const fileToBase64 = (filePath) => {
  const fileBuffer = fs.readFileSync(filePath);
  return fileBuffer.toString('base64');
};

/**
 * MIME-Type ermitteln
 * Aus server.js Zeile 3947-3962
 */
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

/**
 * Prüft ob Datei Text-basiert ist (CSV, TXT, XML)
 * Aus server.js Zeile 3965-3968
 */
const isTextBasedFile = (filename) => {
  const ext = path.extname(filename).toLowerCase();
  return ['.csv', '.txt', '.xml'].includes(ext);
};

/**
 * Sichere Ordnernamen generieren (für Kostenstellen/Projekte)
 * Aus server.js Zeile 11233-11246
 */
const generateSafeFolderName = (costCenter, projectName) => {
  // Kostenstellen-Nummer bereinigen
  const safeCC = (costCenter || '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .substring(0, 10);
  
  // Projektnamen bereinigen (Umlaute erhalten, Sonderzeichen entfernen)
  const safeName = (projectName || 'Unbekannt')
    .replace(/[^a-zA-Z0-9äöüÄÖÜß\-_\s]/g, '')
    .replace(/\s+/g, '_')
    .substring(0, 50);
  
  return safeCC ? `${safeCC}_${safeName}` : safeName;
};

module.exports = {
  generateSafeFilename,
  fileToBase64,
  getMimeType,
  isTextBasedFile,
  generateSafeFolderName
};
