// ============================================
// INVOICES ROUTES - HAUPT-EXPORT
// ============================================
const express = require('express');

module.exports = function(deps) {
  const router = express.Router();
  
  // Incoming Invoices
  router.use(require('./incoming.routes')(deps));
  
  // Outgoing Invoices
  router.use(require('./outgoing.routes')(deps));
  
  return router;
};
