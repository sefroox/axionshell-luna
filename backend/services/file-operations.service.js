// ============================================
// FILE OPERATIONS SERVICE
// Extrahiert aus server.js Zeile 1815-1929
// ============================================
const path = require('path');
const fs = require('fs');

/**
 * Erstellt File Operations Service mit Dependencies
 */
const createFileOperationsService = (deps) => {
  const { getTenantArchiveDir, UPLOADS_DIR } = deps;

  // Hilfsfunktion: URL zu Dateipfad normalisieren (aus server.js Zeile 1816-1834)
  const normalizeFileUrl = (fileUrl) => {
    if (!fileUrl) return null;
    
    let relativePath = fileUrl;
    
    if (relativePath.startsWith('http://') || relativePath.startsWith('https://')) {
      const urlMatch = relativePath.match(/\/uploads\/(.+)$/);
      if (urlMatch) {
        relativePath = urlMatch[1];
      } else {
        return null;
      }
    } else if (relativePath.startsWith('/uploads/')) {
      relativePath = relativePath.replace('/uploads/', '');
    }
    
    return relativePath;
  };

  // Datei und alle Archiv-Kopien löschen (aus server.js Zeile 1837-1905)
  const deleteFileAndArchiveCopies = async (fileUrl, entityType, entityInfo = {}, prefix = 'nexgen_') => {
    if (!fileUrl) return;
    
    const relativePath = normalizeFileUrl(fileUrl);
    if (!relativePath) return;
    
    const fileName = path.basename(relativePath);
    const deletedPaths = [];
    
    // 1. Original-Datei löschen
    const originalPath = path.join(UPLOADS_DIR, relativePath);
    if (fs.existsSync(originalPath)) {
      try {
        fs.unlinkSync(originalPath);
        deletedPaths.push(originalPath);
        console.log(`🗑️ Original gelöscht: ${originalPath}`);
      } catch (err) {
        console.error(`Fehler beim Löschen von ${originalPath}:`, err.message);
      }
    }
    
    // 2. Kopie im Dokumentenarchiv löschen
    const archiveDir = getTenantArchiveDir(prefix);
    const pathParts = relativePath.split('/');
    const subPath = pathParts.length > 1 ? pathParts.slice(1).join('/') : relativePath;
    const archivePath = path.join(archiveDir, subPath);
    
    if (fs.existsSync(archivePath)) {
      try {
        fs.unlinkSync(archivePath);
        deletedPaths.push(archivePath);
        console.log(`🗑️ Archiv-Kopie gelöscht: ${archivePath}`);
      } catch (err) {
        console.error(`Fehler beim Löschen von ${archivePath}:`, err.message);
      }
    }
    
    // 3. Kopien in Projekt-Unterordnern suchen und löschen
    const projekteDir = path.join(archiveDir, 'projekte');
    if (fs.existsSync(projekteDir)) {
      const projektOrdner = fs.readdirSync(projekteDir);
      for (const ordner of projektOrdner) {
        const ordnerPath = path.join(projekteDir, ordner);
        if (!fs.statSync(ordnerPath).isDirectory()) continue;
        
        const subfolders = ['eingangsrechnungen', 'ausgangsrechnungen', 'angebote', 'subangebote', 'dokumente'];
        for (const subfolder of subfolders) {
          const searchPath = path.join(ordnerPath, subfolder, fileName);
          if (fs.existsSync(searchPath)) {
            try {
              fs.unlinkSync(searchPath);
              deletedPaths.push(searchPath);
              console.log(`🗑️ Projekt-Kopie gelöscht: ${searchPath}`);
            } catch (err) {
              console.error(`Fehler beim Löschen von ${searchPath}:`, err.message);
            }
          }
        }
      }
    }
    
    if (deletedPaths.length > 0) {
      console.log(`✅ ${entityType} Dateien gelöscht: ${deletedPaths.length} Dateien`);
    }
    
    return deletedPaths;
  };

  // PreDelete für Eingangsrechnungen (aus server.js Zeile 1908-1911)
  const preDeleteIncomingInvoice = async (invoice, prefix = 'nexgen_') => {
    console.log(`🗑️ Lösche ER ${invoice.number} mit Datei: ${invoice.fileUrl}`);
    await deleteFileAndArchiveCopies(invoice.fileUrl, 'ER', { number: invoice.number }, prefix);
  };

  // PreDelete für Ausgangsrechnungen (aus server.js Zeile 1914-1917)
  const preDeleteOutgoingInvoice = async (invoice, prefix = 'nexgen_') => {
    console.log(`🗑️ Lösche AR ${invoice.number} mit Datei: ${invoice.fileUrl}`);
    await deleteFileAndArchiveCopies(invoice.fileUrl, 'AR', { number: invoice.number }, prefix);
  };

  // PreDelete für Angebote (aus server.js Zeile 1920-1923)
  const preDeleteOffer = async (offer, prefix = 'nexgen_') => {
    console.log(`🗑️ Lösche Angebot ${offer.number} mit Datei: ${offer.fileUrl}`);
    await deleteFileAndArchiveCopies(offer.fileUrl, 'Angebot', { number: offer.number }, prefix);
  };

  // PreDelete für Subangebote (aus server.js Zeile 1926-1929)
  const preDeleteSubcontractorOffer = async (subOffer, prefix = 'nexgen_') => {
    console.log(`🗑️ Lösche Subangebot von ${subOffer.subcontractorName} mit Datei: ${subOffer.fileUrl}`);
    await deleteFileAndArchiveCopies(subOffer.fileUrl, 'Subangebot', { name: subOffer.subcontractorName }, prefix);
  };

  return {
    normalizeFileUrl,
    deleteFileAndArchiveCopies,
    preDeleteIncomingInvoice,
    preDeleteOutgoingInvoice,
    preDeleteOffer,
    preDeleteSubcontractorOffer
  };
};

module.exports = createFileOperationsService;
