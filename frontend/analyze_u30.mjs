import { PDFDocument } from 'pdf-lib';
import fs from 'fs';

const pdfBytes = fs.readFileSync('/home/claude/U30_2025_original.pdf');
const pdfDoc = await PDFDocument.load(pdfBytes);
const form = pdfDoc.getForm();
const fields = form.getFields();

console.log(`\n=== U30 FORMULARFELDER (${fields.length} Felder) ===\n`);

fields.forEach((field, i) => {
    const type = field.constructor.name;
    const name = field.getName();
    console.log(`${i+1}. [${type}] "${name}"`);
});
