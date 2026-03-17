// ============================================
// EMAILS ROUTES - HAUPT-EXPORT
// ============================================
const express = require('express');

module.exports = function(deps) {
  const router = express.Router();
  
  // Search muss VOR CRUD kommen (wegen /api/emails/search vs /api/emails/:id)
  router.use(require('./search.routes')(deps));
  
  // CRUD Routes
  router.use(require('./crud.routes')(deps));
  
  // IMAP Routes (test, send, list-folders)
  router.use(require('./imap.routes')(deps));
  
  // Sync Routes (fetch, sync-archive, archive, sync)
  router.use(require('./sync.routes')(deps));
  
  return router;
};
