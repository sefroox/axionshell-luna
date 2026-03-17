import { PDFDocument } from 'pdf-lib';
import fs from 'fs';

const pdfBytes = fs.readFileSync('/home/claude/U30_2025_original.pdf');
const pdfDoc = await PDFDocument.load(pdfBytes);
const form = pdfDoc.getForm();

// Alle Textfelder analysieren
const textFields = form.getFields().filter(f => f.constructor.name === 'PDFTextField');

console.log('=== VOLLSTÄNDIGES FELDMAPPING U30 ===\n');

const mapping = {};

textFields.forEach(field => {
    const name = field.getName();
    const maxLen = field.getMaxLength();
    
    // Info-Felder überspringen
    if (name.startsWith('param_') || name.startsWith('info') || name === 'SteuernummerInfo') return;
    if (name.startsWith('DD')) return; // Dropdown-Listen
    if (name === 'faxx1') return;
    
    console.log(`${name.padEnd(15)} maxLen=${maxLen || 'unbegrenzt'}`);
});
