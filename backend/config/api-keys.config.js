// ============================================
// ZENTRALE API-KEY KONFIGURATION
// Extrahiert aus server.js - ALLE API-Keys an einem Ort
// Hinweis: dotenv wird in config/index.js geladen
// ============================================

module.exports = {
  // ═══════════════════════════════════════════════════════════
  // KI-DIENSTE
  // Aus server.js Zeile 41: const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
  // ═══════════════════════════════════════════════════════════
  ai: {
    // Lokale KI (Primär für Rechnungsanalyse)
    local: {
      apiKey: process.env.LOCAL_AI_KEY || 'jIWd6+ZHbuiyIdVUcppOukby8O3MigffDMIPB7vNlDy4SIdtZGxRlag55uiFIJ9l',
      baseUrl: process.env.LOCAL_AI_URL || 'http://192.168.0.233:8000/v1',
      model: process.env.LOCAL_AI_MODEL || '/model',
      timeout: parseInt(process.env.LOCAL_AI_TIMEOUT) || 30000, // 30 Sekunden Timeout
      enabled: process.env.LOCAL_AI_ENABLED !== 'false' // Default: aktiviert
    },
    
    // Gemini (Fallback)
    gemini: {
      apiKey: process.env.GEMINI_API_KEY,
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
      models: {
        default: 'gemini-2.5-flash-lite',
        vision: 'gemini-2.5-flash-lite',
        pro: 'gemini-1.5-pro'
      },
      // Helper: Generiert die vollständige URL für generateContent
      getGenerateUrl(model = 'gemini-2.5-flash-lite') {
        return `${this.baseUrl}/models/${model}:generateContent?key=${this.apiKey}`;
      }
    },
    
    // Für spätere Erweiterung
    openai: {
      apiKey: process.env.OPENAI_API_KEY,
      baseUrl: 'https://api.openai.com/v1',
      models: {
        default: 'gpt-4o-mini',
        vision: 'gpt-4o',
        pro: 'gpt-4o'
      }
    },
    
    anthropic: {
      apiKey: process.env.ANTHROPIC_API_KEY,
      baseUrl: 'https://api.anthropic.com/v1',
      models: {
        default: 'claude-sonnet-4-20250514',
        vision: 'claude-sonnet-4-20250514',
        pro: 'claude-sonnet-4-20250514'
      }
    }
  },
  
  // ═══════════════════════════════════════════════════════════
  // JWT AUTHENTIFIZIERUNG
  // Aus server.js Zeile 40
  // ═══════════════════════════════════════════════════════════
  jwt: {
    secret: (() => {
      if (process.env.JWT_SECRET && process.env.JWT_SECRET !== 'HIER-EINEN-SICHEREN-SCHLUESSEL-EINTRAGEN') {
        return process.env.JWT_SECRET;
      }
      if (process.env.NODE_ENV === 'production') {
        console.error('❌ FEHLER: JWT_SECRET muss in Produktion gesetzt sein!');
        process.exit(1);
      }
      console.warn('⚠️  WARNUNG: Kein JWT_SECRET gesetzt - verwende unsicheren Entwicklungs-Key!');
      return 'dev-only-unsicher-nicht-fuer-produktion';
    })(),
    expiresIn: '24h'
  },
  
  // ═══════════════════════════════════════════════════════════
  // LUNA KI-BOT (Interner API-User)
  // Aus server.js Zeile 433-486
  // ═══════════════════════════════════════════════════════════
  luna: {
    apiKey: process.env.LUNA_API_KEY || 'axs_luna_k7x9m2p4q8r1s5t3v6w0y2z4a6b8c0d2e4f6g8h0j2k4l6n8',
    allowedIPs: (process.env.LUNA_ALLOWED_IPS || '100.125.127.117,84.115.214.105').split(',').map(ip => ip.trim())
  },
  
  // ═══════════════════════════════════════════════════════════
  // FINAPI BANKING INTEGRATION
  // Aus server.js Zeile 8433-8440
  // ═══════════════════════════════════════════════════════════
  finapi: {
    urls: {
      sandbox: 'https://sandbox.finapi.io',
      live: 'https://live.finapi.io',
      webformSandbox: 'https://webform-sandbox.finapi.io',
      webformLive: 'https://webform.finapi.io'
    },
    // Helper-Funktionen (aus server.js Zeile 8438-8440)
    getBaseUrl(sandbox = true) {
      return sandbox ? this.urls.sandbox : this.urls.live;
    },
    getWebFormUrl(sandbox = true) {
      return sandbox ? this.urls.webformSandbox : this.urls.webformLive;
    }
  },
  
  // ═══════════════════════════════════════════════════════════
  // HELPER FUNKTIONEN
  // ═══════════════════════════════════════════════════════════
  
  /**
   * Prüft ob ein Dienst konfiguriert ist
   * @param {string} service - 'gemini', 'openai', 'anthropic', 'finapi'
   * @returns {boolean}
   */
  isConfigured(service) {
    switch(service) {
      case 'gemini': return !!this.ai.gemini.apiKey;
      case 'openai': return !!this.ai.openai.apiKey;
      case 'anthropic': return !!this.ai.anthropic.apiKey;
      default: return false;
    }
  },
  
  /**
   * Gibt den aktiven KI-Provider zurück
   * @returns {string|null} 'gemini', 'openai', 'anthropic' oder null
   */
  getActiveAiProvider() {
    if (this.ai.gemini.apiKey) return 'gemini';
    if (this.ai.openai.apiKey) return 'openai';
    if (this.ai.anthropic.apiKey) return 'anthropic';
    return null;
  },
  
  // ═══════════════════════════════════════════════════════════
  // LEGACY EXPORTS (für Rückwärtskompatibilität)
  // Diese werden in server.js direkt verwendet
  // ═══════════════════════════════════════════════════════════
  get GEMINI_API_KEY() {
    return this.ai.gemini.apiKey;
  },
  
  get JWT_SECRET() {
    return this.jwt.secret;
  },
  
  get LUNA_API_KEY() {
    return this.luna.apiKey;
  },
  
  get LUNA_ALLOWED_IPS() {
    return this.luna.allowedIPs;
  },
  
  // FinAPI URLs als Legacy-Konstanten
  get FINAPI_SANDBOX_URL() {
    return this.finapi.urls.sandbox;
  },
  
  get FINAPI_LIVE_URL() {
    return this.finapi.urls.live;
  },
  
  get FINAPI_WEBFORM_SANDBOX_URL() {
    return this.finapi.urls.webformSandbox;
  },
  
  get FINAPI_WEBFORM_LIVE_URL() {
    return this.finapi.urls.webformLive;
  },
  
  // FinAPI Helper als Legacy-Funktionen
  getFinApiUrl(sandbox = true) {
    return this.finapi.getBaseUrl(sandbox);
  },
  
  getFinApiWebFormUrl(sandbox = true) {
    return this.finapi.getWebFormUrl(sandbox);
  }
};
