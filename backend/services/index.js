// ============================================
// SERVICES MODUL - HAUPT-EXPORT
// ============================================

const ai = require('./ai');
const createCrudService = require('./crud.service');
const createFileOperationsService = require('./file-operations.service');

module.exports = {
  ai,
  createCrudService,
  createFileOperationsService
};
