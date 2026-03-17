// ============================================
// MIDDLEWARE MODUL - HAUPT-EXPORT
// Kombiniert alle Middleware-Komponenten
// ============================================
const cors = require('cors');
const express = require('express');
const helmet = require('helmet');

const authenticateToken = require('./jwt-auth.middleware');
const authenticateApiKey = require('./api-key-auth.middleware');
const optionalAuth = require('./optional-auth.middleware');
const generateApiKey = require('./api-key-generator');
const errorHandler = require('./error-handler.middleware');

const { corsOptions } = require('../config/cors.config');

// ============================================
// MIDDLEWARE SETUP FUNKTION
// Wird in server.js aufgerufen um alle Middleware zu registrieren
// ============================================
const setup = (app, config) => {
  // Security Headers (Helmet)
  app.use(helmet({
    contentSecurityPolicy: false, // Deaktiviert für API-Server (kein HTML)
    crossOriginEmbedderPolicy: false // Erlaubt Einbettung von Ressourcen
  }));
  
  // CORS (aus server.js Zeile 571)
  app.use(cors(corsOptions));
  
  // JSON Body Parser mit 50MB Limit (aus server.js Zeile 572)
  app.use(express.json({ limit: '50mb' }));
  
  // Trust Proxy (aus server.js Zeile 27-29)
  app.set('trust proxy', true);
};

// ============================================
// EXPORTS
// ============================================
module.exports = {
  // Middleware Funktionen
  authenticateToken,
  authenticateApiKey,
  optionalAuth,
  errorHandler,
  
  // Hilfsfunktionen
  generateApiKey,
  
  // Setup Funktion
  setup
};
