// ============================================
// ZENTRALER AI-CLIENT
// Primär: Lokale KI | Fallback: Gemini
// PDF → PNG Konvertierung für lokale Vision-KI
// ============================================

const apiKeys = require('../../config/api-keys.config');
const puppeteer = require('puppeteer');

const { GEMINI_API_KEY } = apiKeys;
const localConfig = apiKeys.ai.local;

// ============================================
// GEMINI API URL
// ============================================
const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent';

// ============================================
// PDF → PNG KONVERTIERUNG
// ============================================
let browserInstance = null;

const getBrowser = async () => {
  if (!browserInstance) {
    console.log('🌐 Starte Puppeteer Browser...');
    browserInstance = await puppeteer.launch({
      headless: 'new',
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu'
      ],
      executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || '/usr/bin/chromium'
    });
  }
  return browserInstance;
};

const convertPdfToImage = async (pdfBase64) => {
  console.log('📄 Konvertiere PDF → PNG (pdftoppm)...');
  const startTime = Date.now();
  
  const fs = require('fs');
  const path = require('path');
  const { execSync } = require('child_process');
  const crypto = require('crypto');
  
  // Temp-Dateien
  const tempId = crypto.randomBytes(8).toString('hex');
  const tempDir = '/tmp';
  const pdfPath = path.join(tempDir, `pdf_${tempId}.pdf`);
  const pngPathBase = path.join(tempDir, `png_${tempId}`);
  
  try {
    // PDF speichern
    const pdfBuffer = Buffer.from(pdfBase64, 'base64');
    fs.writeFileSync(pdfPath, pdfBuffer);
    
    // pdftoppm ausführen (erste Seite, 150 DPI)
    execSync(`pdftoppm -png -f 1 -l 1 -r 150 "${pdfPath}" "${pngPathBase}"`, {
      timeout: 30000
    });
    
    // PNG-Datei finden (pdftoppm fügt -1 hinzu)
    const pngPath = `${pngPathBase}-1.png`;
    
    if (!fs.existsSync(pngPath)) {
      throw new Error('PNG wurde nicht erstellt');
    }
    
    // Als Base64 lesen
    const pngBuffer = fs.readFileSync(pngPath);
    const pngBase64 = pngBuffer.toString('base64');
    
    // Temp-Dateien löschen
    fs.unlinkSync(pdfPath);
    fs.unlinkSync(pngPath);
    
    const duration = Date.now() - startTime;
    console.log(`✅ PDF → PNG fertig (${duration}ms, ${Math.round(pngBuffer.length/1024)}KB)`);
    
    return pngBase64;
  } catch (err) {
    // Cleanup bei Fehler
    try { fs.unlinkSync(pdfPath); } catch {}
    try { fs.unlinkSync(`${pngPathBase}-1.png`); } catch {}
    
    console.error(`❌ PDF-Konvertierung fehlgeschlagen: ${err.message}`);
    throw err;
  }
};

// ============================================
// LOKALE KI AUFRUF (OpenAI-kompatibel)
// ============================================
const callLocalAI = async ({ messages, maxTokens = 4096 }) => {
  if (!localConfig.enabled) {
    throw new Error('Lokale KI deaktiviert');
  }
  
  const url = `${localConfig.baseUrl}/chat/completions`;
  
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), localConfig.timeout);
  
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${localConfig.apiKey}`
      },
      body: JSON.stringify({
        model: localConfig.model,
        messages,
        max_tokens: maxTokens,
        temperature: 0.1
      }),
      signal: controller.signal
    });
    
    clearTimeout(timeoutId);
    
    if (!response.ok) {
      const error = await response.text();
      throw new Error(`Lokale KI Fehler: ${error}`);
    }
    
    const result = await response.json();
    return result.choices?.[0]?.message?.content || '';
  } catch (err) {
    clearTimeout(timeoutId);
    if (err.name === 'AbortError') {
      throw new Error('Lokale KI Timeout - keine Antwort');
    }
    throw err;
  }
};

// ============================================
// GEMINI API AUFRUF
// ============================================
const callGemini = async ({ contents, generationConfig = {}, customApiKey = null }) => {
  const apiKey = customApiKey || GEMINI_API_KEY;
  
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY nicht konfiguriert');
  }
  
  const url = `${GEMINI_URL}?key=${apiKey}`;
  
  const body = {
    contents,
    generationConfig: {
      temperature: generationConfig.temperature ?? 0.1,
      maxOutputTokens: generationConfig.maxOutputTokens ?? 8192,
      ...generationConfig
    }
  };
  
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  
  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Gemini API Fehler: ${error}`);
  }
  
  const result = await response.json();
  return result.candidates?.[0]?.content?.parts?.[0]?.text || '';
};

// ============================================
// KOMBINIERTE FUNKTION: Lokal → Gemini Fallback
// ============================================
const callAI = async ({ prompt, imageBase64 = null, mimeType = null, maxTokens = 4096, customApiKey = null }) => {
  let lastError = null;
  
  const isPdf = mimeType === 'application/pdf';
  let processedImage = imageBase64;
  let processedMimeType = mimeType;
  
  // 1. Versuche lokale KI
  if (localConfig.enabled) {
    try {
      // Bei PDF: erst zu PNG konvertieren
      if (isPdf && imageBase64) {
        try {
          processedImage = await convertPdfToImage(imageBase64);
          processedMimeType = 'image/png';
        } catch (convErr) {
          console.log(`⚠️ PDF-Konvertierung fehlgeschlagen, versuche Gemini direkt...`);
          throw convErr; // Springe zu Gemini Fallback
        }
      }
      
      console.log('🤖 Versuche lokale KI...');
      
      // Baue Message für lokale KI
      let content;
      if (processedImage) {
        content = [
          { type: 'image_url', image_url: { url: `data:${processedMimeType};base64,${processedImage}` } },
          { type: 'text', text: prompt }
        ];
      } else {
        content = prompt;
      }
      
      const result = await callLocalAI({
        messages: [{ role: 'user', content }],
        maxTokens
      });
      console.log('✅ Lokale KI erfolgreich');
      return { text: result, provider: 'local' };
    } catch (err) {
      lastError = err;
      console.log(`⚠️ Lokale KI fehlgeschlagen: ${err.message}`);
    }
  }
  
  // 2. Fallback auf Gemini (mit Original-PDF)
  if (GEMINI_API_KEY || customApiKey) {
    try {
      console.log('🔄 Fallback auf Gemini...');
      
      const contents = [{
        parts: imageBase64 
          ? [
              { inline_data: { mime_type: mimeType, data: imageBase64 } },
              { text: prompt }
            ]
          : [{ text: prompt }]
      }];
      
      const result = await callGemini({
        contents,
        generationConfig: { maxOutputTokens: maxTokens },
        customApiKey
      });
      console.log('✅ Gemini erfolgreich');
      return { text: result, provider: 'gemini' };
    } catch (err) {
      lastError = err;
      console.log(`❌ Gemini fehlgeschlagen: ${err.message}`);
    }
  }
  
  throw lastError || new Error('Keine KI verfügbar');
};

// ============================================
// HILFSFUNKTIONEN (mit Fallback-Logik)
// ============================================

/**
 * Text-Analyse (für CSV, TXT, XML)
 */
const analyzeTextWithGemini = async (textContent, prompt, customApiKey = null) => {
  console.log(`📄 KI Text-Analyse: ${textContent.length} Zeichen`);
  
  const fullPrompt = `Hier ist der Dateiinhalt:\n\n${textContent}\n\n---\n\n${prompt}`;
  const result = await callAI({ prompt: fullPrompt, maxTokens: 65536, customApiKey });
  return result.text;
};

/**
 * Vision-Analyse (für Bilder/PDFs)
 */
const analyzeWithGemini = async (base64Data, mimeType, prompt, customApiKey = null) => {
  console.log(`🖼️ KI Vision-Analyse`);
  
  const result = await callAI({
    prompt,
    imageBase64: base64Data,
    mimeType,
    maxTokens: 4096,
    customApiKey
  });
  return result.text;
};

/**
 * Chat (einfache Text-Anfrage)
 */
const chatWithGemini = async (message, systemPrompt = '', customApiKey = null) => {
  const fullPrompt = systemPrompt ? `${systemPrompt}\n\n${message}` : message;
  const result = await callAI({ prompt: fullPrompt, maxTokens: 8192, customApiKey });
  return result.text;
};

/**
 * Multi-Turn Chat (mit Konversationshistorie)
 */
const chatWithHistory = async (messages, systemPrompt = '', customApiKey = null) => {
  // Für History-basierte Chats direkt Gemini nutzen (komplexere API)
  const contents = [];
  
  if (systemPrompt) {
    contents.push({
      role: 'user',
      parts: [{ text: systemPrompt }]
    });
    contents.push({
      role: 'model',
      parts: [{ text: 'Verstanden. Ich werde entsprechend antworten.' }]
    });
  }
  
  for (const msg of messages) {
    contents.push({
      role: msg.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: msg.content }]
    });
  }
  
  return callGemini({
    contents,
    generationConfig: {
      temperature: 0.7,
      maxOutputTokens: 8192
    },
    customApiKey
  });
};

// ============================================
// STATUS-CHECK
// ============================================

const isConfigured = () => localConfig.enabled || !!GEMINI_API_KEY;

const getStatus = () => ({
  configured: isConfigured(),
  local: {
    enabled: localConfig.enabled,
    url: localConfig.baseUrl
  },
  gemini: {
    configured: !!GEMINI_API_KEY
  },
  primaryProvider: localConfig.enabled ? 'local' : 'gemini'
});

// ============================================
// CLEANUP
// ============================================
const cleanup = async () => {
  if (browserInstance) {
    await browserInstance.close();
    browserInstance = null;
  }
};

// ============================================
// EXPORTS
// ============================================

module.exports = {
  // Zentrale Funktionen
  callAI,
  callGemini,
  callLocalAI,
  convertPdfToImage,
  
  // Spezialisierte Funktionen
  analyzeTextWithGemini,
  analyzeWithGemini,
  chatWithGemini,
  chatWithHistory,
  
  // Status
  isConfigured,
  getStatus,
  cleanup,
  
  // Konstanten
  GEMINI_URL,
  get GEMINI_API_KEY() { return GEMINI_API_KEY; }
};
