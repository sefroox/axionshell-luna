
import { CostCenter, CompanySettings, Invoice, Loan, LoanScheduleItem, Project, Task, Offer, Order } from "../types";
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import QRCode from 'qrcode';
import { generateInvoiceHTML, InvoiceDesign } from './invoiceTemplates';

declare global {
    interface Window {
        jspdf: any;
    }
}

// Helper interface for entity lookup
interface EntityLookup {
    id: string;
    code: string;
    name: string;
}

// GLOBAL PDF-safe number formatting
// toLocaleString('de-DE') fügt non-breaking spaces (U+00A0) ein die jsPDF nicht richtig rendert
// Diese Funktion verwendet normale Zeichen
const formatPdfNumber = (num: number): string => {
    const fixed = Math.abs(num).toFixed(2);
    const parts = fixed.split('.');
    const intPart = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return `${num < 0 ? '-' : ''}${intPart},${parts[1]}`;
};

// Helper: Resolve file URL to absolute URL
const resolveFileUrl = (fileUrl: string): string => {
    if (!fileUrl) return '';
    // Already absolute
    if (fileUrl.startsWith('http://') || fileUrl.startsWith('https://')) {
        return fileUrl;
    }
    // Data URL
    if (fileUrl.startsWith('data:')) {
        return fileUrl;
    }
    // Relative URL - resolve against current origin
    const origin = window.location.origin;
    // Ensure single slash
    const cleanUrl = fileUrl.startsWith('/') ? fileUrl : '/' + fileUrl;
    return `${origin}${cleanUrl}`;
};

// ========================================
// NEW: Add stamp overlay to original uploaded invoice PDF
// ========================================
export const addStampToOriginalPDF = async (invoice: Invoice, settings: CompanySettings): Promise<void> => {
    if (!invoice.fileUrl) {
        console.error('Keine Datei-URL vorhanden');
        alert('Keine Original-Rechnung vorhanden. Deckblatt wird erstellt.');
        generateInvoicePDF(invoice, settings);
        return;
    }

    try {
        // Resolve URL properly
        const fullUrl = resolveFileUrl(invoice.fileUrl);
        console.log('📄 Lade Original-PDF von:', fullUrl);
        
        // Auth-Token für geschützte /uploads/ Dateien
        const token = localStorage.getItem('authToken');
        const headers: Record<string, string> = {};
        if (token) headers['Authorization'] = `Bearer ${token}`;
        
        // Fetch the original PDF with better error handling
        let response;
        try {
            response = await fetch(fullUrl, {
                headers,
                credentials: 'include',
                mode: 'cors',
                cache: 'no-cache'
            });
        } catch (fetchError) {
            console.error('Fetch fehlgeschlagen, versuche ohne CORS:', fetchError);
            response = await fetch(fullUrl, {
                headers,
                credentials: 'same-origin',
                cache: 'no-cache'
            });
        }
        
        if (!response.ok) {
            throw new Error(`Datei konnte nicht geladen werden: ${response.status} ${response.statusText}`);
        }

        const contentType = response.headers.get('content-type') || '';
        const arrayBuffer = await response.arrayBuffer();
        
        console.log('📄 Datei geladen:', { contentType, size: arrayBuffer.byteLength });

        if (arrayBuffer.byteLength === 0) {
            throw new Error('Leere Datei erhalten');
        }

        // Check if it's a PDF or an image
        if (contentType.includes('pdf') || invoice.fileUrl.toLowerCase().endsWith('.pdf')) {
            console.log('📄 Verarbeite als PDF...');
            // It's a PDF - add stamp overlay
            const pdfDoc = await PDFDocument.load(arrayBuffer, { ignoreEncryption: true });
            const pages = pdfDoc.getPages();
            
            if (pages.length === 0) {
                throw new Error('PDF hat keine Seiten');
            }
            
            const firstPage = pages[0];
            const { width, height } = firstPage.getSize();
            console.log('📄 PDF Größe:', { width, height, pages: pages.length });

            // Load font
            const helveticaBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
            const helvetica = await pdfDoc.embedFont(StandardFonts.Helvetica);

            // Stamp dimensions and position (top right)
            const stampWidth = 140;
            const stampHeight = 70;
            const stampX = width - stampWidth - 20;
            const stampY = height - stampHeight - 20;

            // Draw stamp background (semi-transparent white)
            firstPage.drawRectangle({
                x: stampX,
                y: stampY,
                width: stampWidth,
                height: stampHeight,
                color: rgb(1, 1, 1),
                opacity: 0.9,
                borderColor: invoice.approvalData ? rgb(0, 0.5, 0) : rgb(0.5, 0.5, 0.5),
                borderWidth: 2,
            });

            if (invoice.approvalData) {
                // APPROVED stamp (green)
                const green = rgb(0, 0.5, 0);

                // "FREIGEGEBEN" header
                firstPage.drawText('FREIGEGEBEN', {
                    x: stampX + 20,
                    y: stampY + stampHeight - 20,
                    size: 14,
                    font: helveticaBold,
                    color: green,
                });

                // Checkmark - draw manually since ✓ is not in WinAnsi
                // Draw a checkmark using lines
                const checkX = stampX + stampWidth - 25;
                const checkY = stampY + stampHeight - 22;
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

                // Divider line
                firstPage.drawLine({
                    start: { x: stampX + 10, y: stampY + stampHeight - 30 },
                    end: { x: stampX + stampWidth - 10, y: stampY + stampHeight - 30 },
                    thickness: 1,
                    color: green,
                });

                // Approval details
                const approvalDate = new Date(invoice.approvalData.approvedAt).toLocaleDateString('de-DE');
                firstPage.drawText(`Geprüft & Genehmigt`, {
                    x: stampX + 10,
                    y: stampY + stampHeight - 45,
                    size: 8,
                    font: helvetica,
                    color: green,
                });
                firstPage.drawText(`Am: ${approvalDate}`, {
                    x: stampX + 10,
                    y: stampY + stampHeight - 55,
                    size: 8,
                    font: helvetica,
                    color: green,
                });
                firstPage.drawText(`Von: ${invoice.approvalData.approvedBy}`, {
                    x: stampX + 10,
                    y: stampY + stampHeight - 65,
                    size: 8,
                    font: helvetica,
                    color: green,
                });
            } else {
                // PENDING stamp (gray)
                const gray = rgb(0.4, 0.4, 0.4);

                firstPage.drawText('ERFASST', {
                    x: stampX + 35,
                    y: stampY + stampHeight - 20,
                    size: 14,
                    font: helveticaBold,
                    color: gray,
                });

                // Divider line
                firstPage.drawLine({
                    start: { x: stampX + 10, y: stampY + stampHeight - 30 },
                    end: { x: stampX + stampWidth - 10, y: stampY + stampHeight - 30 },
                    thickness: 1,
                    color: gray,
                });

                // Invoice details
                firstPage.drawText(`RE-Nr: ${invoice.number}`, {
                    x: stampX + 10,
                    y: stampY + stampHeight - 45,
                    size: 8,
                    font: helvetica,
                    color: gray,
                });
                firstPage.drawText(`Datum: ${invoice.date}`, {
                    x: stampX + 10,
                    y: stampY + stampHeight - 55,
                    size: 8,
                    font: helvetica,
                    color: gray,
                });
                firstPage.drawText(`Betrag: € ${invoice.amount.toFixed(2)}`, {
                    x: stampX + 10,
                    y: stampY + stampHeight - 65,
                    size: 8,
                    font: helvetica,
                    color: gray,
                });
            }

            // Company watermark at bottom
            firstPage.drawText(`${settings.name} - Buchhaltungsstempel`, {
                x: stampX,
                y: stampY - 10,
                size: 6,
                font: helvetica,
                color: rgb(0.6, 0.6, 0.6),
            });

            // Save and download
            const pdfBytes = await pdfDoc.save();
            const blob = new Blob([pdfBytes], { type: 'application/pdf' });
            const link = document.createElement('a');
            link.href = URL.createObjectURL(blob);
            link.download = `${invoice.number}_gestempelt.pdf`;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            URL.revokeObjectURL(link.href);

        } else if (contentType?.includes('image') || /\.(jpg|jpeg|png|gif|webp)$/i.test(invoice.fileUrl)) {
            // It's an image - create new PDF with image and stamp
            const pdfDoc = await PDFDocument.create();
            
            // Embed image based on type
            let image;
            if (contentType?.includes('png') || invoice.fileUrl.toLowerCase().endsWith('.png')) {
                image = await pdfDoc.embedPng(arrayBuffer);
            } else {
                image = await pdfDoc.embedJpg(arrayBuffer);
            }

            // Create page with image dimensions (max A4)
            const maxWidth = 595; // A4 width in points
            const maxHeight = 842; // A4 height in points
            let imgWidth = image.width;
            let imgHeight = image.height;

            // Scale to fit A4
            const scale = Math.min(maxWidth / imgWidth, maxHeight / imgHeight, 1);
            imgWidth *= scale;
            imgHeight *= scale;

            const page = pdfDoc.addPage([Math.max(imgWidth, maxWidth), Math.max(imgHeight, maxHeight)]);
            const { width, height } = page.getSize();

            // Draw image centered
            const imgX = (width - imgWidth) / 2;
            const imgY = (height - imgHeight) / 2;
            page.drawImage(image, {
                x: imgX,
                y: imgY,
                width: imgWidth,
                height: imgHeight,
            });

            // Add stamp (same as PDF logic above)
            const helveticaBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
            const helvetica = await pdfDoc.embedFont(StandardFonts.Helvetica);

            const stampWidth = 140;
            const stampHeight = 70;
            const stampX = width - stampWidth - 20;
            const stampY = height - stampHeight - 20;

            // Draw stamp background
            page.drawRectangle({
                x: stampX,
                y: stampY,
                width: stampWidth,
                height: stampHeight,
                color: rgb(1, 1, 1),
                opacity: 0.9,
                borderColor: invoice.approvalData ? rgb(0, 0.5, 0) : rgb(0.5, 0.5, 0.5),
                borderWidth: 2,
            });

            if (invoice.approvalData) {
                const green = rgb(0, 0.5, 0);
                page.drawText('FREIGEGEBEN', {
                    x: stampX + 20,
                    y: stampY + stampHeight - 20,
                    size: 14,
                    font: helveticaBold,
                    color: green,
                });
                // Checkmark - draw manually since ✓ is not in WinAnsi
                const checkX = stampX + stampWidth - 25;
                const checkY = stampY + stampHeight - 22;
                page.drawLine({
                    start: { x: checkX, y: checkY },
                    end: { x: checkX + 5, y: checkY - 8 },
                    thickness: 2,
                    color: green,
                });
                page.drawLine({
                    start: { x: checkX + 5, y: checkY - 8 },
                    end: { x: checkX + 15, y: checkY + 5 },
                    thickness: 2,
                    color: green,
                });
                page.drawLine({
                    start: { x: stampX + 10, y: stampY + stampHeight - 30 },
                    end: { x: stampX + stampWidth - 10, y: stampY + stampHeight - 30 },
                    thickness: 1,
                    color: green,
                });
                const approvalDate = new Date(invoice.approvalData.approvedAt).toLocaleDateString('de-DE');
                page.drawText(`Geprüft & Genehmigt`, {
                    x: stampX + 10,
                    y: stampY + stampHeight - 45,
                    size: 8,
                    font: helvetica,
                    color: green,
                });
                page.drawText(`Am: ${approvalDate}`, {
                    x: stampX + 10,
                    y: stampY + stampHeight - 55,
                    size: 8,
                    font: helvetica,
                    color: green,
                });
                page.drawText(`Von: ${invoice.approvalData.approvedBy}`, {
                    x: stampX + 10,
                    y: stampY + stampHeight - 65,
                    size: 8,
                    font: helvetica,
                    color: green,
                });
            } else {
                const gray = rgb(0.4, 0.4, 0.4);
                page.drawText('ERFASST', {
                    x: stampX + 35,
                    y: stampY + stampHeight - 20,
                    size: 14,
                    font: helveticaBold,
                    color: gray,
                });
                page.drawLine({
                    start: { x: stampX + 10, y: stampY + stampHeight - 30 },
                    end: { x: stampX + stampWidth - 10, y: stampY + stampHeight - 30 },
                    thickness: 1,
                    color: gray,
                });
                page.drawText(`RE-Nr: ${invoice.number}`, {
                    x: stampX + 10,
                    y: stampY + stampHeight - 45,
                    size: 8,
                    font: helvetica,
                    color: gray,
                });
                page.drawText(`Datum: ${invoice.date}`, {
                    x: stampX + 10,
                    y: stampY + stampHeight - 55,
                    size: 8,
                    font: helvetica,
                    color: gray,
                });
                page.drawText(`Betrag: € ${invoice.amount.toFixed(2)}`, {
                    x: stampX + 10,
                    y: stampY + stampHeight - 65,
                    size: 8,
                    font: helvetica,
                    color: gray,
                });
            }

            // Company watermark
            page.drawText(`${settings.name} - Buchhaltungsstempel`, {
                x: stampX,
                y: stampY - 10,
                size: 6,
                font: helvetica,
                color: rgb(0.6, 0.6, 0.6),
            });

            const pdfBytes = await pdfDoc.save();
            const blob = new Blob([pdfBytes], { type: 'application/pdf' });
            const link = document.createElement('a');
            link.href = URL.createObjectURL(blob);
            link.download = `${invoice.number}_gestempelt.pdf`;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            URL.revokeObjectURL(link.href);

        } else {
            // Unknown file type - fallback to cover page
            console.warn('Unbekannter Dateityp, erstelle Deckblatt');
            generateInvoicePDF(invoice, settings);
        }

    } catch (error: any) {
        console.error('Fehler beim Erstellen der gestempelten PDF:', error);
        alert(`Fehler beim Laden der Original-Rechnung:\n${error.message || 'Unbekannter Fehler'}\n\nDeckblatt wird als Fallback erstellt.`);
        // Fallback to cover page on error
        generateInvoicePDF(invoice, settings);
    }
};

// ========================================
// Helper: Get stamped PDF as Blob (for ZIP export)
// ========================================
export const getStampedPDFBlob = async (invoice: Invoice, settings: CompanySettings): Promise<Blob | null> => {
    if (!invoice.fileUrl) {
        return getInvoicePDFBlob(invoice, settings);
    }

    try {
        const fullUrl = resolveFileUrl(invoice.fileUrl);
        const token = localStorage.getItem('authToken');
        const headers: Record<string, string> = {};
        if (token) headers['Authorization'] = `Bearer ${token}`;
        const response = await fetch(fullUrl, {
            headers,
            credentials: 'same-origin',
            mode: 'cors'
        });
        if (!response.ok) return getInvoicePDFBlob(invoice, settings);

        const contentType = response.headers.get('content-type');
        const arrayBuffer = await response.arrayBuffer();

        if (contentType?.includes('pdf') || invoice.fileUrl.toLowerCase().endsWith('.pdf')) {
            const pdfDoc = await PDFDocument.load(arrayBuffer);
            const pages = pdfDoc.getPages();
            const firstPage = pages[0];
            const { width, height } = firstPage.getSize();

            const helveticaBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
            const helvetica = await pdfDoc.embedFont(StandardFonts.Helvetica);

            const stampWidth = 140;
            const stampHeight = 70;
            const stampX = width - stampWidth - 20;
            const stampY = height - stampHeight - 20;

            firstPage.drawRectangle({
                x: stampX,
                y: stampY,
                width: stampWidth,
                height: stampHeight,
                color: rgb(1, 1, 1),
                opacity: 0.9,
                borderColor: invoice.approvalData ? rgb(0, 0.5, 0) : rgb(0.5, 0.5, 0.5),
                borderWidth: 2,
            });

            if (invoice.approvalData) {
                const green = rgb(0, 0.5, 0);
                firstPage.drawText('FREIGEGEBEN', {
                    x: stampX + 20,
                    y: stampY + stampHeight - 20,
                    size: 14,
                    font: helveticaBold,
                    color: green,
                });
                // Checkmark - draw manually since ✓ is not in WinAnsi
                const checkX = stampX + stampWidth - 25;
                const checkY = stampY + stampHeight - 22;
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
                firstPage.drawLine({
                    start: { x: stampX + 10, y: stampY + stampHeight - 30 },
                    end: { x: stampX + stampWidth - 10, y: stampY + stampHeight - 30 },
                    thickness: 1,
                    color: green,
                });
                const approvalDate = new Date(invoice.approvalData.approvedAt).toLocaleDateString('de-DE');
                firstPage.drawText(`Geprüft & Genehmigt`, {
                    x: stampX + 10,
                    y: stampY + stampHeight - 45,
                    size: 8,
                    font: helvetica,
                    color: green,
                });
                firstPage.drawText(`Am: ${approvalDate}`, {
                    x: stampX + 10,
                    y: stampY + stampHeight - 55,
                    size: 8,
                    font: helvetica,
                    color: green,
                });
                firstPage.drawText(`Von: ${invoice.approvalData.approvedBy}`, {
                    x: stampX + 10,
                    y: stampY + stampHeight - 65,
                    size: 8,
                    font: helvetica,
                    color: green,
                });
            } else {
                const gray = rgb(0.4, 0.4, 0.4);
                firstPage.drawText('ERFASST', {
                    x: stampX + 35,
                    y: stampY + stampHeight - 20,
                    size: 14,
                    font: helveticaBold,
                    color: gray,
                });
                firstPage.drawLine({
                    start: { x: stampX + 10, y: stampY + stampHeight - 30 },
                    end: { x: stampX + stampWidth - 10, y: stampY + stampHeight - 30 },
                    thickness: 1,
                    color: gray,
                });
                firstPage.drawText(`RE-Nr: ${invoice.number}`, {
                    x: stampX + 10,
                    y: stampY + stampHeight - 45,
                    size: 8,
                    font: helvetica,
                    color: gray,
                });
                firstPage.drawText(`Datum: ${invoice.date}`, {
                    x: stampX + 10,
                    y: stampY + stampHeight - 55,
                    size: 8,
                    font: helvetica,
                    color: gray,
                });
                firstPage.drawText(`Betrag: € ${invoice.amount.toFixed(2)}`, {
                    x: stampX + 10,
                    y: stampY + stampHeight - 65,
                    size: 8,
                    font: helvetica,
                    color: gray,
                });
            }

            firstPage.drawText(`${settings.name} - Buchhaltungsstempel`, {
                x: stampX,
                y: stampY - 10,
                size: 6,
                font: helvetica,
                color: rgb(0.6, 0.6, 0.6),
            });

            const pdfBytes = await pdfDoc.save();
            return new Blob([pdfBytes], { type: 'application/pdf' });
        }

        return getInvoicePDFBlob(invoice, settings);
    } catch (error) {
        console.error('Fehler bei getStampedPDFBlob:', error);
        return getInvoicePDFBlob(invoice, settings);
    }
};

export const generateCostCenterReport = (costCenter: CostCenter, settings: CompanySettings, allInvoices: Invoice[]) => {
    if (!window.jspdf) return;
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    const margin = 20;
    
    doc.setFontSize(22);
    doc.text("Finanzbericht", margin, 20);
    doc.setFontSize(10);
    doc.text(`Erstellt am: ${new Date().toLocaleDateString()}`, margin, 28);
    
    let y = 50;
    doc.text(`Kostenstelle: ${costCenter.name} (${costCenter.code})`, margin, y);
    y+=10;
    doc.text(`Budget: € ${costCenter.budget}`, margin, y);
    y+=10;
    doc.text(`Verbraucht: € ${costCenter.used}`, margin, y);
    
    y+=20;
    doc.text("Buchungen:", margin, y);
    y+=10;
    const relevant = allInvoices.filter(i => i.costCenterId === costCenter.id || i.projectId === costCenter.id);
    relevant.forEach(inv => {
        if(y > 280) { doc.addPage(); y=20; }
        doc.text(`${inv.date} - ${inv.number} - € ${inv.amount}`, margin, y);
        y+=7;
    });

    doc.save(`Bericht_${costCenter.code}.pdf`);
};

export const generateJournalPDF = (
    invoices: Invoice[], 
    settings: CompanySettings, 
    title: string,
    entities: EntityLookup[] = []
) => {
    if (!window.jspdf) return;
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ orientation: 'landscape' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const margin = 15;
    let y = 20;

    // Colors (matching AR design)
    const headerBlue = [200, 210, 225];
    const darkText = [30, 41, 59];
    const grayText = [100, 116, 139];
    const accentBlue = [59, 130, 246];

    // --- HEADER ---
    // Logo (left)
    if (settings.logoUrl) {
        try {
            doc.addImage(settings.logoUrl, 'AUTO', margin, y - 5, 35, 14);
        } catch (e) {
            doc.setFontSize(14);
            doc.setFont("helvetica", "bold");
            doc.setTextColor(...darkText);
            doc.text(settings.name || 'Firma', margin, y + 5);
        }
    } else {
        doc.setFontSize(14);
        doc.setFont("helvetica", "bold");
        doc.setTextColor(...darkText);
        doc.text(settings.name || 'Firma', margin, y + 5);
    }

    // Title (center)
    doc.setFontSize(20);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...darkText);
    doc.text(title, pageWidth / 2, y + 5, { align: 'center' });

    // Company & Date (right)
    doc.setFontSize(9);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(...grayText);
    doc.text(settings.name, pageWidth - margin, y, { align: 'right' });
    doc.text(`Druckdatum: ${new Date().toLocaleDateString('de-DE')}`, pageWidth - margin, y + 5, { align: 'right' });
    
    y += 20;

    // --- TABLE DEFINITION ---
    const tableWidth = pageWidth - (margin * 2);
    // Landscape A4: pageWidth ≈ 297mm
    const cols = {
        date: margin,
        number: margin + 25,
        partner: margin + 60,
        costCenter: margin + 115,
        category: margin + 165,
        net: pageWidth - margin - 45,
        gross: pageWidth - margin - 5
    };

    // Draw Header Row
    const drawHeader = (posY: number) => {
        doc.setFillColor(...headerBlue);
        doc.rect(margin, posY - 5, tableWidth, 9, 'F');
        doc.setFont("helvetica", "bold");
        doc.setFontSize(8);
        doc.setTextColor(...darkText);

        doc.text("DATUM", cols.date + 2, posY);
        doc.text("BELEG NR.", cols.number, posY);
        doc.text("PARTNER", cols.partner, posY);
        doc.text("KOSTENSTELLE / PROJEKT", cols.costCenter, posY);
        doc.text("KATEGORIE", cols.category, posY);
        doc.text("NETTO", cols.net, posY, { align: "right" });
        doc.text("BRUTTO", cols.gross, posY, { align: "right" });
        doc.setFont("helvetica", "normal");
        return posY + 10;
    };

    y = drawHeader(y);

    let totalNet = 0;
    let totalGross = 0;
    let rowCount = 0;
    
    // Separate tracking for incoming (Ausgaben) and outgoing (Eingänge)
    let expenseNet = 0;    // ER - Eingangsrechnungen (Ausgaben)
    let expenseGross = 0;
    let expenseCount = 0;
    let incomeNet = 0;     // AR - Ausgangsrechnungen (Eingänge)
    let incomeGross = 0;
    let incomeCount = 0;

    // PDF-safe number formatting (toLocaleString kann non-breaking spaces einfügen die jsPDF nicht mag)
    const formatPdfNumber = (num: number): string => {
        const fixed = num.toFixed(2);
        const parts = fixed.split('.');
        const intPart = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.');
        return `${intPart},${parts[1]}`;
    };

    // --- DATA ROWS ---
    invoices.forEach((inv, idx) => {
        if (y > pageHeight - 35) { 
            // Footer on current page before new page
            drawPageFooter(doc, pageWidth, pageHeight, margin, settings, grayText);
            doc.addPage({ orientation: 'landscape' }); 
            y = 20;
            y = drawHeader(y);
        }

        // Alternating row colors
        if (idx % 2 === 0) {
            doc.setFillColor(248, 250, 252); // slate-50
            doc.rect(margin, y - 4, tableWidth, 7, 'F');
        }

        // Resolve Entity Name (Cost Center / Project)
        let entityLabel = '-';
        if (inv.allocations && inv.allocations.length > 0) {
            entityLabel = `Split (${inv.allocations.length})`;
        } else {
            const id = inv.projectId || inv.costCenterId;
            const entity = entities.find(e => e.id === id);
            if (entity) entityLabel = `${entity.code} - ${entity.name}`.substring(0, 30); 
        }

        const partner = inv.supplier || inv.customer || 'Unbekannt';
        const net = inv.netAmount || (inv.amount / 1.2);
        
        // Type indicator (ER/AR) - use ASCII characters that work in PDF
        const isExpense = inv.type === 'incoming';
        
        doc.setFontSize(8);
        doc.setTextColor(...darkText);
        doc.text(new Date(inv.date).toLocaleDateString('de-DE'), cols.date + 2, y);
        doc.setFont("helvetica", "bold");
        doc.text(inv.number.substring(0, 15), cols.number, y);
        doc.setFont("helvetica", "normal");
        doc.text(partner.substring(0, 25), cols.partner, y);
        doc.setTextColor(...grayText);
        doc.text(entityLabel.substring(0, 24), cols.costCenter, y);
        doc.text((inv.category || '-').substring(0, 18), cols.category, y);
        
        // Color code: red for expenses, green for income
        if (isExpense) {
            doc.setTextColor(220, 38, 38); // red-600
        } else {
            doc.setTextColor(22, 163, 74); // green-600
        }
        doc.text(`EUR ${formatPdfNumber(net)}`, cols.net, y, { align: "right" });
        doc.setFont("helvetica", "bold");
        doc.text(`EUR ${formatPdfNumber(inv.amount)}`, cols.gross, y, { align: "right" });
        doc.setFont("helvetica", "normal");

        // Track totals by type
        if (isExpense) {
            expenseNet += net;
            expenseGross += inv.amount;
            expenseCount++;
        } else {
            incomeNet += net;
            incomeGross += inv.amount;
            incomeCount++;
        }
        
        totalNet += net;
        totalGross += inv.amount;
        rowCount++;
        y += 7;
    });

    // --- TOTALS SECTION ---
    y += 3;
    doc.setDrawColor(...headerBlue);
    doc.setLineWidth(0.5);
    doc.line(margin, y, pageWidth - margin, y);
    y += 8;
    
    if (y > pageHeight - 50) { 
        drawPageFooter(doc, pageWidth, pageHeight, margin, settings, grayText);
        doc.addPage({ orientation: 'landscape' }); 
        y = 25; 
    }

    doc.setFontSize(8);
    
    // Eingänge (AR - Ausgangsrechnungen) - Green
    if (incomeCount > 0) {
        doc.setFont("helvetica", "normal");
        doc.setTextColor(22, 163, 74); // green-600
        doc.text(`+ EINNAHMEN (${incomeCount} AR):`, cols.category, y);
        doc.text(`EUR ${formatPdfNumber(incomeNet)}`, cols.net, y, { align: "right" });
        doc.setFont("helvetica", "bold");
        doc.text(`EUR ${formatPdfNumber(incomeGross)}`, cols.gross, y, { align: "right" });
        y += 6;
    }
    
    // Ausgaben (ER - Eingangsrechnungen) - Red
    if (expenseCount > 0) {
        doc.setFont("helvetica", "normal");
        doc.setTextColor(220, 38, 38); // red-600
        doc.text(`- AUSGABEN (${expenseCount} ER):`, cols.category, y);
        doc.text(`EUR ${formatPdfNumber(expenseNet)}`, cols.net, y, { align: "right" });
        doc.setFont("helvetica", "bold");
        doc.text(`EUR ${formatPdfNumber(expenseGross)}`, cols.gross, y, { align: "right" });
        y += 6;
    }
    
    // Separator line before Saldo
    y += 2;
    doc.setDrawColor(150, 150, 150);
    doc.setLineWidth(0.3);
    doc.line(cols.category - 5, y, pageWidth - margin, y);
    y += 6;

    // SALDO (Eingänge - Ausgaben)
    const saldoNet = incomeNet - expenseNet;
    const saldoGross = incomeGross - expenseGross;
    const isPositive = saldoGross >= 0;
    
    // Saldo Box
    if (isPositive) {
        doc.setFillColor(220, 252, 231); // green-100
    } else {
        doc.setFillColor(254, 226, 226); // red-100
    }
    doc.rect(cols.category - 5, y - 5, pageWidth - margin - cols.category + 10, 10, 'F');
    
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    if (isPositive) {
        doc.setTextColor(22, 163, 74); // green-600
    } else {
        doc.setTextColor(220, 38, 38); // red-600
    }
    doc.text(`SALDO:`, cols.category, y);
    doc.text(`${isPositive ? '+' : '-'} EUR ${formatPdfNumber(Math.abs(saldoNet))}`, cols.net, y, { align: "right" });
    doc.text(`${isPositive ? '+' : '-'} EUR ${formatPdfNumber(Math.abs(saldoGross))}`, cols.gross, y, { align: "right" });

    // Footer on last page
    drawPageFooter(doc, pageWidth, pageHeight, margin, settings, grayText);

    doc.save(`${title.replace(/[^a-z0-9äöüÄÖÜß]/gi, '_')}.pdf`);
};

// Helper function for page footer
const drawPageFooter = (doc: any, pageWidth: number, pageHeight: number, margin: number, settings: CompanySettings, grayText: number[]) => {
    const footerY = pageHeight - 10;
    doc.setFontSize(7);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(...grayText);
    
    // Left: Company info
    doc.text(`${settings.name} | ${settings.address} | ${settings.zip} ${settings.city}`, margin, footerY);
    
    // Right: Bank info
    if (settings.iban) {
        doc.text(`IBAN: ${settings.iban} | BIC: ${settings.bic || ''}`, pageWidth - margin, footerY, { align: 'right' });
    }
};

export const generateInvoicePDF = (invoice: Invoice, settings: CompanySettings) => {
    if (!window.jspdf) return;
    const blob = getInvoicePDFBlob(invoice, settings);
    if (blob) {
        // Create a temporary link to trigger download from blob
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = `Rechnung_${invoice.number}_Deckblatt.pdf`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    }
};

// Helper to return blob (used by generateInvoicePDF and Zip Export)
export const getInvoicePDFBlob = (invoice: Invoice, settings: CompanySettings): any => {
    if (!window.jspdf) return null;
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    const margin = 20;
    
    // --- STAMP VISUAL (Top Right) ---
    if (invoice.approvalData) {
        doc.setDrawColor(0, 128, 0); // Green
        doc.setTextColor(0, 128, 0);
        doc.setLineWidth(1);
        
        // Stamp Box
        const stampX = 140;
        const stampY = 25;
        doc.roundedRect(stampX, stampY, 50, 25, 2, 2);
        
        doc.setFontSize(11);
        doc.setFont(undefined, 'bold');
        doc.text("FREIGEGEBEN", stampX + 25, stampY + 8, { align: 'center' });
        
        doc.setFontSize(8);
        doc.setFont(undefined, 'normal');
        doc.text("Geprüft & Genehmigt", stampX + 25, stampY + 13, { align: 'center' });
        
        doc.line(stampX + 5, stampY + 15, stampX + 45, stampY + 15);
        
        doc.setFontSize(7);
        doc.text(`Am: ${new Date(invoice.approvalData.approvedAt).toLocaleDateString()}`, stampX + 25, stampY + 19, { align: 'center' });
        doc.text(`Von: ${invoice.approvalData.approvedBy}`, stampX + 25, stampY + 23, { align: 'center' });
        
        // Reset color for rest of doc
        doc.setTextColor(0, 0, 0);
        doc.setDrawColor(0, 0, 0); 
    }

    // --- DOCUMENT HEADER ---
    doc.setFontSize(18);
    doc.setFont(undefined, 'bold');
    doc.text(invoice.type === 'incoming' ? 'Eingangsrechnung / Beleg' : 'Ausgangsrechnung', margin, 30);
    
    doc.setFontSize(10);
    doc.setFont(undefined, 'normal');
    doc.text(`System-ID: ${invoice.id}`, margin, 36);
    
    // --- DETAILS BOX ---
    let y = 60;
    doc.setFillColor(245, 245, 245);
    doc.rect(margin, y - 5, 170, 80, 'F');
    doc.setDrawColor(200, 200, 200);
    doc.rect(margin, y - 5, 170, 80, 'S');

    doc.setFontSize(12);
    doc.setFont(undefined, 'bold');
    doc.text("Rechnungsdaten", margin + 5, y);
    y += 10;

    doc.setFontSize(10);
    const labelX = margin + 5;
    const valueX = margin + 50;

    const addRow = (label: string, value: string) => {
        doc.setFont(undefined, 'normal');
        doc.setTextColor(100, 100, 100);
        doc.text(label, labelX, y);
        doc.setTextColor(0, 0, 0);
        doc.setFont(undefined, 'bold');
        doc.text(value, valueX, y);
        y += 7;
    };

    addRow("Nummer:", invoice.number);
    addRow("Datum:", invoice.date);
    addRow("Partner:", invoice.supplier || invoice.customer || '-');
    y += 3;
    doc.setFontSize(14);
    addRow("Betrag:", `€ ${invoice.amount.toLocaleString('de-DE', {minimumFractionDigits: 2})}`);
    doc.setFontSize(10);
    y += 3;
    addRow("Status:", invoice.status);
    
    let allocationText = "-";
    if (invoice.projectId) allocationText = `Projekt: ${invoice.projectId}`; 
    else if (invoice.costCenterId) allocationText = `KSt: ${invoice.costCenterId}`;
    else if (invoice.allocations) allocationText = `Split (${invoice.allocations.length} Pos.)`;
    
    addRow("Zuordnung:", allocationText);
    addRow("Kategorie:", invoice.category || '-');

    // --- FOOTER NOTE ---
    y = 260;
    doc.setFontSize(8);
    doc.setTextColor(150, 150, 150);
    doc.text("Dieses Dokument wurde automatisch erstellt und dient als digitales Deckblatt für die Buchhaltung.", margin, y);
    doc.text(`Firma: ${settings.name}`, margin, y + 5);
    doc.text(`Ausdruck vom: ${new Date().toLocaleString()}`, margin, y + 10);

    return doc.output('blob');
};

// NEW: Function to generate styled outgoing invoice as Blob for storage
export const createOutgoingInvoicePDFBlob = async (invoice: Invoice, settings: CompanySettings): Promise<Blob | null> => {
    if (!window.jspdf) {
        console.error('jsPDF nicht geladen');
        return null;
    }
    
    try {
        const { jsPDF } = window.jspdf;
        const doc = new jsPDF();
        const pageWidth = doc.internal.pageSize.getWidth();
        const pageHeight = doc.internal.pageSize.getHeight();
        const margin = 20;
        let y = 20;

        // Colors
        const headerBlue = [200, 210, 225]; // Light blue-gray for table header
        const darkText = [30, 41, 59]; // slate-800
        const grayText = [100, 116, 139]; // slate-500
        const lightGray = [241, 245, 249]; // slate-100

        // PDF-safe number formatting (toLocaleString kann non-breaking spaces einfügen)
        const formatPdfNum = (num: number): string => {
            const fixed = Math.abs(num).toFixed(2);
            const parts = fixed.split('.');
            const intPart = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.');
            return `${num < 0 ? '-' : ''}${intPart},${parts[1]}`;
        };

        // ==================== HEADER ====================
        
        // RECHNUNG Titel links
        doc.setFontSize(26);
        doc.setFont("helvetica", "bold");
        doc.setTextColor(...darkText);
        doc.text('RECHNUNG', margin, y + 10);
        
        // Logo (rechts) - proportional skaliert
        const maxLogoWidth = 45;  // Max Breite in mm (größer)
        const maxLogoHeight = 18; // Max Höhe in mm (größer)
        
        if (settings.logoUrl) {
            try {
                let logoW = maxLogoWidth;
                let logoH = maxLogoHeight;
                
                if (settings.logoWidth && settings.logoHeight) {
                    const aspectRatio = settings.logoWidth / settings.logoHeight;
                    logoW = maxLogoWidth;
                    logoH = logoW / aspectRatio;
                    
                    if (logoH > maxLogoHeight) {
                        logoH = maxLogoHeight;
                        logoW = logoH * aspectRatio;
                    }
                }
                
                const logoX = pageWidth - margin - logoW;
                const logoY = y + (maxLogoHeight - logoH) / 2;
                doc.addImage(settings.logoUrl, 'AUTO', logoX, logoY, logoW, logoH);
            } catch (e) {
                // Kein Fallback nötig - Logo ist optional
            }
        }

        y += 28;

        // ==================== INVOICE META ====================
        const metaLabelX = margin;
        const metaValueX = margin + 35;
        
        doc.setFontSize(9);
        doc.setFont("helvetica", "normal");
        doc.setTextColor(...grayText);
        
        // RECHNUNG NR.
        doc.text(`RECHNUNG NR.:`, metaLabelX, y);
        doc.setFont("helvetica", "bold");
        doc.setTextColor(...darkText);
        doc.text(invoice.number || 'ENTWURF', metaValueX, y);

        y += 5;
        
        // DATUM
        doc.setFont("helvetica", "normal");
        doc.setTextColor(...grayText);
        doc.text(`DATUM:`, metaLabelX, y);
        doc.setFont("helvetica", "bold");
        doc.setTextColor(...darkText);
        doc.text(new Date(invoice.date).toLocaleDateString('de-DE'), metaValueX, y);

        y += 5;
        
        // FÄLLIG (jetzt unter DATUM)
        doc.setFont("helvetica", "normal");
        doc.setTextColor(...grayText);
        doc.text(`FÄLLIG:`, metaLabelX, y);
        doc.setFont("helvetica", "bold");
        doc.setTextColor(...darkText);
        doc.text(new Date(invoice.dueDate || invoice.date).toLocaleDateString('de-DE'), metaValueX, y);

        // Kundennummer (wenn aktiviert)
        if (invoice.showCustomerNumber && invoice.customerNumber) {
            y += 5;
            doc.setFont("helvetica", "normal");
            doc.setTextColor(...grayText);
            doc.text(`KUNDEN-NR.:`, metaLabelX, y);
            doc.setFont("helvetica", "bold");
            doc.setTextColor(...darkText);
            doc.text(invoice.customerNumber, metaValueX, y);
        }
        
        // === ABSTAND ===
        y += 8;
        
        // PROJEKT (wenn vorhanden)
        if (invoice.projectId) {
            doc.setFont("helvetica", "normal");
            doc.setTextColor(...grayText);
            doc.text(`PROJEKT:`, metaLabelX, y);
            doc.setFont("helvetica", "bold");
            doc.setTextColor(...darkText);
            // @ts-ignore - projectName könnte gesetzt sein
            doc.text(invoice.projectName || invoice.projectId, metaValueX, y);
            y += 5;
        }
        
        // BASIS-ANGEBOT (wenn vorhanden)
        if (invoice.offerId) {
            doc.setFont("helvetica", "normal");
            doc.setTextColor(...grayText);
            doc.text(`BASIS-ANGEBOT:`, metaLabelX, y);
            doc.setFont("helvetica", "bold");
            doc.setTextColor(...darkText);
            // @ts-ignore - offerNumber könnte gesetzt sein
            doc.text(invoice.offerNumber || invoice.offerId, metaValueX, y);
            y += 5;
        }

        y += 8;

        // ==================== ADDRESSES ====================
        
        // Left: Sender (Your Company)
        doc.setFontSize(9);
        doc.setTextColor(...grayText);
        doc.text(settings.name || 'Ihre Firma', margin, y);
        y += 4;
        doc.text(settings.address || 'Straße', margin, y);
        y += 4;
        doc.text(`${settings.zip || ''} ${settings.city || ''}`, margin, y);
        y += 4;
        if (settings.phone) {
            doc.text(settings.phone, margin, y);
            y += 4;
        }
        if (settings.uid) {
            doc.text(`UID: ${settings.uid}`, margin, y);
            y += 4;
        }

        // Right: Bill To (Customer)
        let billToY = y - 20;
        doc.setFontSize(9);
        doc.setTextColor(...grayText);
        doc.text('RECHNUNG AN:', pageWidth - margin - 60, billToY);
        billToY += 5;
        
        doc.setFont("helvetica", "bold");
        doc.setTextColor(...darkText);
        doc.text(invoice.customer || 'Kunde', pageWidth - margin, billToY, { align: 'right' });
        billToY += 4;
        
        doc.setFont("helvetica", "normal");
        doc.setTextColor(...grayText);
        if (invoice.customerAddress) {
            const addrLines = invoice.customerAddress.split('\n');
            addrLines.forEach(line => {
                doc.text(line.trim(), pageWidth - margin, billToY, { align: 'right' });
                billToY += 4;
            });
        }
        if (invoice.customerUID) {
            doc.text(`UID: ${invoice.customerUID}`, pageWidth - margin, billToY, { align: 'right' });
            billToY += 4;
        }

        y = Math.max(y, billToY) + 5;

        // ==================== LOCATION (if present) ====================
        if (invoice.locationAddress) {
            doc.setFillColor(...lightGray);
            doc.rect(margin, y, pageWidth - (margin * 2), 10, 'F');
            doc.setFontSize(8);
            doc.setTextColor(...grayText);
            doc.text(`Leistungsort: ${invoice.locationAddress}`, margin + 3, y + 6);
            y += 15;
        }

        // ==================== INTRO TEXT ====================
        if (invoice.introText) {
            doc.setFontSize(9);
            doc.setTextColor(...darkText);
            const introLines = doc.splitTextToSize(invoice.introText, pageWidth - (margin * 2));
            doc.text(introLines, margin, y);
            y += introLines.length * 4 + 5;
        }

        // ==================== TABLE HEADER ====================
        const colDesc = margin;
        const colPrice = pageWidth - margin - 80;
        const colQty = pageWidth - margin - 50;
        const colAmount = pageWidth - margin;
        
        // Header background
        doc.setFillColor(...headerBlue);
        doc.rect(margin, y, pageWidth - (margin * 2), 8, 'F');
        
        doc.setFontSize(8);
        doc.setFont("helvetica", "bold");
        doc.setTextColor(...darkText);
        
        doc.text('LEISTUNG / BESCHREIBUNG', colDesc + 2, y + 5.5);
        doc.text('PREIS', colPrice, y + 5.5, { align: 'right' });
        doc.text('MENGE', colQty, y + 5.5, { align: 'right' });
        doc.text('BETRAG', colAmount, y + 5.5, { align: 'right' });
        
        y += 12;

        // ==================== TABLE ITEMS ====================
        doc.setFont("helvetica", "normal");
        
        // Collect tax totals by rate
        const taxByRate: { [key: number]: { net: number, tax: number } } = {};
        
        if (invoice.items && invoice.items.length > 0) {
            invoice.items.forEach((item, idx) => {
                // Page break check
                if (y > pageHeight - 60) {
                    doc.addPage();
                    y = 20;
                }

                // Track taxes by rate
                const rate = item.taxRate || 20;
                if (!taxByRate[rate]) {
                    taxByRate[rate] = { net: 0, tax: 0 };
                }
                taxByRate[rate].net += item.totalNet || 0;
                taxByRate[rate].tax += (item.totalGross || 0) - (item.totalNet || 0);

                // Description (bold)
                doc.setFontSize(9);
                doc.setFont("helvetica", "bold");
                doc.setTextColor(...darkText);
                doc.text(item.description || `Position ${idx + 1}`, colDesc, y);
                
                // Notes / Subtext (gray, smaller)
                let noteY = y + 4;
                if (item.notes) {
                    doc.setFont("helvetica", "normal");
                    doc.setFontSize(7);
                    doc.setTextColor(...grayText);
                    const noteLines = doc.splitTextToSize(item.notes, colPrice - colDesc - 10);
                    doc.text(noteLines, colDesc, noteY);
                    noteY += noteLines.length * 3;
                }
                
                // Date range for days
                if (item.unitType === 'days' && item.dateFrom && item.dateTo) {
                    doc.setFont("helvetica", "italic");
                    doc.setFontSize(7);
                    doc.setTextColor(...grayText);
                    doc.text(`${new Date(item.dateFrom).toLocaleDateString('de-DE')} - ${new Date(item.dateTo).toLocaleDateString('de-DE')}`, colDesc, noteY);
                    noteY += 3;
                }

                // Values
                doc.setFont("helvetica", "normal");
                doc.setFontSize(9);
                doc.setTextColor(...darkText);
                
                // Price (per unit) - combined EUR and value
                doc.text(`EUR ${formatPdfNum(item.unitPriceNet || 0)}`, colPrice, y, { align: 'right' });
                
                // Quantity with unit type
                const unitLabels: { [key: string]: string } = {
                    'hours': 'Std',
                    'flat': 'Psch',
                    'days': 'Tage',
                    'piece': 'Stk',
                    'm2': 'm2',
                    'm3': 'm3',
                    'lfm': 'lfm'
                };
                const unitLabel = unitLabels[item.unitType || 'piece'] || 'Stk';
                doc.text(`${item.quantity} ${unitLabel}`, colQty, y, { align: 'right' });
                
                // Amount (Brutto / Gross) - combined EUR and value
                doc.setFont("helvetica", "bold");
                doc.text(`EUR ${formatPdfNum(item.totalGross || item.totalNet || 0)}`, colAmount, y, { align: 'right' });

                // Separator line
                const rowEndY = Math.max(y + 4, noteY);
                doc.setDrawColor(220, 220, 220);
                doc.setLineWidth(0.2);
                doc.line(margin, rowEndY + 2, pageWidth - margin, rowEndY + 2);
                
                y = rowEndY + 8;
            });
        }

        // ==================== TOTALS ====================
        y += 5;
        const totalsX = pageWidth - margin - 65;
        const totalsValX = pageWidth - margin;
        
        // Subtotal (Netto)
        doc.setFontSize(9);
        doc.setFont("helvetica", "normal");
        doc.setTextColor(...grayText);
        doc.text('ZWISCHENSUMME', totalsX, y);
        doc.setTextColor(...darkText);
        doc.text(`EUR ${formatPdfNum(invoice.netAmount || 0)}`, totalsValX, y, { align: 'right' });
        y += 6;
        
        // Tax amounts by rate
        const taxRates = Object.keys(taxByRate).map(Number).sort((a, b) => a - b);
        taxRates.forEach(rate => {
            doc.setTextColor(...grayText);
            doc.text(`MWST ${rate}%`, totalsX, y);
            doc.setTextColor(...darkText);
            doc.text(`EUR ${formatPdfNum(taxByRate[rate].tax)}`, totalsValX, y, { align: 'right' });
            y += 5;
        });
        
        // If no tax breakdown available, show total tax
        if (taxRates.length === 0 && invoice.taxAmount) {
            doc.setTextColor(...grayText);
            doc.text('MWST', totalsX, y);
            doc.setTextColor(...darkText);
            doc.text(`EUR ${formatPdfNum(invoice.taxAmount || 0)}`, totalsValX, y, { align: 'right' });
            y += 5;
        }
        
        // Total line
        y += 2;
        doc.setDrawColor(200, 210, 225);
        doc.setLineWidth(0.5);
        doc.line(totalsX - 10, y, pageWidth - margin, y);
        y += 6;
        
        // TOTAL (bold, highlighted)
        doc.setFillColor(...headerBlue);
        doc.rect(totalsX - 10, y - 4, pageWidth - margin - totalsX + 10, 10, 'F');
        
        doc.setFontSize(10);
        doc.setFont("helvetica", "bold");
        doc.setTextColor(...darkText);
        doc.text('GESAMT', totalsX, y + 2);
        doc.text(`EUR ${formatPdfNum(invoice.amount || 0)}`, totalsValX, y + 2, { align: 'right' });
        
        y += 20;

        // ==================== TERMS & BANK INFO ====================
        // Terms (left)
        doc.setFontSize(8);
        doc.setFont("helvetica", "bold");
        doc.setTextColor(...darkText);
        doc.text('ZAHLUNGSBEDINGUNGEN:', margin, y);
        y += 5;
        
        doc.setFont("helvetica", "normal");
        doc.setTextColor(...grayText);
        const footerText = invoice.footerText || 'Zahlbar innerhalb von 14 Tagen netto.';
        const footerLines = doc.splitTextToSize(footerText, 80);
        doc.text(footerLines, margin, y);
        
        y += footerLines.length * 4 + 8;
        
        // Bank Info
        doc.setFont("helvetica", "bold");
        doc.setTextColor(...darkText);
        doc.text('BANKVERBINDUNG:', margin, y);
        y += 5;
        
        doc.setFont("helvetica", "normal");
        doc.setTextColor(...grayText);
        doc.text(`Bank: ${settings.bankName || 'Ihre Bank'}`, margin, y);
        y += 4;
        doc.text(`IBAN: ${settings.iban || 'AT00 0000 0000 0000 0000'}`, margin, y);
        y += 4;
        if (settings.bic) {
            doc.text(`BIC: ${settings.bic}`, margin, y);
        }

        // ==================== EPC QR-CODE (mittig unten) ====================
        if (invoice.showQrCode && settings.iban && settings.bic) {
            try {
                // EPC QR-Code Format (European Payments Council)
                const epcData = [
                    'BCD',                                          // Service Tag
                    '002',                                          // Version
                    '1',                                            // Encoding (UTF-8)
                    'SCT',                                          // Identification
                    settings.bic || '',                             // BIC
                    (settings.name || 'Empfänger').substring(0, 70), // Name (max 70)
                    (settings.iban || '').replace(/\s/g, ''),       // IBAN
                    `EUR${(invoice.amount || 0).toFixed(2)}`,       // Amount
                    '',                                             // Purpose (AT: leer)
                    (invoice.number || '').substring(0, 25),        // Reference (max 25)
                    `Rechnung ${invoice.number || ''}`.substring(0, 140), // Remittance (max 140)
                    ''                                              // Information (optional)
                ].join('\n');

                // QR-Code als Data URL generieren
                const qrDataUrl = await QRCode.toDataURL(epcData, {
                    errorCorrectionLevel: 'M',
                    margin: 1,
                    width: 200,
                    color: { dark: '#1e293b', light: '#ffffff' }
                });

                // QR-Code MITTIG unten platzieren
                const qrSize = 25; // mm
                const qrX = (pageWidth - qrSize) / 2; // Mittig
                const qrY = pageHeight - 45;
                
                doc.addImage(qrDataUrl, 'PNG', qrX, qrY, qrSize, qrSize);
                
                // Label unter QR-Code
                doc.setFontSize(7);
                doc.setTextColor(...grayText);
                doc.text('Scannen zum Bezahlen', pageWidth / 2, qrY + qrSize + 3, { align: 'center' });
                
            } catch (qrError) {
                console.warn('QR-Code Generierung fehlgeschlagen:', qrError);
            }
        }

        // ==================== FOOTER ====================
        const footerY = pageHeight - 20;
        
        // Separator line
        doc.setDrawColor(200, 210, 225);
        doc.setLineWidth(0.3);
        doc.line(margin, footerY - 8, pageWidth - margin, footerY - 8);
        
        // Contact info (centered)
        doc.setFontSize(8);
        doc.setTextColor(...grayText);
        doc.text('Bei Fragen kontaktieren Sie uns:', pageWidth / 2, footerY - 3, { align: 'center' });
        doc.text(`${settings.email || 'email@firma.at'}  |  ${settings.phone || '+43 000 0000000'}`, pageWidth / 2, footerY + 1, { align: 'center' });
        
        // Thank you
        doc.setFontSize(11);
        doc.setFont("helvetica", "bold");
        doc.setTextColor(...darkText);
        doc.text('VIELEN DANK!', pageWidth / 2, footerY + 8, { align: 'center' });

        return doc.output('blob');
    } catch (error) {
        console.error('Fehler bei PDF-Erstellung:', error);
        return null;
    }
};

export const generateIncomingInvoicesListPDF = (invoices: Invoice[], settings: CompanySettings, filterName: string, allCostCenters?: any[]) => {
    if (!window.jspdf) return;
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ orientation: 'landscape' });
    const margin = 8;
    let y = 18;

    // Helper: Deutsche Zahlenformatierung (Tausender-Punkt, Dezimal-Komma)
    const formatEUR = (num: number): string => {
        return num.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    };

    // Helper: Kostenstelle finden
    const getCostCenterCode = (inv: Invoice): string => {
        if (!allCostCenters) return '-';
        
        // Split-Buchungen
        if (inv.allocations && inv.allocations.length > 0) {
            return inv.allocations
                .map(a => allCostCenters.find(c => c.id === a.entityId)?.code || '?')
                .join('/');
        }
        
        // Normale Zuweisung
        const entityId = inv.projectId || inv.costCenterId;
        if (entityId) {
            const entity = allCostCenters.find(c => c.id === entityId);
            return entity?.code || '-';
        }
        return '-';
    };

    // Header
    doc.setFontSize(14);
    doc.setFont(undefined, 'bold');
    doc.text("Eingangsrechnungen", margin, y);
    
    doc.setFont(undefined, 'normal');
    doc.setFontSize(8);
    doc.text(`${settings.name}`, margin + 60, y);
    doc.text(`Filter: ${filterName}`, margin + 140, y);
    doc.text(`Druck: ${new Date().toLocaleDateString('de-DE')}`, margin + 200, y);
    y += 10;

    // Table Header - Spaltenaufteilung
    doc.setFillColor(51, 65, 85);
    doc.rect(margin, y - 5, 281, 8, 'F');
    doc.setFont(undefined, 'bold');
    doc.setFontSize(7);
    doc.setTextColor(255, 255, 255);
    
    // Spalten: Datum | Ref | Lieferant | IBAN | KSt | Brutto | Bezahlt | Bez.Datum | Status
    const cols = {
        date: margin + 2,
        number: margin + 18,
        supplier: margin + 40,
        iban: margin + 82,
        costCenter: margin + 137,
        amount: margin + 175,
        paid: margin + 203,
        paidDate: margin + 230,
        status: margin + 255
    };

    doc.text("Datum", cols.date, y);
    doc.text("Referenz", cols.number, y);
    doc.text("Lieferant", cols.supplier, y);
    doc.text("IBAN", cols.iban, y);
    doc.text("Kostenstelle", cols.costCenter, y);
    doc.text("Brutto", cols.amount, y, { align: "right" });
    doc.text("Bezahlt", cols.paid, y, { align: "right" });
    doc.text("Bez.Datum", cols.paidDate, y);
    doc.text("Status", cols.status, y);
    
    y += 7;
    doc.setFont(undefined, 'normal');
    doc.setTextColor(0, 0, 0);

    let totalAmount = 0;
    let totalPaid = 0;
    let rowIndex = 0;

    const printHeader = () => {
        doc.setFillColor(51, 65, 85);
        doc.rect(margin, y - 5, 281, 8, 'F');
        doc.setFont(undefined, 'bold');
        doc.setFontSize(7);
        doc.setTextColor(255, 255, 255);
        doc.text("Datum", cols.date, y);
        doc.text("Referenz", cols.number, y);
        doc.text("Lieferant", cols.supplier, y);
        doc.text("IBAN", cols.iban, y);
        doc.text("Kostenstelle", cols.costCenter, y);
        doc.text("Brutto", cols.amount, y, { align: "right" });
        doc.text("Bezahlt", cols.paid, y, { align: "right" });
        doc.text("Bez.Datum", cols.paidDate, y);
        doc.text("Status", cols.status, y);
        doc.setFont(undefined, 'normal');
        doc.setTextColor(0, 0, 0);
        y += 7;
        rowIndex = 0;
    };

    invoices.forEach(inv => {
        if (y > 190) { 
            doc.addPage({orientation:'landscape'}); 
            y = 18; 
            printHeader();
        }
        
        // Zebra-Streifen
        if (rowIndex % 2 === 1) {
            doc.setFillColor(248, 250, 252);
            doc.rect(margin, y - 4, 281, 6, 'F');
        }
        
        doc.setFontSize(7);
        
        // Datum
        const dateFormatted = inv.date ? new Date(inv.date).toLocaleDateString('de-DE') : '-';
        doc.text(dateFormatted, cols.date, y);
        
        // Referenz (max 10 Zeichen)
        doc.text((inv.number || '-').substring(0, 10), cols.number, y);
        
        // Lieferant (max 20 Zeichen)
        doc.text((inv.supplier || '-').substring(0, 20), cols.supplier, y);
        
        // IBAN vollständig formatiert
        const ibanFormatted = inv.iban 
            ? inv.iban.replace(/(.{4})/g, '$1 ').trim()
            : '-';
        doc.setFontSize(6);
        doc.text(ibanFormatted, cols.iban, y);
        doc.setFontSize(7);
        
        // Kostenstelle
        const costCenterCode = getCostCenterCode(inv);
        doc.text(costCenterCode.substring(0, 18), cols.costCenter, y);
        
        // Brutto
        doc.text(`EUR ${formatEUR(inv.amount)}`, cols.amount, y, { align: "right" });
        
        // Bezahlt-Betrag
        const paidAmount = inv.paidAmount || 0;
        if (paidAmount > 0) {
            doc.setTextColor(34, 197, 94);
        }
        doc.text(`EUR ${formatEUR(paidAmount)}`, cols.paid, y, { align: "right" });
        doc.setTextColor(0, 0, 0);
        
        // Bezahlt am
        let paidDateStr = '-';
        if (inv.paidDate) {
            paidDateStr = new Date(inv.paidDate).toLocaleDateString('de-DE');
        } else if (inv.paymentHistory && inv.paymentHistory.length > 0) {
            const lastPayment = inv.paymentHistory[inv.paymentHistory.length - 1];
            if (lastPayment.date) {
                paidDateStr = new Date(lastPayment.date).toLocaleDateString('de-DE');
            }
        }
        if (paidAmount > 0 && paidDateStr !== '-') {
            doc.setTextColor(34, 197, 94);
        }
        doc.text(paidDateStr, cols.paidDate, y);
        doc.setTextColor(0, 0, 0);
        
        // Status mit Farbe - AUSGESCHRIEBEN
        const statusColors: Record<string, [number, number, number]> = {
            'Entwurf': [100, 116, 139],
            'Zur Freigabe': [245, 158, 11],
            'Freigegeben': [34, 197, 94],
            'Offen': [239, 68, 68],
            'Bezahlt': [34, 197, 94],
            'Teilbezahlt': [245, 158, 11]
        };
        const statusColor = statusColors[inv.status] || [100, 116, 139];
        doc.setTextColor(statusColor[0], statusColor[1], statusColor[2]);
        doc.text(inv.status, cols.status, y);
        doc.setTextColor(0, 0, 0);

        totalAmount += inv.amount;
        totalPaid += paidAmount;
        y += 5.5;
        rowIndex++;
        
        // Skonto-Info falls vorhanden
        if (inv.discountAmount && inv.discountAmount > 0) {
             doc.setFontSize(6);
             doc.setTextColor(234, 88, 12);
             doc.text(`→ ${inv.discountReason || 'Nachlass'}: -€ ${formatEUR(inv.discountAmount)} = € ${formatEUR(inv.amount - inv.discountAmount)}`, cols.supplier, y);
             doc.setTextColor(0, 0, 0);
             doc.setFontSize(7);
             y += 4;
        }
    });

    // Summenzeile
    y += 4;
    doc.setFillColor(51, 65, 85);
    doc.rect(margin, y - 4, 281, 8, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont(undefined, 'bold');
    doc.setFontSize(8);
    doc.text(`${invoices.length} Rechnungen`, cols.date, y);
    doc.text("SUMME:", cols.costCenter, y);
    doc.text(`EUR ${formatEUR(totalAmount)}`, cols.amount, y, { align: "right" });
    doc.text(`EUR ${formatEUR(totalPaid)}`, cols.paid, y, { align: "right" });
    
    // Offener Betrag
    y += 10;
    doc.setTextColor(0, 0, 0);
    doc.setFontSize(10);
    const openAmount = totalAmount - totalPaid;
    doc.text(`Offener Gesamtbetrag: € ${formatEUR(openAmount)}`, margin, y);

    doc.save(`Eingangsrechnungen_${filterName}_${new Date().toISOString().slice(0,10)}.pdf`);
};

// ========== AUSGANGSRECHNUNGEN LISTE PDF ==========
export const generateOutgoingInvoicesListPDF = (invoices: Invoice[], settings: CompanySettings, filterName: string, allCostCenters?: any[]) => {
    if (!window.jspdf) return;
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ orientation: 'landscape' });
    const margin = 8;
    let y = 18;

    // Helper: Kostenstelle finden
    const getCostCenterCode = (inv: Invoice): string => {
        if (!allCostCenters) return '-';
        
        if (inv.allocations && inv.allocations.length > 0) {
            return inv.allocations
                .map(a => allCostCenters.find(c => c.id === a.entityId)?.code || '?')
                .join('/');
        }
        
        const entityId = inv.projectId || inv.costCenterId;
        if (entityId) {
            const entity = allCostCenters.find(c => c.id === entityId);
            return entity?.code || '-';
        }
        return '-';
    };

    // Header
    doc.setFontSize(14);
    doc.setFont(undefined, 'bold');
    doc.text("Ausgangsrechnungen", margin, y);
    
    doc.setFont(undefined, 'normal');
    doc.setFontSize(8);
    doc.text(`${settings.name}`, margin + 60, y);
    doc.text(`Filter: ${filterName}`, margin + 140, y);
    doc.text(`Druck: ${new Date().toLocaleDateString('de-DE')}`, margin + 200, y);
    y += 10;

    // Table Header
    doc.setFillColor(37, 99, 235); // blue-600 für Ausgangsrechnungen
    doc.rect(margin, y - 5, 281, 8, 'F');
    doc.setFont(undefined, 'bold');
    doc.setFontSize(7);
    doc.setTextColor(255, 255, 255);
    
    // Spalten: Datum | RNr | Kunde | Projekt/KSt | Netto | Brutto | Bezahlt | Bez.Datum | Status
    const cols = {
        date: margin + 2,
        number: margin + 18,
        customer: margin + 48,
        costCenter: margin + 105,
        net: margin + 155,
        amount: margin + 185,
        paid: margin + 213,
        paidDate: margin + 240,
        status: margin + 265
    };

    doc.text("Datum", cols.date, y);
    doc.text("RE-Nr.", cols.number, y);
    doc.text("Kunde", cols.customer, y);
    doc.text("Projekt/KSt", cols.costCenter, y);
    doc.text("Netto", cols.net, y, { align: "right" });
    doc.text("Brutto", cols.amount, y, { align: "right" });
    doc.text("Bezahlt", cols.paid, y, { align: "right" });
    doc.text("Bez.Datum", cols.paidDate, y);
    doc.text("Status", cols.status, y);
    
    y += 7;
    doc.setFont(undefined, 'normal');
    doc.setTextColor(0, 0, 0);

    let totalNet = 0;
    let totalAmount = 0;
    let totalPaid = 0;
    let rowIndex = 0;

    const printHeader = () => {
        doc.setFillColor(37, 99, 235);
        doc.rect(margin, y - 5, 281, 8, 'F');
        doc.setFont(undefined, 'bold');
        doc.setFontSize(7);
        doc.setTextColor(255, 255, 255);
        doc.text("Datum", cols.date, y);
        doc.text("RE-Nr.", cols.number, y);
        doc.text("Kunde", cols.customer, y);
        doc.text("Projekt/KSt", cols.costCenter, y);
        doc.text("Netto", cols.net, y, { align: "right" });
        doc.text("Brutto", cols.amount, y, { align: "right" });
        doc.text("Bezahlt", cols.paid, y, { align: "right" });
        doc.text("Bez.Datum", cols.paidDate, y);
        doc.text("Status", cols.status, y);
        doc.setFont(undefined, 'normal');
        doc.setTextColor(0, 0, 0);
        y += 7;
        rowIndex = 0;
    };

    invoices.forEach(inv => {
        if (y > 190) { 
            doc.addPage({orientation:'landscape'}); 
            y = 18; 
            printHeader();
        }
        
        // Zebra-Streifen
        if (rowIndex % 2 === 1) {
            doc.setFillColor(239, 246, 255); // blue-50
            doc.rect(margin, y - 4, 281, 6, 'F');
        }
        
        doc.setFontSize(7);
        
        // Datum
        const dateFormatted = inv.date ? new Date(inv.date).toLocaleDateString('de-DE') : '-';
        doc.text(dateFormatted, cols.date, y);
        
        // Rechnungsnummer (max 14 Zeichen)
        doc.text((inv.number || '-').substring(0, 14), cols.number, y);
        
        // Kunde (max 28 Zeichen)
        doc.text((inv.customer || '-').substring(0, 28), cols.customer, y);
        
        // Kostenstelle/Projekt
        const costCenterCode = getCostCenterCode(inv);
        doc.text(costCenterCode.substring(0, 22), cols.costCenter, y);
        
        // Netto
        const netAmount = inv.netAmount || (inv.amount / (1 + (inv.vatRate || 20) / 100));
        doc.text(`EUR ${netAmount.toFixed(2)}`, cols.net, y, { align: "right" });
        
        // Brutto
        doc.text(`EUR ${inv.amount.toFixed(2)}`, cols.amount, y, { align: "right" });
        
        // Bezahlt-Betrag
        const paidAmount = inv.paidAmount || 0;
        if (paidAmount > 0) {
            doc.setTextColor(34, 197, 94); // green
        }
        doc.text(`EUR ${paidAmount.toFixed(2)}`, cols.paid, y, { align: "right" });
        doc.setTextColor(0, 0, 0);
        
        // Bezahlt am
        let paidDateStr = '-';
        if (inv.paidDate) {
            paidDateStr = new Date(inv.paidDate).toLocaleDateString('de-DE');
        } else if (inv.paymentHistory && inv.paymentHistory.length > 0) {
            const lastPayment = inv.paymentHistory[inv.paymentHistory.length - 1];
            if (lastPayment.date) {
                paidDateStr = new Date(lastPayment.date).toLocaleDateString('de-DE');
            }
        }
        if (paidAmount > 0 && paidDateStr !== '-') {
            doc.setTextColor(34, 197, 94);
        }
        doc.text(paidDateStr, cols.paidDate, y);
        doc.setTextColor(0, 0, 0);
        
        // Status mit Farbe
        const statusColors: Record<string, [number, number, number]> = {
            'Entwurf': [100, 116, 139],
            'Gesendet': [59, 130, 246],      // blue
            'Offen': [239, 68, 68],           // red
            'Bezahlt': [34, 197, 94],         // green
            'Teilbezahlt': [245, 158, 11],    // amber
            'Überfällig': [220, 38, 38],      // red-600
            'Storniert': [107, 114, 128]      // gray
        };
        const statusColor = statusColors[inv.status] || [100, 116, 139];
        doc.setTextColor(statusColor[0], statusColor[1], statusColor[2]);
        doc.text(inv.status, cols.status, y);
        doc.setTextColor(0, 0, 0);

        totalNet += netAmount;
        totalAmount += inv.amount;
        totalPaid += paidAmount;
        y += 5.5;
        rowIndex++;
    });

    // Summenzeile
    y += 4;
    doc.setFillColor(37, 99, 235);
    doc.rect(margin, y - 4, 281, 8, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont(undefined, 'bold');
    doc.setFontSize(8);
    doc.text(`${invoices.length} Rechnungen`, cols.date, y);
    doc.text("SUMME:", cols.costCenter, y);
    doc.text(`EUR ${totalNet.toFixed(2)}`, cols.net, y, { align: "right" });
    doc.text(`EUR ${totalAmount.toFixed(2)}`, cols.amount, y, { align: "right" });
    doc.text(`EUR ${totalPaid.toFixed(2)}`, cols.paid, y, { align: "right" });
    
    // Offener Betrag
    y += 10;
    doc.setTextColor(0, 0, 0);
    doc.setFontSize(10);
    const openAmount = totalAmount - totalPaid;
    if (openAmount > 0) {
        doc.setTextColor(239, 68, 68); // red
    } else {
        doc.setTextColor(34, 197, 94); // green
    }
    doc.text(`Offene Forderungen: € ${openAmount}`, margin, y);
    
    // Umsatz-Info
    y += 8;
    doc.setTextColor(0, 0, 0);
    doc.setFontSize(9);
    doc.text(`Gesamtumsatz (Netto): € ${totalNet.toLocaleString('de-DE', {minimumFractionDigits: 2})}  |  Gesamtumsatz (Brutto): € ${totalAmount.toLocaleString('de-DE', {minimumFractionDigits: 2})}`, margin, y);

    doc.save(`Ausgangsrechnungen_${filterName}_${new Date().toISOString().slice(0,10)}.pdf`);
};

export const generateLoanListPDF = (loans: Loan[], settings: CompanySettings) => {
    if (!window.jspdf) return;
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    const margin = 15;
    let y = 20;

    doc.setFontSize(18);
    doc.text("Finanzstatus: Darlehen & Kredite", margin, y);
    y += 10;
    doc.setFontSize(10);
    doc.text(`Firma: ${settings.name}`, margin, y);
    doc.text(`Datum: ${new Date().toLocaleDateString()}`, margin + 100, y);
    y += 15;

    // Headers
    doc.setFont(undefined, 'bold');
    doc.text("Typ", margin, y);
    doc.text("Partner", margin + 25, y);
    doc.text("Ursprung (€)", margin + 80, y, { align: "right" });
    doc.text("Aktuell Offen (€)", margin + 120, y, { align: "right" });
    doc.text("Laufzeit bis", margin + 130, y);
    doc.text("Zins", margin + 160, y);
    doc.setFont(undefined, 'normal');
    
    y += 2;
    doc.line(margin, y, 195, y);
    y += 8;

    let totalLiabilities = 0;
    let totalAssets = 0;

    loans.forEach(loan => {
        // Calculate current balance logic
        let currentBalance = loan.amount;
        
        if (loan.autoPayment) {
             const today = new Date().toISOString().split('T')[0];
             const scheduledPaid = loan.schedule?.filter(s => s.date <= today && s.type === 'Plan').reduce((acc, s) => acc + s.principal, 0) || 0;
             const manualPaid = loan.transactions?.filter(t => t.type === 'repayment').reduce((acc, t) => acc + t.amount, 0) || 0;
             currentBalance = loan.amount - scheduledPaid - manualPaid;
        } else {
             const repaid = loan.transactions?.reduce((sum, t) => sum + (t.type === 'repayment' ? t.amount : 0), 0) || 0;
             currentBalance = loan.amount - repaid;
        }
        
        if (currentBalance < 0) currentBalance = 0;

        if (loan.type === 'taken') totalLiabilities += currentBalance;
        else totalAssets += currentBalance;

        if (y > 270) { doc.addPage(); y = 20; }

        doc.text(loan.type === 'taken' ? 'Verb.' : 'Ford.', margin, y);
        doc.text((loan.counterpartyName || '').substring(0, 25), margin + 25, y);
        doc.text(loan.amount?.toLocaleString('de-DE', {minimumFractionDigits: 2}) || '0,00', margin + 80, y, { align: "right" });
        doc.text(currentBalance.toLocaleString('de-DE', {minimumFractionDigits: 2}), margin + 120, y, { align: "right" });
        doc.text(loan.endDate || '-', margin + 130, y);
        
        const interestStr = loan.interestType === 'fixed' 
            ? `€ ${(loan.interestRate || 0).toLocaleString()}` 
            : `${loan.interestRate || 0}%`;
            
        doc.text(String(interestStr), margin + 160, y);
        
        y += 7;
    });

    y += 5;
    doc.line(margin, y, 195, y);
    y += 10;
    
    doc.setFont(undefined, 'bold');
    doc.text("Zusammenfassung:", margin, y);
    y += 7;
    doc.text(`Offene Verbindlichkeiten: € ${totalLiabilities.toLocaleString('de-DE', {minimumFractionDigits: 2})}`, margin, y);
    y += 7;
    doc.text(`Offene Forderungen:       € ${totalAssets.toLocaleString('de-DE', {minimumFractionDigits: 2})}`, margin, y);

    doc.save('Darlehensliste.pdf');
};

export const generateLoanSchedulePDF = (loan: Loan, settings: CompanySettings, scheduleOverride?: LoanScheduleItem[], fromDate?: string, toDate?: string) => {
    if (!window.jspdf) return;
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    const margin = 15;
    let y = 20;

    const scheduleToPrint = scheduleOverride || loan.schedule || [];

    doc.setFontSize(16);
    doc.text("Zins- & Tilgungsplan", margin, y);
    y += 8;
    doc.setFontSize(10);
    doc.text(`Vertrag: ${loan.counterpartyName}`, margin, y);
    doc.text(`Darlehensbetrag: € ${loan.amount.toLocaleString()}`, margin + 100, y);
    y += 6;
    if (loan.contractInfo) {
        doc.text(`Vertrags-Nr: ${loan.contractInfo}`, margin, y);
        y += 6;
    }
    
    if (fromDate || toDate) {
         const f = fromDate || loan.startDate;
         const t = toDate || loan.endDate;
         doc.text(`Angezeigter Zeitraum: ${f} bis ${t}`, margin, y);
    } else {
         doc.text(`Laufzeit: ${loan.startDate} bis ${loan.endDate}`, margin, y);
    }
    y += 10;

    // Table Header
    doc.setFont(undefined, 'bold');
    doc.setFillColor(240, 240, 240);
    doc.rect(margin, y-5, 180, 8, 'F');
    doc.text("Datum", margin + 2, y);
    doc.text("Art", margin + 30, y);
    doc.text("Rate", margin + 70, y, {align: 'right'});
    doc.text("Zins", margin + 100, y, {align: 'right'});
    doc.text("Tilgung", margin + 130, y, {align: 'right'});
    doc.text("Restschuld", margin + 170, y, {align: 'right'});
    y += 8;
    doc.setFont(undefined, 'normal');

    let totalInterest = 0;
    let totalPrincipal = 0;
    let totalPayment = 0;

    scheduleToPrint.forEach(item => {
        if (y > 275) { doc.addPage(); y = 20; }
        
        if (item.type === 'Sondertilgung') doc.setTextColor(0, 100, 0);
        
        doc.text(item.date, margin + 2, y);
        doc.text(item.type.substring(0, 15), margin + 30, y);
        doc.text(`€ ${item.payment.toLocaleString('de-DE', {minimumFractionDigits: 2})}`, margin + 70, y, {align: 'right'});
        doc.text(`€ ${item.interest.toLocaleString('de-DE', {minimumFractionDigits: 2})}`, margin + 100, y, {align: 'right'});
        doc.text(`€ ${item.principal.toLocaleString('de-DE', {minimumFractionDigits: 2})}`, margin + 130, y, {align: 'right'});
        doc.text(`€ ${item.remainingBalance.toLocaleString('de-DE', {minimumFractionDigits: 2})}`, margin + 170, y, {align: 'right'});
        
        doc.setTextColor(0, 0, 0);
        
        totalInterest += item.interest;
        totalPrincipal += item.principal;
        totalPayment += item.payment;
        
        y += 6;
    });

    // Summary Footer
    y += 5;
    doc.line(margin, y, 195, y);
    y += 10;
    
    if (y > 250) { doc.addPage(); y = 20; }
    
    const endBalance = scheduleToPrint.length > 0 ? scheduleToPrint[scheduleToPrint.length - 1].remainingBalance : 0;

    doc.setFont(undefined, 'bold');
    doc.text("Zusammenfassung (für diesen Zeitraum):", margin, y);
    y += 8;
    
    doc.setFont(undefined, 'normal');
    doc.text(`Geleistete Zahlungen:`, margin, y);
    doc.text(`€ ${totalPayment.toLocaleString('de-DE', {minimumFractionDigits: 2})}`, margin + 120, y, {align: 'right'});
    y += 6;
    
    doc.text(`Davon Tilgung:`, margin, y);
    doc.text(`€ ${totalPrincipal.toLocaleString('de-DE', {minimumFractionDigits: 2})}`, margin + 120, y, {align: 'right'});
    y += 6;
    
    doc.text(`Davon Zinsen:`, margin, y);
    doc.text(`€ ${totalInterest.toLocaleString('de-DE', {minimumFractionDigits: 2})}`, margin + 120, y, {align: 'right'});
    y += 8;
    
    doc.setFont(undefined, 'bold');
    doc.text(`Restschuld (Ende Zeitraum):`, margin, y);
    doc.text(`€ ${endBalance.toLocaleString('de-DE', {minimumFractionDigits: 2})}`, margin + 120, y, {align: 'right'});

    doc.save(`Zinsplan_${loan.counterpartyName}.pdf`);
}

export const generateLoanContractPDF = (loan: Loan, settings: CompanySettings) => {
    if (!window.jspdf) return;
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    const margin = 20;
    const width = doc.internal.pageSize.getWidth() - (margin * 2);
    let y = 20;

    doc.setFontSize(18);
    doc.setFont(undefined, 'bold');
    doc.text("DARLEHENSVERTRAG", doc.internal.pageSize.getWidth() / 2, y, { align: 'center' });
    y += 10;
    doc.setFontSize(10);
    doc.setFont(undefined, 'normal');
    doc.text("nach österreichischem Recht (ABGB)", doc.internal.pageSize.getWidth() / 2, y, { align: 'center' });
    y += 20;

    doc.setFontSize(11);
    doc.text("Zwischen", margin, y);
    y += 7;
    
    const lender = loan.type === 'given' ? settings.name : loan.counterpartyName;
    const borrower = loan.type === 'taken' ? settings.name : loan.counterpartyName;

    doc.setFont(undefined, 'bold');
    doc.text(`Darlehensgeber: ${lender}`, margin, y);
    y += 6;
    doc.text(`Darlehensnehmer: ${borrower}`, margin, y);
    y += 10;
    doc.setFont(undefined, 'normal');
    doc.text("wird folgender Vertrag geschlossen:", margin, y);
    y += 15;

    const addSection = (title: string, text: string) => {
        if (y > 270) { doc.addPage(); y = 20; }
        doc.setFont(undefined, 'bold');
        doc.text(title, margin, y);
        y += 6;
        doc.setFont(undefined, 'normal');
        const splitText = doc.splitTextToSize(text, width);
        doc.text(splitText, margin, y);
        y += (splitText.length * 5) + 10;
    };

    addSection("§ 1 Darlehensbetrag", `Der Darlehensgeber gewährt dem Darlehensnehmer ein Darlehen in Höhe von EUR ${loan.amount.toLocaleString('de-DE', {minimumFractionDigits: 2})}.`);
    
    if (loan.contractInfo) {
        addSection("§ 1a Vertragsreferenz", `Dieses Darlehen wird unter der Referenznummer / Konto: ${loan.contractInfo} geführt.`);
    }

    let interestText = "";
    if (loan.interestType === 'fixed') {
        interestText = `Das Darlehen wird mit einem Pauschalzins (Gesamtbetrag) von EUR ${loan.interestRate.toLocaleString('de-DE', {minimumFractionDigits: 2})} verzinst, der über die Laufzeit verteilt wird.`;
    } else {
        interestText = `Das Darlehen wird mit ${loan.interestRate}% ${loan.interestType} verzinst.`;
    }
    
    addSection("§ 2 Verzinsung", interestText);
    
    let amortText = "Die Rückzahlung erfolgt ";
    if (loan.amortizationType === 'annuity') amortText += "in gleichbleibenden Annuitäten (Zins + Tilgung).";
    else if (loan.amortizationType === 'linear') amortText += "in gleichbleibenden Tilgungsraten zzgl. Zinsen.";
    else amortText += "endfällig (nur Zinsen laufend, Tilgung am Ende).";
    
    let freqText = "";
    switch(loan.paymentFrequency) {
        case 1: freqText = "monatlich"; break;
        case 3: freqText = "quartalsweise"; break;
        case 12: freqText = "jährlich"; break;
        default: freqText = "monatlich";
    }

    addSection("§ 3 Laufzeit & Rückzahlung", `Das Darlehen beginnt am ${loan.startDate} und endet am ${loan.endDate}. ${amortText} Die Raten sind ${freqText} fällig. Die Berechnung erfolgt gemäß beiliegendem Tilgungsplan. Sondertilgungen sind jederzeit möglich.`);
    addSection("§ 4 Sicherheiten", `Zur Sicherung des Darlehens werden folgende Sicherheiten vereinbart: ${loan.collateral}`);
    addSection("§ 5 Haftung", "Der Darlehensnehmer haftet für die Rückzahlung des Darlehens sowie der Zinsen vollumfänglich mit seinem gesamten Vermögen.");
    
    if (y > 240) { doc.addPage(); y = 20; } else { y += 20; }
    doc.text("Ort, Datum: _________________________", margin, y);
    y += 25;
    
    doc.text("_________________________", margin, y);
    doc.text("_________________________", margin + 100, y);
    y += 5;
    doc.text("Unterschrift Darlehensgeber", margin, y);
    doc.text("Unterschrift Darlehensnehmer", margin + 100, y);

    doc.save(`Darlehensvertrag_${loan.id}.pdf`);
};

export const generateProjectFilePDF = (project: Project, invoices: Invoice[], tasks: Task[], settings: CompanySettings) => {
    if (!window.jspdf) return;
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    const margin = 20;
    let y = 20;

    // Title
    doc.setFontSize(20);
    doc.setFont(undefined, 'bold');
    doc.text(`Projektakte: ${project.name}`, margin, y);
    y += 10;

    doc.setFontSize(10);
    doc.setFont(undefined, 'normal');
    doc.text(`Erstellt am: ${new Date().toLocaleDateString()}`, margin, y);
    doc.text(`Projekt-ID: ${project.costCenterCode}`, margin + 100, y);
    y += 15;

    // Stammdaten
    doc.setFontSize(12);
    doc.setFont(undefined, 'bold');
    doc.setFillColor(240, 240, 240);
    doc.rect(margin, y - 5, 170, 8, 'F');
    doc.text("Stammdaten", margin + 2, y);
    y += 8;
    
    doc.setFontSize(10);
    doc.setFont(undefined, 'normal');
    doc.text(`Adresse: ${project.address}`, margin, y);
    y += 6;
    doc.text(`Projektleiter: ${project.manager}`, margin, y);
    y += 6;
    doc.text(`Status: ${project.status}`, margin, y);
    y += 6;
    doc.text(`Startdatum: ${project.startDate}`, margin, y);
    y += 15;

    // Budget
    doc.setFontSize(12);
    doc.setFont(undefined, 'bold');
    doc.setFillColor(240, 240, 240);
    doc.rect(margin, y - 5, 170, 8, 'F');
    doc.text("Budget & Kosten", margin + 2, y);
    y += 8;
    
    doc.setFontSize(10);
    doc.setFont(undefined, 'normal');
    doc.text(`Budget Gesamt: € ${project.budgetTotal.toLocaleString('de-DE', {minimumFractionDigits: 2})}`, margin, y);
    y += 6;
    doc.text(`Verbraucht:      € ${project.budgetUsed.toLocaleString('de-DE', {minimumFractionDigits: 2})}`, margin, y);
    y += 6;
    const remaining = project.budgetTotal - project.budgetUsed;
    doc.setFont(undefined, 'bold');
    if (remaining < 0) doc.setTextColor(200, 0, 0);
    doc.text(`Verfügbar:       € ${remaining.toLocaleString('de-DE', {minimumFractionDigits: 2})}`, margin, y);
    doc.setTextColor(0, 0, 0);
    y += 15;

    // Rechnungen
    doc.setFontSize(12);
    doc.setFont(undefined, 'bold');
    doc.setFillColor(240, 240, 240);
    doc.rect(margin, y - 5, 170, 8, 'F');
    doc.text("Zugeordnete Rechnungen", margin + 2, y);
    y += 8;

    doc.setFontSize(9);
    doc.setFont(undefined, 'normal');
    // Table Header
    doc.text("Datum", margin, y);
    doc.text("Lieferant", margin + 25, y);
    doc.text("Nr.", margin + 80, y);
    doc.text("Betrag", margin + 110, y);
    doc.text("Status", margin + 140, y);
    y += 5;
    doc.line(margin, y - 2, 190, y - 2);
    y += 6; 
    
    invoices.forEach(inv => {
        if (y > 270) { doc.addPage(); y = 20; }
        doc.text(inv.date, margin, y);
        doc.text(inv.supplier?.substring(0, 25) || '', margin + 25, y);
        doc.text(inv.number, margin + 80, y);
        doc.text(`€ ${inv.amount.toLocaleString('de-DE')}`, margin + 110, y);
        doc.text(inv.status, margin + 140, y);
        y += 5;
    });
    
    if (invoices.length === 0) {
        doc.text("- Keine Rechnungen -", margin, y);
        y += 5;
    }
    y += 10;

    // Bautagebuch (Short)
    if (y > 250) { doc.addPage(); y = 20; }
    doc.setFontSize(12);
    doc.setFont(undefined, 'bold');
    doc.setFillColor(240, 240, 240);
    doc.rect(margin, y - 5, 170, 8, 'F');
    doc.text("Bautagebuch (Letzte Einträge)", margin + 2, y);
    y += 8;

    doc.setFontSize(9);
    doc.setFont(undefined, 'normal');
    
    const entries = project.diaryEntries || [];
    entries.slice(0, 5).forEach(entry => {
        if (y > 270) { doc.addPage(); y = 20; }
        doc.setFont(undefined, 'bold');
        doc.text(`${entry.date} (${entry.weather})`, margin, y);
        y += 4;
        doc.setFont(undefined, 'normal');
        const splitText = doc.splitTextToSize(entry.content, 170);
        doc.text(splitText, margin, y);
        y += (splitText.length * 4) + 6;
    });
    
    if (entries.length === 0) {
        doc.text("- Keine Einträge -", margin, y);
    }

    doc.save(`Projektakte_${project.costCenterCode}.pdf`);
};

export const generateOfferPDF = (offer: Offer, settings: CompanySettings) => {
    if (!window.jspdf) return;
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const margin = 20;
    let y = 20;

    // Colors (same as AR)
    const headerBlue = [200, 210, 225]; // Light blue-gray for table header
    const darkText = [30, 41, 59]; // slate-800
    const grayText = [100, 116, 139]; // slate-500
    const lightGray = [241, 245, 249]; // slate-100

    // ==================== HEADER ====================
    
    // Logo (left) - proportional skaliert
    const maxLogoWidth = 45;
    const maxLogoHeight = 18;
    
    if (settings.logoUrl) {
        try {
            let logoW = maxLogoWidth;
            let logoH = maxLogoHeight;
            
            if (settings.logoWidth && settings.logoHeight) {
                const aspectRatio = settings.logoWidth / settings.logoHeight;
                logoW = maxLogoWidth;
                logoH = logoW / aspectRatio;
                if (logoH > maxLogoHeight) {
                    logoH = maxLogoHeight;
                    logoW = logoH * aspectRatio;
                }
            }
            
            const logoY = y + (maxLogoHeight - logoH) / 2;
            doc.addImage(settings.logoUrl, 'AUTO', margin, logoY, logoW, logoH);
        } catch (e) {
            doc.setFontSize(14);
            doc.setFont("helvetica", "bold");
            doc.setTextColor(...darkText);
            doc.text(settings.name || 'Firma', margin, y + 10);
        }
    } else {
        doc.setFontSize(14);
        doc.setFont("helvetica", "bold");
        doc.setTextColor(...darkText);
        doc.text(settings.name || 'Firma', margin, y + 10);
    }

    // "ANGEBOT" title (right, large)
    doc.setFontSize(32);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(...darkText);
    doc.text('ANGEBOT', pageWidth - margin, y + 14, { align: 'right' });

    y += 30;

    // ==================== OFFER META LINE ====================
    doc.setFontSize(10);
    doc.setTextColor(...grayText);
    
    // Left side - Offer Number
    doc.text(`ANGEBOT NR.:`, margin, y);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...darkText);
    doc.text(offer.number || 'ENTWURF', margin + 32, y);
    
    // Right side - Valid Until
    doc.setFont("helvetica", "normal");
    doc.setTextColor(...grayText);
    doc.text(`GÜLTIG BIS:`, pageWidth - margin - 45, y);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...darkText);
    const validUntil = offer.validUntil ? new Date(offer.validUntil).toLocaleDateString('de-DE') : 
        new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toLocaleDateString('de-DE');
    doc.text(validUntil, pageWidth - margin, y, { align: 'right' });

    y += 6;
    
    // Offer Date
    doc.setFont("helvetica", "normal");
    doc.setTextColor(...grayText);
    doc.text(`DATUM:`, margin, y);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...darkText);
    doc.text(new Date(offer.date || Date.now()).toLocaleDateString('de-DE'), margin + 32, y);

    y += 15;

    // ==================== ADDRESSES ====================
    
    // Left: Sender (Your Company)
    doc.setFontSize(9);
    doc.setTextColor(...grayText);
    doc.text(settings.name || 'Ihre Firma', margin, y);
    y += 4;
    doc.text(settings.address || 'Straße', margin, y);
    y += 4;
    doc.text(`${settings.zip || ''} ${settings.city || ''}`, margin, y);
    y += 4;
    if (settings.phone) {
        doc.text(settings.phone, margin, y);
        y += 4;
    }
    if (settings.uid) {
        doc.text(`UID: ${settings.uid}`, margin, y);
        y += 4;
    }

    // Right: Offer To (Customer)
    let offerToY = y - 20;
    doc.setFontSize(9);
    doc.setTextColor(...grayText);
    doc.text('ANGEBOT AN:', pageWidth - margin - 60, offerToY);
    offerToY += 5;
    
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...darkText);
    doc.text(offer.customerName || 'Kunde', pageWidth - margin, offerToY, { align: 'right' });
    offerToY += 4;
    
    doc.setFont("helvetica", "normal");
    doc.setTextColor(...grayText);
    if (offer.customerAddress) {
        const addrLines = offer.customerAddress.split('\n');
        addrLines.forEach(line => {
            doc.text(line.trim(), pageWidth - margin, offerToY, { align: 'right' });
            offerToY += 4;
        });
    }

    y = Math.max(y, offerToY) + 5;

    // ==================== PROJECT/LOCATION (if present) ====================
    if (offer.projectName) {
        doc.setFillColor(...lightGray);
        doc.rect(margin, y, pageWidth - (margin * 2), 10, 'F');
        doc.setFontSize(8);
        doc.setTextColor(...grayText);
        doc.text(`Projekt: ${offer.projectName}`, margin + 3, y + 6);
        y += 15;
    }

    // ==================== INTRO TEXT ====================
    if (offer.introText) {
        doc.setFontSize(9);
        doc.setTextColor(...darkText);
        const introLines = doc.splitTextToSize(offer.introText, pageWidth - (margin * 2));
        doc.text(introLines, margin, y);
        y += introLines.length * 4 + 5;
    }

    // ==================== TABLE HEADER ====================
    const colDesc = margin;
    const colPrice = pageWidth - margin - 80;
    const colQty = pageWidth - margin - 50;
    const colAmount = pageWidth - margin;
    
    // Header background
    doc.setFillColor(...headerBlue);
    doc.rect(margin, y, pageWidth - (margin * 2), 8, 'F');
    
    doc.setFontSize(8);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...darkText);
    
    doc.text('LEISTUNG / BESCHREIBUNG', colDesc + 2, y + 5.5);
    doc.text('PREIS', colPrice, y + 5.5, { align: 'right' });
    doc.text('MENGE', colQty, y + 5.5, { align: 'right' });
    doc.text('BETRAG', colAmount, y + 5.5, { align: 'right' });
    
    y += 12;

    // ==================== TABLE ITEMS ====================
    doc.setFont("helvetica", "normal");
    
    if (offer.items && offer.items.length > 0) {
        offer.items.forEach((item, idx) => {
            // Page break check
            if (y > pageHeight - 60) {
                doc.addPage();
                y = 20;
            }

            // Description (bold)
            doc.setFontSize(9);
            doc.setFont("helvetica", "bold");
            doc.setTextColor(...darkText);
            doc.text(item.description || `Position ${idx + 1}`, colDesc, y);
            
            // Notes / Subtext (gray, smaller)
            let noteY = y + 4;
            if (item.notes) {
                doc.setFont("helvetica", "normal");
                doc.setFontSize(7);
                doc.setTextColor(...grayText);
                const noteLines = doc.splitTextToSize(item.notes, colPrice - colDesc - 10);
                doc.text(noteLines, colDesc, noteY);
                noteY += noteLines.length * 3;
            }

            // Values
            doc.setFont("helvetica", "normal");
            doc.setFontSize(9);
            doc.setTextColor(...darkText);
            
            // Price (per unit) - combined € and value
            doc.text(`EUR ${formatPdfNumber(item.unitPriceNet || item.unitPrice || 0)}`, colPrice, y, { align: 'right' });
            
            // Quantity with unit type
            const unitLabels: { [key: string]: string } = {
                'hours': 'Std',
                'flat': 'Psch',
                'days': 'Tage',
                'piece': 'Stk',
                'm2': 'm²',
                'm3': 'm³',
                'lfm': 'lfm'
            };
            const unitLabel = unitLabels[item.unitType || 'piece'] || 'Stk';
            doc.text(`${item.quantity} ${unitLabel}`, colQty, y, { align: 'right' });
            
            // Amount (Netto) - combined € and value
            doc.setFont("helvetica", "bold");
            doc.text(`EUR ${formatPdfNumber(item.totalNet || 0)}`, colAmount, y, { align: 'right' });

            // Separator line
            const rowEndY = Math.max(y + 4, noteY);
            doc.setDrawColor(220, 220, 220);
            doc.setLineWidth(0.2);
            doc.line(margin, rowEndY + 2, pageWidth - margin, rowEndY + 2);
            
            y = rowEndY + 8;
        });
    }

    // ==================== TOTALS ====================
    y += 5;
    const totalsX = pageWidth - margin - 65;
    const totalsValX = pageWidth - margin;
    
    // Subtotal (Netto)
    doc.setFontSize(9);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(...grayText);
    doc.text('ZWISCHENSUMME', totalsX, y);
    doc.setTextColor(...darkText);
    doc.text(`EUR ${formatPdfNumber(offer.netAmount || 0)}`, totalsValX, y, { align: 'right' });
    y += 6;
    
    // Tax
    if (offer.taxAmount && offer.taxAmount > 0) {
        doc.setTextColor(...grayText);
        const taxRate = offer.items?.[0]?.taxRate || 20;
        doc.text(`MWST ${taxRate}%`, totalsX, y);
        doc.setTextColor(...darkText);
        doc.text(`EUR ${formatPdfNumber(offer.taxAmount || 0)}`, totalsValX, y, { align: 'right' });
        y += 5;
    }
    
    // Total line
    y += 2;
    doc.setDrawColor(200, 210, 225);
    doc.setLineWidth(0.5);
    doc.line(totalsX - 10, y, pageWidth - margin, y);
    y += 6;
    
    // TOTAL (bold, highlighted)
    doc.setFillColor(...headerBlue);
    doc.rect(totalsX - 10, y - 4, pageWidth - margin - totalsX + 10, 10, 'F');
    
    doc.setFontSize(10);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...darkText);
    doc.text('GESAMT', totalsX, y + 2);
    doc.text(`EUR ${formatPdfNumber(offer.grossAmount || 0)}`, totalsValX, y + 2, { align: 'right' });
    
    y += 20;

    // ==================== FOOTER TEXT ====================
    if (offer.footerText) {
        doc.setFontSize(8);
        doc.setFont("helvetica", "normal");
        doc.setTextColor(...grayText);
        const footerLines = doc.splitTextToSize(offer.footerText, pageWidth - (margin * 2));
        doc.text(footerLines, margin, y);
        y += footerLines.length * 3 + 10;
    }

    // ==================== VALIDITY NOTE ====================
    doc.setFontSize(8);
    doc.setFont("helvetica", "italic");
    doc.setTextColor(...grayText);
    doc.text('Dieses Angebot ist freibleibend und unverbindlich.', margin, y);

    // ==================== BANK INFO (bottom) ====================
    const bottomY = pageHeight - 20;
    doc.setFontSize(7);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(...grayText);
    
    if (settings.bankName || settings.iban) {
        const bankLine = `${settings.bankName || ''} | IBAN: ${settings.iban || ''} | BIC: ${settings.bic || ''}`;
        doc.text(bankLine, pageWidth / 2, bottomY, { align: 'center' });
    }

    doc.save(`Angebot_${offer.number}.pdf`);
};

export const generateOrderPDF = (order: Order, settings: CompanySettings) => {
    if (!window.jspdf) return;
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    const margin = 20;
    
    doc.setFontSize(22);
    doc.setFont(undefined, 'bold');
    doc.text("AUFTRAGSBESTÄTIGUNG", margin, 30);
    
    doc.setFontSize(10);
    doc.setFont(undefined, 'normal');
    doc.text(settings.name, 200 - margin, 30, { align: 'right' });
    doc.text(settings.address, 200 - margin, 35, { align: 'right' });
    
    let y = 60;
    doc.text("Kunde:", margin, y);
    y += 5;
    doc.setFont(undefined, 'bold');
    doc.text(order.customerName, margin, y);
    y += 5;
    doc.setFont(undefined, 'normal');
    const addressLines = doc.splitTextToSize(order.customerAddress, 80);
    doc.text(addressLines, margin, y);
    
    y = 60;
    const rightCol = 140;
    doc.text(`Auftrags-Nr: ${order.number}`, rightCol, y);
    y += 6;
    doc.text(`Datum: ${order.date}`, rightCol, y);
    
    y = 100;
    doc.setFont(undefined, 'bold');
    doc.text("Beauftragte Leistungen", margin, y);
    y += 10;
    
    // Header
    doc.setFillColor(240, 240, 240);
    doc.rect(margin, y - 5, 170, 8, 'F');
    doc.setFontSize(9);
    doc.text("Pos.", margin + 2, y);
    doc.text("Bezeichnung", margin + 15, y);
    doc.text("Menge", margin + 100, y, { align: 'right' });
    doc.text("Gesamt", margin + 160, y, { align: 'right' });
    y += 8;
    
    doc.setFont(undefined, 'normal');
    order.items.forEach((item, idx) => {
        if (y > 270) { doc.addPage(); y = 20; }
        doc.text(`${idx + 1}`, margin + 2, y);
        doc.text(item.description, margin + 15, y);
        doc.text(`${item.quantity} ${item.unitType || 'Stk'}`, margin + 100, y, { align: 'right' });
        doc.text(`€ ${item.totalNet.toFixed(2)}`, margin + 160, y, { align: 'right' });
        y += 6;
    });
    
    y += 5;
    doc.line(margin, y, 190, y);
    y += 8;
    
    doc.setFont(undefined, 'bold');
    doc.text(`Auftragssumme Netto: € ${order.netAmount.toLocaleString('de-DE', {minimumFractionDigits: 2})}`, 180, y, { align: 'right' });
    
    y += 20;
    doc.setFontSize(10);
    doc.setFont(undefined, 'normal');
    doc.text("Vielen Dank für Ihren Auftrag. Wir werden die Arbeiten termingerecht ausführen.", margin, y);

    doc.save(`Auftrag_${order.number}.pdf`);
};

// ========================================
// AUTO PDF GENERATION & UPLOAD
// ========================================

import { getApiUrl, authFetch } from './apiService';

// Generate Offer PDF and return as Blob (without download)
export const generateOfferPDFBlob = (offer: Offer, settings: CompanySettings): Blob | null => {
    if (!window.jspdf) return null;
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const margin = 20;
    let y = 20;

    // Colors (same as AR)
    const headerBlue = [200, 210, 225];
    const darkText = [30, 41, 59];
    const grayText = [100, 116, 139];
    const lightGray = [241, 245, 249];

    // ==================== HEADER ====================
    const maxLogoWidth = 45;
    const maxLogoHeight = 18;
    
    if (settings.logoUrl) {
        try {
            let logoW = maxLogoWidth;
            let logoH = maxLogoHeight;
            if (settings.logoWidth && settings.logoHeight) {
                const aspectRatio = settings.logoWidth / settings.logoHeight;
                logoW = maxLogoWidth;
                logoH = logoW / aspectRatio;
                if (logoH > maxLogoHeight) { logoH = maxLogoHeight; logoW = logoH * aspectRatio; }
            }
            const logoY = y + (maxLogoHeight - logoH) / 2;
            doc.addImage(settings.logoUrl, 'AUTO', margin, logoY, logoW, logoH);
        } catch (e) {
            doc.setFontSize(14);
            doc.setFont("helvetica", "bold");
            doc.setTextColor(...darkText);
            doc.text(settings.name || 'Firma', margin, y + 10);
        }
    } else {
        doc.setFontSize(14);
        doc.setFont("helvetica", "bold");
        doc.setTextColor(...darkText);
        doc.text(settings.name || 'Firma', margin, y + 10);
    }

    // "ANGEBOT" title
    doc.setFontSize(32);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(...darkText);
    doc.text('ANGEBOT', pageWidth - margin, y + 14, { align: 'right' });
    y += 30;

    // ==================== META LINE ====================
    doc.setFontSize(10);
    doc.setTextColor(...grayText);
    doc.text(`ANGEBOT NR.:`, margin, y);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...darkText);
    doc.text(offer.number || 'ENTWURF', margin + 32, y);
    
    doc.setFont("helvetica", "normal");
    doc.setTextColor(...grayText);
    doc.text(`GÜLTIG BIS:`, pageWidth - margin - 45, y);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...darkText);
    const validUntil = offer.validUntil ? new Date(offer.validUntil).toLocaleDateString('de-DE') : 
        new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toLocaleDateString('de-DE');
    doc.text(validUntil, pageWidth - margin, y, { align: 'right' });
    y += 6;
    
    doc.setFont("helvetica", "normal");
    doc.setTextColor(...grayText);
    doc.text(`DATUM:`, margin, y);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...darkText);
    doc.text(new Date(offer.date || Date.now()).toLocaleDateString('de-DE'), margin + 32, y);
    y += 15;

    // ==================== ADDRESSES ====================
    doc.setFontSize(9);
    doc.setTextColor(...grayText);
    doc.text(settings.name || 'Ihre Firma', margin, y); y += 4;
    doc.text(settings.address || 'Straße', margin, y); y += 4;
    doc.text(`${settings.zip || ''} ${settings.city || ''}`, margin, y); y += 4;
    if (settings.phone) { doc.text(settings.phone, margin, y); y += 4; }
    if (settings.uid) { doc.text(`UID: ${settings.uid}`, margin, y); y += 4; }

    let offerToY = y - 20;
    doc.setFontSize(9);
    doc.setTextColor(...grayText);
    doc.text('ANGEBOT AN:', pageWidth - margin - 60, offerToY);
    offerToY += 5;
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...darkText);
    doc.text(offer.customerName || 'Kunde', pageWidth - margin, offerToY, { align: 'right' });
    offerToY += 4;
    doc.setFont("helvetica", "normal");
    doc.setTextColor(...grayText);
    if (offer.customerAddress) {
        const addrLines = offer.customerAddress.split('\n');
        addrLines.forEach(line => { doc.text(line.trim(), pageWidth - margin, offerToY, { align: 'right' }); offerToY += 4; });
    }
    y = Math.max(y, offerToY) + 5;

    // ==================== PROJECT ====================
    if (offer.projectName) {
        doc.setFillColor(...lightGray);
        doc.rect(margin, y, pageWidth - (margin * 2), 10, 'F');
        doc.setFontSize(8);
        doc.setTextColor(...grayText);
        doc.text(`Projekt: ${offer.projectName}`, margin + 3, y + 6);
        y += 15;
    }

    // ==================== INTRO TEXT ====================
    if (offer.introText) {
        doc.setFontSize(9);
        doc.setTextColor(...darkText);
        const introLines = doc.splitTextToSize(offer.introText, pageWidth - (margin * 2));
        doc.text(introLines, margin, y);
        y += introLines.length * 4 + 5;
    }

    // ==================== TABLE ====================
    const colDesc = margin;
    const colPrice = pageWidth - margin - 80;
    const colQty = pageWidth - margin - 50;
    const colAmount = pageWidth - margin;
    
    doc.setFillColor(...headerBlue);
    doc.rect(margin, y, pageWidth - (margin * 2), 8, 'F');
    doc.setFontSize(8);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...darkText);
    doc.text('LEISTUNG / BESCHREIBUNG', colDesc + 2, y + 5.5);
    doc.text('PREIS', colPrice, y + 5.5, { align: 'right' });
    doc.text('MENGE', colQty, y + 5.5, { align: 'right' });
    doc.text('BETRAG', colAmount, y + 5.5, { align: 'right' });
    y += 12;

    doc.setFont("helvetica", "normal");
    if (offer.items && offer.items.length > 0) {
        offer.items.forEach((item, idx) => {
            if (y > pageHeight - 60) { doc.addPage(); y = 20; }
            doc.setFontSize(9);
            doc.setFont("helvetica", "bold");
            doc.setTextColor(...darkText);
            doc.text(item.description || `Position ${idx + 1}`, colDesc, y);
            
            let noteY = y + 4;
            if (item.notes) {
                doc.setFont("helvetica", "normal");
                doc.setFontSize(7);
                doc.setTextColor(...grayText);
                const noteLines = doc.splitTextToSize(item.notes, colPrice - colDesc - 15);
                doc.text(noteLines, colDesc, noteY);
                noteY += noteLines.length * 3;
            }

            doc.setFont("helvetica", "normal");
            doc.setFontSize(9);
            doc.setTextColor(...darkText);
            doc.text(`EUR ${formatPdfNumber(item.unitPriceNet || item.unitPrice || 0)}`, colPrice, y, { align: 'right' });
            
            const unitLabels: { [key: string]: string } = { 'hours': 'Std', 'flat': 'Psch', 'days': 'Tage', 'piece': 'Stk', 'm2': 'm²', 'm3': 'm³', 'lfm': 'lfm' };
            const unitLabel = unitLabels[item.unitType || 'piece'] || 'Stk';
            doc.text(`${item.quantity} ${unitLabel}`, colQty, y, { align: 'right' });
            
            doc.setFont("helvetica", "bold");
            doc.text(`EUR ${formatPdfNumber(item.totalNet || 0)}`, colAmount, y, { align: 'right' });

            const rowEndY = Math.max(y + 4, noteY);
            doc.setDrawColor(220, 220, 220);
            doc.setLineWidth(0.2);
            doc.line(margin, rowEndY + 2, pageWidth - margin, rowEndY + 2);
            y = rowEndY + 8;
        });
    }

    // ==================== TOTALS ====================
    y += 5;
    const totalsX = pageWidth - margin - 65;
    const totalsValX = pageWidth - margin;
    
    doc.setFontSize(9);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(...grayText);
    doc.text('ZWISCHENSUMME', totalsX, y);
    doc.setTextColor(...darkText);
    doc.text(`EUR ${formatPdfNumber(offer.netAmount || 0)}`, totalsValX, y, { align: 'right' });
    y += 6;
    
    if (offer.taxAmount && offer.taxAmount > 0) {
        doc.setTextColor(...grayText);
        const taxRate = offer.items?.[0]?.taxRate || 20;
        doc.text(`MWST ${taxRate}%`, totalsX, y);
        doc.setTextColor(...darkText);
        doc.text(`EUR ${formatPdfNumber(offer.taxAmount || 0)}`, totalsValX, y, { align: 'right' });
        y += 5;
    }
    
    y += 2;
    doc.setDrawColor(200, 210, 225);
    doc.setLineWidth(0.5);
    doc.line(totalsX - 10, y, pageWidth - margin, y);
    y += 6;
    
    doc.setFillColor(...headerBlue);
    doc.rect(totalsX - 10, y - 4, pageWidth - margin - totalsX + 10, 10, 'F');
    doc.setFontSize(10);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...darkText);
    doc.text('GESAMT', totalsX, y + 2);
    doc.text(`EUR ${formatPdfNumber(offer.grossAmount || 0)}`, totalsValX, y + 2, { align: 'right' });
    y += 20;

    // ==================== FOOTER ====================
    if (offer.footerText) {
        doc.setFontSize(8);
        doc.setFont("helvetica", "normal");
        doc.setTextColor(...grayText);
        const footerLines = doc.splitTextToSize(offer.footerText, pageWidth - (margin * 2));
        doc.text(footerLines, margin, y);
    }

    // Bank info
    const bottomY = pageHeight - 20;
    doc.setFontSize(7);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(...grayText);
    if (settings.bankName || settings.iban) {
        const bankLine = `${settings.bankName || ''} | IBAN: ${settings.iban || ''} | BIC: ${settings.bic || ''}`;
        doc.text(bankLine, pageWidth / 2, bottomY, { align: 'center' });
    }

    return doc.output('blob');
};

// Upload PDF blob to server
export const uploadPDFToServer = async (blob: Blob, filename: string, folder: string, prefix: string = 'nexgen_'): Promise<string | null> => {
    try {
        const formData = new FormData();
        formData.append('file', blob, filename);
        
        // customName ohne Extension übergeben damit Backend den beschreibenden Namen nutzt
        const nameWithoutExt = filename.replace(/\.[^.]+$/, '');
        const response = await authFetch(`${getApiUrl()}/upload/${folder}?prefix=${encodeURIComponent(prefix)}&customName=${encodeURIComponent(nameWithoutExt)}`, {
            method: 'POST',
            body: formData
        });
        
        if (response.ok) {
            const data = await response.json();
            console.log(`📄 PDF hochgeladen: ${data.fileUrl}`);
            return data.fileUrl;
        } else {
            console.error('PDF-Upload fehlgeschlagen:', response.status);
            return null;
        }
    } catch (error) {
        console.error('PDF-Upload Fehler:', error);
        return null;
    }
};

// Generate and upload Offer PDF, returns fileUrl
export const generateAndUploadOfferPDF = async (offer: Offer, settings: CompanySettings, prefix: string = 'nexgen_'): Promise<string | null> => {
    const blob = generateOfferPDFBlob(offer, settings);
    if (!blob) {
        console.error('PDF-Generierung fehlgeschlagen');
        return null;
    }
    
    const safeNumber = (offer.number || offer.id).replace(/[^a-zA-Z0-9äöüÄÖÜß\-]/g, '_');
    const safeCustomer = (offer.customerName || 'Unbekannt').replace(/[^a-zA-Z0-9äöüÄÖÜß\-]/g, '_').substring(0, 30);
    const date = offer.date || new Date().toISOString().split('T')[0];
    const filename = `Angebot_${safeNumber}_${safeCustomer}_${date}.pdf`;
    return await uploadPDFToServer(blob, filename, 'angebote', prefix);
};

// Generate and upload Outgoing Invoice PDF, returns fileUrl
export const generateAndUploadOutgoingInvoicePDF = async (invoice: Invoice, settings: CompanySettings, prefix: string = 'nexgen_'): Promise<string | null> => {
    // Verwende die saubere createOutgoingInvoicePDFBlob Funktion
    const blob = await createOutgoingInvoicePDFBlob(invoice, settings);
    if (!blob) {
        console.error('PDF-Generierung fehlgeschlagen');
        return null;
    }
    
    const filename = `Rechnung_${invoice.number || invoice.id}.pdf`;
    return await uploadPDFToServer(blob, filename, 'ausgangsrechnungen', prefix);
};

// ========================================
// MITARBEITERLISTE PDF (Lohnverrechnung)
// ========================================
export interface EmployeeForPDF {
    id: string;
    firstName: string;
    lastName: string;
    svNumber?: string;
    isActive: boolean;
    isBuak?: boolean;
    entryDate?: string;
    exitDate?: string;
    monthlyGross?: number;
    costs: {
        total: number;
        gesamtkosten: number;
    };
}

export const generateEmployeeListPDF = (
    employees: EmployeeForPDF[],
    settings: CompanySettings
) => {
    if (!window.jspdf) return;
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ orientation: 'landscape' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const margin = 15;
    let y = 20;

    // Colors
    const headerBlue = [200, 210, 225];
    const darkText = [30, 41, 59];
    const grayText = [100, 116, 139];
    const greenText = [22, 163, 74];
    const redText = [220, 38, 38];
    const orangeBg = [255, 247, 237];

    // Sort employees by last name
    const sortedEmployees = [...employees].sort((a, b) => a.lastName.localeCompare(b.lastName));
    const activeEmployees = sortedEmployees.filter(e => e.isActive);

    // ==================== HEADER ====================
    // Logo (left)
    if (settings.logoUrl) {
        try {
            doc.addImage(settings.logoUrl, 'AUTO', margin, y - 5, 35, 14);
        } catch (e) {
            doc.setFontSize(14);
            doc.setFont("helvetica", "bold");
            doc.setTextColor(...darkText);
            doc.text(settings.name || 'Firma', margin, y + 5);
        }
    } else {
        doc.setFontSize(14);
        doc.setFont("helvetica", "bold");
        doc.setTextColor(...darkText);
        doc.text(settings.name || 'Firma', margin, y + 5);
    }

    // Title (center)
    doc.setFontSize(20);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...darkText);
    doc.text('Mitarbeiterliste', pageWidth / 2, y + 5, { align: 'center' });

    // Company & Date (right)
    doc.setFontSize(9);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(...grayText);
    doc.text(settings.name, pageWidth - margin, y, { align: 'right' });
    doc.text(`Stand: ${new Date().toLocaleDateString('de-AT')}`, pageWidth - margin, y + 5, { align: 'right' });
    
    y += 15;

    // Subtitle
    doc.setFontSize(10);
    doc.setTextColor(...grayText);
    doc.text(`${employees.length} Mitarbeiter (${activeEmployees.length} aktiv)`, margin, y);
    y += 10;

    // ==================== TABLE ====================
    const tableWidth = pageWidth - (margin * 2);
    const cols = {
        name: margin,
        svNr: margin + 65,
        status: margin + 100,
        eintritt: margin + 120,
        austritt: margin + 150,
        brutto: margin + 185,
        lnk: margin + 220,
        gesamt: pageWidth - margin - 5
    };

    // Draw Header Row
    const drawHeader = (posY: number) => {
        doc.setFillColor(...headerBlue);
        doc.rect(margin, posY - 5, tableWidth, 9, 'F');
        doc.setFont("helvetica", "bold");
        doc.setFontSize(8);
        doc.setTextColor(...darkText);

        doc.text("NAME", cols.name + 2, posY);
        doc.text("SV-NR.", cols.svNr, posY);
        doc.text("STATUS", cols.status, posY, { align: 'center' });
        doc.text("EINTRITT", cols.eintritt, posY, { align: 'center' });
        doc.text("AUSTRITT", cols.austritt, posY, { align: 'center' });
        doc.text("BRUTTO", cols.brutto, posY, { align: 'right' });
        doc.text("LNK", cols.lnk, posY, { align: 'right' });
        doc.text("GESAMT DG", cols.gesamt, posY, { align: 'right' });
        doc.setFont("helvetica", "normal");
        return posY + 10;
    };

    y = drawHeader(y);

    // Data rows
    sortedEmployees.forEach((emp, idx) => {
        if (y > pageHeight - 40) {
            doc.addPage({ orientation: 'landscape' });
            y = 20;
            y = drawHeader(y);
        }

        // BUAK background
        if (emp.isBuak) {
            doc.setFillColor(...orangeBg);
            doc.rect(margin, y - 4, tableWidth, 7, 'F');
        } else if (idx % 2 === 0) {
            doc.setFillColor(248, 250, 252);
            doc.rect(margin, y - 4, tableWidth, 7, 'F');
        }

        doc.setFontSize(8);
        doc.setTextColor(...darkText);
        
        // Name
        doc.setFont("helvetica", "bold");
        let nameText = `${emp.lastName}, ${emp.firstName}`;
        if (emp.isBuak) nameText += ' (BUAK)';
        doc.text(nameText.substring(0, 30), cols.name + 2, y);
        
        // SV-Nr
        doc.setFont("helvetica", "normal");
        doc.text(emp.svNumber || '-', cols.svNr, y);
        
        // Status
        if (emp.isActive) {
            doc.setTextColor(...greenText);
            doc.text('✓ Aktiv', cols.status, y, { align: 'center' });
        } else {
            doc.setTextColor(...redText);
            doc.text('✗ Inaktiv', cols.status, y, { align: 'center' });
        }
        
        // Dates
        doc.setTextColor(...grayText);
        doc.text(emp.entryDate ? new Date(emp.entryDate).toLocaleDateString('de-AT') : '-', cols.eintritt, y, { align: 'center' });
        doc.text(emp.exitDate ? new Date(emp.exitDate).toLocaleDateString('de-AT') : '-', cols.austritt, y, { align: 'center' });
        
        // Money
        doc.setTextColor(...darkText);
        doc.text(`€ ${(emp.monthlyGross || 0).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, cols.brutto, y, { align: 'right' });
        doc.text(`€ ${(emp.costs?.total || 0).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, cols.lnk, y, { align: 'right' });
        doc.setFont("helvetica", "bold");
        doc.text(`€ ${(emp.costs?.gesamtkosten || 0).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, cols.gesamt, y, { align: 'right' });

        y += 7;
    });

    // ==================== TOTALS ROW ====================
    y += 3;
    doc.setFillColor(226, 232, 240); // slate-200
    doc.rect(margin, y - 4, tableWidth, 8, 'F');
    
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(...darkText);
    doc.text('SUMME (aktive Mitarbeiter)', cols.name + 2, y);
    
    const sumBrutto = activeEmployees.reduce((sum, e) => sum + (e.monthlyGross || 0), 0);
    const sumLNK = activeEmployees.reduce((sum, e) => sum + (e.costs?.total || 0), 0);
    const sumGesamt = activeEmployees.reduce((sum, e) => sum + (e.costs?.gesamtkosten || 0), 0);
    
    doc.text(`€ ${sumBrutto.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, cols.brutto, y, { align: 'right' });
    doc.text(`€ ${sumLNK.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, cols.lnk, y, { align: 'right' });
    doc.text(`€ ${sumGesamt.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, cols.gesamt, y, { align: 'right' });

    y += 15;

    // ==================== SUMMARY BOX ====================
    if (y > pageHeight - 35) {
        doc.addPage({ orientation: 'landscape' });
        y = 25;
    }

    doc.setFillColor(248, 250, 252); // slate-50
    doc.rect(margin, y - 5, tableWidth, 25, 'F');
    doc.setDrawColor(...headerBlue);
    doc.setLineWidth(0.5);
    doc.rect(margin, y - 5, tableWidth, 25, 'S');

    const boxWidth = tableWidth / 4;
    const summaryItems = [
        { value: `${activeEmployees.length}`, label: 'Aktive Mitarbeiter' },
        { value: `€ ${sumBrutto.toLocaleString('de-DE', { minimumFractionDigits: 2 })}`, label: 'Brutto/Monat' },
        { value: `€ ${sumLNK.toLocaleString('de-DE', { minimumFractionDigits: 2 })}`, label: 'Lohnnebenkosten/Monat' },
        { value: `€ ${sumGesamt.toLocaleString('de-DE', { minimumFractionDigits: 2 })}`, label: 'Gesamtkosten DG/Monat' }
    ];

    summaryItems.forEach((item, idx) => {
        const x = margin + (boxWidth * idx) + (boxWidth / 2);
        doc.setFontSize(12);
        doc.setFont("helvetica", "bold");
        doc.setTextColor(...darkText);
        doc.text(item.value, x, y + 5, { align: 'center' });
        
        doc.setFontSize(7);
        doc.setFont("helvetica", "normal");
        doc.setTextColor(...grayText);
        doc.text(item.label, x, y + 12, { align: 'center' });
    });

    // ==================== FOOTER ====================
    const footerY = pageHeight - 10;
    doc.setFontSize(7);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(...grayText);
    doc.text(`${settings.name} | ${settings.address} | ${settings.zip} ${settings.city}`, margin, footerY);
    if (settings.uid) {
        doc.text(`UID: ${settings.uid}`, pageWidth - margin, footerY, { align: 'right' });
    }

    doc.save(`Mitarbeiterliste_${new Date().toISOString().split('T')[0]}.pdf`);
};
