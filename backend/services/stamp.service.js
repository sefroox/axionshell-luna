// ============================================
// PDF STEMPEL SERVICE
// Extrahiert aus server.js (Build 76)
// Setzt Freigabe- und Bezahlt-Stempel auf PDFs
// ============================================
const fs = require('fs');
const { PDFDocument, StandardFonts, rgb } = require('pdf-lib');

const addStampsToPDF = async (pdfPath, invoice) => {
  try {
    if (!fs.existsSync(pdfPath)) {
      console.error(`PDF nicht gefunden: ${pdfPath}`);
      return false;
    }

    const pdfBytes = fs.readFileSync(pdfPath);
    const pdfDoc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
    const pages = pdfDoc.getPages();
    
    if (pages.length === 0) {
      console.error('PDF hat keine Seiten');
      return false;
    }
    
    const firstPage = pages[0];
    const { width, height } = firstPage.getSize();

    const helveticaBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
    const helvetica = await pdfDoc.embedFont(StandardFonts.Helvetica);

    // ========== FREIGABE-STEMPEL (RECHTS OBEN) ==========
    if (invoice.approvalData) {
      const stampWidth = 140;
      const stampHeight = 70;
      const stampX = width - stampWidth - 20;
      const stampY = height - stampHeight - 20;

      // Hintergrund
      firstPage.drawRectangle({
        x: stampX,
        y: stampY,
        width: stampWidth,
        height: stampHeight,
        color: rgb(1, 1, 1),
        opacity: 0.95,
        borderColor: rgb(0, 0.5, 0),
        borderWidth: 2,
      });

      const green = rgb(0, 0.5, 0);

      // "FREIGEGEBEN" header
      firstPage.drawText('FREIGEGEBEN', {
        x: stampX + 20,
        y: stampY + stampHeight - 18,
        size: 12,
        font: helveticaBold,
        color: green,
      });

      // Checkmark
      const checkX = stampX + stampWidth - 25;
      const checkY = stampY + stampHeight - 20;
      firstPage.drawLine({
        start: { x: checkX, y: checkY },
        end: { x: checkX + 5, y: checkY - 8 },
        thickness: 2,
        color: green,
      });
      firstPage.drawLine({
        start: { x: checkX + 5, y: checkY - 8 },
        end: { x: checkX + 15, y: checkY + 5 },
        thickness: 2,
        color: green,
      });

      // Trennlinie
      firstPage.drawLine({
        start: { x: stampX + 10, y: stampY + stampHeight - 28 },
        end: { x: stampX + stampWidth - 10, y: stampY + stampHeight - 28 },
        thickness: 1,
        color: green,
      });

      // Details
      const approvalDate = new Date(invoice.approvalData.approvedAt).toLocaleDateString('de-DE');
      firstPage.drawText(`Am: ${approvalDate}`, {
        x: stampX + 10,
        y: stampY + stampHeight - 42,
        size: 8,
        font: helvetica,
        color: green,
      });
      firstPage.drawText(`Von: ${invoice.approvalData.approvedBy}`, {
        x: stampX + 10,
        y: stampY + stampHeight - 54,
        size: 8,
        font: helvetica,
        color: green,
      });
      firstPage.drawText(`Betrag: EUR ${(invoice.amount || 0).toFixed(2)}`, {
        x: stampX + 10,
        y: stampY + stampHeight - 66,
        size: 8,
        font: helvetica,
        color: green,
      });
    }

    // ========== BEZAHLT-STEMPEL (LINKS OBEN) ==========
    if (invoice.status === 'Bezahlt' && invoice.paymentHistory && invoice.paymentHistory.length > 0) {
      const payments = invoice.paymentHistory;
      const hasMultiplePayments = payments.length > 1;
      
      // Stempel-Größe anpassen je nach Anzahl Zahlungen
      const stampWidth = 150;
      const baseHeight = 50;
      const paymentLineHeight = 12;
      const stampHeight = hasMultiplePayments 
        ? baseHeight + (payments.length * paymentLineHeight) + 15
        : baseHeight + 25;
      
      const stampX = 20;
      const stampY = height - stampHeight - 20;

      // Hintergrund
      firstPage.drawRectangle({
        x: stampX,
        y: stampY,
        width: stampWidth,
        height: stampHeight,
        color: rgb(1, 1, 1),
        opacity: 0.95,
        borderColor: rgb(0, 0.4, 0.8),
        borderWidth: 2,
      });

      const blue = rgb(0, 0.4, 0.8);

      // "BEZAHLT" header
      firstPage.drawText('BEZAHLT', {
        x: stampX + 35,
        y: stampY + stampHeight - 18,
        size: 14,
        font: helveticaBold,
        color: blue,
      });

      // Checkmark
      const checkX = stampX + stampWidth - 25;
      const checkY = stampY + stampHeight - 20;
      firstPage.drawLine({
        start: { x: checkX, y: checkY },
        end: { x: checkX + 5, y: checkY - 8 },
        thickness: 2,
        color: blue,
      });
      firstPage.drawLine({
        start: { x: checkX + 5, y: checkY - 8 },
        end: { x: checkX + 15, y: checkY + 5 },
        thickness: 2,
        color: blue,
      });

      // Trennlinie
      firstPage.drawLine({
        start: { x: stampX + 10, y: stampY + stampHeight - 28 },
        end: { x: stampX + stampWidth - 10, y: stampY + stampHeight - 28 },
        thickness: 1,
        color: blue,
      });

      let yOffset = stampY + stampHeight - 42;

      if (hasMultiplePayments) {
        // Mehrere Teilzahlungen anzeigen
        for (const payment of payments) {
          const payDate = new Date(payment.date).toLocaleDateString('de-DE');
          firstPage.drawText(`${payDate}: EUR ${(payment.amount || 0).toFixed(2)}`, {
            x: stampX + 10,
            y: yOffset,
            size: 8,
            font: helvetica,
            color: blue,
          });
          yOffset -= paymentLineHeight;
        }

        // Trennlinie vor Gesamt
        firstPage.drawLine({
          start: { x: stampX + 10, y: yOffset + 6 },
          end: { x: stampX + stampWidth - 10, y: yOffset + 6 },
          thickness: 0.5,
          color: blue,
        });

        // Gesamtbetrag
        const totalPaid = payments.reduce((sum, p) => sum + (p.amount || 0), 0);
        firstPage.drawText(`Gesamt: EUR ${totalPaid.toFixed(2)}`, {
          x: stampX + 10,
          y: yOffset - 6,
          size: 9,
          font: helveticaBold,
          color: blue,
        });
      } else {
        // Einzelzahlung
        const payment = payments[0];
        const payDate = new Date(payment.date).toLocaleDateString('de-DE');
        firstPage.drawText(`Am: ${payDate}`, {
          x: stampX + 10,
          y: yOffset,
          size: 9,
          font: helvetica,
          color: blue,
        });
        firstPage.drawText(`Betrag: EUR ${(payment.amount || 0).toFixed(2)}`, {
          x: stampX + 10,
          y: yOffset - 14,
          size: 9,
          font: helvetica,
          color: blue,
        });
      }
    }

    // PDF speichern (Original überschreiben)
    const modifiedPdfBytes = await pdfDoc.save();
    fs.writeFileSync(pdfPath, Buffer.from(modifiedPdfBytes));
    
    console.log(`✅ Stempel auf PDF gespeichert: ${pdfPath}`);
    return true;
  } catch (error) {
    console.error('Fehler beim Stempeln des PDFs:', error);
    return false;
  }
};

module.exports = addStampsToPDF;
