// ============================================
// ROUTES MODUL - HAUPT-EXPORT
// Lädt alle Route-Module und registriert sie
// ============================================

module.exports = function(app, deps) {
  console.log('📍 Registriere Routes...');
  
  // ─── AUTH (öffentlich) ───
  app.use(require('./auth.routes')(deps));
  console.log('  ✓ Auth Routes');
  
  // ─── SYSTEM (teilweise öffentlich) ───
  app.use(require('./system/health.routes')(deps));
  console.log('  ✓ Health Routes');
  
  // ─── USERS & COMPANIES (Admin) ───
  app.use(require('./users.routes')(deps));
  console.log('  ✓ Users Routes');
  
  app.use(require('./companies.routes')(deps));
  console.log('  ✓ Companies Routes');
  
  // ─── GESCHÄFTSDATEN (Tenant-spezifisch) ───
  app.use(require('./contacts.routes')(deps));
  console.log('  ✓ Contacts Routes');
  
  app.use(require('./projects.routes')(deps));
  console.log('  ✓ Projects Routes');
  
  app.use(require('./cost-centers.routes')(deps));
  console.log('  ✓ Cost Centers Routes');
  
  app.use(require('./offers.routes')(deps));
  console.log('  ✓ Offers Routes');
  
  app.use(require('./orders.routes')(deps));
  console.log('  ✓ Orders Routes');
  
  app.use(require('./loans.routes')(deps));
  console.log('  ✓ Loans Routes');
  
  // ─── INVOICES ───
  app.use(require('./invoices')(deps));
  console.log('  ✓ Invoices Routes (incoming + outgoing)');
  
  // ─── BANKING ───
  app.use(require('./banking')(deps));
  console.log('  ✓ Banking Routes');
  
  // ─── TASKS & SERVICES ───
  app.use(require('./tasks.routes')(deps));
  console.log('  ✓ Tasks Routes');
  
  app.use(require('./services.routes')(deps));
  console.log('  ✓ Services Routes');
  
  // ─── ANLAGENVERZEICHNIS (Assets) ───
  app.use(require('./assets.routes')(deps));
  console.log('  ✓ Assets Routes');
  
  // ─── KATEGORIEN & SETTINGS ───
  app.use(require('./categories.routes')(deps));
  console.log('  ✓ Categories Routes');
  
  app.use(require('./settings.routes')(deps));
  console.log('  ✓ Settings Routes');
  
  // ─── SUBCONTRACTOR OFFERS ───
  app.use(require('./subcontractor-offers.routes')(deps));
  app.use(require('./project-file.routes')(deps));
  console.log('  ✓ Subcontractor Offers Routes');
  
  // ─── UPLOAD ───
  app.use(require('./upload.routes')(deps));
  console.log('  ✓ Upload Routes');
  
  // ─── EMAILS ───
  app.use(require('./emails')(deps));
  console.log('  ✓ Emails Routes');
  
  // ─── AI ───
  app.use(require('./ai.routes')(deps));
  console.log('  ✓ AI Routes');
  
  // ─── BACKUP ───
  app.use(require('./backup.routes')(deps));
  app.use(require('./ea-rechnung.routes')(deps));
  console.log('  ✓ Backup Routes');
  
  // ─── DASHBOARD & SEARCH ───
  app.use(require('./dashboard.routes')(deps));
  console.log('  ✓ Dashboard Routes');
  
  app.use(require('./search.routes')(deps));
  console.log('  ✓ Search Routes');
  
  // ─── ARCHIVE (DMS) ───
  app.use(require('./archive.routes')(deps));
  console.log('  ✓ Archive Routes');
  
  // ─── PAYROLL ───
  app.use(require('./payroll.routes')(deps));
  console.log('  ✓ Payroll Routes');
  
  // ─── ANALYZE (OCR, Vision, Import) ───
  app.use(require('./analyze.routes')(deps));
  console.log('  ✓ Analyze Routes');
  
  // ─── EMPLOYEE PDF (Mitarbeiterliste, Lohnzettel, Dienstvertrag) ───
  app.use(require('./employee-pdf.routes')(deps));
  console.log('  ✓ Employee PDF Routes');
  
  // ─── FILES (Browse, Recent, Delete) ───
  app.use(require('./files.routes')(deps));
  console.log('  ✓ Files Routes');
  
  // ─── MISC (Status, Health, Data, Dashboard) ───
  app.use(require('./misc.routes')(deps));
  console.log('  ✓ Misc Routes');
  
  // ─── DOKUMENTENARCHIV (Zentrale Bibliothek) ───
  app.use(require('./dokumentenarchiv.routes')(deps));
  console.log('  ✓ Dokumentenarchiv Routes');
  
  // ─── WEATHER ───
  app.use(require('./weather.routes')(deps));
  
  // ─── SYSTEM (Swagger, U30, Stamp) ───
  app.use(require('./system.routes')(deps));
  console.log('  ✓ System Routes');
  
  // ─── AUDIT & DOWNLOAD ───
  app.use(require('./audit-download.routes')(deps));
  console.log('  ✓ Audit & Download Routes');
  
  // ─── TASKS EXTENDED (Messages, Archive) ───
  app.use(require('./tasks-extended.routes')(deps));
  console.log('  ✓ Tasks Extended Routes');
  
  console.log('📍 Alle Routes registriert');
  
  // HINWEIS: Weitere komplexe Features (FinAPI, WhatsApp, MCP)
  // bleiben vorerst in server.js
};
