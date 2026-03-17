// ============================================
// USERS ROUTES
// Extrahiert aus server.js Zeile 1244-1286, 806-850
// ============================================
const express = require('express');
const bcrypt = require('bcryptjs');

module.exports = function(deps) {
  const router = express.Router();
  const { db, io, authenticateToken, generateApiKey } = deps;

  // GET /api/users - Alle User (ohne Passwörter)
  router.get('/api/users', authenticateToken, (req, res) => {
    const users = db.users.getAll().map(u => ({ ...u, password: undefined }));
    res.json(users);
  });

  // POST /api/users - Neuen User erstellen
  router.post('/api/users', authenticateToken, (req, res) => {
    const data = { ...req.body };
    if (data.password) {
      data.password = bcrypt.hashSync(data.password, 10);
    }
    const user = db.users.create(data);
    io.emit('data_updated', { type: 'user', action: 'create', data: { ...user, password: undefined } });
    res.json({ ...user, password: undefined });
  });

  // PUT /api/users/:id - User aktualisieren
  router.put('/api/users/:id', authenticateToken, (req, res) => {
    const data = { ...req.body };
    if (data.password && data.password.length > 0) {
      data.password = bcrypt.hashSync(data.password, 10);
    } else {
      const existingUser = db.users.getById(req.params.id);
      if (existingUser) {
        data.password = existingUser.password;
      }
    }
    const updated = db.users.update(req.params.id, data);
    if (updated) {
      io.emit('data_updated', { type: 'user', action: 'update', data: { ...updated, password: undefined } });
      res.json({ ...updated, password: undefined });
    } else {
      res.status(404).json({ error: 'Benutzer nicht gefunden' });
    }
  });

  // DELETE /api/users/:id
  router.delete('/api/users/:id', authenticateToken, (req, res) => {
    db.users.delete(req.params.id);
    io.emit('data_updated', { type: 'user', action: 'delete', data: { id: req.params.id } });
    res.json({ success: true });
  });

  // POST /api/users/:id/generate-api-key
  router.post('/api/users/:id/generate-api-key', authenticateToken, (req, res) => {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Nur Admins können API-Keys generieren' });
    }
    
    const user = db.users.getById(req.params.id);
    if (!user) {
      return res.status(404).json({ error: 'Benutzer nicht gefunden' });
    }
    
    const newApiKey = generateApiKey();
    db.users.update(req.params.id, { 
      apiKey: newApiKey, 
      apiKeyActive: true,
      apiKeyCreated: new Date().toISOString(),
      isApiUser: true,
      // IP-Bindung zurücksetzen bei Key-Roll
      registeredIP: null,
      allowedIPs: []
    });
    
    console.log(`🔑 API-Key generiert für User: ${user.name}`);
    res.json({ 
      success: true, 
      apiKey: newApiKey,
      message: 'API-Key wurde generiert. Speichere ihn sicher - er wird nicht mehr angezeigt!'
    });
  });

  // POST /api/users/:id/revoke-api-key
  router.post('/api/users/:id/revoke-api-key', authenticateToken, (req, res) => {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Nur Admins können API-Keys deaktivieren' });
    }
    
    const user = db.users.getById(req.params.id);
    if (!user) {
      return res.status(404).json({ error: 'Benutzer nicht gefunden' });
    }
    
    db.users.update(req.params.id, { apiKeyActive: false });
    console.log(`🚫 API-Key deaktiviert für User: ${user.name}`);
    res.json({ success: true, message: 'API-Key wurde deaktiviert' });
  });

  return router;
};
