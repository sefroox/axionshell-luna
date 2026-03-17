// ============================================
// CATEGORIES ROUTES
// Extrahiert aus server.js Zeile 3338-3348
// ============================================
const express = require('express');
const { v4: uuidv4 } = require('uuid');

module.exports = function(deps) {
  const router = express.Router();
  const { authenticateToken, getTenantDb, io } = deps;

  // GET /api/categories
  router.get('/api/categories', authenticateToken, (req, res) => {
    const prefix = req.prefix;
    const categoriesDb = getTenantDb('categories', prefix);
    res.json(categoriesDb.getAll());
  });

  // POST /api/categories
  router.post('/api/categories', authenticateToken, (req, res) => {
    const prefix = req.prefix;
    const categoriesDb = getTenantDb('categories', prefix);
    const item = categoriesDb.create({ id: uuidv4(), name: req.body.name });
    io.emit('data_updated', { type: 'category', action: 'create', data: item, prefix });
    res.json(item);
  });

  // DELETE /api/categories/:id
  router.delete('/api/categories/:id', authenticateToken, (req, res) => {
    const prefix = req.prefix;
    const categoriesDb = getTenantDb('categories', prefix);
    categoriesDb.delete(req.params.id);
    io.emit('data_updated', { type: 'category', action: 'delete', data: { id: req.params.id }, prefix });
    res.json({ success: true });
  });

  return router;
};
