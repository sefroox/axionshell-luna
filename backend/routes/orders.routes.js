// ============================================
// ORDERS ROUTES
// ============================================
const express = require('express');

module.exports = function(deps) {
  const router = express.Router();
  const { createTenantCrudRoutes } = deps;

  createTenantCrudRoutes(router, '/api/orders', 'orders', { 
    socketType: 'order',
    autoNumber: 'order',
    createdBy: true,
    auditModule: 'orders'
  });

  return router;
};
