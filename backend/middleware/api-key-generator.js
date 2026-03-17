// ============================================
// API-KEY GENERIERUNG
// Extrahiert aus server.js Zeile 800-803
// ============================================
const crypto = require('crypto');

// API-KEY GENERIERUNG (aus server.js Zeile 800-803)
const generateApiKey = () => {
  return 'axs_' + crypto.randomBytes(32).toString('hex');
};

module.exports = generateApiKey;
