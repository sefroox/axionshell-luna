// ============================================
// ARCHIVE ROUTES
// Extrahiert aus server.js Zeile 10494-10675
// ============================================
const express = require('express');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const { v4: uuidv4 } = require('uuid');

module.exports = function(deps) {
  const router = express.Router();
  const { 
    authenticateToken, 
    getTenantDocumentDir,
    io,
    DATA_DIR 
  } = deps;

  // Hilfsfunktionen für Archiv-Daten
  const loadArchiveData = (prefix = 'nexgen_') => {
    try {
      const safePrefix = prefix.replace(/[^a-zA-Z0-9_]/g, '').replace(/_$/, '');
      const archiveFile = path.join(DATA_DIR, `${safePrefix}archive.json`);
      if (fs.existsSync(archiveFile)) {
        return JSON.parse(fs.readFileSync(archiveFile, 'utf8'));
      }
    } catch (e) { 
      console.error('Fehler beim Laden der Archivdaten:', e); 
    }
    return [];
  };

  const saveArchiveData = (data, prefix = 'nexgen_') => {
    const safePrefix = prefix.replace(/[^a-zA-Z0-9_]/g, '').replace(/_$/, '');
    const archiveFile = path.join(DATA_DIR, `${safePrefix}archive.json`);
    fs.writeFileSync(archiveFile, JSON.stringify(data, null, 2));
  };

  // Multer Storage für Archiv-Upload
  const archiveStorage = multer.diskStorage({
    destination: (req, file, cb) => {
      const prefix = req.prefix;
      const archiveDir = getTenantDocumentDir(prefix, 'archiv');
      cb(null, archiveDir);
    },
    filename: (req, file, cb) => {
      const uniqueName = `${Date.now()}-${uuidv4()}${path.extname(file.originalname)}`;
      cb(null, uniqueName);
    }
  });
  
  const archiveUpload = multer({ 
    storage: archiveStorage,
    limits: { fileSize: 50 * 1024 * 1024 }
  });

  // GET /api/archive/stats - Archiv-Statistiken (MUSS VOR /:id sein!)
  router.get('/api/archive/stats', authenticateToken, (req, res) => {
    const prefix = req.prefix;
    const archive = loadArchiveData(prefix);
    const totalSize = archive.reduce((sum, d) => sum + (d.size || 0), 0);
    const byCategory = {};
    archive.forEach(d => {
      byCategory[d.category] = (byCategory[d.category] || 0) + 1;
    });
    
    res.json({
      totalDocuments: archive.length,
      totalSize,
      byCategory
    });
  });

  // GET /api/archive - Alle Dokumente abrufen
  router.get('/api/archive', authenticateToken, (req, res) => {
    const { category, search } = req.query; const prefix = req.prefix;
    let docs = loadArchiveData(prefix);
    
    if (category && category !== 'all') {
      docs = docs.filter(d => d.category === category);
    }
    if (search) {
      const q = search.toLowerCase();
      docs = docs.filter(d => 
        d.originalName?.toLowerCase().includes(q) ||
        d.description?.toLowerCase().includes(q) ||
        d.tags?.some(t => t.toLowerCase().includes(q))
      );
    }
    
    res.json(docs);
  });

  // POST /api/archive/upload - Dokument hochladen
  router.post('/api/archive/upload', authenticateToken, archiveUpload.single('file'), (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ error: 'Keine Datei hochgeladen' });
      }

      const prefix = req.prefix;
      const safePrefix = prefix.replace(/[^a-zA-Z0-9_]/g, '').replace(/_$/, '');
      const archiveDir = getTenantDocumentDir(prefix, 'archiv');

      let metadata = {};
      try {
        metadata = req.body.metadata ? JSON.parse(req.body.metadata) : {};
      } catch (e) {}

      const doc = {
        id: `doc-${uuidv4()}`,
        filename: req.file.filename,
        originalName: req.file.originalname,
        mimeType: req.file.mimetype,
        size: req.file.size,
        category: metadata.category || 'other',
        tags: metadata.tags || [],
        description: metadata.description || '',
        uploadedAt: new Date().toISOString(),
        uploadedBy: req.user?.name || 'System',
        linkedInvoiceId: metadata.linkedInvoiceId,
        linkedInvoiceNumber: metadata.linkedInvoiceNumber,
        linkedProjectId: metadata.linkedProjectId,
        linkedProjectName: metadata.linkedProjectName,
        linkedContactId: metadata.linkedContactId,
        linkedContactName: metadata.linkedContactName,
        linkedOfferId: metadata.linkedOfferId,
        linkedOfferNumber: metadata.linkedOfferNumber,
        filePath: path.join(archiveDir, req.file.filename),
        downloadUrl: `/uploads/${safePrefix}/archiv/${req.file.filename}`
      };

      const archive = loadArchiveData(prefix);
      archive.unshift(doc);
      saveArchiveData(archive, prefix);

      console.log(`📁 Dokument archiviert [${prefix}]: ${doc.originalName}`);
      io.emit('archive_updated', { action: 'create', document: doc, prefix });
      
      res.status(201).json(doc);
    } catch (error) {
      console.error('Archiv-Upload Fehler:', error);
      res.status(500).json({ error: 'Upload fehlgeschlagen' });
    }
  });

  // GET /api/archive/:id - Dokument herunterladen
  router.get('/api/archive/:id', authenticateToken, (req, res) => {
    const prefix = req.prefix;
    const archive = loadArchiveData(prefix);
    const doc = archive.find(d => d.id === req.params.id);
    
    if (!doc) {
      return res.status(404).json({ error: 'Dokument nicht gefunden' });
    }
    
    if (fs.existsSync(doc.filePath)) {
      res.download(doc.filePath, doc.originalName);
    } else {
      res.status(404).json({ error: 'Datei nicht gefunden' });
    }
  });

  // PUT /api/archive/:id - Dokument-Metadaten aktualisieren
  router.put('/api/archive/:id', authenticateToken, (req, res) => {
    const prefix = req.prefix;
    const archive = loadArchiveData(prefix);
    const index = archive.findIndex(d => d.id === req.params.id);
    
    if (index === -1) {
      return res.status(404).json({ error: 'Dokument nicht gefunden' });
    }
    
    archive[index] = { ...archive[index], ...req.body, id: req.params.id };
    saveArchiveData(archive, prefix);
    
    io.emit('archive_updated', { action: 'update', document: archive[index], prefix });
    res.json(archive[index]);
  });

  // DELETE /api/archive/:id - Dokument löschen
  router.delete('/api/archive/:id', authenticateToken, (req, res) => {
    const prefix = req.prefix;
    const archive = loadArchiveData(prefix);
    const index = archive.findIndex(d => d.id === req.params.id);
    
    if (index === -1) {
      return res.status(404).json({ error: 'Dokument nicht gefunden' });
    }
    
    const doc = archive[index];
    
    // Datei löschen
    if (fs.existsSync(doc.filePath)) {
      fs.unlinkSync(doc.filePath);
    }
    
    archive.splice(index, 1);
    saveArchiveData(archive, prefix);
    
    console.log(`🗑️ Dokument gelöscht: ${doc.originalName}`);
    io.emit('archive_updated', { action: 'delete', documentId: req.params.id, prefix });
    
    res.json({ success: true });
  });

  return router;
};
