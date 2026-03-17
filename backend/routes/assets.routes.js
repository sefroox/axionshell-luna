// ============================================
// ASSETS ROUTES
// Anlagenverzeichnis mit Foto-Upload
// ============================================
const express = require('express');
const path = require('path');
const fs = require('fs');

module.exports = function(deps) {
  const router = express.Router();
  const { 
    authenticateToken,
    getTenantDb,
    io,
    UPLOADS_DIR,
    createTenantCrudRoutes
  } = deps;

  // CRUD für Assets
  createTenantCrudRoutes(router, '/api/assets', 'assets', { 
    socketType: 'asset',
    auditModule: 'assets'
  });

  // ════════════════════════════════════════════
  // POST /api/assets/:id/photos
  // Foto zu einer Anlage hochladen
  // ════════════════════════════════════════════
  router.post('/api/assets/:id/photos', authenticateToken, async (req, res) => {
    try {
      const prefix = req.prefix;
      const { id } = req.params;
      const { filename, file_base64 } = req.body;
      
      const db = getTenantDb('assets', prefix);
      const asset = db.getById(id);
      
      if (!asset) {
        return res.status(404).json({ error: 'Anlage nicht gefunden' });
      }
      
      if (!file_base64 || !filename) {
        return res.status(400).json({ error: 'filename und file_base64 erforderlich' });
      }
      
      const safePrefix = prefix.replace(/[^a-zA-Z0-9_]/g, '').replace(/_$/, '');
      const assetDir = path.join(UPLOADS_DIR, safePrefix, 'assets', id);
      
      // Ordner erstellen
      if (!fs.existsSync(assetDir)) {
        fs.mkdirSync(assetDir, { recursive: true });
      }
      
      // Eindeutiger Dateiname
      const ext = path.extname(filename);
      const baseName = path.basename(filename, ext);
      const timestamp = Date.now();
      const finalFilename = `${baseName}_${timestamp}${ext}`;
      const filePath = path.join(assetDir, finalFilename);
      
      // Datei speichern
      const fileBuffer = Buffer.from(file_base64, 'base64');
      fs.writeFileSync(filePath, fileBuffer);
      
      const relativePath = `/uploads/${safePrefix}/assets/${id}/${finalFilename}`;
      
      // Asset aktualisieren
      const photos = asset.photos || [];
      photos.push(relativePath);
      db.update(id, { photos });
      
      io.emit('data_change', { type: 'asset', action: 'update', data: { id, photos } });
      
      res.json({ 
        success: true, 
        path: relativePath,
        photoCount: photos.length
      });
      
    } catch (error) {
      console.error('❌ Asset-Foto Upload Fehler:', error);
      res.status(500).json({ error: error.message });
    }
  });

  // ════════════════════════════════════════════
  // DELETE /api/assets/:id/photos
  // Foto von einer Anlage löschen
  // ════════════════════════════════════════════
  router.delete('/api/assets/:id/photos', authenticateToken, async (req, res) => {
    try {
      const prefix = req.prefix;
      const { id } = req.params;
      const { photo_path } = req.body;
      
      const db = getTenantDb('assets', prefix);
      const asset = db.getById(id);
      
      if (!asset) {
        return res.status(404).json({ error: 'Anlage nicht gefunden' });
      }
      
      if (!photo_path) {
        return res.status(400).json({ error: 'photo_path erforderlich' });
      }
      
      if (!asset.photos || !asset.photos.includes(photo_path)) {
        return res.status(404).json({ error: 'Foto nicht gefunden' });
      }
      
      // Datei löschen
      const fullPath = path.join(UPLOADS_DIR, photo_path.replace('/uploads/', ''));
      if (fs.existsSync(fullPath)) {
        fs.unlinkSync(fullPath);
      }
      
      // Asset aktualisieren
      const photos = asset.photos.filter(p => p !== photo_path);
      db.update(id, { photos });
      
      io.emit('data_change', { type: 'asset', action: 'update', data: { id, photos } });
      
      res.json({ 
        success: true, 
        photoCount: photos.length
      });
      
    } catch (error) {
      console.error('❌ Asset-Foto Lösch Fehler:', error);
      res.status(500).json({ error: error.message });
    }
  });

  // ════════════════════════════════════════════
  // GET /api/assets/:id/photos
  // Alle Fotos einer Anlage
  // ════════════════════════════════════════════
  router.get('/api/assets/:id/photos', authenticateToken, async (req, res) => {
    try {
      const prefix = req.prefix;
      const { id } = req.params;
      
      const db = getTenantDb('assets', prefix);
      const asset = db.getById(id);
      
      if (!asset) {
        return res.status(404).json({ error: 'Anlage nicht gefunden' });
      }
      
      res.json({ 
        assetId: id,
        assetName: asset.name,
        photos: asset.photos || [],
        photoCount: (asset.photos || []).length
      });
      
    } catch (error) {
      console.error('❌ Asset-Foto Abruf Fehler:', error);
      res.status(500).json({ error: error.message });
    }
  });

  return router;
};
