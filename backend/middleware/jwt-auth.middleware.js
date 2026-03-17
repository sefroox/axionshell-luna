// ============================================
// JWT AUTH MIDDLEWARE
// Extrahiert aus server.js Zeile 672-733
// ============================================
const jwt = require('jsonwebtoken');

const { JWT_SECRET } = require('../config/api-keys.config');
const { db, globalDb } = require('../database');

// Auth Middleware (aus server.js Zeile 673-733)
const authenticateToken = (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  
  // ============================================
  // API-KEY CHECK (vor JWT) — für KI-Benutzer
  // ============================================
  const apiKey = req.headers['x-api-key'] || (token && token.startsWith('axs_') ? token : null);
  
  if (apiKey && apiKey.startsWith('axs_')) {
    const users = db.users.getAll();
    const apiUser = users.find(u => u.apiKey === apiKey && u.isApiUser && u.apiKeyActive);
    
    if (!apiUser) {
      console.log('❌ API-Key ungültig:', apiKey.substring(0, 12) + '...');
      return res.status(401).json({ error: 'Ungültiger oder deaktivierter API-Key' });
    }
    
    console.log(`🤖 API-Key Auth: ${apiUser.name} → ${req.method} ${req.path}`);
    
    req.user = {
      id: apiUser.id,
      email: apiUser.email,
      name: apiUser.name,
      role: apiUser.role || 'admin',
      allowedCompanies: apiUser.allowedCompanies || [],
      canCreateCompanies: apiUser.canCreateCompanies,
      isApiUser: true
    };
    
    // Prefix setzen
    const requestedPrefix = req.query.prefix || req.body?.prefix || 'nexgen_';
    req.prefix = requestedPrefix.replace(/[^a-zA-Z0-9_]/g, '');
    if (!req.prefix.endsWith('_')) req.prefix += '_';
    
    // Letzten Zugriff aktualisieren
    db.users.update(apiUser.id, { lastApiAccess: new Date().toISOString() });
    
    return next();
  }
  
  // ============================================
  // JWT CHECK — für normale Benutzer
  // ============================================
  if (!token) {
    console.log('❌ Auth: Kein Token vorhanden für', req.method, req.path);
    return res.status(401).json({ error: 'Nicht authentifiziert', needsLogin: true });
  }

  jwt.verify(token, JWT_SECRET, (err, decoded) => {
    if (err) {
      console.log('❌ Auth: Token ungültig für', req.method, req.path, '- Fehler:', err.message);
      return res.status(403).json({ error: 'Token ungültig oder abgelaufen', needsLogin: true });
    }
    
    // Vollständige User-Daten aus DB laden (für aktuelle allowedCompanies)
    const fullUser = db.users.getById(decoded.id);
    if (!fullUser) {
      return res.status(403).json({ error: 'Benutzer nicht gefunden', needsLogin: true });
    }
    
    req.user = {
      ...decoded,
      allowedCompanies: fullUser.allowedCompanies || [],
      role: fullUser.role,
      canCreateCompanies: fullUser.canCreateCompanies
    };
    
    // ============================================
    // COMPANY/PREFIX BERECHTIGUNG PRÜFEN
    // ============================================
    const requestedPrefix = req.query.prefix || req.body?.prefix || 'nexgen_';
    
    // Prefix sanitizen und auf req setzen (zentral für alle Routes)
    req.prefix = requestedPrefix.replace(/[^a-zA-Z0-9_]/g, '');
    if (!req.prefix.endsWith('_')) req.prefix += '_';
    
    // Wenn ein nicht-Standard-Prefix angefordert wird, prüfe Berechtigung
    // global_ ist System-Prefix (Users, Companies) - immer erlaubt für eingeloggte User
    if (req.prefix !== 'nexgen_' && req.prefix !== 'global_') {
      // Admin und canCreateCompanies haben Zugriff auf alles
      if (fullUser.role === 'admin' || fullUser.canCreateCompanies) {
        return next();
      }
      
      // Finde die Company zum Prefix
      const companies = globalDb.companies.getAll();
      const requestedCompany = companies.find(c => c.dbPrefix === req.prefix);
      
      if (requestedCompany) {
        // Prüfe ob User Zugriff auf diese Company hat
        const userAllowedCompanies = fullUser.allowedCompanies || [];
        
        // Wenn allowedCompanies leer ist = Zugriff auf alle (legacy/admin)
        if (userAllowedCompanies.length > 0 && !userAllowedCompanies.includes(requestedCompany.id)) {
          console.log(`🚫 Zugriff verweigert: User ${fullUser.email} hat keinen Zugriff auf ${requestedCompany.name} (${req.prefix})`);
          return res.status(403).json({ 
            error: 'Keine Berechtigung für diese Firma',
            code: 'COMPANY_ACCESS_DENIED'
          });
        }
      }
    }
    
    next();
  });
};

module.exports = authenticateToken;
