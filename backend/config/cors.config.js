// ============================================
// CORS KONFIGURATION
// Extrahiert aus server.js Zeile 564-570
// Hinweis: dotenv wird in config/index.js geladen
// ============================================

// Fallback für Entwicklung (wenn keine .env)
const DEFAULT_ORIGINS = [
  'http://localhost:5173',
  'http://localhost:8081'
];

// CORS: Konfigurierbar über Umgebungsvariable (wird von deploy.sh gesetzt)
const corsOptions = {
  origin: process.env.CORS_ORIGIN 
    ? process.env.CORS_ORIGIN.split(',').map(s => s.trim()) 
    : DEFAULT_ORIGINS,
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-API-Key']
};

// Socket.IO CORS
const socketCorsOptions = {
  origin: process.env.CORS_ORIGIN 
    ? process.env.CORS_ORIGIN.split(',').map(s => s.trim()) 
    : DEFAULT_ORIGINS,
  methods: ["GET", "POST", "PUT", "DELETE"]
};

module.exports = {
  corsOptions,
  socketCorsOptions
};
