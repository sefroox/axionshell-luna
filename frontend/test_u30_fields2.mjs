import { PDFDocument } from 'pdf-lib';
import fs from 'fs';

const pdfBytes = fs.readFileSync('/home/claude/U30_2025_original.pdf');
const pdfDoc = await PDFDocument.load(pdfBytes);
const form = pdfDoc.getForm();

// Teste Felder
const testValues = {
    'Text03': '12/345/6789',             // Steuernummer
    'Text05': 'TEST FIRMA GMBH',          // Firmenname
    'Text06': 'Teststr.',                 // Straße (max 9)
    'Text07': '123',                      // Hausnummer
    'Text07e': '1010',                    // PLZ
    'Text01_m': '12',                     // Monat
    'Zahl101': '100000,00',               // KZ 000
    'Zahl102': '1000,00',                 // KZ 001
    'Zahl103': '5000,00',                 // KZ 021
    'Zahl115a': '50000,00',               // 20% BMG
    'Zahl115b': '10000,00',               // 20% USt
    'Zahl999': '5000,00',                 // KZ 095
};

for (const [fieldName, value] of Object.entries(testValues)) {
    try {
        const field = form.getTextField(fieldName);
        field.setText(value);
        console.log(`✓ ${fieldName} = "${value}"`);
    } catch (e) {
        console.log(`✗ ${fieldName} - ${e.message.substring(0,50)}`);
    }
}

// Speichern ohne Appearance-Update
const pdfBytesOut = await pdfDoc.save({ updateFieldAppearances: false });
fs.writeFileSync('/home/claude/U30_test_filled.pdf', pdfBytesOut);
console.log('\n✓ Test-PDF gespeichert!');
