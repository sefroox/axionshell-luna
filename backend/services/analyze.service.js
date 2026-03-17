// ============================================
// ANALYZE SERVICE
// KI-basierte Dokumentenanalyse (Gemini Vision)
// ============================================
const fs = require('fs');
const path = require('path');

module.exports = function(deps) {
  const { GEMINI_API_KEY } = deps;

  // Base64 Encoding
  const fileToBase64 = (filePath) => {
    const fileBuffer = fs.readFileSync(filePath);
    return fileBuffer.toString('base64');
  };

  // MIME-Type ermitteln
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

  // Text-basierte Datei?
  const isTextBasedFile = (filename) => {
    const ext = path.extname(filename).toLowerCase();
    return ['.csv', '.txt', '.xml'].includes(ext);
  };

  // Gemini Vision API
  const analyzeWithGemini = async (base64Data, mimeType, prompt) => {
    if (!GEMINI_API_KEY) {
      throw new Error('GEMINI_API_KEY nicht konfiguriert');
    }

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent?key=${GEMINI_API_KEY}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{
            parts: [
              { inline_data: { mime_type: mimeType, data: base64Data } },
              { text: prompt }
            ]
          }],
          generationConfig: { temperature: 0.1, maxOutputTokens: 4096 }
        })
      }
    );

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`Gemini API Fehler: ${error}`);
    }

    const result = await response.json();
    return result.candidates?.[0]?.content?.parts?.[0]?.text || '';
  };

  // Text-Analyse (ohne Bild)
  const analyzeTextWithGemini = async (text, prompt) => {
    if (!GEMINI_API_KEY) {
      throw new Error('GEMINI_API_KEY nicht konfiguriert');
    }

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent?key=${GEMINI_API_KEY}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: `${prompt}\n\nDaten:\n${text}` }] }],
          generationConfig: { temperature: 0.1, maxOutputTokens: 8192 }
        })
      }
    );

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`Gemini API Fehler: ${error}`);
    }

    const result = await response.json();
    return result.candidates?.[0]?.content?.parts?.[0]?.text || '';
  };

  // JSON aus AI-Antwort extrahieren
  const extractJSON = (text) => {
    try {
      const jsonMatch = text.match(/```json\n?([\s\S]*?)\n?```/) || text.match(/\{[\s\S]*\}/);
      const jsonStr = jsonMatch ? (jsonMatch[1] || jsonMatch[0]) : text;
      return JSON.parse(jsonStr);
    } catch (e) {
      return { rawResponse: text, parseError: true };
    }
  };

  // Invoice Analyse Prompt
  const getInvoicePrompt = () => `Analysiere diese Rechnung (ALLE SEITEN falls mehrseitig) und extrahiere folgende Informationen im JSON-Format:

WICHTIG: Der LIEFERANT ist derjenige, der die Rechnung AUSSTELLT (oben auf der Rechnung, im Briefkopf).
Der EMPFÄNGER/KUNDE ist derjenige, AN DEN die Rechnung gerichtet ist (nach "An:", "Kunde:").
Extrahiere die Daten des LIEFERANTEN (Rechnungssteller), NICHT des Empfängers!

{
  "supplier": "Name des Lieferanten/Rechnungsstellers (aus dem Briefkopf oben)",
  "supplierAddress": "Vollständige Adresse des Lieferanten",
  "supplierStreet": "Nur Straße und Hausnummer des Lieferanten",
  "supplierZip": "PLZ des Lieferanten",
  "supplierCity": "Ort/Stadt des Lieferanten",
  "supplierCountry": "Land des Lieferanten (z.B. Österreich)",
  "supplierUID": "UID-Nummer des Lieferanten (ATU..., DE...)",
  "supplierEmail": "E-Mail des Lieferanten (falls vorhanden)",
  "supplierPhone": "Telefon des Lieferanten (falls vorhanden)",
  "invoiceNumber": "Rechnungsnummer",
  "invoiceDate": "Rechnungsdatum im Format YYYY-MM-DD",
  "dueDate": "Fälligkeitsdatum im Format YYYY-MM-DD (falls vorhanden)",
  "netAmount": "Nettobetrag als Zahl - WICHTIG: Der ENDGÜLTIGE Netto-Gesamtbetrag, NICHT Zwischensummen",
  "taxRate": "Hauptsteuersatz als Zahl (z.B. 20 oder 10)",
  "taxAmount": "Steuerbetrag als Zahl - WICHTIG: Der ENDGÜLTIGE Steuerbetrag",
  "grossAmount": "Bruttobetrag als Zahl - WICHTIG: Der ENDGÜLTIGE Brutto-Gesamtbetrag (zu zahlender Betrag)",
  "items": [{ "description": "Beschreibung", "quantity": 0, "unitPrice": 0, "totalPrice": 0 }],
  "iban": "IBAN des Lieferanten (kann auf letzter Seite sein)",
  "bic": "BIC des Lieferanten (kann auf letzter Seite sein)",
  "paymentTerms": "Zahlungsbedingungen (falls vorhanden)",
  "category": "Vorgeschlagene Kategorie (Material, Dienstleistung, Miete, KFZ-Kosten, Büromaterial, Werbung, Telefon & Internet, Versicherung, Verpflegung, Sonstiges)"
}

WICHTIG bei mehrseitigen Rechnungen:
- Suche den ENDGÜLTIGEN Gesamtbetrag (meist auf der letzten Seite oder markiert als "Gesamtsumme", "Endbetrag", "Zu zahlen")
- Ignoriere Zwischensummen oder Seitensummen
- IBAN/BIC stehen oft im Fußbereich oder auf der letzten Seite
- Der grossAmount ist der Betrag, der tatsächlich zu zahlen ist

Antworte NUR mit dem JSON-Objekt, keine anderen Texte. Wenn ein Feld nicht gefunden wird, setze null.`;

  // Outgoing Invoice Prompt
  const getOutgoingInvoicePrompt = () => `Analysiere diese ausgehende Rechnung und extrahiere:
{
  "customer": "Name des Kunden/Empfängers",
  "customerAddress": "Vollständige Adresse des Kunden",
  "invoiceNumber": "Rechnungsnummer",
  "invoiceDate": "YYYY-MM-DD",
  "dueDate": "YYYY-MM-DD",
  "netAmount": "Nettobetrag",
  "taxRate": "Steuersatz",
  "taxAmount": "Steuerbetrag",
  "grossAmount": "Bruttobetrag",
  "items": [{ "description": "", "quantity": 0, "unitPrice": 0, "totalPrice": 0 }]
}
Antworte NUR mit JSON.`;

  // Payslip Analyse Prompt
  const getPayslipPrompt = () => `Analysiere diesen Lohnzettel und extrahiere im JSON-Format:
{
  "employeeName": "Name des Mitarbeiters",
  "employeeId": "Personalnummer",
  "month": "Monat (z.B. Januar 2024)",
  "grossSalary": "Bruttolohn als Zahl",
  "netSalary": "Nettolohn als Zahl",
  "socialSecurity": "Sozialversicherung als Zahl",
  "incomeTax": "Lohnsteuer als Zahl",
  "employer": "Arbeitgeber",
  "workingHours": "Arbeitsstunden"
}
Antworte NUR mit JSON.`;

  return {
    fileToBase64,
    getMimeType,
    isTextBasedFile,
    analyzeWithGemini,
    analyzeTextWithGemini,
    extractJSON,
    getInvoicePrompt,
    getOutgoingInvoicePrompt,
    getPayslipPrompt,
    isConfigured: () => !!GEMINI_API_KEY
  };
};
