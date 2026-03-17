// ============================================
// SAAS//HQ SSO MIDDLEWARE FÜR LUNA ERP
// ============================================
// Diese Datei in luna-modular/backend/middleware/ kopieren
// und in server.js einbinden.
//
// Ermöglicht Login via SaaS//HQ Portal SSO-Token.
// Kunden aus dem Portal können Luna direkt nutzen
// ohne separates Luna-Login.
// ============================================

// Node 18+ hat globales fetch, kein node-fetch nötig

// SaaS//HQ API URL - anpassen falls nötig
const SAAS_HQ_API = process.env.SAAS_HQ_API || 'https://zentrale.axionshell.com/api';
const SAAS_HQ_APP_SLUG = process.env.SAAS_HQ_APP_SLUG || 'luna-erp';

// Cache für validierte Tokens (5 min TTL)
const ssoCache = new Map();
const CACHE_TTL = 4 * 60 * 1000; // 4 min (Token lebt 5 min)

function cleanCache() {
  const now = Date.now();
  for (const [key, val] of ssoCache) {
    if (now - val.ts > CACHE_TTL) ssoCache.delete(key);
  }
}
setInterval(cleanCache, 60000);

/**
 * SSO Auth Middleware für Luna
 * 
 * Prüft ob der Request einen gültigen SSO-Token hat.
 * Wenn ja: setzt req.user mit Kundeninformationen und erlaubten Modulen.
 * Wenn nein: gibt next() weiter an die normale JWT-Auth.
 * 
 * Usage in Luna server.js:
 *   const ssoAuth = require('./middleware/saas-hq-sso.middleware');
 *   app.use(ssoAuth);  // VOR authenticateToken
 */
async function saasHqSsoMiddleware(req, res, next) {
  // Check for SSO token in header or query
  const ssoToken = req.headers['x-sso-token'] || req.query.sso_token;
  
  if (!ssoToken) return next(); // No SSO token, fall through to normal auth

  try {
    // Check cache first
    const cached = ssoCache.get(ssoToken);
    if (cached) {
      req.user = cached.user;
      req.ssoModules = cached.modules;
      req.isSsoUser = true;
      return next();
    }

    // Validate with SaaS//HQ
    const response = await fetch(`${SAAS_HQ_API}/portal/sso-validate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sso_token: ssoToken, app_slug: SAAS_HQ_APP_SLUG }),
    });

    const data = await response.json();

    if (!response.ok || !data.valid) {
      return res.status(401).json({
        error: 'SSO-Token ungültig oder abgelaufen',
        needsLogin: true,
        sso_error: data.error || 'Validierung fehlgeschlagen',
      });
    }

    // Map SaaS//HQ modules to Luna module names
    const moduleMap = {
      'dashboard': 'dashboard',
      'contacts': 'contacts',
      'projects': 'projects',
      'invoices-in': 'invoices',
      'invoices-out': 'outgoing',
      'offers': 'offers',
      'banking': 'banking',
      'tasks': 'tasks',
      'loans': 'loans',
      'payroll': 'payroll',
      'dunning': 'dunning',
      'assets': 'assets',
      'archive': 'documents',
      'accounting': 'accounting',
      'tax': 'tax',
      'ai-inbox': 'inbox',
      'search': 'search',
    };

    const lunaModules = (data.modules || [])
      .map(m => moduleMap[m] || m)
      .filter(Boolean);

    // Create Luna-compatible user object
    const ssoUser = {
      id: `sso_${data.customer.id}`,
      name: data.customer.name,
      email: data.customer.email,
      role: 'user',
      isSsoUser: true,
      saasCustomerId: data.customer.id,
      allowedModules: lunaModules,
      allowedCompanies: [], // SSO users get their own tenant
      canApprove: false,
      canCreateCompanies: false,
    };

    // Cache the result
    ssoCache.set(ssoToken, { user: ssoUser, modules: data.modules, ts: Date.now() });

    req.user = ssoUser;
    req.ssoModules = data.modules;
    req.isSsoUser = true;
    req.prefix = `sso_${data.customer.id}_`; // Tenant isolation for SSO users

    next();
  } catch (err) {
    console.error('SSO Validation error:', err.message);
    // Don't block — fall through to normal auth
    next();
  }
}

/**
 * Module Guard Middleware
 * 
 * Prüft ob der SSO-User Zugriff auf das angefragte Luna-Modul hat.
 * 
 * Usage:
 *   router.get('/api/contacts', moduleGuard('contacts'), (req, res) => { ... });
 */
function moduleGuard(moduleName) {
  return (req, res, next) => {
    if (!req.isSsoUser) return next(); // Normal users skip this check

    const allowed = req.user.allowedModules || [];
    if (!allowed.includes(moduleName)) {
      return res.status(403).json({
        error: `Kein Zugriff auf Modul: ${moduleName}`,
        code: 'MODULE_ACCESS_DENIED',
        upgrade_hint: 'Bitte upgrade deinen Plan für Zugriff auf dieses Modul.',
      });
    }
    next();
  };
}

module.exports = saasHqSsoMiddleware;
module.exports.moduleGuard = moduleGuard;
module.exports.SAAS_HQ_API = SAAS_HQ_API;
