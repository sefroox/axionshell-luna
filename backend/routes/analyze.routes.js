// ============================================
// ANALYZE ROUTES (OCR, Vision, Import)
// Extrahiert aus server.js Zeilen 1792-2712
// ============================================

const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const ExcelJS = require('exceljs');

module.exports = function(deps) {
  const { 
    authenticateToken, 
    optionalAuth,
    io,
    ai,  // services.ai mit analyzeWithGemini, analyzeTextWithGemini
    UPLOADS_DIR,
    GEMINI_API_KEY,
    syncArchiveFolder  // Für Auto-Sync nach Analyse
  } = deps;

  // ─────────────────────────────────────────────
  // FILE HELPERS
  // ─────────────────────────────────────────────
  const fileToBase64 = (filePath) => {
    const fileBuffer = fs.readFileSync(filePath);
    return fileBuffer.toString('base64');
  };

  const getMimeType = (filename) => {
    const ext = path.extname(filename).toLowerCase();
    const mimeTypes = {
      '.pdf': 'application/pdf',
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.gif': 'image/gif',
      '.webp': 'image/webp',
      '.csv': 'text/csv',
      '.txt': 'text/plain',
      '.xml': 'text/xml',
      '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    };
    return mimeTypes[ext] || 'application/octet-stream';
  };

  const isTextBasedFile = (filename) => {
    const ext = path.extname(filename).toLowerCase();
    return ['.csv', '.txt', '.xml'].includes(ext);
  };

  // ─────────────────────────────────────────────
  // MULTER KONFIGURATION
  // ─────────────────────────────────────────────
  const upload = multer({
    storage: multer.diskStorage({
      destination: (req, file, cb) => {
        const uploadDir = path.join(UPLOADS_DIR, 'temp');
        if (!fs.existsSync(uploadDir)) {
          fs.mkdirSync(uploadDir, { recursive: true });
        }
        cb(null, uploadDir);
      },
      filename: (req, file, cb) => cb(null, `${Date.now()}_${file.originalname}`)
    }),
    limits: { fileSize: 50 * 1024 * 1024 }
  });

  // ─────────────────────────────────────────────
  // HELPER: CSV Chunk-Verarbeitung
  // ─────────────────────────────────────────────
  const analyzeCSVInChunks = async (csvContent, chunkSize = 50) => {
    const lines = csvContent.split('\n').filter(line => line.trim());
    
    if (lines.length < 2) {
      return { error: 'CSV hat zu wenig Zeilen' };
    }
    
    const header = lines[0];
    const dataLines = lines.slice(1);
    const totalLines = dataLines.length;
    
    console.log(`📊 CSV Chunk-Verarbeitung: ${totalLines} Zeilen`);
    
    const allTransactions = [];
    
    for (let i = 0; i < dataLines.length; i += chunkSize) {
      const chunk = dataLines.slice(i, i + chunkSize);
      const chunkNumber = Math.floor(i / chunkSize) + 1;
      const totalChunks = Math.ceil(dataLines.length / chunkSize);
      
      console.log(`🔄 Chunk ${chunkNumber}/${totalChunks}`);
      
      const chunkCSV = header + '\n' + chunk.join('\n');
      
      const prompt = `Analysiere diesen Bankauszug und extrahiere ALLE Transaktionen.

KRITISCH für Beträge:
- Eingänge/Gutschriften = POSITIV
- Ausgänge/Lastschriften = NEGATIV

Format:
{
  "transactions": [
    {
      "date": "YYYY-MM-DD",
      "amount": "Zahl MIT VORZEICHEN",
      "counterpartyName": "Name",
      "counterpartyIban": "IBAN",
      "description": "Verwendungszweck"
    }
  ]
}`;

      try {
        const aiResponse = await ai.analyzeTextWithGemini(chunkCSV, prompt);
        
        let jsonStr = aiResponse;
        const jsonMatch = aiResponse.match(/```json\n?([\s\S]*?)\n?```/);
        if (jsonMatch) jsonStr = jsonMatch[1];
        else {
          const objMatch = aiResponse.match(/\{[\s\S]*\}/);
          if (objMatch) jsonStr = objMatch[0];
        }
        
        const chunkData = JSON.parse(jsonStr);
        
        if (chunkData.transactions && Array.isArray(chunkData.transactions)) {
          allTransactions.push(...chunkData.transactions);
          console.log(`  ✅ Chunk ${chunkNumber}: ${chunkData.transactions.length} Transaktionen`);
        }
        
        if (i + chunkSize < dataLines.length) {
          await new Promise(resolve => setTimeout(resolve, 500));
        }
        
      } catch (chunkErr) {
        console.error(`❌ Chunk ${chunkNumber} Fehler:`, chunkErr.message);
      }
    }
    
    return { transactions: allTransactions, totalLines };
  };

  // ════════════════════════════════════════════
  // POST /api/analyze/invoice
  // ════════════════════════════════════════════
  router.post('/api/analyze/invoice', authenticateToken, upload.single('file'), async (req, res) => {
    console.log(`🔍 Analyse-Request: file=${req.file?.originalname || 'KEINE'}`);
    try {
      if (!req.file) {
        return res.status(400).json({ error: 'Keine Datei hochgeladen' });
      }

      const filePath = req.file.path;
      const base64Data = fileToBase64(filePath);
      const mimeType = getMimeType(req.file.originalname);
      const invoiceType = req.query.type || req.body?.type || 'eingangsrechnungen';
      const prefix = req.prefix;
      const safePrefix = prefix.replace(/[^a-zA-Z0-9_]/g, '').replace(/_$/, '');

      const prompt = `Analysiere diese Rechnung und extrahiere alle Informationen im JSON-Format:

{
  "supplier": "Name des Lieferanten",
  "supplierAddress": "Vollständige Adresse",
  "supplierStreet": "Straße und Hausnummer",
  "supplierZip": "PLZ",
  "supplierCity": "Stadt",
  "supplierCountry": "Land",
  "supplierUID": "UID-Nummer",
  "supplierEmail": "E-Mail",
  "supplierPhone": "Telefon",
  "invoiceNumber": "Rechnungsnummer",
  "invoiceDate": "YYYY-MM-DD",
  "dueDate": "YYYY-MM-DD",
  "netAmount": "Nettobetrag als Zahl",
  "taxRate": "Steuersatz als Zahl",
  "taxAmount": "Steuerbetrag als Zahl",
  "grossAmount": "Bruttobetrag als Zahl",
  "items": [{"description": "", "quantity": 0, "unitPrice": 0, "totalPrice": 0}],
  "iban": "IBAN",
  "bic": "BIC",
  "currency": "EUR"
}

Antworte NUR mit dem JSON-Objekt.`;

      const aiResponse = await ai.analyzeWithGemini(base64Data, mimeType, prompt);
      console.log('🤖 AI Response (first 500 chars):', aiResponse?.substring(0, 500));

      let invoiceData;
      try {
        let jsonStr = aiResponse;
        const jsonMatch = aiResponse.match(/```json\n?([\s\S]*?)\n?```/);
        if (jsonMatch) jsonStr = jsonMatch[1];
        else {
          const objMatch = aiResponse.match(/\{[\s\S]*\}/);
          if (objMatch) jsonStr = objMatch[0];
        }
        invoiceData = JSON.parse(jsonStr);
        console.log('✅ JSON erfolgreich geparst');
      } catch (parseError) {
        console.log('❌ JSON Parse Error:', parseError.message);
        console.log('📝 Raw Response:', aiResponse);
        invoiceData = { rawResponse: aiResponse, parseError: true };
      }

      // Datei dauerhaft speichern mit sinnvollem Namen
      const ext = path.extname(req.file.originalname).toLowerCase();
      const timestamp = Date.now();
      
      // Dateiname aus KI-Analyse: Lieferant_Rechnungsnummer.pdf
      const sanitize = (str) => (str || '').replace(/[^a-zA-Z0-9äöüÄÖÜß\-]/g, '_').substring(0, 50);
      const supplier = sanitize(invoiceData.supplier) || 'Unbekannt';
      const invoiceNr = sanitize(invoiceData.invoiceNumber) || timestamp;
      let newFilename = `${supplier}_${invoiceNr}${ext}`;
      
      // Zielverzeichnis erstellen
      const destDir = path.join(UPLOADS_DIR, safePrefix, invoiceType);
      if (!fs.existsSync(destDir)) {
        fs.mkdirSync(destDir, { recursive: true });
      }
      
      // Bei Duplikaten: _2, _3, etc. anhängen
      let destPath = path.join(destDir, newFilename);
      let counter = 1;
      while (fs.existsSync(destPath)) {
        counter++;
        newFilename = `${supplier}_${invoiceNr}_${counter}${ext}`;
        destPath = path.join(destDir, newFilename);
      }
      
      // Datei verschieben (nicht löschen)
      fs.renameSync(filePath, destPath);
      
      const fileUrl = `/uploads/${safePrefix}/${invoiceType}/${newFilename}`;
      console.log(`✅ Datei gespeichert: ${fileUrl}`);

      // Sofort-Sync für Multiuser
      if (syncArchiveFolder) {
        syncArchiveFolder(invoiceType, prefix).catch(e => console.log('Sync-Fehler:', e.message));
      }

      res.json({ 
        success: true, 
        analysis: invoiceData,  // Frontend erwartet 'analysis', nicht 'data'
        originalName: req.file.originalname, 
        type: invoiceType,
        fileUrl,
        filename: newFilename
      });

    } catch (error) {
      console.error('❌ Analyse-Fehler:', error);
      res.status(500).json({ error: error.message });
    }
  });

  // ════════════════════════════════════════════
  // POST /api/analyze/invoice-vision
  // ════════════════════════════════════════════
  router.post('/api/analyze/invoice-vision', authenticateToken, upload.single('file'), async (req, res) => {
    try {
      if (!req.file) return res.status(400).json({ error: 'Keine Datei hochgeladen' });
      if (!ai || !ai.isConfigured()) return res.status(400).json({ error: 'Keine KI konfiguriert' });

      const filePath = req.file.path;
      const base64Data = fileToBase64(filePath);
      const mimeType = getMimeType(req.file.originalname);
      const invoiceType = req.query.type || 'eingangsrechnungen';
      const prefix = req.prefix;
      const safePrefix = prefix.replace(/[^a-zA-Z0-9_]/g, '').replace(/_$/, '');

      const prompt = `Analysiere diese Rechnung und extrahiere im JSON-Format:
{
  "supplier": "Lieferant/Firma",
  "number": "Rechnungsnummer",
  "date": "YYYY-MM-DD",
  "dueDate": "YYYY-MM-DD falls vorhanden",
  "amount": "Bruttobetrag als Zahl",
  "netAmount": "Nettobetrag als Zahl",
  "taxRate": "Steuersatz als Zahl (z.B. 20)",
  "taxAmount": "Steuerbetrag als Zahl",
  "iban": "IBAN",
  "bic": "BIC",
  "category": "Kategorie-Vorschlag",
  "supplierAddress": "Adresse",
  "supplierStreet": "Straße",
  "supplierZip": "PLZ",
  "supplierCity": "Stadt",
  "supplierCountry": "Land",
  "supplierUid": "UID-Nummer"
}
Antworte NUR mit JSON.`;

      const aiResponse = await ai.analyzeWithGemini(base64Data, mimeType, prompt);

      let invoiceData;
      try {
        let jsonStr = aiResponse;
        const jsonMatch = aiResponse.match(/```json\n?([\s\S]*?)\n?```/);
        if (jsonMatch) jsonStr = jsonMatch[1];
        else {
          const objMatch = aiResponse.match(/\{[\s\S]*\}/);
          if (objMatch) jsonStr = objMatch[0];
        }
        invoiceData = JSON.parse(jsonStr);
      } catch (e) {
        invoiceData = { rawResponse: aiResponse };
      }

      // Datei speichern mit sinnvollem Namen
      const ext = path.extname(req.file.originalname).toLowerCase();
      const sanitize = (str) => (str || '').replace(/[^a-zA-Z0-9äöüÄÖÜß\-]/g, '_').substring(0, 50);
      const supplier = sanitize(invoiceData.supplier) || 'Unbekannt';
      const invoiceNr = sanitize(invoiceData.number || invoiceData.invoiceNumber) || Date.now();
      let newFilename = `${supplier}_${invoiceNr}${ext}`;
      
      const destDir = path.join(UPLOADS_DIR, safePrefix, invoiceType);
      if (!fs.existsSync(destDir)) {
        fs.mkdirSync(destDir, { recursive: true });
      }
      
      let destPath = path.join(destDir, newFilename);
      let counter = 1;
      while (fs.existsSync(destPath)) {
        counter++;
        newFilename = `${supplier}_${invoiceNr}_${counter}${ext}`;
        destPath = path.join(destDir, newFilename);
      }
      
      fs.renameSync(filePath, destPath);
      const fileUrl = `/uploads/${safePrefix}/${invoiceType}/${newFilename}`;

      // Sofort-Sync für Multiuser
      if (syncArchiveFolder) {
        syncArchiveFolder(invoiceType, prefix).catch(e => console.log('Sync-Fehler:', e.message));
      }

      // Frontend erwartet 'invoice' nicht 'data'
      res.json({ 
        success: true, 
        invoice: invoiceData, 
        originalName: req.file.originalname,
        fileUrl,
        savedFileName: newFilename
      });
    } catch (error) {
      console.error('❌ Invoice-Vision-Fehler:', error);
      res.status(500).json({ error: error.message });
    }
  });

  // ════════════════════════════════════════════
  // POST /api/analyze/invoice-vision-ar (Ausgangsrechnungen)
  // ════════════════════════════════════════════
  router.post('/api/analyze/invoice-vision-ar', authenticateToken, upload.single('file'), async (req, res) => {
    try {
      if (!req.file) return res.status(400).json({ error: 'Keine Datei hochgeladen' });
      if (!GEMINI_API_KEY) return res.status(400).json({ error: 'Keine KI konfiguriert' });

      const filePath = req.file.path;
      const base64Data = fileToBase64(filePath);
      const mimeType = getMimeType(req.file.originalname);
      const prefix = req.prefix;
      const safePrefix = prefix.replace(/[^a-zA-Z0-9_]/g, '').replace(/_$/, '');

      const prompt = `Analysiere diese AUSGANGSRECHNUNG und extrahiere im JSON-Format:
{
  "customer": "Empfänger/Kunde",
  "number": "Rechnungsnummer",
  "date": "YYYY-MM-DD",
  "dueDate": "YYYY-MM-DD falls vorhanden",
  "amount": "Bruttobetrag als Zahl",
  "netAmount": "Nettobetrag als Zahl",
  "taxRate": "Steuersatz als Zahl (z.B. 20)",
  "taxAmount": "Steuerbetrag als Zahl",
  "iban": "IBAN",
  "bic": "BIC"
}
Antworte NUR mit JSON.`;

      const aiResponse = await ai.analyzeWithGemini(base64Data, mimeType, prompt);

      let invoiceData;
      try {
        let jsonStr = aiResponse;
        const jsonMatch = aiResponse.match(/```json\n?([\s\S]*?)\n?```/);
        if (jsonMatch) jsonStr = jsonMatch[1];
        else {
          const objMatch = aiResponse.match(/\{[\s\S]*\}/);
          if (objMatch) jsonStr = objMatch[0];
        }
        invoiceData = JSON.parse(jsonStr);
      } catch (e) {
        invoiceData = { rawResponse: aiResponse };
      }

      // Datei speichern mit sinnvollem Namen
      const ext = path.extname(req.file.originalname).toLowerCase();
      const sanitize = (str) => (str || '').replace(/[^a-zA-Z0-9äöüÄÖÜß\-]/g, '_').substring(0, 50);
      const customer = sanitize(invoiceData.customer) || 'Unbekannt';
      const invoiceNr = sanitize(invoiceData.number || invoiceData.invoiceNumber) || Date.now();
      let newFilename = `${customer}_${invoiceNr}${ext}`;
      
      const destDir = path.join(UPLOADS_DIR, safePrefix, 'ausgangsrechnungen');
      if (!fs.existsSync(destDir)) {
        fs.mkdirSync(destDir, { recursive: true });
      }
      
      let destPath = path.join(destDir, newFilename);
      let counter = 1;
      while (fs.existsSync(destPath)) {
        counter++;
        newFilename = `${customer}_${invoiceNr}_${counter}${ext}`;
        destPath = path.join(destDir, newFilename);
      }
      
      fs.renameSync(filePath, destPath);
      const fileUrl = `/uploads/${safePrefix}/ausgangsrechnungen/${newFilename}`;

      // Frontend erwartet 'invoice' nicht 'data'
      res.json({ 
        success: true, 
        invoice: invoiceData, 
        originalName: req.file.originalname,
        fileUrl,
        savedFileName: newFilename
      });
    } catch (error) {
      console.error('❌ Invoice-Vision-AR-Fehler:', error);
      res.status(500).json({ error: error.message });
    }
  });

  // ════════════════════════════════════════════
  // POST /api/analyze/invoice-from-url
  // ════════════════════════════════════════════
  router.post('/api/analyze/invoice-from-url', authenticateToken, async (req, res) => {
    try {
      const { fileUrl } = req.body;
      if (!fileUrl) return res.status(400).json({ error: 'Keine Datei-URL' });

      const relativePath = fileUrl.replace(/^\/uploads\//, '');
      const filePath = path.join(UPLOADS_DIR, relativePath);

      if (!fs.existsSync(filePath)) return res.status(404).json({ error: 'Datei nicht gefunden' });

      const base64Data = fileToBase64(filePath);
      const mimeType = getMimeType(filePath);

      const prompt = `Analysiere diese Rechnung/Beleg (ALLE SEITEN falls mehrseitig) und extrahiere folgende Informationen im JSON-Format:
{
  "supplier": "Name des Lieferanten/Rechnungsstellers",
  "supplierAddress": "Vollständige Adresse des Lieferanten",
  "supplierUID": "UID-Nummer des Lieferanten (ATU...)",
  "invoiceNumber": "Rechnungsnummer",
  "invoiceDate": "Rechnungsdatum im Format YYYY-MM-DD",
  "dueDate": "Fälligkeitsdatum im Format YYYY-MM-DD (falls vorhanden)",
  "netAmount": ENDGÜLTIGER Nettobetrag als Zahl ohne Währungssymbol (nicht Zwischensummen),
  "taxRate": Hauptsteuersatz als Zahl (z.B. 20, 10, 13),
  "taxAmount": ENDGÜLTIGER Steuerbetrag als Zahl,
  "grossAmount": ENDGÜLTIGER Bruttobetrag als Zahl (der zu zahlende Betrag),
  "description": "Kurze Beschreibung was gekauft/bezahlt wurde",
  "items": [
    {
      "description": "Beschreibung der Position",
      "quantity": Menge als Zahl,
      "unitPrice": Einzelpreis als Zahl,
      "totalPrice": Gesamtpreis als Zahl
    }
  ],
  "iban": "IBAN des Lieferanten (kann auf letzter Seite oder im Fußbereich sein)",
  "bic": "BIC des Lieferanten (kann auf letzter Seite sein)",
  "paymentReference": "Verwendungszweck/Kundennummer (falls vorhanden)",
  "category": "Beste passende Kategorie aus: Material, Dienstleistung, Miete, KFZ-Kosten, Büromaterial, Werbung, Telefon & Internet, Versicherung, Verpflegung, Reisekosten, Sonstiges"
}

WICHTIG bei mehrseitigen Dokumenten:
- Suche den ENDGÜLTIGEN Gesamtbetrag (markiert als "Gesamtsumme", "Endbetrag", "Zu zahlen", "Total")
- Ignoriere Zwischensummen oder Übertragssummen
- IBAN/BIC stehen oft im Fußbereich oder auf der letzten Seite

Antworte NUR mit dem JSON-Objekt, keine anderen Texte. Zahlen ohne Anführungszeichen. Wenn ein Feld nicht gefunden wird, setze null.`;

      const aiResponse = await ai.analyzeWithGemini(base64Data, mimeType, prompt);

      let extractedData;
      try {
        const jsonMatch = aiResponse.match(/```json\n?([\s\S]*?)\n?```/) || aiResponse.match(/\{[\s\S]*\}/);
        const jsonStr = jsonMatch ? (jsonMatch[1] || jsonMatch[0]) : aiResponse;
        extractedData = JSON.parse(jsonStr);
      } catch (e) {
        extractedData = { rawResponse: aiResponse, parseError: true };
      }

      console.log(`✅ Analyse erfolgreich:`, extractedData.supplier, extractedData.grossAmount);

      res.json({ success: true, fileUrl, analysis: extractedData });
    } catch (error) {
      console.error('❌ Invoice-From-URL-Fehler:', error);
      res.status(500).json({ error: error.message });
    }
  });

  // ════════════════════════════════════════════
  // POST /api/analyze/payslip
  // ════════════════════════════════════════════
  router.post('/api/analyze/payslip', authenticateToken, upload.single('file'), async (req, res) => {
    console.log(`🔍 Lohnzettel-Analyse: file=${req.file?.originalname || 'KEINE'}`);
    try {
      if (!req.file) return res.status(400).json({ error: 'Keine Datei hochgeladen' });

      const filePath = req.file.path;
      const base64Data = fileToBase64(filePath);
      const mimeType = getMimeType(req.file.originalname);

      const prompt = `Analysiere diesen Lohnzettel im JSON-Format:
{
  "month": "YYYY-MM",
  "employeeName": "Name",
  "grossSalary": "Bruttolohn",
  "netSalary": "Nettolohn",
  "socialSecurity": "SV-Beiträge",
  "incomeTax": "Lohnsteuer",
  "employerName": "Arbeitgeber"
}`;

      const aiResponse = await ai.analyzeWithGemini(base64Data, mimeType, prompt);
      try { fs.unlinkSync(filePath); } catch (e) {}

      let payslipData;
      try {
        let jsonStr = aiResponse;
        const jsonMatch = aiResponse.match(/```json\n?([\s\S]*?)\n?```/);
        if (jsonMatch) jsonStr = jsonMatch[1];
        else {
          const objMatch = aiResponse.match(/\{[\s\S]*\}/);
          if (objMatch) jsonStr = objMatch[0];
        }
        payslipData = JSON.parse(jsonStr);
      } catch (e) {
        payslipData = { rawResponse: aiResponse };
      }

      res.json({ success: true, data: payslipData, originalName: req.file.originalname });
    } catch (error) {
      console.error('❌ Lohnzettel-Fehler:', error);
      res.status(500).json({ error: error.message });
    }
  });

  // ════════════════════════════════════════════
  // POST /api/analyze/import (synchron)
  // ════════════════════════════════════════════
  router.post('/api/analyze/import', authenticateToken, upload.single('file'), async (req, res) => {
    try {
      if (!req.file) return res.status(400).json({ error: 'Keine Datei hochgeladen' });

      const filePath = req.file.path;
      const originalName = req.file.originalname;
      const mimeType = getMimeType(originalName);

      console.log(`📊 Import-Analyse: ${originalName}`);

      let result;

      if (isTextBasedFile(originalName)) {
        const textContent = fs.readFileSync(filePath, 'utf8');
        const lineCount = textContent.split('\n').filter(l => l.trim()).length;
        
        if (lineCount > 60) {
          result = await analyzeCSVInChunks(textContent);
        } else {
          const prompt = `Extrahiere ALLE Transaktionen aus dieser Bankdatei:
{
  "transactions": [
    {"date": "YYYY-MM-DD", "amount": "Zahl MIT VORZEICHEN", "counterpartyName": "", "description": ""}
  ]
}`;
          const aiResponse = await ai.analyzeTextWithGemini(textContent, prompt);
          let jsonStr = aiResponse;
          const jsonMatch = aiResponse.match(/```json\n?([\s\S]*?)\n?```/);
          if (jsonMatch) jsonStr = jsonMatch[1];
          else {
            const objMatch = aiResponse.match(/\{[\s\S]*\}/);
            if (objMatch) jsonStr = objMatch[0];
          }
          result = JSON.parse(jsonStr);
        }
      } else if (mimeType.includes('spreadsheet') || originalName.endsWith('.xlsx')) {
        const workbook = new ExcelJS.Workbook();
        await workbook.xlsx.readFile(filePath);
        let csvContent = '';
        workbook.worksheets[0].eachRow((row) => {
          csvContent += row.values.slice(1).map(v => v?.toString() || '').join(';') + '\n';
        });
        const prompt = `Extrahiere ALLE Transaktionen:
{
  "transactions": [{"date": "YYYY-MM-DD", "amount": "Zahl", "counterpartyName": "", "description": ""}]
}`;
        const aiResponse = await ai.analyzeTextWithGemini(csvContent, prompt);
        let jsonStr = aiResponse;
        const jsonMatch = aiResponse.match(/```json\n?([\s\S]*?)\n?```/);
        if (jsonMatch) jsonStr = jsonMatch[1];
        else {
          const objMatch = aiResponse.match(/\{[\s\S]*\}/);
          if (objMatch) jsonStr = objMatch[0];
        }
        result = JSON.parse(jsonStr);
      } else {
        const base64Data = fileToBase64(filePath);
        const prompt = `Extrahiere ALLE Transaktionen aus diesem Kontoauszug:
{
  "transactions": [{"date": "YYYY-MM-DD", "amount": "Zahl", "counterpartyName": "", "description": ""}]
}`;
        const aiResponse = await ai.analyzeWithGemini(base64Data, mimeType, prompt);
        let jsonStr = aiResponse;
        const jsonMatch = aiResponse.match(/```json\n?([\s\S]*?)\n?```/);
        if (jsonMatch) jsonStr = jsonMatch[1];
        else {
          const objMatch = aiResponse.match(/\{[\s\S]*\}/);
          if (objMatch) jsonStr = objMatch[0];
        }
        result = JSON.parse(jsonStr);
      }

      try { fs.unlinkSync(filePath); } catch (e) {}

      let transactions = result.transactions || [];
      transactions = transactions.filter(t => t.date && t.amount !== undefined);

      console.log(`✅ Import: ${transactions.length} Transaktionen`);
      res.json({ success: true, transactions, count: transactions.length, originalName });
    } catch (error) {
      console.error('❌ Import-Fehler:', error);
      res.status(500).json({ error: error.message });
    }
  });

  // ════════════════════════════════════════════
  // POST /api/analyze/document
  // ════════════════════════════════════════════
  router.post('/api/analyze/document', authenticateToken, upload.single('file'), async (req, res) => {
    try {
      if (!req.file) return res.status(400).json({ error: 'Keine Datei hochgeladen' });

      const filePath = req.file.path;
      const base64Data = fileToBase64(filePath);
      const mimeType = getMimeType(req.file.originalname);
      const customPrompt = req.body.prompt || 'Beschreibe den Inhalt dieses Dokuments.';

      const aiResponse = await ai.analyzeWithGemini(base64Data, mimeType, customPrompt);
      try { fs.unlinkSync(filePath); } catch (e) {}

      res.json({ success: true, analysis: aiResponse, originalName: req.file.originalname });
    } catch (error) {
      console.error('❌ Dokument-Fehler:', error);
      res.status(500).json({ error: error.message });
    }
  });

  console.log('  ✓ Analyze Routes (7 Endpunkte)');
  return router;
};
