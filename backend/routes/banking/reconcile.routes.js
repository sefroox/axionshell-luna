// ============================================
// BANK RECONCILIATION ROUTES
// v3: Rechnung→Transaktion, strikt Name+Betrag, KI separat
// ============================================
// Endpunkte:
// - POST /api/banking/reconcile         (Nativer Abgleich - strikt)
// - POST /api/banking/reconcile-ai      (KI-Abgleich für übrige offene Rechnungen)
// ============================================

const express = require('express');

module.exports = function(deps) {
  const router = express.Router();
  const { 
    authenticateToken,
    getTenantDb,
    io,
    GEMINI_API_KEY,
    ai
  } = deps;


  // ════════════════════════════════════════════
  // HELPER: String-Normalisierung
  // ════════════════════════════════════════════
  const normalize = (s) => (s || '').toLowerCase()
    .replace(/gmbh|gesellschaft|m\.b\.h\.|mbh|kg|og|e\.u\.|ag|co|ltd|inc|s\.r\.o|s\.a|s\.r\.l|d\.o\.o/gi, '')
    .replace(/[^a-z0-9äöüß ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  
  const normalizeIban = (s) => (s || '').replace(/\s/g, '').toUpperCase();

  // Name-Match: Prüft ob Firmenname im Banktext vorkommt
  // Gibt score zurück: 0 = kein Match, 1 = teilweise, 2 = gut, 3 = exakt
  const nameMatch = (invoiceName, txCounterparty, txDescription) => {
    if (!invoiceName || invoiceName.length < 2) return 0;
    
    const invNorm = normalize(invoiceName);
    const txName = normalize(txCounterparty);
    const txDesc = normalize(txDescription);
    const txAll = `${txName} ${txDesc}`;
    
    if (!invNorm || invNorm.length < 2) return 0;
    
    // Exakt
    if (invNorm === txName) return 3;
    
    // Enthalten (eine Richtung reicht)
    if (txName.includes(invNorm) || invNorm.includes(txName)) return 3;
    if (txAll.includes(invNorm)) return 2;
    
    // Wort-Match: Alle relevanten Wörter (>3 Zeichen) der Rechnung im Bank-Text
    const invWords = invNorm.split(/\s+/).filter(w => w.length > 3);
    if (invWords.length === 0) return 0;
    
    const matchedWords = invWords.filter(w => txAll.includes(w));
    
    // Alle Wörter gefunden
    if (matchedWords.length === invWords.length) return 2;
    // Mindestens die Hälfte + min 1
    if (matchedWords.length >= Math.ceil(invWords.length / 2) && matchedWords.length >= 1) return 1;
    
    return 0;
  };


  // ════════════════════════════════════════════
  // HELPER: Rechnungsbetrag und offenen Betrag
  // ════════════════════════════════════════════
  const getInvoiceAmount = (inv) => {
    return Number(inv.amount) || Number(inv.total) || Number(inv.grossAmount) || 0;
  };

  const getOpenAmount = (inv) => {
    const total = getInvoiceAmount(inv);
    const paid = Number(inv.paidAmount) || 0;
    return Math.max(0, total - paid);
  };


  // ════════════════════════════════════════════
  // HELPER: Kontakt-IBAN-Lookup
  // Baut Map: contactId → IBAN aus Kontakte-DB
  // ════════════════════════════════════════════
  const buildContactIbanMap = (prefix) => {
    try {
      const contactsDb = getTenantDb('contacts', prefix);
      const contacts = contactsDb.getAll() || [];
      const map = new Map();
      for (const c of contacts) {
        if (c.id && c.iban) {
          map.set(c.id, normalizeIban(c.iban));
        }
        // Auch Name → IBAN für Lookup ohne contactId
        const name = normalize(c.companyName || c.company || `${c.firstName || ''} ${c.lastName || ''}`);
        if (name && c.iban) {
          map.set(`name:${name}`, normalizeIban(c.iban));
        }
      }
      return map;
    } catch (e) {
      return new Map();
    }
  };


  // ════════════════════════════════════════════
  // NATIVER MATCHER: Rechnung → Transaktion
  // Logik: Für jede offene Rechnung die passende(n) Transaktion(en) finden
  // Anforderung: Name MUSS matchen + Betrag cent-genau + Identifikation (RE-Nr/IBAN)
  // ════════════════════════════════════════════
  const nativeMatch = (openInvoices, transactions, contactIbanMap) => {
    const matched = [];
    const unmatchedInvoices = [];
    const usedTxIds = new Set();

    for (const inv of openInvoices) {
      const invAmount = getInvoiceAmount(inv);
      const openAmount = getOpenAmount(inv);
      if (openAmount <= 0) continue;

      const isIncoming = inv.type === 'incoming' || !!inv.supplier;
      const invName = inv.supplier || inv.customer || inv.contactName || inv.company || '';
      const invNumber = (inv.number || '').replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
      const invPayRef = (inv.paymentReference || '').replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
      
      // IBAN: aus Rechnung oder aus Kontakt-DB
      let invIban = normalizeIban(inv.iban);
      if (!invIban && inv.contactId && contactIbanMap.has(inv.contactId)) {
        invIban = contactIbanMap.get(inv.contactId);
      }
      if (!invIban) {
        const nameKey = `name:${normalize(invName)}`;
        if (contactIbanMap.has(nameKey)) {
          invIban = contactIbanMap.get(nameKey);
        }
      }


      let bestMatch = null;
      let bestScore = 0;
      let bestReason = '';
      let bestAssignAmount = 0;

      for (const tx of transactions) {
        if (usedTxIds.has(tx.id)) continue;

        // Richtung pruefen
        const txIsExpense = tx.amount < 0;
        if (isIncoming && !txIsExpense) continue;  // ER = Ausgabe
        if (!isIncoming && txIsExpense) continue;   // AR = Einnahme

        const txAmount = Math.abs(tx.amount);
        const txIban = normalizeIban(tx.counterpartyIban);
        const txAll = `${normalize(tx.counterparty)} ${normalize(tx.description)}`;

        // ── BETRAG PRUEFEN (cent-genau, keine Toleranz) ──
        let assignAmount = 0;
        let amountReason = '';

        // Vergleiche auf 2 Dezimalstellen gerundet
        const txRounded = Math.round(txAmount * 100) / 100;
        const openRounded = Math.round(openAmount * 100) / 100;
        const totalRounded = Math.round(invAmount * 100) / 100;

        if (txRounded === openRounded) {
          assignAmount = openAmount; amountReason = 'Betrag exakt';
        } else if (txRounded === totalRounded && openAmount !== invAmount) {
          assignAmount = invAmount; amountReason = 'Betrag exakt (Gesamt)';
        } else {
          continue; // Betrag stimmt nicht cent-genau
        }


        // ── NAME PRÜFEN (PFLICHT) ──
        const nScore = nameMatch(invName, tx.counterparty, tx.description);
        if (nScore === 0) continue; // Name passt nicht

        let nameReason = '';
        if (nScore === 3) { nameReason = 'Name exakt'; }
        else if (nScore === 2) { nameReason = 'Name gefunden'; }
        else if (nScore === 1) { nameReason = 'Name teilweise'; }

        // ── IDENTIFIKATION PRÜFEN (PFLICHT: RE-Nr, Referenz oder IBAN) ──
        // Ohne mindestens eines davon -> kein Match
        let hasId = false;
        let idReason = '';

        // Rechnungsnummer im Verwendungszweck
        if (invNumber && invNumber.length > 3 && txAll.replace(/[^a-z0-9]/g, '').includes(invNumber)) {
          hasId = true; idReason = 'RE-Nr';
        }
        // Zahlungsreferenz im Verwendungszweck
        if (!hasId && invPayRef && invPayRef.length > 3 && txAll.replace(/[^a-z0-9]/g, '').includes(invPayRef)) {
          hasId = true; idReason = 'Referenz';
        }
        // IBAN Match (Fallback)
        if (!hasId && txIban && invIban && txIban === invIban) {
          hasId = true; idReason = 'IBAN';
        }

        if (!hasId) continue; // Keine Identifikation -> kein Match

        // ── Alle 3 Pflichtkriterien erfuellt -> MATCH ──
        let reasons = [amountReason, nameReason, idReason];
        let confidence = 0.85;

        // Bonus: Mehrere Identifikationen erhoehen Confidence
        let bonusCount = 0;
        if (invNumber && invNumber.length > 3 && txAll.replace(/[^a-z0-9]/g, '').includes(invNumber)) bonusCount++;
        if (invPayRef && invPayRef.length > 3 && txAll.replace(/[^a-z0-9]/g, '').includes(invPayRef)) bonusCount++;
        if (txIban && invIban && txIban === invIban) bonusCount++;
        if (nScore >= 3) bonusCount++;
        
        if (bonusCount >= 3) { confidence = 0.99; }
        else if (bonusCount >= 2) { confidence = 0.95; }
        
        // Datum plausibel
        if (inv.date && tx.date && new Date(tx.date) >= new Date(inv.date)) {
          confidence = Math.min(0.99, confidence + 0.02);
        }

        if (confidence > bestScore) {
          bestScore = confidence;
          bestMatch = tx;
          bestReason = reasons.join(', ');
          bestAssignAmount = assignAmount;
        }
      }

      // Match: Alle 3 Pflichtkriterien (Name+Betrag+ID) muessen erfuellt sein
      if (bestMatch && bestScore >= 0.80) {
        matched.push({
          invoiceId: inv.id,
          invoiceNumber: inv.number || '',
          transactionId: bestMatch.id,
          suggestedAmount: bestAssignAmount,
          confidence: bestScore,
          reason: bestReason,
          source: 'native'
        });
        usedTxIds.add(bestMatch.id);
      } else {
        unmatchedInvoices.push(inv);
      }
    }

    return { matched, unmatchedInvoices };
  };


  // ════════════════════════════════════════════
  // HELPER: Matches ins Frontend-Format
  // ════════════════════════════════════════════
  const formatMatches = (matches) => {
    return matches.map(m => ({
      transactionId: m.transactionId,
      matches: [{
        invoiceId: m.invoiceId,
        invoiceNumber: m.invoiceNumber,
        suggestedAmount: m.suggestedAmount,
        confidence: m.confidence
      }],
      isBatchPayment: false,
      source: m.source,
      reason: m.reason
    }));
  };


  // ════════════════════════════════════════════
  // HELPER: Lade Daten
  // ════════════════════════════════════════════
  const loadOpenInvoices = (prefix) => {
    const invoicesIncomingDb = getTenantDb('invoicesIncoming', prefix);
    const invoicesOutgoingDb = getTenantDb('invoicesOutgoing', prefix);
    
    const incoming = (invoicesIncomingDb.getAll() || []).map(i => ({ ...i, type: 'incoming' }));
    const outgoing = (invoicesOutgoingDb.getAll() || []).map(i => ({ ...i, type: 'outgoing' }));
    
    return [...incoming, ...outgoing].filter(inv => 
      inv.status !== 'Bezahlt' && inv.status !== 'Entwurf' && inv.status !== 'paid' &&
      getOpenAmount(inv) > 0
    );
  };

  const loadUnassignedTransactions = (prefix) => {
    const transactionsDb = getTenantDb('transactions', prefix);
    return transactionsDb.getAll().filter(t => 
      !t.linkedInvoiceId && (!t.assignments || t.assignments.length === 0)
    );
  };


  // ════════════════════════════════════════════
  // POST /api/banking/reconcile
  // Nativer Abgleich - strikt Name + Betrag
  // Geht VON offenen Rechnungen aus → sucht passende Transaktionen
  // ════════════════════════════════════════════
  router.post('/api/banking/reconcile', authenticateToken, async (req, res) => {
    try {
      const prefix = req.prefix;
      
      const openInvoices = loadOpenInvoices(prefix);
      const unassignedTx = loadUnassignedTransactions(prefix);
      const contactIbanMap = buildContactIbanMap(prefix);
      
      if (openInvoices.length === 0) {
        return res.json({ matches: [], message: 'Keine offenen Rechnungen', processed: 0, invoicesChecked: 0 });
      }
      if (unassignedTx.length === 0) {
        return res.json({ matches: [], message: 'Keine unzugewiesenen Transaktionen', processed: 0, invoicesChecked: openInvoices.length });
      }
      
      console.log(`🔍 Nativer Abgleich: ${openInvoices.length} offene Rechnungen gegen ${unassignedTx.length} Transaktionen`);
      
      const { matched, unmatchedInvoices } = nativeMatch(openInvoices, unassignedTx, contactIbanMap);
      
      console.log(`✅ Ergebnis: ${matched.length} Matches, ${unmatchedInvoices.length} Rechnungen ohne Match`);
      
      const formattedMatches = formatMatches(matched);
      
      res.json({
        matches: formattedMatches,
        processed: openInvoices.length,
        invoicesChecked: openInvoices.length,
        transactionsChecked: unassignedTx.length,
        nativeMatches: matched.length,
        unmatchedInvoices: unmatchedInvoices.length,
        aiMatches: 0
      });
      
    } catch (error) {
      console.error('❌ Reconcile Fehler:', error);
      res.status(500).json({ error: error.message });
    }
  });


  // ════════════════════════════════════════════
  // POST /api/banking/reconcile-ai
  // KI-Abgleich für die übrig gebliebenen offenen Rechnungen
  // Separat auslösbar, arbeitet in Batches
  // ════════════════════════════════════════════
  router.post('/api/banking/reconcile-ai', authenticateToken, async (req, res) => {
    try {
      const prefix = req.prefix;
      const safePrefix = prefix.replace(/[^a-zA-Z0-9_]/g, '').replace(/_$/, '');
      const socketId = req.body.socketId;
      
      if (!ai || !ai.callAI) {
        return res.status(400).json({ error: 'Keine KI konfiguriert' });
      }
      
      const openInvoices = loadOpenInvoices(prefix);
      const unassignedTx = loadUnassignedTransactions(prefix);
      const contactIbanMap = buildContactIbanMap(prefix);
      
      if (openInvoices.length === 0) {
        return res.json({ status: 'completed', matches: [], message: 'Keine offenen Rechnungen' });
      }
      
      // Zuerst nativ matchen (um die sicheren rauszufiltern)
      const { matched: nativeMatched, unmatchedInvoices } = nativeMatch(openInvoices, unassignedTx, contactIbanMap);
      
      if (unmatchedInvoices.length === 0) {
        return res.json({ 
          status: 'completed', 
          matches: formatMatches(nativeMatched), 
          message: 'Alle Rechnungen nativ zugeordnet' 
        });
      }
      
      // Native matches schon verwendet → diese Tx ausschließen
      const usedTxIds = new Set(nativeMatched.map(m => m.transactionId));
      const remainingTx = unassignedTx.filter(t => !usedTxIds.has(t.id));
      
      console.log(`🤖 KI-Abgleich: ${unmatchedInvoices.length} offene Rechnungen, ${remainingTx.length} verfügbare Transaktionen`);
      
      // Sofort antworten, KI läuft im Hintergrund
      res.json({
        status: 'processing',
        total: unmatchedInvoices.length,
        nativeMatches: nativeMatched.length,
        message: `${nativeMatched.length} nativ zugeordnet, ${unmatchedInvoices.length} werden per KI geprüft`
      });
      
      // KI-Batches im Hintergrund
      setImmediate(async () => {
        try {
          const targetSocket = socketId ? io.sockets.sockets.get(socketId) : null;
          const aiMatches = [];
          const batchSize = 10; // 10 Rechnungen pro KI-Call
          const usedInvoiceIds = new Set();
          
          for (let i = 0; i < unmatchedInvoices.length; i += batchSize) {
            const batch = unmatchedInvoices.slice(i, i + batchSize);
            const batchNum = Math.floor(i / batchSize) + 1;
            const totalBatches = Math.ceil(unmatchedInvoices.length / batchSize);
            
            // Progress senden
            const progressData = {
              progress: Math.round((i / unmatchedInvoices.length) * 100),
              processed: i,
              total: unmatchedInvoices.length,
              matched: nativeMatched.length + aiMatches.length,
              batch: batchNum,
              totalBatches
            };
            if (targetSocket) targetSocket.emit('reconcile:progress', progressData);
            io.emit(`reconcile:progress:${safePrefix}`, progressData);
            
            // Relevante Transaktionen pro Batch vorfiltern
            const relevantTxIds = new Set();
            for (const inv of batch) {
              const isIncoming = inv.type === 'incoming' || !!inv.supplier;
              const invAmount = getInvoiceAmount(inv);
              
              for (const tx of remainingTx) {
                if (usedTxIds.has(tx.id)) continue;
                const txIsExpense = tx.amount < 0;
                if (isIncoming && !txIsExpense) continue;
                if (!isIncoming && txIsExpense) continue;
                
                const txAmount = Math.abs(tx.amount);
                // Breiter filtern für KI: ±30%
                if (txAmount >= invAmount * 0.7 && txAmount <= invAmount * 1.3) {
                  relevantTxIds.add(tx.id);
                }
              }
            }
            
            const batchTx = remainingTx.filter(t => relevantTxIds.has(t.id));
            if (batchTx.length === 0) {
              console.log(`   Batch ${batchNum}/${totalBatches}: keine relevanten Transaktionen → skip`);
              continue;
            }
            
            const invData = batch.map(inv => ({
              id: inv.id,
              number: inv.number,
              date: inv.date,
              totalAmount: getInvoiceAmount(inv),
              openAmount: getOpenAmount(inv),
              type: inv.type,
              partner: inv.supplier || inv.customer || '',
              iban: inv.iban || '',
              paymentReference: inv.paymentReference || ''
            }));
            
            const txData = batchTx.map(t => ({
              id: t.id,
              date: t.date,
              amount: Math.abs(t.amount),
              isExpense: t.amount < 0,
              counterparty: t.counterparty || '',
              counterpartyIban: t.counterpartyIban || '',
              description: (t.description || '').substring(0, 150)
            }));
            
            console.log(`   Batch ${batchNum}/${totalBatches}: ${batch.length} Rechnungen × ${batchTx.length} Transaktionen`);
            
            const prompt = `Du bist ein Banking-Abgleich-System. Ordne offene Rechnungen zu Banktransaktionen zu.

STRIKTE REGELN:
- Name/Firma des Rechnungspartners MUSS zum Empfänger/Absender der Transaktion passen
- Betrag muss cent-genau passen (keine Toleranz, kein Skonto)
- Ausgaben (isExpense=true) → Eingangsrechnungen (type=incoming)
- Einnahmen (isExpense=false) → Ausgangsrechnungen (type=outgoing)
- suggestedAmount darf NICHT höher als openAmount sein
- NUR zuordnen wenn Name UND Betrag stimmen (confidence >= 0.80)

Antworte NUR mit JSON Array:
[{"invoiceId":"...","transactionId":"...","invoiceNumber":"...","suggestedAmount":1000.00,"confidence":0.90,"reason":"Name + Betrag exakt"}]

Leeres Array [] wenn keine sichere Zuordnung.

OFFENE RECHNUNGEN (${invData.length}):
${JSON.stringify(invData)}

TRANSAKTIONEN (${txData.length}):
${JSON.stringify(txData)}`;

            try {
              const result = await ai.callAI({ prompt, maxTokens: 4000 });
              const cleanJson = result.text.replace(/```json/g, '').replace(/```/g, '').trim();
              const jsonMatch = cleanJson.match(/\[[\s\S]*\]/);
              
              if (jsonMatch) {
                const parsed = JSON.parse(jsonMatch[0]);
                const valid = (Array.isArray(parsed) ? parsed : []).filter(m => 
                  m.invoiceId && m.transactionId && m.confidence >= 0.80 && m.suggestedAmount > 0 &&
                  !usedTxIds.has(m.transactionId) && !usedInvoiceIds.has(m.invoiceId)
                );
                
                // suggestedAmount kappen
                for (const m of valid) {
                  const inv = batch.find(i => i.id === m.invoiceId);
                  if (inv) {
                    const open = getOpenAmount(inv);
                    if (m.suggestedAmount > open) m.suggestedAmount = open;
                  }
                  usedTxIds.add(m.transactionId);
                  usedInvoiceIds.add(m.invoiceId);
                }
                
                aiMatches.push(...valid.map(m => ({ ...m, source: 'ai' })));
                console.log(`   → ${valid.length} KI-Matches`);
              }
            } catch (err) {
              console.error(`   ❌ Batch ${batchNum} Fehler:`, err.message);
            }
            
            // Pause zwischen Batches
            if (i + batchSize < unmatchedInvoices.length) {
              await new Promise(r => setTimeout(r, 300));
            }
          }
          
          const allMatches = [...formatMatches(nativeMatched), ...formatMatches(aiMatches)];
          
          const completeData = {
            status: 'completed',
            matches: allMatches,
            total: openInvoices.length,
            nativeMatches: nativeMatched.length,
            aiMatches: aiMatches.length,
            applied: 0
          };
          if (targetSocket) targetSocket.emit('reconcile:complete', completeData);
          io.emit(`reconcile:complete:${safePrefix}`, completeData);
          
          console.log(`✅ KI-Abgleich fertig: ${allMatches.length} Matches (${nativeMatched.length} nativ, ${aiMatches.length} KI)`);
        } catch (bgErr) {
          console.error('❌ KI Background Fehler:', bgErr);
          const errorData = { status: 'error', error: bgErr.message };
          if (socketId) { const s = io.sockets.sockets.get(socketId); if (s) s.emit('reconcile:complete', errorData); }
          io.emit(`reconcile:complete:${safePrefix}`, errorData);
        }
      });
      
    } catch (error) {
      console.error('❌ KI-Reconcile Fehler:', error);
      res.status(500).json({ error: error.message });
    }
  });


  console.log('  ✓ Bank Reconciliation Routes (nativ + KI)');


  // ════════════════════════════════════════════
  // POST /api/banking/unassign
  // Zuweisung zwischen Transaktion und Rechnung aufloesen
  // ════════════════════════════════════════════
  router.post('/api/banking/unassign', authenticateToken, async (req, res) => {
    try {
      const { transactionId, invoiceId, invoiceType } = req.body;
      const prefix = req.prefix;

      if (!transactionId || !invoiceId) {
        return res.status(400).json({ error: 'transactionId und invoiceId erforderlich' });
      }

      // 1. Transaktion aktualisieren
      const transactionsDb = getTenantDb('transactions', prefix);
      const tx = transactionsDb.getById(transactionId);
      if (tx) {
        const updates = {};
        
        // assignments Array bereinigen
        if (tx.assignments && tx.assignments.length > 0) {
          updates.assignments = tx.assignments.filter(a => a.invoiceId !== invoiceId);
          if (updates.assignments.length === 0) {
            updates.assignments = [];
            updates.linkedInvoiceId = null;
            updates.isAutoAssigned = false;
            updates.matchConfidence = null;
          }
        }
        
        // linkedInvoiceId bereinigen
        if (tx.linkedInvoiceId === invoiceId) {
          updates.linkedInvoiceId = null;
          updates.isAutoAssigned = false;
          updates.matchConfidence = null;
        }
        
        if (Object.keys(updates).length > 0) {
          transactionsDb.update(transactionId, updates);
        }
      }

      // 2. Rechnung aktualisieren
      const dbName = invoiceType === 'outgoing' ? 'invoicesOutgoing' : 'invoicesIncoming';
      const invoicesDb = getTenantDb(dbName, prefix);
      const inv = invoicesDb.getById(invoiceId);
      if (inv) {
        // Originalstatus wiederherstellen oder auf Offen setzen
        const originalStatus = inv.statusBeforeAssignment || 'Offen';
        const originalPaidAmount = inv.paidAmountBeforeAssignment || 0;
        
        invoicesDb.update(invoiceId, {
          status: originalStatus,
          paidAmount: originalPaidAmount,
          paidDate: originalPaidAmount > 0 ? inv.paidDate : null,
          paidVia: null,
          statusBeforeAssignment: null,
          paidAmountBeforeAssignment: null
        });
      }

      // 3. WebSocket-Events
      io.emit('data_change', { type: 'transaction', action: 'update', id: transactionId, prefix });
      io.emit('data_change', { type: invoiceType === 'outgoing' ? 'invoiceOutgoing' : 'invoice', action: 'update', id: invoiceId, prefix });

      console.log('🔓 Zuweisung aufgeloest:', { transactionId, invoiceId });
      res.json({ success: true });

    } catch (error) {
      console.error('Unassign Fehler:', error);
      res.status(500).json({ error: error.message });
    }
  });

  return router;
};
