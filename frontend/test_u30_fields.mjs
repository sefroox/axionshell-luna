import { PDFDocument } from 'pdf-lib';
import fs from 'fs';

const pdfBytes = fs.readFileSync('/home/claude/U30_2025_original.pdf');
const pdfDoc = await PDFDocument.load(pdfBytes);
const form = pdfDoc.getForm();

// Teste verschiedene Felder mit Werten
const testValues = {
    // Kopfbereich
    'Text03': 'TEST-STEUERNUMMER',      // Steuernummer
    'Text05': 'TEST FIRMA GMBH',         // Firmenname
    'Text06': 'TESTSTRASSE',             // Straße
    'Text07': '123',                     // Hausnummer
    'Text07e': '1010',                   // PLZ
    'Text01_m': '12',                    // Monat
    
    // Kennzahlen (basierend auf Feldnummern)
    'Zahl101': '100000.00',   // KZ 000?
    'Zahl102': '1000.00',     // KZ 001?
    'Zahl103': '5000.00',     // KZ 021?
    'Zahl104': '94000.00',    // Summe?
    'Zahl105': '10000.00',    // KZ 011?
    'Zahl106': '2000.00',     // KZ 012?
    'Zahl107': '3000.00',     // KZ 015?
    'Zahl108': '15000.00',    // KZ 017?
    'Zahl109': '500.00',      // KZ 018?
    'Zahl110': '1000.00',     // KZ 019?
    'Zahl111': '2000.00',     // KZ 016?
    'Zahl112': '3000.00',     // 
    'Zahl113': '500.00',      // KZ 020?
    'Zahl114': '60000.00',    // Steuerpflichtig Gesamt
    
    // Steuersätze (a=BMG, b=USt)
    'Zahl115a': '50000.00', 'Zahl115b': '10000.00',  // 20%
    'Zahl116a': '8000.00', 'Zahl116b': '800.00',    // 10%
    'Zahl117a': '2000.00', 'Zahl117b': '260.00',    // 13%
    
    // Endergebnis
    'Zahl999': '5000.00',    // KZ 095?
};

for (const [fieldName, value] of Object.entries(testValues)) {
    try {
        const field = form.getTextField(fieldName);
        field.setText(value);
        console.log(`✓ ${fieldName} = "${value}"`);
    } catch (e) {
        console.log(`✗ ${fieldName} - Fehler: ${e.message}`);
    }
}

// Speichern
const pdfBytesOut = await pdfDoc.save();
fs.writeFileSync('/home/claude/U30_test_filled.pdf', pdfBytesOut);
console.log('\n✓ Test-PDF gespeichert: /home/claude/U30_test_filled.pdf');
