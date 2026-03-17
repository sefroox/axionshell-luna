// ============================================
// API-KEY AUTH MIDDLEWARE (für KI-Benutzer)
// Extrahiert aus server.js Zeile 738-795
// ============================================

const { db, globalDb } = require('../database');
const authenticateToken = require('./jwt-auth.middleware');

// API-KEY AUTHENTIFIZIERUNG (aus server.js Zeile 738-795)
const authenticateApiKey = (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const apiKey = req.headers['x-api-key'] || (authHeader && authHeader.startsWith('Bearer axs_') ? authHeader.split(' ')[1] : null);
  
  if (!apiKey || !apiKey.startsWith('axs_')) {
    // Kein API-Key, versuche JWT
    return authenticateToken(req, res, next);
  }
  
  // Finde User mit diesem API-Key
  const users = db.users.getAll();
  const user = users.find(u => u.apiKey === apiKey && u.isApiUser);
  
  if (!user) {
    console.log('❌ API-Key ungültig:', apiKey.substring(0, 10) + '...');
    return res.status(401).json({ error: 'Ungültiger API-Key' });
  }
  
  if (!user.apiKeyActive) {
    console.log('❌ API-Key deaktiviert für User:', user.name);
    return res.status(401).json({ error: 'API-Key ist deaktiviert' });
  }
  
  console.log(`🤖 API-Key Auth: ${user.name} (${user.email})`);
  
  // User-Daten in Request setzen (wie bei JWT)
  req.user = {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    allowedCompanies: user.allowedCompanies || [],
    canCreateCompanies: user.canCreateCompanies,
    isApiUser: true
  };
  
  // Company-Berechtigung prüfen (gleiche Logik wie bei JWT)
  const requestedPrefix = req.query.prefix || req.body?.prefix;
  if (requestedPrefix && requestedPrefix !== 'nexgen_') {
    if (user.role !== 'admin' && !user.canCreateCompanies) {
      const companies = globalDb.companies.getAll();
      const requestedCompany = companies.find(c => c.dbPrefix === requestedPrefix);
      
      if (requestedCompany) {
        const userAllowedCompanies = user.allowedCompanies || [];
        if (userAllowedCompanies.length > 0 && !userAllowedCompanies.includes(requestedCompany.id)) {
          console.log(`🚫 API-Key Zugriff verweigert: ${user.name} hat keinen Zugriff auf ${requestedCompany.name}`);
          return res.status(403).json({ error: 'Keine Berechtigung für diese Firma', code: 'COMPANY_ACCESS_DENIED' });
        }
      }
    }
  }
  
  // Letzten Zugriff aktualisieren
  db.users.update(user.id, { lastApiAccess: new Date().toISOString() });
  
  next();
};

module.exports = authenticateApiKey;
