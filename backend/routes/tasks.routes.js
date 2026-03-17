// ============================================
// TASKS ROUTES
// Extrahiert aus server.js Zeile 2459
// ============================================
const express = require('express');

module.exports = function(deps) {
  const router = express.Router();
  const { createTenantCrudRoutes } = deps;

  createTenantCrudRoutes(router, '/api/tasks', 'tasks', { 
    socketType: 'task',
    auditModule: 'tasks'
  });

  return router;
};
