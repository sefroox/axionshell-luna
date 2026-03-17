// ============================================
// AI ROUTES
// Extrahiert aus server.js Zeile 6494-6751, 12694-12751
// ============================================
const express = require('express');

module.exports = function(deps) {
  const router = express.Router();
  const { 
    authenticateToken,
    ai,  // AI Service aus services/ai
    getTenantDb,
    getTenantDocumentDir,
    GEMINI_API_KEY
  } = deps;

  // GET /api/ai/status - AI Konfigurationsstatus
  router.get('/api/ai/status', (req, res) => {
    const status = ai ? ai.getStatus() : { configured: !!GEMINI_API_KEY };
    res.json({
      ...status,
      capabilities: ['vision', 'text', 'pdf-analysis', 'email-analysis']
    });
  });

  // POST /api/ai/analyze-email - Email-Analyse
  router.post('/api/ai/analyze-email', authenticateToken, async (req, res) => {
    try {
      const { subject, body, sender } = req.body;
      
      if (!ai || !ai.isConfigured()) {
        return res.status(400).json({ error: 'KI nicht konfiguriert' });
      }
      
      const prompt = `Analysiere diese E-Mail und antworte NUR mit validem JSON.

Absender: ${sender}
Betreff: ${subject}
Inhalt: ${body?.substring(0, 3000) || ''}

JSON Schema:
{
  "category": "invoice" | "inquiry" | "complaint" | "spam" | "newsletter" | "general",
  "priority": "high" | "medium" | "low",
  "summary": "Kurze Zusammenfassung auf Deutsch (max 100 Zeichen)",
  "suggestedReply": "Professioneller Antwortvorschlag auf Deutsch",
  "invoiceData": {
    "supplier": "Lieferantenname falls erkennbar",
    "amount": 0,
    "date": "YYYY-MM-DD",
    "number": "Rechnungsnummer",
    "category": "Kostenkategorie"
  }
}

Hinweise:
- invoiceData nur ausfüllen wenn category="invoice"
- suggestedReply soll höflich und professionell sein
- Bei Spam: suggestedReply leer lassen`;

      const result = await ai.chatWithGemini(prompt);
      
      // Parse JSON from response (chatWithGemini returns string directly)
      const text = result || '{}';
      const jsonMatch = text.match(/```json\s*([\s\S]*?)\s*```/) || text.match(/\{[\s\S]*\}/);
      const analysis = JSON.parse(jsonMatch ? (jsonMatch[1] || jsonMatch[0]) : text);
      
      res.json(analysis);
    } catch (error) {
      console.error('❌ Email-Analyse-Fehler:', error.message);
      res.status(500).json({ 
        error: error.message,
        category: 'general',
        summary: 'Analyse fehlgeschlagen',
        suggestedReply: 'Vielen Dank für Ihre Nachricht. Wir werden uns in Kürze bei Ihnen melden.'
      });
    }
  });

  // POST /api/ai/email-chat - Email-Kontext Chat
  router.post('/api/ai/email-chat', authenticateToken, async (req, res) => {
    try {
      const { emailContext, userMessage, chatHistory } = req.body;
      
      if (!ai || !ai.isConfigured()) {
        return res.status(400).json({ error: 'KI nicht konfiguriert' });
      }
      
      const historyText = chatHistory?.map(m => `${m.role === 'user' ? 'Benutzer' : 'Assistent'}: ${m.content}`).join('\n') || '';
      
      const prompt = `Du bist ein hilfreicher E-Mail-Assistent für ein deutsches Unternehmen.

E-Mail-Kontext:
- Von: ${emailContext.sender}
- Betreff: ${emailContext.subject}
- Inhalt: ${emailContext.body?.substring(0, 2000) || ''}
- Bisherige Analyse: ${emailContext.analysis || 'Keine'}

${historyText ? `Bisheriger Chat:\n${historyText}\n` : ''}

Benutzer: ${userMessage}

Antworte hilfreich auf Deutsch. Wenn der Benutzer um eine Antwort-E-Mail bittet, formuliere sie professionell.`;

      const result = await ai.chatWithGemini(prompt);
      
      res.json({ response: result });
    } catch (error) {
      console.error('❌ Email-Chat-Fehler:', error.message);
      res.status(500).json({ error: error.message });
    }
  });

  // POST /api/ai/chat - Allgemeiner Chat
  router.post('/api/ai/chat', authenticateToken, async (req, res) => {
    const { message, context } = req.body;
    
    if (!message) {
      return res.status(400).json({ error: 'Nachricht erforderlich' });
    }
    
    // Kontext sammeln
    const prefix = req.prefix;
    let appContext = { user: req.user };
    
    try {
      const invoicesInDb = getTenantDb('invoicesIncoming', prefix);
      const invoicesOutDb = getTenantDb('invoicesOutgoing', prefix);
      appContext.invoices = {
        incoming: invoicesInDb.getAll().length,
        outgoing: invoicesOutDb.getAll().length
      };
    } catch (e) {
      appContext.invoices = { incoming: 0, outgoing: 0 };
    }
    
    if (ai && ai.isConfigured()) {
      try {
        const prompt = `Du bist ein hilfreicher Assistent für eine Firmenapp. 
Kontext: ${JSON.stringify(appContext)}
Benutzer-Kontext: ${JSON.stringify(context || {})}

Frage: ${message}

Antworte auf Deutsch und hilfreich.`;

        const result = await ai.chatWithGemini(prompt);
        
        res.json({ 
          response: result,
          context: appContext
        });
      } catch (error) {
        console.error('KI-Chat Fehler:', error);
        res.json({ 
          response: 'KI-Antwort nicht verfügbar. Bitte versuchen Sie es später erneut.',
          context: appContext
        });
      }
    } else {
      res.json({ 
        response: 'KI nicht konfiguriert. Bitte GEMINI_API_KEY in .env setzen.',
        context: appContext
      });
    }
  });

  // POST /api/ai/analyze-loan - Darlehens-Analyse
  router.post('/api/ai/analyze-loan', authenticateToken, async (req, res) => {
    try {
      const { principal, interestRate, termMonths, monthlyPayment, totalInterest } = req.body;
      
      if (!ai || !ai.isConfigured()) {
        return res.json({ 
          analysis: 'KI-Analyse nicht verfügbar',
          recommendation: 'Bitte GEMINI_API_KEY konfigurieren für Darlehensanalyse.'
        });
      }
      
      const prompt = `Analysiere dieses Darlehen kurz und gib Empfehlungen auf Deutsch:
- Darlehenssumme: ${principal}€
- Zinssatz: ${interestRate}%
- Laufzeit: ${termMonths} Monate
- Monatliche Rate: ${monthlyPayment}€
- Gesamtzinsen: ${totalInterest}€

Antworte mit JSON: { "analysis": "...", "recommendation": "..." }`;

      const result = await ai.chatWithGemini(prompt);
      const text = result || '{}';
      const jsonMatch = text.match(/```json\s*([\s\S]*?)\s*```/) || text.match(/\{[\s\S]*\}/);
      const analysis = JSON.parse(jsonMatch ? (jsonMatch[1] || jsonMatch[0]) : text);
      
      res.json(analysis);
    } catch (error) {
      console.error('Loan Analysis Error:', error);
      res.json({ 
        analysis: 'Analyse fehlgeschlagen',
        recommendation: 'Bitte überprüfen Sie die Eingabedaten.'
      });
    }
  });

  // ════════════════════════════════════════════
  // POST /api/ai/test - KI-Verbindung testen
  // ════════════════════════════════════════════
  router.post('/api/ai/test', authenticateToken, async (req, res) => {
    try {
      if (!ai || !ai.isConfigured()) {
        return res.json({ success: false, message: 'GEMINI_API_KEY nicht in .env konfiguriert' });
      }
      const result = await ai.chatWithGemini('Antworte nur mit: OK');
      res.json({ success: true, message: result ? 'Verbindung erfolgreich' : 'Keine Antwort' });
    } catch (error) {
      console.error('❌ AI Test Fehler:', error.message);
      res.json({ success: false, message: error.message });
    }
  });

  // ════════════════════════════════════════════
  // POST /api/ai/process-csv - CSV mit KI analysieren
  // ════════════════════════════════════════════
  router.post('/api/ai/process-csv', authenticateToken, async (req, res) => {
    try {
      const { csvText, categories } = req.body;
      if (!csvText) return res.status(400).json({ error: 'csvText erforderlich' });
      if (!ai || !ai.isConfigured()) return res.status(400).json({ error: 'KI nicht konfiguriert' });

      const prompt = `
Analyze this CSV data of invoices. Map the columns correctly to the target fields.

Target Fields per Item:
- supplier (string)
- number (string, invoice number)
- date (string, YYYY-MM-DD)
- amount (number)
- category (string, choose best match from: ${(categories || []).join(', ')})
- description (string, optional content/item text)

CSV Data:
${csvText.substring(0, 50000)}

Return ONLY a JSON Array of objects. If a row is invalid/header, skip it.
Example: [{"supplier": "Amazon", "amount": 20.50, ...}, ...]`;

      const result = await ai.chatWithGemini(prompt);
      const cleaned = (result || '[]').replace(/```json/g, '').replace(/```/g, '').trim();
      const parsed = JSON.parse(cleaned);
      res.json(Array.isArray(parsed) ? parsed : []);
    } catch (error) {
      console.error('❌ CSV-Analyse-Fehler:', error.message);
      res.status(500).json({ error: error.message });
    }
  });

  // ════════════════════════════════════════════
  // POST /api/ai/analyze-invoice - Rechnungsbild analysieren
  // ════════════════════════════════════════════
  router.post('/api/ai/analyze-invoice', authenticateToken, async (req, res) => {
    try {
      const { base64Data, mimeType } = req.body;
      if (!base64Data) return res.status(400).json({ error: 'base64Data erforderlich' });
      if (!ai || !ai.isConfigured()) return res.status(400).json({ error: 'KI nicht konfiguriert' });

      const prompt = `Analyze this invoice (ALL PAGES if multi-page) and extract the following data as JSON:
{
  "supplier": "company/person name who sent the invoice",
  "number": "invoice number/reference",
  "date": "invoice date in YYYY-MM-DD format",
  "dueDate": "due date in YYYY-MM-DD format if visible",
  "amount": FINAL gross/total amount (NOT subtotals) - the amount to be paid,
  "netAmount": FINAL net amount if visible (NOT subtotals),
  "taxRate": VAT/tax rate as number (e.g. 20 for 20%),
  "iban": "IBAN bank account (may be on last page or footer)",
  "bic": "BIC/SWIFT code (may be on last page)",
  "category": "best category guess",
  "aiSuggestion": "brief summary of what this invoice is for"
}

IMPORTANT for multi-page documents:
- Look for the FINAL total amount
- Ignore subtotals or page totals
- IBAN/BIC are often in the footer or on the last page

Return ONLY valid JSON, no markdown.`;

      // Bild-Daten bereinigen (data:...;base64, prefix entfernen)
      const cleanBase64 = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
      const result = await ai.analyzeWithGemini(cleanBase64, mimeType || 'image/jpeg', prompt);
      const cleaned = (result || '{}').replace(/```json/g, '').replace(/```/g, '').trim();
      res.json(JSON.parse(cleaned));
    } catch (error) {
      console.error('❌ Rechnungsanalyse-Fehler:', error.message);
      res.status(500).json({ error: error.message });
    }
  });

  // ════════════════════════════════════════════
  // POST /api/ai/analyze-outgoing-invoice - Ausgangsrechnung analysieren + speichern
  // ════════════════════════════════════════════
  router.post('/api/ai/analyze-outgoing-invoice', authenticateToken, async (req, res) => {
    try {
      const { file, fileName, mimeType } = req.body;
      if (!file) return res.status(400).json({ error: 'file (base64) erforderlich' });
      if (!ai || !ai.isConfigured()) return res.status(400).json({ error: 'KI nicht konfiguriert' });

      const prefix = req.prefix;

      const prompt = `Analysiere diese AUSGANGSRECHNUNG und extrahiere als JSON:
{
  "customer": "Name des Kunden/Empfängers",
  "number": "Rechnungsnummer",
  "date": "Rechnungsdatum YYYY-MM-DD",
  "dueDate": "Fälligkeitsdatum YYYY-MM-DD falls sichtbar",
  "amount": Bruttobetrag als Zahl,
  "netAmount": Nettobetrag als Zahl,
  "taxAmount": USt-Betrag als Zahl,
  "taxRate": Steuersatz als Zahl (z.B. 20),
  "iban": "IBAN falls sichtbar",
  "bic": "BIC falls sichtbar"
}

WICHTIG bei mehrseitigen Dokumenten:
- Suche den ENDBETRAG (nicht Zwischensummen)
- IBAN/BIC stehen oft in der Fußzeile oder auf der letzten Seite
- Gib NUR valides JSON zurück, kein Markdown.`;

      // Base64 bereinigen
      const cleanBase64 = file.includes(',') ? file.split(',')[1] : file;
      const result = await ai.analyzeWithGemini(cleanBase64, mimeType || 'application/pdf', prompt);
      const cleaned = (result || '{}').replace(/```json/g, '').replace(/```/g, '').trim();
      let parsed;
      try {
        parsed = JSON.parse(cleaned);
      } catch (e) {
        parsed = {};
      }

      // Datei speichern
      let fileUrl = '';
      try {
        const fs = require('fs');
        const path = require('path');
        const dir = getTenantDocumentDir(prefix, 'ausgangsrechnungen');
        const ext = path.extname(fileName || 'rechnung.pdf') || '.pdf';
        const safeCustomer = (parsed.customer || 'Unbekannt').replace(/[^a-zA-Z0-9äöüÄÖÜß_-]/g, '_').substring(0, 30);
        const safeNumber = (parsed.number || '').replace(/[^a-zA-Z0-9äöüÄÖÜß_-]/g, '_').substring(0, 20);
        const timestamp = Date.now();
        const savedName = safeNumber ? `${safeCustomer}_${safeNumber}${ext}` : `${safeCustomer}_${timestamp}${ext}`;
        const destPath = path.join(dir, savedName);
        
        const buffer = Buffer.from(cleanBase64, 'base64');
        fs.writeFileSync(destPath, buffer);
        
        const safePrefix = prefix.replace(/[^a-zA-Z0-9_]/g, '').replace(/_$/, '');
        fileUrl = `/uploads/${safePrefix}/ausgangsrechnungen/${savedName}`;
      } catch (saveErr) {
        console.error('⚠️ Datei speichern fehlgeschlagen:', saveErr.message);
      }

      res.json({
        ...parsed,
        fileUrl
      });
    } catch (error) {
      console.error('❌ AR-Analyse-Fehler:', error.message);
      res.status(500).json({ error: error.message });
    }
  });

  // ════════════════════════════════════════════
  // POST /api/ai/reconcile - Bank-Abgleich mit KI
  // ════════════════════════════════════════════
  router.post('/api/ai/reconcile', authenticateToken, async (req, res) => {
    try {
      const { transactions, invoices, mode } = req.body;
      if (!transactions?.length || !invoices?.length) return res.json([]);
      if (!ai || !ai.isConfigured()) return res.status(400).json({ error: 'KI nicht konfiguriert' });

      const isAdvanced = mode === 'advanced';

      const prompt = isAdvanced
        ? `Aufgabe: Ordne Banktransaktionen zu Rechnungen zu.

WICHTIG - Erkenne diese Szenarien:
1. EINZELZUWEISUNG: Eine Transaktion passt zu einer Rechnung (Betrag ±2%)
2. SAMMELBUCHUNG: Eine Transaktion bezahlt MEHRERE Rechnungen
3. TEILZAHLUNG: Transaktionsbetrag ist kleiner als Rechnungsbetrag

Regeln:
- Datum der Transaktion ist meist NACH dem Rechnungsdatum
- Suche nach Rechnungsnummern (RE-, V-, AR-) im Verwendungszweck
- Fuzzy-Match bei Partnernamen
- Bei Sammelbuchungen: Prüfe ob Summe der Rechnungen zum Transaktionsbetrag passt

Antworte NUR mit JSON Array:
[{
  "transactionId": "tx-id",
  "matches": [{ "invoiceId": "inv-id", "invoiceNumber": "RE-001", "suggestedAmount": 1000.00, "confidence": 0.95 }],
  "isBatchPayment": true/false
}]

Nur Matches mit confidence > 0.7 zurückgeben.

Transaktionen: ${JSON.stringify(transactions)}
Rechnungen: ${JSON.stringify(invoices)}`
        : `Task: Match bank transactions to invoices.

Rules:
1. Match if amounts are very close (within 1%).
2. Date of transaction is usually AFTER invoice date.
3. Look for invoice numbers in transaction description.
4. Fuzzy match partner names.
5. Return JSON array: [{ "transactionId": "...", "invoiceId": "...", "confidence": 0.0-1.0 }]
6. Only return matches with confidence > 0.7.

Transactions: ${JSON.stringify(transactions)}
Invoices: ${JSON.stringify(invoices)}`;

      const result = await ai.chatWithGemini(prompt);
      const cleaned = (result || '[]').replace(/```json/g, '').replace(/```/g, '').trim();
      const parsed = JSON.parse(cleaned);
      res.json(Array.isArray(parsed) ? parsed : []);
    } catch (error) {
      console.error('❌ Reconciliation-Fehler:', error.message);
      res.status(500).json({ error: error.message });
    }
  });

  return router;
};
