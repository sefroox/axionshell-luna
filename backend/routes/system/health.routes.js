// ============================================
// SYSTEM HEALTH ROUTES
// Extrahiert aus server.js Zeile 6739-6745
// ============================================
const express = require('express');

module.exports = function(deps) {
  const router = express.Router();

  // GET /api/status
  router.get('/api/status', (req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString(), version: '1.0.0' });
  });

  // GET /api/health
  router.get('/api/health', (req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  return router;
};
