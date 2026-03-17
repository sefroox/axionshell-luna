// ============================================
// OPTIONAL AUTH MIDDLEWARE
// Extrahiert aus server.js Zeile 852-865
// Erlaubt Zugriff auch ohne Token
// ============================================
const jwt = require('jsonwebtoken');

const { JWT_SECRET } = require('../config/api-keys.config');

// Optionale Auth Middleware (aus server.js Zeile 853-865)
const optionalAuth = (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  
  if (token) {
    jwt.verify(token, JWT_SECRET, (err, user) => {
      if (!err) req.user = user;
      next();
    });
  } else {
    next();
  }
};

module.exports = optionalAuth;
