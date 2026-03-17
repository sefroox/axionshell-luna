// ============================================
// PAYROLL ROUTES
// Extrahiert aus server.js Zeile 2661-2663
// ============================================
const express = require('express');

module.exports = function(deps) {
  const router = express.Router();
  const { createTenantCrudRoutes } = deps;

  // CRUD Routes
  createTenantCrudRoutes(router, '/api/employees', 'employees', { 
    socketType: 'employee',
    auditModule: 'payroll'
  });
  
  createTenantCrudRoutes(router, '/api/payslips', 'payslips', { 
    socketType: 'payslip',
    auditModule: 'payroll'
  });
  
  createTenantCrudRoutes(router, '/api/payroll-payments', 'payrollPayments', { 
    socketType: 'payroll_payment',
    auditModule: 'payroll'
  });

  return router;
};
