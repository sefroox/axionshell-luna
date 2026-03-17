// ============================================
// COMPANIES ROUTES
// Extrahiert aus server.js Zeile 1447-1611
// ============================================
const express = require('express');
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');

module.exports = function(deps) {
  const router = express.Router();
  const { 
    globalDb, 
    io, 
    authenticateToken, 
    getTenantDb, 
    initTenantStructure,
    DATA_DIR,
    UPLOADS_DIR
  } = deps;

  // Hilfsfunktion: Prüft ob User Zugriff auf Company hat
  const checkCompanyAccess = (user, companyId) => {
    if (!user) return false;
    if (user.role === 'admin' || user.canCreateCompanies) return true;
    if (!user.allowedCompanies || user.allowedCompanies.length === 0) return true;
    return user.allowedCompanies.includes(companyId);
  };

  // POST /api/companies - Neue Firma mit vollständiger Mandanten-Initialisierung
  router.post('/api/companies', authenticateToken, async (req, res) => {
    try {
      const data = { ...req.body };
      const newCompany = globalDb.companies.create(data);
      
      if (newCompany.dbPrefix) {
        initTenantStructure(newCompany.dbPrefix);
        
        // Default-Kategorien
        const tenantCategories = getTenantDb('categories', newCompany.dbPrefix);
        if (tenantCategories.getAll().length === 0) {
          const defaultCats = ['Sonstiges', 'Material', 'Dienstleistung', 'Miete', 'KFZ-Kosten', 'Büromaterial', 'Werbung', 'Telefon & Internet', 'Versicherung', 'Verpflegung / Repräsentation'];
          defaultCats.forEach(name => tenantCategories.create({ id: uuidv4(), name }));
        }
        
        // Default-Services
        const tenantServices = getTenantDb('services', newCompany.dbPrefix);
        if (tenantServices.getAll().length === 0) {
          tenantServices.create({ id: uuidv4(), title: 'Regiestunde Facharbeiter', description: 'Facharbeiter inkl. Werkzeug', unitPrice: 65.00, unitType: 'hours', taxRate: 20 });
          tenantServices.create({ id: uuidv4(), title: 'Regiestunde Helfer', description: 'Bauhelfer', unitPrice: 45.00, unitType: 'hours', taxRate: 20 });
          tenantServices.create({ id: uuidv4(), title: 'Anfahrtspauschale', description: 'Zone 1', unitPrice: 55.00, unitType: 'flat', taxRate: 20 });
        }
        
        // Nummernkreise
        const tenantSequences = getTenantDb('sequences', newCompany.dbPrefix);
        const seq = tenantSequences.get();
        if (!seq.invoice_incoming) {
          tenantSequences.set({
            invoice_incoming: { prefix: 'ER', current: 0, year: new Date().getFullYear() },
            invoice_outgoing: { prefix: 'AR', current: 0, year: new Date().getFullYear() },
            offer: { prefix: 'AN', current: 0, year: new Date().getFullYear() },
            order: { prefix: 'AU', current: 0, year: new Date().getFullYear() }
          });
        }
        
        // Firmeneinstellungen
        const tenantSettings = getTenantDb('settings', newCompany.dbPrefix);
        if (Object.keys(tenantSettings.get()).length === 0) {
          tenantSettings.set({
            name: newCompany.name || 'Neue Firma',
            address: '', zip: '', city: '',
            email: '', phone: '', website: '',
            uid: '', fn: '', court: '', bankName: '', iban: '', bic: '', owner: '', logoUrl: '',
            aiApiKey: '', aiProvider: 'google', aiModel: 'gemini-2.5-flash-lite'
          });
        }
        
        console.log(`✅ Mandant ${newCompany.name} vollständig initialisiert`);
      }
      
      io.emit('data_updated', { type: 'company', action: 'create', data: newCompany });
      res.json(newCompany);
    } catch (error) {
      console.error('Fehler bei Firmen-Erstellung:', error);
      res.status(500).json({ error: error.message });
    }
  });

  // GET /api/companies - Alle Firmen (gefiltert nach Berechtigung)
  router.get('/api/companies', authenticateToken, (req, res) => {
    const allCompanies = globalDb.companies.getAll();
    const user = req.user;
    
    if (user && user.role !== 'admin' && !user.canCreateCompanies) {
      if (user.allowedCompanies && user.allowedCompanies.length > 0) {
        const filtered = allCompanies.filter(c => 
          user.allowedCompanies.includes(c.id) || c.dbPrefix === 'nexgen_'
        );
        return res.json(filtered);
      }
    }
    
    res.json(allCompanies);
  });

  // GET /api/companies/:id
  router.get('/api/companies/:id', authenticateToken, (req, res) => {
    const company = globalDb.companies.getById(req.params.id);
    if (!company) return res.status(404).json({ error: 'Firma nicht gefunden' });
    
    if (!checkCompanyAccess(req.user, req.params.id)) {
      return res.status(403).json({ error: 'Keine Berechtigung für diese Firma' });
    }
    
    res.json(company);
  });

  // PUT /api/companies/:id
  router.put('/api/companies/:id', authenticateToken, (req, res) => {
    if (!checkCompanyAccess(req.user, req.params.id)) {
      return res.status(403).json({ error: 'Keine Berechtigung für diese Firma' });
    }
    
    const item = globalDb.companies.update(req.params.id, req.body);
    io.emit('data_updated', { type: 'company', action: 'update', data: item });
    res.json(item || { success: false });
  });

  // DELETE /api/companies/:id - Löscht Firma mit allen Daten
  router.delete('/api/companies/:id', authenticateToken, (req, res) => {
    try {
      if (!checkCompanyAccess(req.user, req.params.id)) {
        return res.status(403).json({ error: 'Keine Berechtigung für diese Firma' });
      }
      
      const company = globalDb.companies.getById(req.params.id);
      if (!company) {
        return res.status(404).json({ error: 'Firma nicht gefunden' });
      }
      
      if (company.dbPrefix === 'nexgen_' || company.id === 'default') {
        return res.status(403).json({ error: 'Die Hauptfirma kann nicht gelöscht werden' });
      }
      
      const prefix = company.dbPrefix;
      const safePrefix = prefix?.replace(/[^a-zA-Z0-9_]/g, '');
      
      console.log(`🗑️ Lösche Mandant: ${company.name} (${prefix})`);
      
      // 1. Lösche alle Tenant-Datenbank-Dateien
      if (safePrefix) {
        const dataFiles = fs.readdirSync(DATA_DIR).filter(f => f.startsWith(safePrefix));
        for (const file of dataFiles) {
          const filePath = path.join(DATA_DIR, file);
          fs.unlinkSync(filePath);
          console.log(`  🗑️ Datei gelöscht: ${file}`);
        }
        
        // 2. Lösche Tenant-Upload-Ordner komplett
        const tenantUploadsDir = path.join(UPLOADS_DIR, safePrefix);
        if (fs.existsSync(tenantUploadsDir)) {
          fs.rmSync(tenantUploadsDir, { recursive: true, force: true });
          console.log(`  🗑️ Upload-Ordner gelöscht: ${safePrefix}/`);
        }
      }
      
      // 3. Lösche Company aus der Datenbank
      const deleted = globalDb.companies.delete(req.params.id);
      
      console.log(`✅ Mandant ${company.name} vollständig gelöscht`);
      
      io.emit('data_updated', { type: 'company', action: 'delete', data: { id: req.params.id } });
      res.json({ success: !!deleted, message: `Mandant "${company.name}" wurde vollständig gelöscht` });
      
    } catch (error) {
      console.error('❌ Fehler beim Löschen des Mandanten:', error);
      res.status(500).json({ error: error.message });
    }
  });

  return router;
};
