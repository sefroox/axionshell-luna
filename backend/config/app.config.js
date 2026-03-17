// ============================================
// APP KONFIGURATION
// Extrahiert aus server.js Zeile 39-41
// ============================================
// Hinweis: dotenv wird in api-keys.config.js geladen

module.exports = {
  port: process.env.PORT || 3001,
  nodeEnv: process.env.NODE_ENV || 'development',
  
  // Trust proxy für korrekte IP-Erkennung hinter Cloudflare/nginx/Docker
  trustProxy: true
};
