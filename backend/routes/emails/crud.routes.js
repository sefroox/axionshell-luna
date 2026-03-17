// ============================================
// EMAILS CRUD ROUTES
// Extrahiert aus server.js Zeile 9151-9450
// ============================================
const express = require('express');

module.exports = function(deps) {
  const router = express.Router();
  const { 
    authenticateToken,
    getEmailDb,
    getSettingsDb,
    io
  } = deps;

  // GET /api/emails/stats - Statistiken (MUSS VOR /:id sein!)
  router.get('/api/emails/stats', authenticateToken, (req, res) => {
    const prefix = req.prefix;
    const emailDb = getEmailDb(prefix);
    const allEmails = emailDb.getAll();
    
    const stats = {
      total: allEmails.length,
      unread: allEmails.filter(e => !e.isRead).length,
      starred: allEmails.filter(e => e.isStarred).length,
      byFolder: {},
      byFlag: {}
    };
    
    allEmails.forEach(e => {
      const folder = e.folder || 'inbox';
      stats.byFolder[folder] = (stats.byFolder[folder] || 0) + 1;
      
      if (e.flag && e.flag !== 'none') {
        stats.byFlag[e.flag] = (stats.byFlag[e.flag] || 0) + 1;
      }
    });
    
    res.json(stats);
  });

  // DELETE /api/emails/clear-all - Alle Emails löschen (MUSS VOR /:id sein!)
  router.delete('/api/emails/clear-all', authenticateToken, (req, res) => {
    const prefix = req.prefix;
    const emailDb = getEmailDb(prefix);
    const all = emailDb.getAll();
    let deleted = 0;
    
    all.forEach(email => {
      if (emailDb.delete(email.id)) deleted++;
    });
    
    io.emit('data_change', { type: 'email', action: 'clear_all' });
    res.json({ success: true, deleted });
  });

  // POST /api/emails/bulk - Bulk-Operationen (MUSS VOR /:id sein!)
  router.post('/api/emails/bulk', authenticateToken, async (req, res) => {
    const { ids, action, data } = req.body; const prefix = req.prefix;
    const emailDb = getEmailDb(prefix);
    const results = [];
    
    for (const id of ids) {
      let updated;
      
      switch (action) {
        case 'move':
          updated = emailDb.update(id, { folder: data.folder });
          break;
        case 'markRead':
          updated = emailDb.update(id, { isRead: true });
          break;
        case 'markUnread':
          updated = emailDb.update(id, { isRead: false });
          break;
        case 'star':
          updated = emailDb.update(id, { isStarred: true });
          break;
        case 'unstar':
          updated = emailDb.update(id, { isStarred: false });
          break;
        case 'flag':
          updated = emailDb.update(id, { flag: data.flag });
          break;
        case 'delete':
          const email = emailDb.getById(id);
          if (email && email.folder === 'trash') {
            emailDb.delete(id);
            updated = { id, deleted: true };
          } else if (email) {
            updated = emailDb.update(id, { folder: 'trash' });
          }
          break;
      }
      
      if (updated) results.push(updated);
    }
    
    io.emit('data_change', { type: 'email', action: 'bulk_update', count: results.length });
    res.json({ success: true, updated: results.length, results });
  });

  // GET /api/emails - Liste mit Filter
  router.get('/api/emails', authenticateToken, (req, res) => {
    const { folder = 'inbox', accountId } = req.query; const prefix = req.prefix;
    const emailDb = getEmailDb(prefix);
    const allEmails = emailDb.getAll();
    
    // Filter nach Folder
    let emails = allEmails.filter(e => {
      const emailFolder = e.folder || 'inbox';
      return emailFolder === folder;
    });
    
    // Filter nach accountId
    if (accountId && accountId !== 'all') {
      emails = emails.filter(e => 
        e.accountId === accountId || 
        e.accountEmail === accountId
      );
    }
    
    // Sort by date descending
    emails.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    res.json(emails);
  });

  // GET /api/emails/:id - Einzelne Email
  router.get('/api/emails/:id', authenticateToken, (req, res) => {
    const prefix = req.prefix;
    const emailDb = getEmailDb(prefix);
    const email = emailDb.getById(req.params.id);
    if (email) {
      res.json(email);
    } else {
      res.status(404).json({ error: 'E-Mail nicht gefunden' });
    }
  });

  // POST /api/emails - Email erstellen/speichern
  router.post('/api/emails', authenticateToken, (req, res) => {
    const email = req.body;
    if (!email.id) email.id = `email_${Date.now()}`;
    if (!email.folder) email.folder = 'inbox';
    if (!email.status) email.status = 'new';
    
    const prefix = req.prefix;
    const emailDb = getEmailDb(prefix);
    
    // Check if email already exists
    const existing = emailDb.getAll().find(e => 
      e.messageId === email.messageId || 
      (e.senderEmail === email.senderEmail && e.subject === email.subject && e.date === email.date)
    );
    
    if (existing) {
      console.log(`📧 E-Mail existiert bereits: ${existing.id}`);
      res.json(existing);
    } else {
      const created = emailDb.create(email);
      io.emit('data_change', { type: 'email', action: 'create', data: created });
      res.json(created);
    }
  });

  // PUT /api/emails/:id - Email aktualisieren
  router.put('/api/emails/:id', authenticateToken, async (req, res) => {
    const prefix = req.prefix;
    const emailDb = getEmailDb(prefix);
    const email = emailDb.getById(req.params.id);
    
    if (!email) {
      return res.status(404).json({ error: 'E-Mail nicht gefunden' });
    }
    
    const updates = req.body;
    const updated = emailDb.update(req.params.id, updates);
    
    if (updated) {
      io.emit('data_change', { type: 'email', action: 'update', data: updated });
      res.json(updated);
    } else {
      res.status(404).json({ error: 'E-Mail nicht gefunden' });
    }
  });

  // DELETE /api/emails/:id - Email löschen (in Papierkorb oder endgültig)
  router.delete('/api/emails/:id', authenticateToken, async (req, res) => {
    const prefix = req.prefix;
    const emailDb = getEmailDb(prefix);
    const email = emailDb.getById(req.params.id);
    
    if (!email) {
      return res.status(404).json({ error: 'E-Mail nicht gefunden' });
    }
    
    const emailFolder = email.folder || 'inbox';
    
    if (emailFolder === 'trash') {
      // Endgültig löschen
      emailDb.delete(req.params.id);
      io.emit('data_change', { type: 'email', action: 'delete', data: { id: req.params.id } });
      res.json({ success: true, permanent: true });
    } else {
      // In Papierkorb verschieben
      emailDb.update(req.params.id, { folder: 'trash' });
      io.emit('data_change', { type: 'email', action: 'update', data: { ...email, folder: 'trash' } });
      res.json({ success: true, moved: 'trash' });
    }
  });

  return router;
};
