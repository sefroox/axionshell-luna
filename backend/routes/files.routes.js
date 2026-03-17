// ============================================
// FILES ROUTES
// Datei-Browsing und -Verwaltung
// ============================================
// Enthält:
// - GET /api/files/browse (Dateien durchsuchen)
// - GET /api/files/recent (Letzte Dateien)
// - DELETE /api/files/:folder/:filename (Datei löschen)
// ============================================

const express = require('express');
const path = require('path');
const fs = require('fs');

module.exports = function(deps) {
  const router = express.Router();
  const { 
    authenticateToken,
    UPLOADS_DIR
  } = deps;

  // Ordner-Konfiguration
  const FOLDER_CONFIG = {
    rechnungen: { label: 'Rechnungen', icon: 'file-text', color: 'blue' },
    angebote: { label: 'Angebote', icon: 'file-plus', color: 'green' },
    vertraege: { label: 'Verträge', icon: 'file-signature', color: 'purple' },
    belege: { label: 'Belege', icon: 'receipt', color: 'orange' },
    dokumente: { label: 'Dokumente', icon: 'file', color: 'gray' },
    exporte: { label: 'Exporte', icon: 'download', color: 'teal' },
    dienstvertraege: { label: 'Dienstverträge', icon: 'users', color: 'indigo' },
    lohnzettel: { label: 'Lohnzettel', icon: 'euro', color: 'emerald' },
    sonstiges: { label: 'Sonstiges', icon: 'file', color: 'slate' }
  };


  // ════════════════════════════════════════════
  // GET /api/files/browse
  // Alle Dateien aus Upload-Ordnern scannen
  // ════════════════════════════════════════════
  router.get('/api/files/browse', authenticateToken, async (req, res) => {
    try {
      const { folder, search } = req.query; const prefix = req.prefix;
      const safePrefix = prefix.replace(/[^a-zA-Z0-9_]/g, '').replace(/_$/, '');
      const result = { folders: [], files: [], stats: { totalFiles: 0, totalSize: 0, byFolder: {} } };
      
      const foldersToScan = folder ? [folder] : Object.keys(FOLDER_CONFIG);
      
      for (const folderName of foldersToScan) {
        const folderPath = path.join(UPLOADS_DIR, safePrefix, folderName);
        const config = FOLDER_CONFIG[folderName] || { label: folderName, icon: 'folder', color: 'slate' };
        
        if (!fs.existsSync(folderPath)) {
          fs.mkdirSync(folderPath, { recursive: true });
        }
        
        const files = fs.readdirSync(folderPath);
        const folderFiles = [];
        let folderSize = 0;
        
        for (const fileName of files) {
          const filePath = path.join(folderPath, fileName);
          try {
            const stat = fs.statSync(filePath);
            if (stat.isFile()) {
              // Search filter
              if (search && !fileName.toLowerCase().includes(search.toLowerCase())) {
                continue;
              }
              
              const fileInfo = {
                name: fileName,
                folder: folderName,
                path: `/uploads/${safePrefix}/${folderName}/${fileName}`,
                size: stat.size,
                modified: stat.mtime,
                created: stat.birthtime,
                extension: path.extname(fileName).toLowerCase().slice(1)
              };
              
              folderFiles.push(fileInfo);
              folderSize += stat.size;
              result.stats.totalFiles++;
              result.stats.totalSize += stat.size;
            }
          } catch (e) {
            // Skip files with errors
          }
        }
        
        result.folders.push({
          name: folderName,
          ...config,
          fileCount: folderFiles.length,
          size: folderSize
        });
        
        result.files.push(...folderFiles);
        result.stats.byFolder[folderName] = { count: folderFiles.length, size: folderSize };
      }
      
      // Sort by modified date
      result.files.sort((a, b) => new Date(b.modified) - new Date(a.modified));
      
      res.json(result);
    } catch (error) {
      console.error('Files Browse Error:', error);
      res.status(500).json({ error: error.message });
    }
  });


  // ════════════════════════════════════════════
  // GET /api/files/recent
  // Letzte N Dateien
  // ════════════════════════════════════════════
  router.get('/api/files/recent', authenticateToken, async (req, res) => {
    try {
      const limit = parseInt(req.query.limit) || 20;
      const prefix = req.prefix;
      const safePrefix = prefix.replace(/[^a-zA-Z0-9_]/g, '').replace(/_$/, '');
      const allFiles = [];
      
      for (const folderName of Object.keys(FOLDER_CONFIG)) {
        const folderPath = path.join(UPLOADS_DIR, safePrefix, folderName);
        
        if (!fs.existsSync(folderPath)) continue;
        
        const files = fs.readdirSync(folderPath);
        
        for (const fileName of files) {
          const filePath = path.join(folderPath, fileName);
          try {
            const stat = fs.statSync(filePath);
            if (stat.isFile()) {
              allFiles.push({
                name: fileName,
                folder: folderName,
                path: `/uploads/${safePrefix}/${folderName}/${fileName}`,
                size: stat.size,
                modified: stat.mtime,
                extension: path.extname(fileName).toLowerCase().slice(1)
              });
            }
          } catch (e) {
            // Skip
          }
        }
      }
      
      // Sort by modified, take limit
      allFiles.sort((a, b) => new Date(b.modified) - new Date(a.modified));
      res.json(allFiles.slice(0, limit));
      
    } catch (error) {
      console.error('Files Recent Error:', error);
      res.status(500).json({ error: error.message });
    }
  });

  // ════════════════════════════════════════════
  // DELETE /api/files/:folder/:filename
  // Datei löschen
  // ════════════════════════════════════════════
  router.delete('/api/files/:folder/:filename', authenticateToken, async (req, res) => {
    try {
      const { folder, filename } = req.params;
      const prefix = req.prefix;
      const safePrefix = prefix.replace(/[^a-zA-Z0-9_]/g, '').replace(/_$/, '');
      const safeFolder = path.basename(folder);
      const safeFilename = path.basename(filename);
      const filePath = path.join(UPLOADS_DIR, safePrefix, safeFolder, safeFilename);
      
      // Path Traversal Schutz
      if (!filePath.startsWith(path.resolve(UPLOADS_DIR))) {
        return res.status(403).json({ error: 'Zugriff verweigert' });
      }
      
      if (!fs.existsSync(filePath)) {
        return res.status(404).json({ error: 'Datei nicht gefunden' });
      }
      
      fs.unlinkSync(filePath);
      console.log(`🗑️ Datei gelöscht: ${filePath}`);
      
      res.json({ success: true, deleted: filename });
      
    } catch (error) {
      console.error('File Delete Error:', error);
      res.status(500).json({ error: error.message });
    }
  });

  console.log('  ✓ Files Routes (3 Endpunkte)');
  return router;
};
