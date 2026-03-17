// ============================================
// AI SERVICE MODUL - HAUPT-EXPORT
// ============================================

const aiClient = require('./ai-client');

module.exports = {
  ...aiClient,
  
  // Alias für Rückwärtskompatibilität
  analyze: aiClient.analyzeWithGemini,
  analyzeText: aiClient.analyzeTextWithGemini,
  chat: aiClient.chatWithGemini
};
