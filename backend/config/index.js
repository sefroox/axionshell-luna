// ============================================
// ZENTRALE KONFIGURATION - HAUPT-EXPORT
// Kombiniert alle Config-Module
// ============================================

// dotenv MUSS als erstes geladen werden
require('dotenv').config();

const app = require('./app.config');
const paths = require('./paths.config');
const cors = require('./cors.config');
const apiKeys = require('./api-keys.config');

module.exports = {
  // App-Einstellungen
  app,
  
  // Pfade
  paths,
  
  // CORS
  cors,
  
  // API-Keys
  apiKeys,
  
  // ═══════════════════════════════════════════════════════════
  // DIREKTER ZUGRIFF (für Rückwärtskompatibilität mit server.js)
  // ═══════════════════════════════════════════════════════════
  
  // Aus app.config
  get PORT() { return app.port; },
  
  // Aus paths.config
  get DATA_DIR() { return paths.DATA_DIR; },
  get UPLOADS_DIR() { return paths.UPLOADS_DIR; },
  get DOCUMENT_TYPES() { return paths.DOCUMENT_TYPES; },
  get ARCHIVE_SUBFOLDERS() { return paths.ARCHIVE_SUBFOLDERS; },
  
  // Aus api-keys.config
  get JWT_SECRET() { return apiKeys.JWT_SECRET; },
  get GEMINI_API_KEY() { return apiKeys.GEMINI_API_KEY; },
  get LUNA_API_KEY() { return apiKeys.LUNA_API_KEY; },
  get LUNA_ALLOWED_IPS() { return apiKeys.LUNA_ALLOWED_IPS; },
  
  // FinAPI
  get FINAPI_SANDBOX_URL() { return apiKeys.FINAPI_SANDBOX_URL; },
  get FINAPI_LIVE_URL() { return apiKeys.FINAPI_LIVE_URL; },
  get FINAPI_WEBFORM_SANDBOX_URL() { return apiKeys.FINAPI_WEBFORM_SANDBOX_URL; },
  get FINAPI_WEBFORM_LIVE_URL() { return apiKeys.FINAPI_WEBFORM_LIVE_URL; },
  getFinApiUrl: (sandbox) => apiKeys.getFinApiUrl(sandbox),
  getFinApiWebFormUrl: (sandbox) => apiKeys.getFinApiWebFormUrl(sandbox),
  
  // Helper
  isConfigured: (service) => apiKeys.isConfigured(service),
  getActiveAiProvider: () => apiKeys.getActiveAiProvider()
};
