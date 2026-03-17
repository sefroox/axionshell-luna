// ============================================
// AUTH ROUTES
// Extrahiert aus server.js Zeile 972-1025
// ============================================
const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const rateLimit = require('express-rate-limit');

// Rate Limiter für Login - 5 Versuche pro 15 Minuten
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 Minuten
  max: 5, // Max 5 Versuche
  message: { error: 'Zu viele Login-Versuche. Bitte warte 15 Minuten.' },
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true // Erfolgreiche Logins zählen nicht
});

module.exports = function(deps) {
  const router = express.Router();
  const { db, logActivity, authenticateToken } = deps;
  const { JWT_SECRET } = require('../config/api-keys.config');

  // ============================================
  // POST /api/auth/login
  // Aus server.js Zeile 972-1002
  // ============================================
  router.post('/api/auth/login', loginLimiter, (req, res) => {
    const { email, password } = req.body;
    // Allow login by email OR name
    const user = db.users.getAll().find(u => u.email === email || u.name === email);
    
    if (!user || !bcrypt.compareSync(password, user.password)) {
      // Login fehlgeschlagen - auch loggen
      logActivity('login_failed', 'auth', { email, reason: 'invalid_credentials' }, null, 'nexgen_');
      return res.status(401).json({ error: 'Ungültige Anmeldedaten' });
    }

    db.users.update(user.id, { lastLogin: new Date().toISOString() });
    const token = jwt.sign({ id: user.id, email: user.email, role: user.role }, JWT_SECRET, { expiresIn: '24h' });
    
    // AUDIT LOG - Erfolgreicher Login
    logActivity('login', 'auth', { email: user.email }, user, 'nexgen_');
    
    res.json({
      token,
      user: { 
        id: user.id, 
        name: user.name, 
        email: user.email, 
        role: user.role, 
        allowedModules: user.allowedModules, 
        canApprove: user.canApprove,
        canCreateCompanies: user.canCreateCompanies,
        allowedCompanies: user.allowedCompanies || [] // Leeres Array = alle Firmen erlaubt
      }
    });
  });

  // ============================================
  // POST /api/auth/validate
  // Aus server.js Zeile 1004-1025
  // ============================================
  router.post('/api/auth/validate', (req, res) => {
    const { user } = req.body;
    
    if (!user || !user.id) {
      return res.json({ valid: false });
    }
    
    // Prüfe ob User noch in der Datenbank existiert
    const dbUser = db.users.getById(user.id);
    
    if (!dbUser) {
      return res.json({ valid: false, reason: 'User not found' });
    }
    
    // Optional: Prüfe ob kritische Daten übereinstimmen
    if (dbUser.email !== user.email || dbUser.role !== user.role) {
      return res.json({ valid: false, reason: 'User data mismatch' });
    }
    
    res.json({ valid: true });
  });

  // ============================================
  // POST /api/auth/sso — Login via SaaS//HQ SSO Token
  // ============================================
  router.post('/api/auth/sso', async (req, res) => {
    const { sso_token } = req.body;
    if (!sso_token) return res.status(400).json({ error: 'SSO-Token fehlt' });

    try {
      const SAAS_HQ_API = process.env.SAAS_HQ_API || 'https://zentrale.axionshell.com/api';
      const SAAS_HQ_APP_SLUG = process.env.SAAS_HQ_APP_SLUG || 'luna-erp';

      const response = await fetch(`${SAAS_HQ_API}/portal/sso-validate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sso_token, app_slug: SAAS_HQ_APP_SLUG }),
      });

      const data = await response.json();
      if (!response.ok || !data.valid) {
        return res.status(401).json({ error: data.error || 'SSO-Token ungültig' });
      }

      // Module-Mapping: SaaS//HQ → Luna
      const moduleMap = {
        'dashboard':'dashboard','contacts':'contacts','projects':'projects',
        'invoices-in':'invoices','invoices-out':'outgoing','offers':'offers',
        'banking':'banking','tasks':'tasks','loans':'loans','payroll':'payroll',
        'dunning':'dunning','assets':'assets','archive':'documents',
        'accounting':'accounting','tax':'tax','ai-inbox':'inbox','search':'search',
      };
      const lunaModules = (data.modules || []).map(m => moduleMap[m] || m).filter(Boolean);

      const ssoUserId = `sso_${data.customer.id}`;
      let user = db.users.getById(ssoUserId);
      let isFirstLogin = false;

      if (!user) {
        const passwordHash = data.customer.password_hash || bcrypt.hashSync(Math.random().toString(36), 10);
        db.users.create({
          id: ssoUserId,
          name: data.customer.name,
          email: data.customer.email,
          password: passwordHash,
          role: 'user',
          isSsoUser: true,
          saasCustomerId: data.customer.id,
          allowedModules: lunaModules,
          canApprove: false,
          canCreateCompanies: false,
          allowedCompanies: [],
          credentialsSetup: false,
          useShopCredentials: true,
        });
        user = db.users.getById(ssoUserId);
        isFirstLogin = true;
        console.log(`🔐 SSO-User erstellt: ${data.customer.name} (${lunaModules.length} Module)`);
      } else {
        const updates = {
          name: data.customer.name,
          allowedModules: lunaModules,
          lastLogin: new Date().toISOString()
        };
        if (data.customer.password_hash && user.useShopCredentials) {
          updates.password = data.customer.password_hash;
        }
        db.users.update(ssoUserId, updates);
        isFirstLogin = !user.credentialsSetup;
      }

      const token = jwt.sign(
        { id: ssoUserId, email: data.customer.email, role: 'user' },
        JWT_SECRET,
        { expiresIn: '24h' }
      );

      const tenantPrefix = `sso_${data.customer.id}_`;
      try {
        const { initTenantStructure } = require('../database/tenant');
        initTenantStructure(tenantPrefix);
      } catch(e) {}

      res.json({
        token,
        user: {
          id: ssoUserId,
          name: data.customer.name,
          email: data.customer.email,
          role: 'user',
          allowedModules: lunaModules,
          canApprove: false,
          canCreateCompanies: false,
          allowedCompanies: [],
        },
        isFirstLogin,
        credentialsSetup: user ? (user.credentialsSetup || false) : false,
      });
    } catch (err) {
      console.error('SSO auth error:', err.message);
      res.status(500).json({ error: 'SSO-Authentifizierung fehlgeschlagen' });
    }
  });

  return router;
};
