const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');

module.exports = function(deps) {
  const router = express.Router();
  const { authenticateToken, getTenantDb, io, GEMINI_API_KEY, UPLOADS_DIR } = deps;

  // Logo Upload Storage
  const logoUpload = multer({
    storage: multer.diskStorage({
      destination: (req, file, cb) => {
        const prefix = req.prefix || 'default';
        const safePrefix = prefix.replace(/[^a-zA-Z0-9_]/g, '').replace(/_$/, '');
        const logoDir = path.join(UPLOADS_DIR, safePrefix, 'logo');
        if (!fs.existsSync(logoDir)) fs.mkdirSync(logoDir, { recursive: true });
        cb(null, logoDir);
      },
      filename: (req, file, cb) => {
        const ext = path.extname(file.originalname).toLowerCase() || '.png';
        cb(null, 'firmenlogo' + ext);
      }
    }),
    limits: { fileSize: 5 * 1024 * 1024 }, // 5MB max
    fileFilter: (req, file, cb) => {
      const allowed = ['.png', '.jpg', '.jpeg', '.svg', '.webp'];
      const ext = path.extname(file.originalname).toLowerCase();
      cb(null, allowed.includes(ext));
    }
  });

  // POST /api/settings/logo — Logo hochladen
  router.post('/api/settings/logo', authenticateToken, logoUpload.single('logo'), (req, res) => {
    try {
      if (!req.file) return res.status(400).json({ error: 'Keine Datei hochgeladen' });
      
      const prefix = req.prefix || 'default';
      const safePrefix = prefix.replace(/[^a-zA-Z0-9_]/g, '').replace(/_$/, '');
      const logoUrl = `/uploads/${safePrefix}/logo/${req.file.filename}`;
      
      // Settings aktualisieren: nur Pfad speichern
      const settingsDb = getTenantDb('settings', prefix);
      const current = settingsDb.get() || {};
      // Altes base64-Logo aus Settings entfernen falls vorhanden
      const updated = settingsDb.set({ ...current, logo: logoUrl, logoUrl: logoUrl });
      
      console.log(`📷 Logo gespeichert: ${logoUrl} (${Math.round(req.file.size / 1024)}KB)`);
      io.emit('data_updated', { type: 'settings', action: 'update', data: updated, prefix });
      
      res.json({ success: true, logoUrl, size: req.file.size });
    } catch (error) {
      console.error('Logo Upload Fehler:', error);
      res.status(500).json({ error: error.message });
    }
  });

  // DELETE /api/settings/logo — Logo löschen
  router.delete('/api/settings/logo', authenticateToken, (req, res) => {
    try {
      const prefix = req.prefix || 'default';
      const safePrefix = prefix.replace(/[^a-zA-Z0-9_]/g, '').replace(/_$/, '');
      const logoDir = path.join(UPLOADS_DIR, safePrefix, 'logo');
      
      // Alle Logo-Dateien löschen
      if (fs.existsSync(logoDir)) {
        fs.readdirSync(logoDir).forEach(f => fs.unlinkSync(path.join(logoDir, f)));
      }
      
      // Settings aktualisieren
      const settingsDb = getTenantDb('settings', prefix);
      const current = settingsDb.get() || {};
      const updated = settingsDb.set({ ...current, logo: '', logoUrl: '' });
      
      io.emit('data_updated', { type: 'settings', action: 'update', data: updated, prefix });
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });

  // GET /api/settings
  router.get('/api/settings', authenticateToken, (req, res) => {
    const prefix = req.prefix;
    const settingsDb = getTenantDb('settings', prefix);
    const settings = settingsDb.get();
    // Use GEMINI_API_KEY as fallback if aiApiKey is empty
    if (!settings.aiApiKey && GEMINI_API_KEY) {
      settings.aiApiKey = GEMINI_API_KEY;
    }
    res.json(settings);
  });

  // PUT /api/settings
  router.put('/api/settings', authenticateToken, (req, res) => {
    const settingsData = { ...req.body }; delete settingsData.prefix; const prefix = req.prefix;
    const settingsDb = getTenantDb('settings', prefix);
    const updated = settingsDb.set(settingsData);
    io.emit('data_updated', { type: 'settings', action: 'update', data: updated, prefix });
    res.json(updated);
  });

  console.log('  ✓ Settings Routes (4 Endpunkte inkl. Logo Upload)');
  return router;
};
