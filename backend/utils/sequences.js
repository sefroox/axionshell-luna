// ============================================
// NUMMERNKREISE (SEQUENCES)
// Extrahiert aus server.js Zeile 948-961, 1225-1240
// ============================================

const { db } = require('../database');
const { getTenantDb } = require('../database/tenant');

/**
 * Generiert die nächste Nummer für einen Typ (Legacy - Default-Mandant)
 * Aus server.js Zeile 948-961
 * 
 * @param {string} type - Typ der Nummer (invoice_incoming, invoice_outgoing, offer, order)
 * @returns {string} - Formatierte Nummer (z.B. "RE-2025-00001")
 */
const getNextNumber = (type) => {
  const currentYear = new Date().getFullYear();
  const sequences = db.sequences.get();
  let seq = sequences[type] || { prefix: type.toUpperCase().substring(0, 2), current: 0, year: currentYear };
  
  if (seq.year !== currentYear) {
    seq.current = 0;
    seq.year = currentYear;
  }
  seq.current++;
  
  db.sequences.set({ [type]: seq });
  return `${seq.prefix}-${currentYear}-${String(seq.current).padStart(5, '0')}`;
};

/**
 * Generiert die nächste Nummer für einen Typ (Tenant-spezifisch)
 * Aus server.js Zeile 1225-1240
 * 
 * @param {string} type - Typ der Nummer (invoice_incoming, invoice_outgoing, offer, order)
 * @param {Object} seqDb - Sequences-Datenbank des Mandanten
 * @returns {string} - Formatierte Nummer (z.B. "RE-2025-00001")
 */
const getNextNumberForTenant = (type, seqDb) => {
  const currentYear = new Date().getFullYear();
  let sequences = seqDb.get() || {};
  let seq = sequences[type] || { prefix: type.toUpperCase().substring(0, 2), current: 0, year: currentYear };
  
  if (seq.year !== currentYear) {
    seq.current = 0;
    seq.year = currentYear;
  }
  
  seq.current++;
  sequences[type] = seq;
  seqDb.set(sequences);
  
  return `${seq.prefix}-${currentYear}-${String(seq.current).padStart(5, '0')}`;
};

/**
 * Generiert die nächste Nummer für einen Typ mit Prefix-Parameter
 * Kombiniert getNextNumber und getNextNumberForTenant
 * 
 * @param {string} type - Typ der Nummer
 * @param {string} prefix - Mandanten-Prefix (default: 'nexgen_')
 * @returns {string} - Formatierte Nummer
 */
const getNextNumberWithPrefix = (type, prefix = 'nexgen_') => {
  const seqDb = getTenantDb('sequences', prefix);
  return getNextNumberForTenant(type, seqDb);
};

module.exports = {
  getNextNumber,
  getNextNumberForTenant,
  getNextNumberWithPrefix
};
