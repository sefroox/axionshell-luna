// ============================================
// BANK IMPORT ROUTES
// Extrahiert aus server.js Zeilen 688-1164
// ============================================
// Enthält:
// - POST /api/analyze/import-async (Async Import mit WebSocket)
// - GET /api/bank-imports/:id/download (Download Original-Datei)
// ============================================

const express = require('express');
const router = express.Router();
const path = require('path');
const fs = require('fs');
const multer = require('multer');

module.exports = function(deps) {
  const { 
    authenticateToken,
    getTenantDb,
    io,
    UPLOADS_DIR,
    GEMINI_API_KEY,
    ai
  } = deps;

  // Multer für File Uploads
  const upload = multer({ dest: 'uploads/' });

  // Globale db Referenz für bankImports
  const db = {
    bankImports: {
      getAll: () => getTenantDb('bankImports', 'nexgen_').getAll(),
      getById: (id) => getTenantDb('bankImports', 'nexgen_').getById(id),
      create: (data) => getTenantDb('bankImports', 'nexgen_').create(data),
      update: (id, data) => getTenantDb('bankImports', 'nexgen_').update(id, data)
    }
  };


  // ════════════════════════════════════════════
  // CSV Parser (kopiert aus server.js)
  // ════════════════════════════════════════════
  const parseCSVTransactions = (csvContent, accountIban = null) => {
    console.log(`📊 Native CSV-Parser startet...`);
    
    // BOM entfernen (UTF-8 BOM: EF BB BF)
    let content = csvContent;
    if (content.charCodeAt(0) === 0xFEFF) content = content.slice(1);
    content = content.replace(/^\xEF\xBB\xBF/, '');
    
    // Zeilen splitten (Windows + Unix Zeilenumbrüche)
    const lines = content.split(/\r?\n/).filter(line => line.trim());
    console.log(`📊 CSV hat ${lines.length} Zeilen`);
    
    if (lines.length < 2) {
      return { error: 'CSV hat zu wenig Zeilen' };
    }
    
    // Header analysieren - Skip leere Zeilen am Anfang (manche CSVs haben Metadaten oben)
    let headerLineIdx = 0;
    const possibleHeaders = ['datum', 'date', 'buchung', 'betrag', 'amount', 'umsatz', 'valuta', 'wert'];
    for (let i = 0; i < Math.min(5, lines.length); i++) {
      const lower = lines[i].toLowerCase().replace(/"/g, '').replace(/ä/g, 'a').replace(/ö/g, 'o').replace(/ü/g, 'u');
      if (possibleHeaders.some(h => lower.includes(h))) {
        headerLineIdx = i;
        break;
      }
    }
    
    const delimiter = lines[headerLineIdx].includes(';') ? ';' : (lines[headerLineIdx].includes('\t') ? '\t' : ',');
    const headers = lines[headerLineIdx].split(delimiter).map(h => h.trim().toLowerCase().replace(/"/g, '').replace(/ä/g, 'a').replace(/ö/g, 'o').replace(/ü/g, 'u'));
    console.log(`📊 CSV Headers (Zeile ${headerLineIdx}): ${headers.join(' | ')}`);
    console.log(`📊 Delimiter: "${delimiter === '\t' ? 'TAB' : delimiter}"`);
    
    // Spalten-Mapping (erweiterte Keywords)
    const findColumn = (keywords) => {
      return headers.findIndex(h => keywords.some(k => h.includes(k)));
    };
    
    const dateCol = findColumn(['datum', 'date', 'buchungstag', 'valuta', 'wertstellung']);
    const amountCol = findColumn(['betrag', 'amount', 'umsatz']);
    const sollHabenCol = findColumn(['soll/haben', 's/h', 'soll / haben']);
    const sollCol = findColumn(['soll', 'debit', 'lastschrift', 'ausgabe']);
    const habenCol = findColumn(['haben', 'credit', 'gutschrift', 'einnahme', 'eingang']);
    const descCol = findColumn(['verwendung', 'description', 'buchungstext', 'zahlungsgrund']);
    const textCol = findColumn(['text']);
    
    // Oberbank-spezifisch
    const auftraggeberNameCol = findColumn(['auftraggebername', 'auftraggeber name']);
    const auftraggeberIbanCol = findColumn(['auftraggeber iban', 'auftraggeber-iban']);
    const empfangerNameCol = findColumn(['empfangername', 'empfanger name']);
    const empfangerIbanCol = findColumn(['empfanger iban', 'empfanger-iban', 'empfanger iban / kto']);
    
    // Fallback
    const nameCol = findColumn(['auftraggeber', 'empfanger', 'name', 'partner', 'counterparty', 'zahlungspflichtiger']);
    const ibanCol = findColumn(['iban', 'konto', 'kontonummer']);
    
    const isOberbankFormat = auftraggeberNameCol !== -1 && empfangerNameCol !== -1;
    
    console.log(`📊 Spalten-Mapping: Datum=${dateCol}, Betrag=${amountCol}, Soll/Haben=${sollHabenCol}`);
    
    if (dateCol === -1 || amountCol === -1) {
      console.log(`❌ Pflicht-Spalten nicht gefunden. Headers: ${headers.join(' | ')}`);
      return { error: `Pflicht-Spalten nicht gefunden. Datum: ${dateCol}, Betrag: ${amountCol}. Headers: ${headers.join(', ')}` };
    }
    
    const transactions = [];
    
    for (let i = headerLineIdx + 1; i < lines.length; i++) {
      const line = lines[i];
      if (!line.trim()) continue;
      
      // Smart CSV split - respektiert Anführungszeichen
      const values = [];
      let current = '';
      let inQuotes = false;
      for (let c = 0; c < line.length; c++) {
        const ch = line[c];
        if (ch === '"') { inQuotes = !inQuotes; }
        else if (ch === delimiter && !inQuotes) { values.push(current.trim()); current = ''; }
        else { current += ch; }
      }
      values.push(current.trim());
      
      // Datum parsen
      let dateStr = (values[dateCol] || '').replace(/"/g, '');
      let date = null;
      
      if (dateStr) {
        // DD.MM.YYYY → YYYY-MM-DD
        const dotMatch = dateStr.match(/(\d{1,2})\.(\d{1,2})\.(\d{4})/);
        if (dotMatch) {
          date = `${dotMatch[3]}-${dotMatch[2].padStart(2, '0')}-${dotMatch[1].padStart(2, '0')}`;
        } else if (dateStr.match(/^\d{4}-\d{2}-\d{2}$/)) {
          date = dateStr;
        }
      }
      
      if (!date) continue;
      
      // Betrag parsen
      let amountStr = (values[amountCol] || '').replace(/"/g, '').trim();
      amountStr = amountStr.replace(/\s/g, '').replace(/\./g, '').replace(',', '.');
      let amount = parseFloat(amountStr) || 0;
      
      // Soll/Haben Logik
      if (sollHabenCol !== -1) {
        const sollHaben = (values[sollHabenCol] || '').replace(/"/g, '').trim().toUpperCase();
        if (sollHaben === 'S' || sollHaben === 'SOLL') {
          amount = -Math.abs(amount);
        } else if (sollHaben === 'H' || sollHaben === 'HABEN') {
          amount = Math.abs(amount);
        }
      } else if (sollCol !== -1 && habenCol !== -1) {
        const sollStr = (values[sollCol] || '').replace(/"/g, '').replace(/\s/g, '').replace(/\./g, '').replace(',', '.');
        const habenStr = (values[habenCol] || '').replace(/"/g, '').replace(/\s/g, '').replace(/\./g, '').replace(',', '.');
        const soll = parseFloat(sollStr) || 0;
        const haben = parseFloat(habenStr) || 0;
        if (soll > 0) amount = -soll;
        else if (haben > 0) amount = haben;
      }
      
      if (amount === 0) continue;
      
      // Counterparty
      let counterpartyName = '';
      let counterpartyIban = '';
      
      if (isOberbankFormat) {
        if (amount < 0) {
          counterpartyName = (values[empfangerNameCol] || '').replace(/"/g, '');
          counterpartyIban = (values[empfangerIbanCol] || '').replace(/"/g, '');
        } else {
          counterpartyName = (values[auftraggeberNameCol] || '').replace(/"/g, '');
          counterpartyIban = (values[auftraggeberIbanCol] || '').replace(/"/g, '');
        }
        if (!counterpartyName && amount < 0) {
          counterpartyName = (values[empfangerNameCol] || '').replace(/"/g, '');
          counterpartyIban = (values[empfangerIbanCol] || '').replace(/"/g, '');
        }
      } else {
        counterpartyName = nameCol !== -1 ? (values[nameCol] || '').replace(/"/g, '') : '';
        counterpartyIban = ibanCol !== -1 ? (values[ibanCol] || '').replace(/"/g, '') : '';
      }
      
      // Beschreibung
      let description = '';
      if (descCol !== -1) description = (values[descCol] || '').replace(/"/g, '');
      if (!description && textCol !== -1) description = (values[textCol] || '').replace(/"/g, '');
      
      transactions.push({ date, amount, counterpartyName, counterpartyIban, description });
    }
    
    console.log(`📊 Native Parser: ${transactions.length} Transaktionen extrahiert`);
    
    if (transactions.length === 0) {
      return { error: 'Keine Transaktionen gefunden' };
    }
    
    const dates = transactions.map(t => t.date).filter(d => d).sort();
    const summary = {
      dateFrom: dates[0] || null,
      dateTo: dates[dates.length - 1] || null,
      totalCount: transactions.length,
      totalIncome: transactions.filter(t => t.amount > 0).reduce((sum, t) => sum + t.amount, 0),
      totalExpense: Math.abs(transactions.filter(t => t.amount < 0).reduce((sum, t) => sum + t.amount, 0)),
      parsedNatively: true
    };
    
    return { transactions, summary };
  };


  // ════════════════════════════════════════════
  // POST /api/analyze/import-async
  // Asynchroner CSV-Import mit WebSocket-Fortschritt
  // ════════════════════════════════════════════
  router.post('/api/analyze/import-async', authenticateToken, upload.single('file'), async (req, res) => {
    try {
      if (!req.file) return res.status(400).json({ error: 'Keine Datei hochgeladen' });

      const filePath = req.file.path;
      const originalName = req.file.originalname;
      const importType = req.body.type || 'transactions';
      const socketId = req.body.socketId;
      const prefix = req.prefix;
      const safePrefix = prefix.replace(/[^a-zA-Z0-9_]/g, '').replace(/_$/, '');
      
      if (importType !== 'transactions') {
        return res.status(400).json({ error: 'Async-Import nur für Transaktionen unterstützt' });
      }
      
      // Import-ID generieren
      const importId = `imp-${Date.now()}`;
      const savedFileName = `${importId}_${originalName}`;
      
      // Ordner erstellen
      const importDir = path.join(UPLOADS_DIR, safePrefix, 'bank_imports');
      if (!fs.existsSync(importDir)) {
        fs.mkdirSync(importDir, { recursive: true });
      }
      
      // Datei speichern
      const savedFilePath = path.join(importDir, savedFileName);
      fs.copyFileSync(filePath, savedFilePath);
      
      // Datei lesen (CSV oder Excel)
      let textContent;
      const isExcel = originalName.toLowerCase().match(/\.xlsx?$/);
      
      if (isExcel) {
        // Excel -> CSV konvertieren
        const ExcelJS = require('exceljs');
        const workbook = new ExcelJS.Workbook();
        await workbook.xlsx.readFile(filePath);
        const sheet = workbook.worksheets[0];
        if (!sheet) {
          if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
          return res.status(400).json({ error: 'Excel-Datei hat keine Tabelle' });
        }
        const rows = [];
        sheet.eachRow((row) => {
          const vals = row.values.slice(1).map(v => {
            if (v instanceof Date) return v.toISOString().split('T')[0];
            if (typeof v === 'object' && v !== null) {
              if (v.text) return v.text;
              if (v.result !== undefined) return String(v.result);
              return String(v);
            }
            return v != null ? String(v) : '';
          });
          rows.push(vals.join(';'));
        });
        textContent = rows.join('\n');
        console.log(`📊 Excel konvertiert: ${sheet.name}, ${rows.length} Zeilen`);
      } else {
        textContent = fs.readFileSync(filePath, 'utf-8');
      }
      
      const csvLines = textContent.split('\n').filter(l => l.trim());
      const csvLineCount = csvLines.length - 1;
      
      console.log(`📊 Async-Import gestartet: ${originalName} (${csvLineCount} Zeilen)`);
      
      // Tenant-spezifische DB
      const bankImportsDb = getTenantDb('bankImports', prefix);
      
      // Nativen Parser verwenden
      const nativeResult = parseCSVTransactions(textContent);
      
      if (nativeResult.transactions && nativeResult.transactions.length > 0) {
        console.log(`✅ Nativer Parser erfolgreich: ${nativeResult.transactions.length} Transaktionen`);
        
        const allTransactions = nativeResult.transactions;
        const dates = allTransactions.map(t => t.date).filter(d => d).sort();
        
        const importEntry = {
          id: importId,
          fileName: originalName,
          savedFile: savedFileName,
          importDate: new Date().toISOString(),
          dateFrom: dates[0] || null,
          dateTo: dates[dates.length - 1] || null,
          transactionCount: allTransactions.length,
          totalIncome: allTransactions.filter(t => t.amount > 0).reduce((sum, t) => sum + t.amount, 0),
          totalExpense: allTransactions.filter(t => t.amount < 0).reduce((sum, t) => sum + Math.abs(t.amount), 0),
          status: 'completed',
          totalChunks: 1,
          processedChunks: 1
        };
        bankImportsDb.create(importEntry);
        
        // Temp-Datei löschen
        if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
        
        // WebSocket-Events
        const targetSocket = socketId ? io.sockets.sockets.get(socketId) : null;
        const completedEvent = {
          importId,
          chunkNumber: 1,
          totalChunks: 1,
          processedTransactions: allTransactions.length,
          status: 'completed',
          transactions: allTransactions,
          summary: nativeResult.summary
        };
        
        if (targetSocket) {
          targetSocket.emit('import:progress', completedEvent);
          targetSocket.emit('import:completed', completedEvent);
        }
        io.emit(`import:progress:${safePrefix}`, completedEvent);
        io.emit(`import:completed:${safePrefix}`, completedEvent);
        
        return res.json({
          success: true,
          importId,
          fileName: originalName,
          totalLines: csvLineCount,
          totalChunks: 1,
          processedChunks: 1,
          status: 'completed',
          transactions: allTransactions,
          summary: nativeResult.summary,
          message: `${allTransactions.length} Transaktionen erfolgreich importiert`
        });
      }
      
      // Parser fehlgeschlagen
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
      return res.status(400).json({ 
        error: nativeResult.error || 'CSV konnte nicht geparst werden',
        hint: 'Prüfe das CSV-Format (Spalten: Datum, Betrag, Verwendungszweck)'
      });
      
    } catch (error) {
      console.error('❌ Async-Import-Fehler:', error);
      res.status(500).json({ error: error.message });
    }
  });


  // ════════════════════════════════════════════
  // GET /api/bank-imports/:id/download
  // Original-Datei herunterladen
  // ════════════════════════════════════════════
  router.get('/api/bank-imports/:id/download', authenticateToken, (req, res) => {
    const prefix = req.prefix;
    const safePrefix = prefix.replace(/[^a-zA-Z0-9_]/g, '').replace(/_$/, '');
    
    const bankImportsDb = getTenantDb('bankImports', prefix);
    const imp = bankImportsDb.getById(req.params.id);
    
    if (!imp) return res.status(404).json({ error: 'Import nicht gefunden' });
    
    // Prüfe neuen Tenant-Pfad zuerst, dann Legacy
    let filePath = path.join(UPLOADS_DIR, safePrefix, 'bank_imports', imp.savedFile);
    if (!fs.existsSync(filePath)) {
      filePath = path.join(UPLOADS_DIR, 'bank_imports', imp.savedFile);
    }
    
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: 'Datei nicht gefunden' });
    }
    
    res.download(filePath, imp.fileName);
  });

  // ════════════════════════════════════════════
  // POST /api/analyze/import-pdf
  // PDF-Vision-Import (KI-basierte Kontoauszug-Analyse)
  // ════════════════════════════════════════════
  router.post('/api/analyze/import-pdf', authenticateToken, upload.single('file'), async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ error: 'Keine Datei hochgeladen' });
      }
      
      if (!GEMINI_API_KEY) {
        return res.status(400).json({ error: 'Keine KI konfiguriert. Bitte GEMINI_API_KEY in .env setzen.' });
      }
      
      const prefix = req.prefix;
      const safePrefix = prefix.replace(/[^a-zA-Z0-9_]/g, '').replace(/_$/, '');
      const accountId = req.body.accountId || 'default';
      const socketId = req.body.socketId;
      
      console.log(`📄 PDF-Vision-Import gestartet: ${req.file.originalname}`);
      
      // PDF als Base64 lesen
      const pdfBuffer = fs.readFileSync(req.file.path);
      const pdfBase64 = pdfBuffer.toString('base64');
      
      // Fortschritt senden
      if (socketId) {
        io.to(socketId).emit('pdf:progress', { 
          status: 'analyzing', 
          message: 'PDF wird von KI analysiert...',
          progress: 30
        });
      }
      
      // AI Service prüfen
      if (!ai || !ai.callAI) {
        return res.status(500).json({ error: 'AI Service nicht verfügbar' });
      }
      
      const prompt = `Analysiere diesen Kontoauszug (PDF) und extrahiere ALLE Transaktionen.

WICHTIG: Extrahiere JEDE einzelne Transaktion aus dem Dokument.

Für jede Transaktion extrahiere:
- date: Datum im Format YYYY-MM-DD
- amount: Betrag als Zahl (positiv für Eingänge/Gutschriften, negativ für Ausgänge/Lastschriften)
- description: Verwendungszweck/Beschreibung
- counterpartyName: Name des Empfängers/Absenders
- counterpartyIban: IBAN wenn vorhanden

Antworte NUR mit einem JSON-Array:
[
  {
    "date": "2025-01-15",
    "amount": -150.00,
    "description": "Miete Januar",
    "counterpartyName": "Hausverwaltung GmbH",
    "counterpartyIban": "AT123456789012345678"
  }
]

REGELN:
- Lastschriften, Abbuchungen, Überweisungen raus = NEGATIV
- Gutschriften, Eingänge, Zahlungseingänge = POSITIV
- Deutsche Zahlenformate (1.234,56) in 1234.56 umwandeln
- Extrahiere ALLE Transaktionen, keine auslassen!`;

      let responseText;
      try {
        const result = await ai.callAI({
          prompt,
          imageBase64: pdfBase64,
          mimeType: 'application/pdf',
          maxTokens: 16000
        });
        responseText = result.text;
        console.log(`🤖 PDF-Import verwendet: ${result.provider}`);
      } catch (err) {
        console.error('❌ KI Fehler:', err.message);
        return res.status(500).json({ error: `KI-Analyse fehlgeschlagen: ${err.message}` });
      }
      
      // Fortschritt
      if (socketId) {
        io.to(socketId).emit('pdf:progress', { 
          status: 'parsing', 
          message: 'Transaktionen werden verarbeitet...',
          progress: 70
        });
      }
      
      // JSON extrahieren
      let transactions = [];
      try {
        const jsonMatch = responseText.match(/\[[\s\S]*\]/);
        if (jsonMatch) {
          transactions = JSON.parse(jsonMatch[0]);
        }
      } catch (parseErr) {
        console.error('❌ JSON Parse Fehler:', parseErr.message);
        return res.status(500).json({ error: 'Konnte Transaktionen nicht parsen' });
      }
      
      if (!transactions || transactions.length === 0) {
        return res.status(400).json({ error: 'Keine Transaktionen im PDF gefunden' });
      }
      
      console.log(`✅ ${transactions.length} Transaktionen aus PDF extrahiert`);
      
      // Import-Eintrag erstellen
      const importId = `imp-pdf-${Date.now()}`;
      const bankImportsDb = getTenantDb('bankImports', prefix);
      
      const dates = transactions.map(t => t.date).filter(d => d).sort();
      const importEntry = {
        id: importId,
        fileName: req.file.originalname,
        savedFile: null,
        importDate: new Date().toISOString(),
        dateFrom: dates[0] || null,
        dateTo: dates[dates.length - 1] || null,
        transactionCount: transactions.length,
        totalIncome: transactions.filter(t => t.amount > 0).reduce((sum, t) => sum + t.amount, 0),
        totalExpense: transactions.filter(t => t.amount < 0).reduce((sum, t) => sum + Math.abs(t.amount), 0),
        status: 'completed',
        source: 'pdf-vision'
      };
      bankImportsDb.create(importEntry);
      
      // Temp löschen
      if (fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
      
      // Abschluss
      if (socketId) {
        io.to(socketId).emit('pdf:progress', { 
          status: 'completed', 
          message: `${transactions.length} Transaktionen importiert`,
          progress: 100
        });
      }
      
      res.json({
        success: true,
        importId,
        transactions,
        summary: {
          count: transactions.length,
          dateFrom: dates[0],
          dateTo: dates[dates.length - 1],
          totalIncome: importEntry.totalIncome,
          totalExpense: importEntry.totalExpense
        }
      });
      
    } catch (error) {
      console.error('❌ PDF-Import Fehler:', error);
      if (req.file && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
      res.status(500).json({ error: error.message || 'PDF-Import fehlgeschlagen' });
    }
  });

  console.log('  ✓ Bank Import Routes (3 Endpunkte)');
  return router;
};
