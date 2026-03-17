// ============================================
// FINALER ERROR HANDLER
// Extrahiert aus server.js Zeile 14561-14564
// ============================================

// Error Handler Middleware (aus server.js Zeile 14561-14564)
const errorHandler = (err, req, res, next) => {
  console.error('❌ Fehler:', err);
  res.status(500).json({ error: err.message || 'Interner Serverfehler' });
};

module.exports = errorHandler;
