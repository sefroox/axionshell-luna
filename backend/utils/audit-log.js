// ============================================
// AUDIT-LOG SYSTEM
// Extrahiert aus server.js Zeile 867-898
// ============================================
const { v4: uuidv4 } = require('uuid');

const { getTenantDb } = require('../database/tenant');

// Socket.IO Referenz (wird von server.js gesetzt)
let io = null;

/**
 * Setzt die Socket.IO Instanz für Live-Updates
 * Muss von server.js aufgerufen werden nach Socket.IO Initialisierung
 */
const setIo = (socketIo) => {
  io = socketIo;
};

/**
 * Loggt eine Aktivität im Audit-Log
 * Aus server.js Zeile 870-898
 * 
 * @param {string} action - 'create', 'update', 'delete', 'approve', 'login', 'upload', etc.
 * @param {string} module - 'invoices_incoming', 'invoices_outgoing', 'contacts', etc.
 * @param {Object} details - { id: 'xxx', number: 'RE-2025-001', changes: {...} }
 * @param {Object} user - User-Objekt mit id, name, email, isApiUser
 * @param {string} prefix - Mandanten-Prefix
 * @returns {Object} - Log-Eintrag
 */
const logActivity = (action, module, details, user, prefix = 'nexgen_') => {
  try {
    const auditDb = getTenantDb('auditLogs', prefix);
    const logEntry = {
      id: uuidv4(),
      timestamp: new Date().toISOString(),
      action,        // 'create', 'update', 'delete', 'approve', 'login', 'upload', etc.
      module,        // 'invoices_incoming', 'invoices_outgoing', 'contacts', etc.
      details,       // { id: 'xxx', number: 'RE-2025-001', changes: {...} }
      user: user ? {
        id: user.id,
        name: user.name,
        email: user.email,
        isApi: user.isApiUser || false
      } : { id: 'system', name: 'System', isApi: false },
      prefix
    };
    
    auditDb.create(logEntry);
    console.log(`📝 Audit: [${action}] ${module} by ${user?.name || 'System'}`);
    
    // WebSocket broadcast für Live-Updates (falls io gesetzt)
    if (io) {
      io.emit('audit_log', logEntry);
    }
    
    return logEntry;
  } catch (error) {
    console.error('❌ Audit-Log Fehler:', error);
  }
};

module.exports = {
  logActivity,
  setIo
};
