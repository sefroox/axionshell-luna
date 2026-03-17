// ============================================
// SERVICES ROUTES
// Extrahiert aus server.js Zeile 2460
// ============================================
const express = require('express');

module.exports = function(deps) {
  const router = express.Router();
  const { createTenantCrudRoutes } = deps;

  // Validierung für Dienstleistungen
  const validateService = (data, action) => {
    const errors = [];
    
    if (!data.title || data.title.trim() === '') {
      errors.push('title (Name der Dienstleistung) ist erforderlich');
    }
    if (typeof data.unitPrice !== 'number' || data.unitPrice <= 0) {
      errors.push('unitPrice muss eine Zahl > 0 sein');
    }
    
    if (errors.length > 0) {
      return { 
        valid: false, 
        error: errors.join('; '),
        requiredFields: ['title', 'unitPrice']
      };
    }
    
    return { valid: true };
  };

  createTenantCrudRoutes(router, '/api/services', 'services', { 
    socketType: 'service',
    auditModule: 'services',
    validate: validateService
  });

  return router;
};
