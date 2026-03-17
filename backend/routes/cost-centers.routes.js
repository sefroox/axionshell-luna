// ============================================
// COST CENTERS ROUTES
// Extrahiert aus server.js Zeile 1616
// ============================================
const express = require('express');

module.exports = function(deps) {
  const router = express.Router();
  const { createTenantCrudRoutes } = deps;

  createTenantCrudRoutes(router, '/api/cost-centers', 'costCenters', { 
    socketType: 'cost_center',
    auditModule: 'cost_centers'
  });

  return router;
};
