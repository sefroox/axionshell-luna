import { PDFDocument } from 'pdf-lib';
import fs from 'fs';

const pdfBytes = fs.readFileSync('/home/claude/U30_2025_original.pdf');
const pdfDoc = await PDFDocument.load(pdfBytes);
const form = pdfDoc.getForm();

// Mapping erstellen basierend auf PDF-Struktur und Kennzahlen
// Ich analysiere die Reihenfolge der Zahl-Felder

const mapping = {
    // === KOPFDATEN ===
    'Text03': 'Steuernummer',           // 1.1 Steuernummer
    'Text01_m': 'Monat',                // 2.1 Kalendermonat  
    'Text01_f': 'Quartal von',          // 2.2 Kalendervierteljahr von
    'Text01_t': 'Quartal bis',          // 2.2 Kalendervierteljahr bis
    'Text05': 'Firmenname',             // 3.1 Bezeichnung des Unternehmens
    'Text06': 'Straße (max 9)',         // 3.2 Straße
    'Text07': 'Hausnummer',             // 3.3 Hausnummer
    'Text07b': 'Stiege',                // 3.4 Stiege
    'Text07c': 'Türnummer',             // 3.5 Türnummer
    'Text07a': 'Land',                  // 3.6 Land
    'Text07d': 'Telefon',               // 3.7 Telefonnummer
    'Text07e': 'PLZ Ort',               // 3.8 + 3.9 Postleitzahl + Ort
    
    // === SEITE 1: Lieferungen und Leistungen ===
    'Zahl101': 'KZ 000 - Gesamtbetrag Bemessungsgrundlage',
    'Zahl102': 'KZ 001 - Eigenverbrauch',
    'Zahl103': 'KZ 021 - RC Abzug',
    'Zahl104': 'Summe (000 + 001 - 021)',
    
    // === SEITE 2: Steuerfrei MIT Vorsteuerabzug ===
    'Zahl105': 'KZ 011 - Ausfuhrlieferungen',
    'Zahl106': 'KZ 012 - Lohnveredelungen',
    'Zahl107': 'KZ 015 - Seeschifffahrt etc.',
    'Zahl108': 'KZ 017 - Innergemeinschaftliche Lieferungen',
    'Zahl109': 'KZ 018 - Fahrzeuglieferungen',
    
    // === Steuerfrei OHNE Vorsteuerabzug ===
    'Zahl110': 'KZ 019 - Grundstücksumsätze',
    'Zahl111': 'KZ 016 - Kleinunternehmer',
    'Zahl113': 'KZ 020 - Übrige steuerfreie',
    'Zahl114': 'Gesamtbetrag steuerpflichtige Umsätze',
    
    // === Steuersätze (a=BMG, b=USt) ===
    'Zahl115a': 'KZ 022 BMG - 20%',     'Zahl115b': 'KZ 022 USt - 20%',
    'Zahl116a': 'KZ 029 BMG - 10%',     'Zahl116b': 'KZ 029 USt - 10%',
    'Zahl117a': 'KZ 006 BMG - 13%',     'Zahl117b': 'KZ 006 USt - 13%',
    'Zahl118a': 'KZ 037 BMG - 19%',     'Zahl118b': 'KZ 037 USt - 19%',
    'Zahl119a': 'KZ 052 BMG - 10% LuF', 'Zahl119b': 'KZ 052 USt - 10% LuF',
    'Zahl120a': 'KZ 007 BMG - 7% LuF',  'Zahl120b': 'KZ 007 USt - 7% LuF',
    
    // === SEITE 3: Weiters zu versteuern ===
    'Zahl122': 'KZ 056 - §11/§16/Art.7',
    'Zahl123': 'KZ 057 - §19 sonstige',
    'Zahl124': 'KZ 048 - Bauleistungen',
    'Zahl125': 'KZ 044 - Sicherungseigentum',
    'Zahl126': 'KZ 032 - Schrott etc.',
    
    // === IGE ===
    'Zahl127': 'KZ 070 - IGE Gesamt',
    'Zahl128a': 'KZ 071 - IGE steuerfrei',
    'Zahl128b': 'IGE Gesamtbetrag steuerpflichtig',
    'Zahl129a': 'KZ 072 BMG - IGE 20%', 'Zahl129b': 'KZ 072 USt - IGE 20%',
    'Zahl129a_1': 'KZ 073 BMG - IGE 10%', 'Zahl129b_1': 'KZ 073 USt - IGE 10%',
    'Zahl130a': 'KZ 008 BMG - IGE 13%', 'Zahl130b': 'KZ 008 USt - IGE 13%',
    'Zahl131': 'KZ 088 BMG - IGE 19%',
    'Zahl132': 'KZ 076 - Art.3 Abs.8',
    'Zahl133': 'KZ 077 - Art.3 Abs.8 steuerfrei',
    
    // === SEITE 4: Vorsteuer ===
    'Zahl134': 'KZ 060 - Gesamtbetrag Vorsteuern',
    'Zahl135': 'KZ 061 - EUSt Zollamt',
    'Zahl136': 'KZ 083 - EUSt Steuerkonto',
    'Zahl137': 'KZ 065 - Vorsteuer IGE',
    'Zahl138': 'KZ 066 - Vorsteuer RC §19',
    'Zahl139': 'KZ 082 - Vorsteuer Bauleistungen',
    'Zahl140': 'KZ 087 - Vorsteuer Sicherungseigentum',
    'Zahl141': 'KZ 089 - Vorsteuer Schrott',
    'Zahl134a': 'KZ 064 - Vorsteuer Fahrzeuglieferer',
    'Zahl142': 'KZ 062 - Nicht abzugsfähig',
    'Zahl143': 'KZ 063 - Berichtigung §12',
    'Zahl144': 'KZ 067 - Berichtigung §16',
    'Zahl122a': 'Gesamtbetrag abziehbare Vorsteuer',
    
    // === Sonstige Berichtigungen & Ergebnis ===
    'Zahl999': 'KZ 095 - Vorauszahlung/Gutschrift',
    
    // === Checkboxen ===
    'CheckboxFA': 'Finanzamt Österreich',
    'Checkbox00a': 'Finanzamt für Großbetriebe',
};

console.log('=== VOLLSTÄNDIGES U30 FELDMAPPING ===\n');
console.log('export const U30_FIELD_MAPPING = {');

for (const [field, desc] of Object.entries(mapping)) {
    console.log(`    '${field}': '${desc}',`);
}
console.log('};');
