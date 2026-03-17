// ============================================
// AUDIT LOGS & DOWNLOAD ROUTES
// ============================================
// Enthält:
// - DELETE /api/audit-logs/clear/all
// - GET /api/backup/info
// - GET /download (Desktop App Seite)
// - GET /api/download/list
// - GET /api/download/:filename
// ============================================

const express = require('express');
const path = require('path');
const fs = require('fs');

module.exports = function(deps) {
  const router = express.Router();
  const { 
    authenticateToken,
    db,
    getTenantDb,
    io,
    DATA_DIR,
    UPLOADS_DIR
  } = deps;

  const RELEASES_DIR = path.join(__dirname, '..', 'releases');

  // ════════════════════════════════════════════
  // DELETE /api/audit-logs/clear/all
  // Audit-Log komplett leeren (nur Admin)
  // ════════════════════════════════════════════
  router.delete('/api/audit-logs/clear/all', authenticateToken, (req, res) => {
    try {
      const user = db.users.getById(req.user.id);
      if (!user || user.role !== 'admin') {
        return res.status(403).json({ error: 'Nur Administratoren dürfen das Audit-Log leeren' });
      }
      
      const prefix = req.prefix;
      const auditDb = getTenantDb('auditLogs', prefix);
      
      const allLogs = auditDb.getAll();
      allLogs.forEach(log => auditDb.delete(log.id));
      
      io.emit('data_updated', { type: 'audit_log', action: 'clear', data: {}, prefix });
      
      console.log(`🗑️ Audit-Log geleert von ${user.name} (${allLogs.length} Einträge)`);
      
      res.json({ success: true, deleted: allLogs.length });
    } catch (error) {
      console.error('❌ Fehler beim Leeren des Audit-Logs:', error);
      res.status(500).json({ error: error.message });
    }
  });

  // ════════════════════════════════════════════
  // GET /api/backup/info
  // Backup-Informationen abrufen
  // ════════════════════════════════════════════
  router.get('/api/backup/info', authenticateToken, (req, res) => {
    try {
      const dataFiles = fs.readdirSync(DATA_DIR).filter(f => f.endsWith('.json'));
      const dataInfo = dataFiles.map(file => {
        const filePath = path.join(DATA_DIR, file);
        const stat = fs.statSync(filePath);
        return { name: file, size: stat.size, modified: stat.mtime };
      });
      
      let uploadCount = 0;
      let uploadSize = 0;
      const countUploads = (dir) => {
        if (!fs.existsSync(dir)) return;
        const items = fs.readdirSync(dir);
        for (const item of items) {
          const fullPath = path.join(dir, item);
          const stat = fs.statSync(fullPath);
          if (stat.isDirectory()) {
            countUploads(fullPath);
          } else {
            uploadCount++;
            uploadSize += stat.size;
          }
        }
      };
      countUploads(UPLOADS_DIR);
      
      res.json({
        dataFiles: dataInfo,
        totalDataFiles: dataFiles.length,
        totalDataSize: dataInfo.reduce((sum, f) => sum + f.size, 0),
        uploads: { count: uploadCount, size: uploadSize }
      });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });


  // ════════════════════════════════════════════
  // GET /download
  // Desktop App Download-Seite
  // ════════════════════════════════════════════
  router.get('/download', (req, res) => {
    res.send(`
      <!DOCTYPE html>
      <html lang="de">
      <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>AxionShell Download</title>
        <style>
          * { margin: 0; padding: 0; box-sizing: border-box; }
          body { font-family: system-ui, -apple-system, sans-serif; background: linear-gradient(135deg, #1e3a5f 0%, #0d1b2a 100%); min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 20px; }
          .container { background: white; border-radius: 16px; padding: 40px; max-width: 500px; width: 100%; box-shadow: 0 25px 50px -12px rgba(0,0,0,0.25); text-align: center; }
          h1 { color: #1e3a5f; margin-bottom: 10px; font-size: 28px; }
          .subtitle { color: #64748b; margin-bottom: 30px; }
          .download-btn { display: inline-block; background: linear-gradient(135deg, #3b82f6 0%, #1d4ed8 100%); color: white; padding: 16px 32px; border-radius: 12px; text-decoration: none; font-weight: 600; font-size: 18px; transition: transform 0.2s, box-shadow 0.2s; }
          .download-btn:hover { transform: translateY(-2px); box-shadow: 0 10px 20px rgba(59,130,246,0.3); }
          .info { margin-top: 30px; padding-top: 20px; border-top: 1px solid #e2e8f0; color: #64748b; font-size: 14px; }
        </style>
      </head>
      <body>
        <div class="container">
          <h1>🚀 AxionShell</h1>
          <p class="subtitle">Desktop App für Windows</p>
          <a href="/api/download/list" class="download-btn">📥 Downloads anzeigen</a>
          <div class="info">
            <p>Windows 10/11 erforderlich</p>
          </div>
        </div>
      </body>
      </html>
    `);
  });

  // ════════════════════════════════════════════
  // GET /api/download/list
  // Verfügbare Downloads auflisten
  // ════════════════════════════════════════════
  router.get('/api/download/list', authenticateToken, (req, res) => {
    try {
      if (!fs.existsSync(RELEASES_DIR)) {
        fs.mkdirSync(RELEASES_DIR, { recursive: true });
        return res.json({ files: [] });
      }
      
      const files = fs.readdirSync(RELEASES_DIR)
        .filter(f => f.endsWith('.exe'))
        .map(f => {
          const stats = fs.statSync(path.join(RELEASES_DIR, f));
          return {
            name: f,
            size: stats.size,
            sizeFormatted: (stats.size / 1024 / 1024).toFixed(2) + ' MB',
            created: stats.birthtime
          };
        })
        .sort((a, b) => b.created - a.created);
      
      res.json({ files });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });

  // ════════════════════════════════════════════
  // GET /api/download/:filename
  // Datei herunterladen
  // ════════════════════════════════════════════
  router.get('/api/download/:filename', authenticateToken, (req, res) => {
    try {
      const filename = path.basename(req.params.filename);
      const filePath = path.join(RELEASES_DIR, filename);
      
      if (!fs.existsSync(filePath)) {
        return res.status(404).json({ error: 'Datei nicht gefunden' });
      }
      
      if (!filename.endsWith('.exe')) {
        return res.status(403).json({ error: 'Nicht erlaubt' });
      }
      
      res.download(filePath, filename);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });

  console.log('  ✓ Audit & Download Routes (5 Endpunkte)');
  return router;
};
