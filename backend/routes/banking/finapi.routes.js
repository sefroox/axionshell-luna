// ============================================
// FINAPI BANK INTEGRATION ROUTES
// Extrahiert aus server.js Zeilen 1755-2332
// ============================================
// Enthält:
// - POST /api/finapi/test (Verbindung testen)
// - POST /api/finapi/connect (Bank verbinden)
// - GET /api/finapi/callback (WebForm Callback)
// - GET /api/finapi/accounts (Konten abrufen)
// - GET /api/finapi/transactions (Transaktionen abrufen)
// - POST /api/finapi/sync (Transaktionen synchronisieren)
// ============================================

const express = require('express');

module.exports = function(deps) {
  const router = express.Router();
  const { 
    authenticateToken,
    getTenantDb,
    io
  } = deps;

  // FinAPI URLs
  const FINAPI_SANDBOX_URL = 'https://sandbox.finapi.io';
  const FINAPI_LIVE_URL = 'https://live.finapi.io';
  const FINAPI_WEBFORM_SANDBOX_URL = 'https://webform-sandbox.finapi.io';
  const FINAPI_WEBFORM_LIVE_URL = 'https://webform.finapi.io';

  const getFinApiUrl = (sandbox = true) => sandbox ? FINAPI_SANDBOX_URL : FINAPI_LIVE_URL;
  const getFinApiWebFormUrl = (sandbox = true) => sandbox ? FINAPI_WEBFORM_SANDBOX_URL : FINAPI_WEBFORM_LIVE_URL;

  // Helper: Get FinAPI CLIENT access token
  const getFinApiClientToken = async (clientId, clientSecret, sandbox = true) => {
    const baseUrl = getFinApiUrl(sandbox);
    const tokenUrl = `${baseUrl}/api/v2/oauth/token`;
    
    console.log(`🏦 FinAPI Client-Token Request: ${tokenUrl}`);
    
    const response = await fetch(tokenUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'client_credentials',
        client_id: clientId,
        client_secret: clientSecret
      })
    });
    
    if (!response.ok) {
      const text = await response.text();
      throw new Error(`Client-Token failed: ${response.status} - ${text}`);
    }
    
    const data = await response.json();
    return data.access_token;
  };

  // Helper: Get FinAPI USER access token
  const getFinApiUserToken = async (clientId, clientSecret, userId, userPassword, sandbox = true) => {
    const baseUrl = getFinApiUrl(sandbox);
    const tokenUrl = `${baseUrl}/api/v2/oauth/token`;
    
    const response = await fetch(tokenUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'password',
        client_id: clientId,
        client_secret: clientSecret,
        username: userId,
        password: userPassword
      })
    });
    
    if (!response.ok) {
      const text = await response.text();
      throw new Error(`User-Token failed: ${response.status} - ${text}`);
    }
    
    const data = await response.json();
    return data.access_token;
  };


  // ════════════════════════════════════════════
  // POST /api/finapi/test
  // FinAPI Verbindung testen
  // ════════════════════════════════════════════
  router.post('/api/finapi/test', authenticateToken, async (req, res) => {
    try {
      const { clientId, clientSecret, sandbox = true } = req.body;
      
      if (!clientId || !clientSecret) {
        return res.status(400).json({ error: 'clientId und clientSecret erforderlich' });
      }
      
      console.log(`🏦 FinAPI Test: sandbox=${sandbox}`);
      
      const accessToken = await getFinApiClientToken(clientId, clientSecret, sandbox);
      
      res.json({ 
        success: true, 
        message: 'FinAPI Verbindung erfolgreich',
        sandbox,
        tokenObtained: !!accessToken
      });
      
    } catch (error) {
      console.error('🏦 FinAPI Test Error:', error.message);
      res.status(500).json({ 
        success: false, 
        error: error.message,
        hint: 'Prüfe Client-ID und Secret in den FinAPI-Einstellungen'
      });
    }
  });

  // ════════════════════════════════════════════
  // POST /api/finapi/connect
  // Bank verbinden (WebForm starten)
  // ════════════════════════════════════════════
  router.post('/api/finapi/connect', authenticateToken, async (req, res) => {
    try {
      const { clientId, clientSecret, sandbox = true, bankId } = req.body;
      const prefix = req.prefix;
      
      if (!clientId || !clientSecret) {
        return res.status(400).json({ error: 'clientId und clientSecret erforderlich' });
      }
      
      const baseUrl = getFinApiUrl(sandbox);
      const webFormBaseUrl = getFinApiWebFormUrl(sandbox);
      
      // 1. Client Token holen
      const clientToken = await getFinApiClientToken(clientId, clientSecret, sandbox);
      
      // 2. User erstellen oder existierenden nutzen
      const userId = `luna_${prefix.replace(/_/g, '')}`;
      const userPassword = `${clientId.substring(0, 8)}${Date.now()}`;
      
      // Versuche User zu erstellen
      try {
        const createUserResponse = await fetch(`${baseUrl}/api/v2/users`, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${clientToken}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            id: userId,
            password: userPassword,
            email: `${userId}@luna.local`,
            isAutoUpdateEnabled: true
          })
        });
        
        if (createUserResponse.ok) {
          console.log(`🏦 FinAPI User erstellt: ${userId}`);
        } else {
          console.log(`🏦 FinAPI User existiert bereits oder Fehler`);
        }
      } catch (e) {
        console.log(`🏦 User-Erstellung übersprungen: ${e.message}`);
      }
      
      // 3. User Token holen
      const userToken = await getFinApiUserToken(clientId, clientSecret, userId, userPassword, sandbox);
      
      // 4. WebForm erstellen
      const host = req.get('host');
      const callbackUrl = `https://${host}/api/finapi/callback`;
      
      const webFormResponse = await fetch(`${webFormBaseUrl}/api/webForms/bankConnectionImport`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${userToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          bank: bankId ? { id: parseInt(bankId) } : undefined,
          callbacks: {
            finalised: callbackUrl
          }
        })
      });
      
      if (!webFormResponse.ok) {
        const text = await webFormResponse.text();
        throw new Error(`WebForm-Erstellung fehlgeschlagen: ${text}`);
      }
      
      const webFormData = await webFormResponse.json();
      
      // Credentials speichern
      const settingsDb = getTenantDb('settings', prefix);
      const settings = settingsDb.get() || {};
      settingsDb.set({
        ...settings,
        finapiUserId: userId,
        finapiUserPassword: userPassword,
        finapiSandbox: sandbox
      });
      
      res.json({
        success: true,
        webFormUrl: webFormData.url,
        webFormId: webFormData.id
      });
      
    } catch (error) {
      console.error('🏦 FinAPI Connect Error:', error.message);
      res.status(500).json({ error: error.message });
    }
  });


  // ════════════════════════════════════════════
  // GET /api/finapi/callback
  // WebForm Callback (nach Bank-Verbindung)
  // ════════════════════════════════════════════
  router.get('/api/finapi/callback', async (req, res) => {
    console.log('🏦 FinAPI Callback empfangen:', req.query);
    res.redirect('/?finapi=success');
  });

  // ════════════════════════════════════════════
  // GET /api/finapi/accounts
  // Verbundene Konten abrufen
  // ════════════════════════════════════════════
  router.get('/api/finapi/accounts', authenticateToken, async (req, res) => {
    try {
      const prefix = req.prefix;
      const settingsDb = getTenantDb('settings', prefix);
      const settings = settingsDb.get() || {};
      
      const { finapiClientId, finapiClientSecret, finapiUserId, finapiUserPassword, finapiSandbox } = settings;
      
      if (!finapiClientId || !finapiUserId) {
        return res.json({ accounts: [], message: 'FinAPI nicht konfiguriert' });
      }
      
      const baseUrl = getFinApiUrl(finapiSandbox);
      const userToken = await getFinApiUserToken(finapiClientId, finapiClientSecret, finapiUserId, finapiUserPassword, finapiSandbox);
      
      const accountsResponse = await fetch(`${baseUrl}/api/v2/accounts`, {
        headers: { 'Authorization': `Bearer ${userToken}` }
      });
      
      if (!accountsResponse.ok) {
        throw new Error(`Konten-Abruf fehlgeschlagen: ${accountsResponse.status}`);
      }
      
      const data = await accountsResponse.json();
      
      const accounts = (data.accounts || []).map(acc => ({
        id: acc.id,
        name: acc.accountName || acc.iban,
        iban: acc.iban,
        bankName: acc.bankName,
        balance: acc.balance,
        lastSync: acc.lastSuccessfulUpdate
      }));
      
      res.json({ accounts });
      
    } catch (error) {
      console.error('🏦 FinAPI Accounts Error:', error.message);
      res.status(500).json({ error: error.message, accounts: [] });
    }
  });

  // ════════════════════════════════════════════
  // GET /api/finapi/transactions
  // Transaktionen abrufen
  // ════════════════════════════════════════════
  router.get('/api/finapi/transactions', authenticateToken, async (req, res) => {
    try {
      const prefix = req.prefix;
      const { accountIds, from, to } = req.query;
      
      const settingsDb = getTenantDb('settings', prefix);
      const settings = settingsDb.get() || {};
      
      const { finapiClientId, finapiClientSecret, finapiUserId, finapiUserPassword, finapiSandbox } = settings;
      
      if (!finapiClientId || !finapiUserId) {
        return res.json({ transactions: [], message: 'FinAPI nicht konfiguriert' });
      }
      
      const baseUrl = getFinApiUrl(finapiSandbox);
      const userToken = await getFinApiUserToken(finapiClientId, finapiClientSecret, finapiUserId, finapiUserPassword, finapiSandbox);
      
      let url = `${baseUrl}/api/v2/transactions?view=userView&direction=all&order=finapiBookingDate%2Cdesc`;
      if (accountIds) url += `&accountIds=${accountIds}`;
      if (from) url += `&minBankBookingDate=${from}`;
      if (to) url += `&maxBankBookingDate=${to}`;
      
      const txResponse = await fetch(url, {
        headers: { 'Authorization': `Bearer ${userToken}` }
      });
      
      if (!txResponse.ok) {
        throw new Error(`Transaktionen-Abruf fehlgeschlagen: ${txResponse.status}`);
      }
      
      const data = await txResponse.json();
      
      const transactions = (data.transactions || []).map(t => ({
        id: `finapi_${t.id}`,
        date: t.bankBookingDate || t.finapiBookingDate,
        amount: t.amount,
        description: t.purpose || t.counterpartName || 'Keine Beschreibung',
        counterparty: t.counterpartName,
        counterpartyIban: t.counterpartIban,
        accountId: t.accountId,
        source: 'finapi'
      }));
      
      res.json({ transactions, total: data.paging?.totalCount || transactions.length });
      
    } catch (error) {
      console.error('🏦 FinAPI Transactions Error:', error.message);
      res.status(500).json({ error: error.message, transactions: [] });
    }
  });


  // ════════════════════════════════════════════
  // POST /api/finapi/sync
  // Transaktionen synchronisieren (in DB importieren)
  // ════════════════════════════════════════════
  router.post('/api/finapi/sync', authenticateToken, async (req, res) => {
    try {
      const prefix = req.prefix;
      const { accountIds, from, to } = req.body;
      
      const settingsDb = getTenantDb('settings', prefix);
      const transactionsDb = getTenantDb('transactions', prefix);
      const settings = settingsDb.get() || {};
      
      const { finapiClientId, finapiClientSecret, finapiUserId, finapiUserPassword, finapiSandbox } = settings;
      
      if (!finapiClientId || !finapiUserId) {
        return res.status(400).json({ error: 'FinAPI nicht konfiguriert' });
      }
      
      const baseUrl = getFinApiUrl(finapiSandbox);
      const userToken = await getFinApiUserToken(finapiClientId, finapiClientSecret, finapiUserId, finapiUserPassword, finapiSandbox);
      
      // Transaktionen von FinAPI abrufen
      let url = `${baseUrl}/api/v2/transactions?view=userView&direction=all&order=finapiBookingDate%2Cdesc&perPage=500`;
      if (accountIds) url += `&accountIds=${accountIds}`;
      if (from) url += `&minBankBookingDate=${from}`;
      if (to) url += `&maxBankBookingDate=${to}`;
      
      const txResponse = await fetch(url, {
        headers: { 'Authorization': `Bearer ${userToken}` }
      });
      
      if (!txResponse.ok) {
        throw new Error(`Sync fehlgeschlagen: ${txResponse.status}`);
      }
      
      const data = await txResponse.json();
      const finapiTransactions = data.transactions || [];
      
      let imported = 0;
      let skipped = 0;
      
      for (const t of finapiTransactions) {
        const existingId = `finapi_${t.id}`;
        const existing = transactionsDb.getById(existingId);
        
        if (!existing) {
          transactionsDb.create({
            id: existingId,
            date: t.bankBookingDate || t.finapiBookingDate,
            amount: t.amount,
            description: t.purpose || t.counterpartName || 'FinAPI Import',
            counterparty: t.counterpartName,
            counterpartyIban: t.counterpartIban,
            accountId: t.accountId,
            source: 'finapi',
            finapiId: t.id,
            importedAt: new Date().toISOString()
          });
          imported++;
        } else {
          skipped++;
        }
      }
      
      console.log(`🏦 FinAPI Sync: ${imported} importiert, ${skipped} übersprungen`);
      
      // WebSocket Event
      io.emit('data_updated', { type: 'transaction', action: 'sync', imported, skipped, prefix });
      
      res.json({ 
        success: true, 
        imported, 
        skipped, 
        total: finapiTransactions.length 
      });
      
    } catch (error) {
      console.error('🏦 FinAPI Sync Error:', error.message);
      res.status(500).json({ error: error.message });
    }
  });

  console.log('  ✓ FinAPI Routes (6 Endpunkte)');
  return router;
};
