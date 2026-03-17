// ============================================
// UPLOAD ROUTES
// Extrahiert aus server.js Zeile 3863-3930
// ============================================
const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');

module.exports = function(deps) {
  const router = express.Router();
  const { 
    optionalAuth, 
    authenticateToken,
    getTenantDocumentDir,
    io, 
    logActivity,
    syncArchiveFolder,
    UPLOADS_DIR
  } = deps;

  // Source Folders die auto-synced werden (vollständige Liste wie im Original)
  const SOURCE_FOLDERS = [
    'eingangsrechnungen', 'ausgangsrechnungen', 'angebote', 'emails', 
    'projekte', 'kontakte', 'darlehen', 'subunternehmer', 'lohnzettel', 'sonstiges'
  ];

  // Multer Storage Configuration
  const storage = multer.diskStorage({
    destination: (req, file, cb) => {
      const type = req.params.type || 'sonstiges';
      const prefix = req.prefix;
      const dir = getTenantDocumentDir(prefix, type);
      cb(null, dir);
    },
    filename: (req, file, cb) => {
      let customName = req.query.customName || req.body?.customName;
      
      if (customName) {
        customName = customName.replace(/[^a-zA-Z0-9äöüÄÖÜß\-_\.]/g, '_');
        const ext = path.extname(file.originalname);
        cb(null, `${customName}${ext}`);
      } else {
        const uniqueName = `${Date.now()}-${uuidv4()}${path.extname(file.originalname)}`;
        cb(null, uniqueName);
      }
    }
  });

  const upload = multer({ 
    storage,
    limits: { fileSize: 50 * 1024 * 1024 },
    fileFilter: (req, file, cb) => {
      const allowedTypes = /pdf|png|jpg|jpeg|gif|doc|docx|xls|xlsx|csv/;
      const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
      cb(null, extname);
    }
  });

  // POST /api/upload/rename - Datei umbenennen (MUSS VOR /:type stehen!)
  router.post('/api/upload/rename', authenticateToken, (req, res) => {
    try {
      const { oldUrl, newFileName, folder } = req.body;
      const prefix = req.prefix;
      const safePrefix = prefix.replace(/[^a-zA-Z0-9_]/g, '').replace(/_$/, '');
      
      if (!oldUrl || !newFileName) {
        return res.status(400).json({ error: 'oldUrl und newFileName erforderlich' });
      }
      
      // Alten Pfad auflösen
      let relativePath = oldUrl;
      if (relativePath.startsWith('http://') || relativePath.startsWith('https://')) {
        const urlMatch = relativePath.match(/\/uploads\/(.+)$/);
        if (urlMatch) relativePath = urlMatch[1];
        else return res.status(400).json({ error: 'Ungültige URL' });
      } else if (relativePath.startsWith('/uploads/')) {
        relativePath = relativePath.replace('/uploads/', '');
      }
      
      const oldPath = path.join(UPLOADS_DIR, relativePath);
      
      if (!fs.existsSync(oldPath)) {
        return res.status(404).json({ error: 'Datei nicht gefunden' });
      }
      
      const oldFileName = path.basename(oldPath);
      
      // Neuen Pfad im gleichen Ordner
      const dirPath = path.dirname(oldPath);
      const safeNewName = newFileName.replace(/[^a-zA-Z0-9äöüÄÖÜß\-_\.]/g, '_');
      const newPath = path.join(dirPath, safeNewName);
      
      // Umbenennen
      fs.renameSync(oldPath, newPath);
      
      // Alte Archiv-Kopie löschen (falls Archiv-Sync bereits gelaufen ist)
      if (folder) {
        const archivePath = path.join(UPLOADS_DIR, safePrefix, 'dokumentenarchiv', folder, oldFileName);
        if (fs.existsSync(archivePath)) {
          fs.unlinkSync(archivePath);
          console.log(`🗑️ Alte Archiv-Kopie gelöscht: ${oldFileName}`);
        }
      }
      
      // Neue URL
      const newRelDir = path.dirname(relativePath);
      const newUrl = `/uploads/${newRelDir}/${safeNewName}`;
      
      console.log(`📝 Datei umbenannt: ${oldFileName} → ${safeNewName}`);
      
      // Archiv-Sync triggern (kopiert umbenannte Datei ins Archiv)
      if (folder && SOURCE_FOLDERS.includes(folder) && syncArchiveFolder) {
        setImmediate(() => {
          syncArchiveFolder(folder, prefix).catch(() => {});
        });
      }
      
      res.json({ success: true, newUrl, newFileName: safeNewName });
    } catch (error) {
      console.error('Rename Fehler:', error);
      res.status(500).json({ error: error.message });
    }
  });

  // POST /api/upload/:type - Single File
  router.post('/api/upload/:type', authenticateToken, upload.single('file'), (req, res) => {
    const prefix = req.prefix;
    const safePrefix = prefix.replace(/[^a-zA-Z0-9_]/g, '').replace(/_$/, '');
    
    if (!req.file) {
      return res.status(400).json({ error: 'Keine Datei hochgeladen' });
    }
    
    const fileUrl = `/uploads/${safePrefix}/${req.params.type}/${req.file.filename}`;
    console.log(`✅ Upload erfolgreich: ${fileUrl}`);
    
    // AUDIT LOG
    if (logActivity) {
      logActivity('upload', req.params.type, {
        filename: req.file.originalname,
        size: req.file.size,
        fileUrl
      }, req.user, prefix);
    }
    
    // Auto-Sync in Dokumentenarchiv
    if (SOURCE_FOLDERS.includes(req.params.type) && syncArchiveFolder) {
      setImmediate(() => {
        syncArchiveFolder(req.params.type, prefix).then(stats => {
          if (stats.copied > 0) {
            io.emit('archive_synced', { folder: req.params.type, stats, prefix });
          }
        });
      });
    }
    
    res.json({ 
      success: true, 
      fileUrl, 
      filename: req.file.filename, 
      originalName: req.file.originalname, 
      size: req.file.size 
    });
  });

  // POST /api/upload/:type/multiple - Multiple Files
  router.post('/api/upload/:type/multiple', authenticateToken, upload.array('files', 10), (req, res) => {
    const prefix = req.prefix;
    const safePrefix = prefix.replace(/[^a-zA-Z0-9_]/g, '').replace(/_$/, '');
    
    if (!req.files || req.files.length === 0) {
      return res.status(400).json({ error: 'Keine Dateien' });
    }
    
    const files = req.files.map(f => ({ 
      fileUrl: `/uploads/${safePrefix}/${req.params.type}/${f.filename}`, 
      filename: f.filename, 
      originalName: f.originalname, 
      size: f.size 
    }));
    
    // AUDIT LOG
    if (logActivity) {
      logActivity('upload_multiple', req.params.type, {
        count: files.length,
        filenames: files.map(f => f.originalName)
      }, req.user, prefix);
    }
    
    // Auto-Sync in Dokumentenarchiv
    if (SOURCE_FOLDERS.includes(req.params.type) && syncArchiveFolder) {
      setImmediate(() => {
        syncArchiveFolder(req.params.type, prefix).then(stats => {
          if (stats.copied > 0) {
            io.emit('archive_synced', { folder: req.params.type, stats, prefix });
          }
        });
      });
    }
    
    res.json({ success: true, files });
  });

  return router;
};
