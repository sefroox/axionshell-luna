// ============================================
// EMPLOYEE PDF ROUTES
// Extrahiert aus server.js Zeilen 355-1003
// ============================================
// Enthält:
// - POST /api/employees/export/pdf (Mitarbeiterliste)
// - POST /api/payslips/:id/pdf (Lohnzettel)
// - POST /api/employees/:id/contract/generate (Dienstvertrag)
// - POST /api/employees/:id/contract/upload (Vertrag hochladen)
// ============================================

const express = require('express');
const router = express.Router();
const path = require('path');
const fs = require('fs');
const PDFDocument = require('pdfkit');
const multer = require('multer');

module.exports = function(deps) {
  const { 
    authenticateToken,
    getTenantDb,
    getTenantDocumentDir,
    DATA_DIR,
    UPLOADS_DIR
  } = deps;

  // Multer für Contract Upload
  const storage = multer.diskStorage({
    destination: (req, file, cb) => {
      const prefix = req.prefix;
      const safePrefix = prefix.replace(/[^a-zA-Z0-9_]/g, '').replace(/_$/, '');
      const contractDir = path.join(UPLOADS_DIR, safePrefix, 'dienstvertraege');
      if (!fs.existsSync(contractDir)) {
        fs.mkdirSync(contractDir, { recursive: true });
      }
      cb(null, contractDir);
    },
    filename: (req, file, cb) => {
      const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
      cb(null, uniqueSuffix + '-' + file.originalname);
    }
  });
  const upload = multer({ storage });

  // ════════════════════════════════════════════
  // POST /api/employees/export/pdf
  // Mitarbeiterliste als PDF exportieren
  // ════════════════════════════════════════════
  router.post('/api/employees/export/pdf', authenticateToken, async (req, res) => {
    try {
      const { employees } = req.body;
      const prefix = req.prefix;
      
      if (!employees || !Array.isArray(employees)) {
        return res.status(400).json({ error: 'Keine Mitarbeiterdaten' });
      }

      const settingsDb = getTenantDb('settings', prefix);
      const settings = settingsDb.get() || {};
      
      const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 30 });
      
      // Dateiname und Pfad
      const safePrefix = prefix.replace(/[^a-zA-Z0-9_]/g, '').replace(/_$/, '');
      const fileName = `Mitarbeiterliste_${new Date().toISOString().split('T')[0]}.pdf`;
      const exportDir = path.join(UPLOADS_DIR, safePrefix, 'exporte');
      if (!fs.existsSync(exportDir)) {
        fs.mkdirSync(exportDir, { recursive: true });
      }
      const filePath = path.join(exportDir, fileName);
      const writeStream = fs.createWriteStream(filePath);
      doc.pipe(writeStream);

      // Formatierung
      const formatCurrency = (val) => `€ ${(val || 0).toFixed(2).replace('.', ',')}`;
      const formatDate = (dateStr) => dateStr ? new Date(dateStr).toLocaleDateString('de-AT') : '-';

      // Header
      doc.fontSize(18).font('Helvetica-Bold').text('Mitarbeiterliste', 30, 30);
      doc.fontSize(10).font('Helvetica').fillColor('#666');
      doc.text(`${settings.name || 'Firma'} | Stand: ${new Date().toLocaleDateString('de-AT')}`, 30, 52);
      
      const activeCount = employees.filter(e => e.isActive).length;
      doc.text(`${employees.length} Mitarbeiter (${activeCount} aktiv)`, 30, 64);

      // Tabellen-Header
      const startY = 90;
      const colWidths = [140, 80, 40, 60, 60, 70, 70, 70, 70, 70];
      const headers = ['Name', 'SV-Nr', 'Sta.', 'Eintritt', 'Austritt', 'Brutto', 'SV DG', 'LNK ges.', 'Gesamt DG', 'KSt'];
      
      doc.fillColor('#333').font('Helvetica-Bold').fontSize(8);
      let xPos = 30;
      headers.forEach((header, i) => {
        doc.text(header, xPos, startY, { width: colWidths[i], align: i >= 5 ? 'right' : 'left' });
        xPos += colWidths[i];
      });

      // Trennlinie
      doc.moveTo(30, startY + 12).lineTo(810, startY + 12).strokeColor('#ccc').stroke();

      // Daten
      doc.font('Helvetica').fontSize(7).fillColor('#000');
      let yPos = startY + 18;
      
      let totals = { brutto: 0, svDG: 0, lnkGes: 0, gesamtDG: 0 };

      employees.forEach((emp, index) => {
        if (yPos > 540) {
          doc.addPage({ layout: 'landscape' });
          yPos = 30;
        }

        const bgColor = index % 2 === 0 ? '#f8f9fa' : '#ffffff';
        doc.rect(30, yPos - 2, 780, 14).fill(bgColor);
        
        doc.fillColor(emp.isActive ? '#000' : '#999');
        
        xPos = 30;
        const fullName = `${emp.lastName || ''}, ${emp.firstName || ''}`;
        const status = emp.isActive ? '✓' : '✗';
        
        // Berechnungen
        const brutto = emp.grossSalary || 0;
        const svDG = brutto * 0.2112; // ~21.12% DG-Anteil
        const db = brutto * 0.039;
        const bv = brutto * 0.0153;
        const kommst = brutto * 0.003;
        const lnkGes = db + bv + kommst;
        const gesamtDG = brutto + svDG + lnkGes;

        totals.brutto += brutto;
        totals.svDG += svDG;
        totals.lnkGes += lnkGes;
        totals.gesamtDG += gesamtDG;

        const rowData = [
          fullName,
          emp.svNumber || '-',
          status,
          formatDate(emp.entryDate),
          emp.exitDate ? formatDate(emp.exitDate) : '-',
          formatCurrency(brutto),
          formatCurrency(svDG),
          formatCurrency(lnkGes),
          formatCurrency(gesamtDG),
          emp.costCenter || '-'
        ];

        rowData.forEach((val, i) => {
          doc.text(val, xPos, yPos, { width: colWidths[i], align: i >= 5 ? 'right' : 'left' });
          xPos += colWidths[i];
        });

        yPos += 14;
      });

      // Summenzeile
      yPos += 5;
      doc.moveTo(30, yPos).lineTo(810, yPos).strokeColor('#333').stroke();
      yPos += 8;
      
      doc.font('Helvetica-Bold').fontSize(8);
      xPos = 30;
      doc.text('SUMME', xPos, yPos);
      xPos = 30 + colWidths[0] + colWidths[1] + colWidths[2] + colWidths[3] + colWidths[4];
      doc.text(formatCurrency(totals.brutto), xPos, yPos, { width: colWidths[5], align: 'right' });
      xPos += colWidths[5];
      doc.text(formatCurrency(totals.svDG), xPos, yPos, { width: colWidths[6], align: 'right' });
      xPos += colWidths[6];
      doc.text(formatCurrency(totals.lnkGes), xPos, yPos, { width: colWidths[7], align: 'right' });
      xPos += colWidths[7];
      doc.text(formatCurrency(totals.gesamtDG), xPos, yPos, { width: colWidths[8], align: 'right' });

      doc.end();

      writeStream.on('finish', () => {
        res.json({
          success: true,
          fileName,
          filePath: `/uploads/${safePrefix}/exporte/${fileName}`,
          totals
        });
      });

    } catch (error) {
      console.error('Error generating employee list PDF:', error);
      res.status(500).json({ error: 'Fehler bei PDF-Generierung', details: error.message });
    }
  });

  // ════════════════════════════════════════════
  // POST /api/payslips/:id/pdf
  // Lohnzettel als PDF generieren
  // ════════════════════════════════════════════
  router.post('/api/payslips/:id/pdf', authenticateToken, async (req, res) => {
    try {
      const prefix = req.prefix;
      const safePrefix = prefix.replace(/[^a-zA-Z0-9_]/g, '').replace(/_$/, '');
      
      const payslipsDb = getTenantDb('payslips', prefix);
      const payslip = payslipsDb.getById(req.params.id);
      if (!payslip) {
        return res.status(404).json({ error: 'Lohnzettel nicht gefunden' });
      }

      const employeesDb = getTenantDb('employees', prefix);
      const employee = employeesDb.getById(payslip.employeeId);
      if (!employee) {
        return res.status(404).json({ error: 'Mitarbeiter nicht gefunden' });
      }

      const month = payslip.month || 1;
      const year = payslip.year || new Date().getFullYear();
      const lastName = employee.lastName || 'Unbekannt';
      const firstName = employee.firstName || 'Unbekannt';

      const settingsDb = getTenantDb('settings', prefix);
      const settings = settingsDb.get() || {};
      
      const doc = new PDFDocument({ size: 'A4', margin: 50 });
      
      const monthNames = ['Jaenner', 'Februar', 'Maerz', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember', 'Urlaubsgeld', 'Weihnachtsgeld'];
      const monthIndex = Math.min(Math.max(0, month - 1), monthNames.length - 1);
      const fileName = `Lohnzettel_${lastName}_${firstName}_${monthNames[monthIndex]}_${year}.pdf`;
      const payslipDir = getTenantDocumentDir(prefix, 'lohnzettel');
      const filePath = path.join(payslipDir, fileName);
      const writeStream = fs.createWriteStream(filePath);
      doc.pipe(writeStream);

      const formatCurrency = (val) => `€ ${(val || 0).toFixed(2).replace('.', ',')}`;
      const monthDisplayNames = ['Jänner', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember', 'Urlaubsgeld (13.)', 'Weihnachtsgeld (14.)'];

      // Header
      doc.fontSize(10).text(settings.name || 'Firma', 50, 50);
      doc.fontSize(8).text(settings.address || '', 50, 62);
      doc.text(`${settings.zip || ''} ${settings.city || ''}`, 50, 72);
      
      // Titel
      doc.fontSize(16).font('Helvetica-Bold').text('LOHNZETTEL', 50, 110);
      doc.fontSize(12).font('Helvetica').text(`${monthDisplayNames[monthIndex]} ${year}`, 50, 130);

      // Mitarbeiter Info
      doc.fontSize(10).font('Helvetica-Bold').text('Mitarbeiter', 50, 160);
      doc.font('Helvetica');
      doc.text(`${firstName} ${lastName}`, 50, 175);
      doc.text(`SV-Nr: ${employee.svNumber || '-'}`, 50, 187);
      doc.text(`Eintritt: ${employee.entryDate || '-'}`, 50, 199);

      // Rechte Seite
      doc.font('Helvetica-Bold').text('Abrechnungszeitraum', 350, 160);
      doc.font('Helvetica');
      doc.text(`${monthDisplayNames[monthIndex]} ${year}`, 350, 175);
      doc.text(`Wochenstunden: ${employee.weeklyHours || 38.5}`, 350, 187);

      // Trennlinie
      doc.moveTo(50, 225).lineTo(545, 225).stroke();

      // BEZÜGE
      let yPos = 245;
      doc.fontSize(11).font('Helvetica-Bold').text('BEZÜGE', 50, yPos);
      doc.font('Helvetica').fontSize(9);
      
      yPos += 20;
      doc.text('Grundgehalt', 50, yPos);
      doc.text(formatCurrency(payslip.grossSalary), 450, yPos, { align: 'right', width: 95 });
      
      if (payslip.overtime50 > 0) {
        yPos += 15;
        doc.text('Überstunden 50%', 50, yPos);
        doc.text(formatCurrency(payslip.overtime50), 450, yPos, { align: 'right', width: 95 });
      }
      if (payslip.overtime100 > 0) {
        yPos += 15;
        doc.text('Überstunden 100%', 50, yPos);
        doc.text(formatCurrency(payslip.overtime100), 450, yPos, { align: 'right', width: 95 });
      }
      if (payslip.bonus > 0) {
        yPos += 15;
        doc.text('Prämie/Bonus', 50, yPos);
        doc.text(formatCurrency(payslip.bonus), 450, yPos, { align: 'right', width: 95 });
      }
      if (payslip.allowances > 0) {
        yPos += 15;
        doc.text('Zulagen', 50, yPos);
        doc.text(formatCurrency(payslip.allowances), 450, yPos, { align: 'right', width: 95 });
      }

      // Brutto Summe
      yPos += 25;
      doc.moveTo(50, yPos).lineTo(545, yPos).stroke();
      yPos += 8;
      const totalGross = (payslip.grossSalary || 0) + (payslip.overtime50 || 0) + (payslip.overtime100 || 0) + (payslip.bonus || 0) + (payslip.allowances || 0);
      doc.font('Helvetica-Bold').text('BRUTTO GESAMT', 50, yPos);
      doc.text(formatCurrency(totalGross), 450, yPos, { align: 'right', width: 95 });

      // ABZÜGE
      yPos += 35;
      doc.fontSize(11).text('ABZÜGE', 50, yPos);
      doc.font('Helvetica').fontSize(9);
      
      yPos += 20;
      doc.text('Sozialversicherung DN', 50, yPos);
      doc.text(formatCurrency(payslip.socialSecurityEmployee || totalGross * 0.1812), 450, yPos, { align: 'right', width: 95 });
      
      yPos += 15;
      doc.text('Lohnsteuer', 50, yPos);
      doc.text(formatCurrency(payslip.incomeTax || 0), 450, yPos, { align: 'right', width: 95 });

      // Netto
      yPos += 25;
      doc.moveTo(50, yPos).lineTo(545, yPos).stroke();
      yPos += 8;
      const netSalary = payslip.netSalary || (totalGross - (payslip.socialSecurityEmployee || totalGross * 0.1812) - (payslip.incomeTax || 0));
      doc.font('Helvetica-Bold').fontSize(12).text('NETTO AUSZAHLUNG', 50, yPos);
      doc.text(formatCurrency(netSalary), 450, yPos, { align: 'right', width: 95 });

      // Arbeitgeber-Kosten
      yPos += 50;
      doc.fontSize(9).font('Helvetica').fillColor('#666');
      doc.text('--- Arbeitgeber-Kosten (Info) ---', 50, yPos);
      yPos += 15;
      const svDG = payslip.socialSecurityEmployer || totalGross * 0.2112;
      doc.text(`SV Dienstgeber: ${formatCurrency(svDG)}`, 50, yPos);
      yPos += 12;
      const totalCost = totalGross + svDG + (totalGross * 0.039) + (totalGross * 0.0153) + (totalGross * 0.003);
      doc.text(`Gesamtkosten DG: ${formatCurrency(totalCost)}`, 50, yPos);

      // Footer
      doc.fillColor('#999').fontSize(7);
      doc.text(`Erstellt am ${new Date().toLocaleDateString('de-AT')} | ${settings.name || 'AxionShell ERP'}`, 50, 770);

      doc.end();

      writeStream.on('finish', () => {
        // Update payslip mit PDF-Info
        payslip.pdfPath = `/uploads/${safePrefix}/lohnzettel/${fileName}`;
        payslip.pdfGenerated = new Date().toISOString();
        payslipsDb.update(payslip.id, payslip);

        res.json({
          success: true,
          fileName,
          filePath: payslip.pdfPath,
          netSalary
        });
      });

    } catch (error) {
      console.error('Error generating payslip PDF:', error);
      res.status(500).json({ error: 'Fehler bei PDF-Generierung', details: error.message });
    }
  });

  // ════════════════════════════════════════════
  // POST /api/employees/:id/contract/generate
  // Dienstvertrag generieren (österreichisches Recht)
  // ════════════════════════════════════════════
  router.post('/api/employees/:id/contract/generate', authenticateToken, async (req, res) => {
    try {
      const prefix = req.prefix;
      const safePrefix = prefix.replace(/[^a-zA-Z0-9_]/g, '').replace(/_$/, '');
      
      const employeesDb = getTenantDb('employees', prefix);
      const employee = employeesDb.getById(req.params.id);
      if (!employee) {
        return res.status(404).json({ error: 'Mitarbeiter nicht gefunden' });
      }

      const settingsDb = getTenantDb('settings', prefix);
      const settings = settingsDb.get() || {};

      const doc = new PDFDocument({ size: 'A4', margin: 50 });
      
      const fileName = `Dienstvertrag_${employee.lastName}_${employee.firstName}_${new Date().toISOString().split('T')[0]}.pdf`;
      const contractDir = path.join(UPLOADS_DIR, safePrefix, 'dienstvertraege');
      if (!fs.existsSync(contractDir)) {
        fs.mkdirSync(contractDir, { recursive: true });
      }
      const filePath = path.join(contractDir, fileName);
      const writeStream = fs.createWriteStream(filePath);
      doc.pipe(writeStream);

      // Formatierung
      const formatDate = (dateStr) => dateStr ? new Date(dateStr).toLocaleDateString('de-AT') : '___________';
      const formatCurrency = (val) => `€ ${(val || 0).toFixed(2).replace('.', ',')}`;

      // Titel
      doc.fontSize(18).font('Helvetica-Bold').text('DIENSTVERTRAG', { align: 'center' });
      doc.moveDown(0.5);
      doc.fontSize(10).font('Helvetica').text('gemäß § 2 AVRAG', { align: 'center' });
      doc.moveDown(2);

      // Vertragsparteien
      doc.fontSize(12).font('Helvetica-Bold').text('Zwischen');
      doc.moveDown(0.5);
      doc.fontSize(10).font('Helvetica');
      doc.text(`${settings.name || '_________________'}`);
      doc.text(`${settings.address || settings.street || ''} ${settings.houseNumber || ''}`);
      doc.text(`${settings.zip || ''} ${settings.city || ''}`);
      doc.text(`UID: ${settings.uid || '___________'}`);
      doc.moveDown(0.5);
      doc.text('- nachstehend "Dienstgeber" genannt -');
      doc.moveDown(1.5);

      doc.font('Helvetica-Bold').text('und');
      doc.moveDown(0.5);
      doc.font('Helvetica');
      doc.text(`${employee.firstName || '___________'} ${employee.lastName || '___________'}`);
      doc.text(`${employee.address || '___________'}`);
      doc.text(`${employee.zip || ''} ${employee.city || ''}`);
      doc.text(`SV-Nr: ${employee.svNumber || '___________'}`);
      doc.moveDown(0.5);
      doc.text('- nachstehend "Dienstnehmer" genannt -');
      doc.moveDown(1.5);

      doc.text('wird folgender Dienstvertrag geschlossen:');
      doc.moveDown(1.5);

      // Paragraphen
      const sections = [
        {
          title: '§ 1 Beginn und Dauer des Dienstverhältnisses',
          content: `Das Dienstverhältnis beginnt am ${formatDate(employee.entryDate)} und wird auf unbestimmte Zeit geschlossen. Die ersten ${employee.probationMonths || 1} Monat(e) gelten als Probezeit, während der das Dienstverhältnis von beiden Seiten jederzeit ohne Angabe von Gründen gelöst werden kann.`
        },
        {
          title: '§ 2 Tätigkeit und Dienstort',
          content: `Der Dienstnehmer wird als ${employee.position || '___________'} eingestellt. Der Dienstort ist ${settings.city || '___________'}. Der Dienstnehmer erklärt sich bereit, auch andere zumutbare Tätigkeiten zu verrichten.`
        },
        {
          title: '§ 3 Arbeitszeit',
          content: `Die wöchentliche Normalarbeitszeit beträgt ${employee.weeklyHours || 38.5} Stunden. Die Verteilung der Arbeitszeit richtet sich nach den betrieblichen Erfordernissen.`
        },
        {
          title: '§ 4 Entgelt',
          content: `Das monatliche Bruttogehalt beträgt ${formatCurrency(employee.grossSalary)}. Die Auszahlung erfolgt am Ende des Kalendermonats. Zusätzlich erhält der Dienstnehmer Sonderzahlungen (Urlaubsgeld und Weihnachtsgeld) gemäß dem anzuwendenden Kollektivvertrag.`
        },
        {
          title: '§ 5 Urlaub',
          content: `Der jährliche Urlaubsanspruch richtet sich nach dem Urlaubsgesetz und beträgt derzeit ${employee.vacationDays || 25} Werktage pro Arbeitsjahr.`
        },
        {
          title: '§ 6 Krankenstand',
          content: 'Im Falle einer Arbeitsverhinderung durch Krankheit oder Unfall hat der Dienstnehmer den Dienstgeber unverzüglich zu verständigen und ab dem ersten Tag eine ärztliche Bestätigung vorzulegen.'
        },
        {
          title: '§ 7 Kündigung',
          content: `Das Dienstverhältnis kann von beiden Seiten unter Einhaltung der gesetzlichen bzw. kollektivvertraglichen Kündigungsfristen und -termine gelöst werden. Die Kündigungsfrist beträgt ${employee.noticePeriodWeeks || 6} Wochen.`
        },
        {
          title: '§ 8 Verschwiegenheit',
          content: 'Der Dienstnehmer verpflichtet sich, über alle Geschäfts- und Betriebsgeheimnisse Stillschweigen zu bewahren, und zwar auch nach Beendigung des Dienstverhältnisses.'
        },
        {
          title: '§ 9 Anzuwendender Kollektivvertrag',
          content: `Auf dieses Dienstverhältnis findet der Kollektivvertrag für ${employee.collectiveAgreement || 'Angestellte im Handwerk und Gewerbe'} Anwendung.`
        },
        {
          title: '§ 10 Sonstige Vereinbarungen',
          content: employee.additionalAgreements || 'Keine weiteren Vereinbarungen.'
        }
      ];

      sections.forEach((section, index) => {
        if (doc.y > 700) {
          doc.addPage();
        }
        doc.font('Helvetica-Bold').fontSize(10).text(section.title);
        doc.moveDown(0.3);
        doc.font('Helvetica').fontSize(9).text(section.content, { align: 'justify' });
        doc.moveDown(1);
      });

      // Unterschriften
      doc.addPage();
      doc.moveDown(2);
      doc.fontSize(9).text(`${settings.city || '___________'}, am ${new Date().toLocaleDateString('de-AT')}`);
      doc.moveDown(4);

      doc.text('_________________________________', 50, doc.y);
      doc.text('_________________________________', 320, doc.y - 12);
      doc.moveDown(0.5);
      doc.text('Dienstgeber', 50);
      doc.text('Dienstnehmer', 320, doc.y - 12);

      doc.end();

      writeStream.on('finish', () => {
        // Update employee mit Contract-Info
        employee.contractPath = `/uploads/${safePrefix}/dienstvertraege/${fileName}`;
        employee.contractGenerated = new Date().toISOString();
        employeesDb.update(employee.id, employee);

        res.json({
          success: true,
          fileName,
          filePath: employee.contractPath
        });
      });

    } catch (error) {
      console.error('Dienstvertrag-Generierung Fehler:', error);
      res.status(500).json({ error: error.message });
    }
  });

  // ════════════════════════════════════════════
  // POST /api/employees/:id/contract/upload
  // Unterschriebenen Dienstvertrag hochladen
  // ════════════════════════════════════════════
  router.post('/api/employees/:id/contract/upload', authenticateToken, upload.single('file'), async (req, res) => {
    try {
      const prefix = req.prefix;
      const safePrefix = prefix.replace(/[^a-zA-Z0-9_]/g, '').replace(/_$/, '');
      
      const employeesDb = getTenantDb('employees', prefix);
      const employee = employeesDb.getById(req.params.id);
      if (!employee) {
        return res.status(404).json({ error: 'Mitarbeiter nicht gefunden' });
      }

      if (!req.file) {
        return res.status(400).json({ error: 'Keine Datei hochgeladen' });
      }

      const fileName = req.file.filename;
      employee.signedContractPath = `/uploads/${safePrefix}/dienstvertraege/${fileName}`;
      employee.signedContractUploaded = new Date().toISOString();
      employee.contractSigned = true;
      employeesDb.update(employee.id, employee);

      res.json({
        success: true,
        message: 'Unterschriebener Vertrag hochgeladen',
        filePath: employee.signedContractPath,
        fileName
      });

    } catch (error) {
      console.error('Dienstvertrag-Upload Fehler:', error);
      res.status(500).json({ error: error.message });
    }
  });

  console.log('  ✓ Employee PDF Routes (4 Endpunkte)');
  return router;
};
