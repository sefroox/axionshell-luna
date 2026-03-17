// ============================================
// CONTACTS ROUTES
// Extrahiert aus server.js Zeile 1316-1443, 1614
// ============================================
const express = require('express');
const path = require('path');
const fs = require('fs');
const ExcelJS = require('exceljs');

module.exports = function(deps) {
  const router = express.Router();
  const { 
    authenticateToken, 
    getTenantDb, 
    getTenantArchiveDir,
    io,
    createTenantCrudRoutes
  } = deps;

  // Excel-Generator für Kontakte (aus server.js Zeile 1318-1432)
  const generateContactsExcel = async (prefix = 'nexgen_') => {
    try {
      const contactsDb = getTenantDb('contacts', prefix);
      const contacts = contactsDb.getAll() || [];
      
      if (contacts.length === 0) return;
      
      const workbook = new ExcelJS.Workbook();
      workbook.creator = 'Firmenapp';
      workbook.created = new Date();
      
      const sheet = workbook.addWorksheet('Kontakte');
      
      sheet.columns = [
        { header: 'Typ', key: 'type', width: 12 },
        { header: 'Firma', key: 'companyName', width: 30 },
        { header: 'Vorname', key: 'firstName', width: 15 },
        { header: 'Nachname', key: 'lastName', width: 15 },
        { header: 'Kundennummer', key: 'customerNumber', width: 15 },
        { header: 'Adresse', key: 'address', width: 30 },
        { header: 'PLZ', key: 'zip', width: 10 },
        { header: 'Stadt', key: 'city', width: 20 },
        { header: 'Land', key: 'country', width: 15 },
        { header: 'UID', key: 'uid', width: 20 },
        { header: 'E-Mail', key: 'email', width: 30 },
        { header: 'Telefon', key: 'phone', width: 20 },
        { header: 'IBAN', key: 'iban', width: 30 },
        { header: 'BIC', key: 'bic', width: 15 },
        { header: 'Notizen', key: 'notes', width: 40 },
        { header: 'Erstellt', key: 'createdAt', width: 20 }
      ];
      
      // Header-Zeile formatieren
      sheet.getRow(1).font = { bold: true };
      sheet.getRow(1).fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FF1E3A8A' }
      };
      sheet.getRow(1).font = { color: { argb: 'FFFFFFFF' }, bold: true };
      
      // Daten hinzufügen
      contacts.forEach(contact => {
        sheet.addRow({
          type: contact.type === 'person' ? 'Person' : 'Firma',
          companyName: contact.companyName || '',
          firstName: contact.firstName || '',
          lastName: contact.lastName || '',
          customerNumber: contact.customerNumber || '',
          address: contact.address || '',
          zip: contact.zip || '',
          city: contact.city || '',
          country: contact.country || 'Österreich',
          uid: contact.uid || '',
          email: contact.email || '',
          phone: contact.phone || '',
          iban: contact.iban || '',
          bic: contact.bic || '',
          notes: contact.notes || '',
          createdAt: contact.createdAt ? new Date(contact.createdAt).toLocaleDateString('de-AT') : ''
        });
      });
      
      // Speichern
      const tenantArchiveDir = getTenantArchiveDir(prefix);
      const archiveDir = path.join(tenantArchiveDir, 'kontakte');
      if (!fs.existsSync(archiveDir)) {
        fs.mkdirSync(archiveDir, { recursive: true });
      }
      
      const filePath = path.join(archiveDir, 'Kontakte_Liste.xlsx');
      await workbook.xlsx.writeFile(filePath);
      console.log(`📊 Kontakte-Excel aktualisiert: ${contacts.length} Kontakte`);
      
      io.emit('archive_synced', { folder: 'kontakte', stats: { copied: 1 } });
    } catch (error) {
      console.error('Kontakte-Excel Fehler:', error);
    }
  };

  // Post-Save Hook für Kontakte
  const afterContactSave = async (contact, action, prefix = 'nexgen_') => {
    console.log(`📋 Kontakt ${action}: Starte Excel-Export...`);
    setImmediate(() => {
      generateContactsExcel(prefix).catch(err => console.error('Excel-Export Fehler:', err));
    });
  };

  // Validierung für Kontakte
  const validateContact = (data, action) => {
    const errors = [];
    
    // Type prüfen
    if (!data.type || !['customer', 'supplier', 'both'].includes(data.type)) {
      errors.push('type muss "customer", "supplier" oder "both" sein');
    }
    
    // Entweder companyName oder lastName
    if (!data.companyName && !data.lastName) {
      errors.push('Entweder companyName (Firmenname) oder lastName (Nachname) ist erforderlich');
    }
    
    // Adresse ist Pflicht
    if (!data.address || data.address.trim() === '') {
      errors.push('address (Straße und Hausnummer) ist erforderlich');
    }
    
    if (errors.length > 0) {
      return { 
        valid: false, 
        error: errors.join('; '),
        requiredFields: ['type', 'companyName ODER lastName', 'address']
      };
    }
    
    return { valid: true };
  };

  // CRUD Routes registrieren
  createTenantCrudRoutes(router, '/api/contacts', 'contacts', { 
    socketType: 'contact',
    validate: validateContact,
    postSave: afterContactSave, 
    postDelete: afterContactSave 
  });

  return router;
};
