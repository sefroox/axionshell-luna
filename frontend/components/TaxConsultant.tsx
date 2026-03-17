import React, { useState, useMemo, useRef } from 'react';
import { Invoice, CompanySettings, Asset, Employee, Payslip, AFA_TABLE_AUSTRIA, AssetCategory } from '../types';
import { FileArchive, Calendar, CheckCircle, AlertCircle, Loader2, Landmark, FileText, Euro, Globe, HardHat, ChevronDown, ChevronUp, Download, Info, Printer, Upload, RefreshCw, FileDown, Calculator, TrendingUp, TrendingDown, Building2, Wallet, Scale, PieChart, BarChart3, Package, Users } from 'lucide-react';
import JSZip from 'jszip';
import { saveAs } from 'file-saver';
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import { getInvoicePDFBlob } from '../services/pdfService';
import { getBackendBaseUrl, getUploadUrl } from '../services/apiService';

interface TaxConsultantProps {
    invoices: Invoice[];
    assets?: Asset[];
    employees?: Employee[];
    payslips?: Payslip[];
    companySettings: CompanySettings;
}

// U30 Feldmapping: PDF-Feldname -> Beschreibung
const U30_FIELDS = {
    // Kopfdaten — verifiziert gegen PDF-Feld-Positionen
    steuernummer1: 'Zahl02_1',   // 1.1 Steuernummer Teil 1 (FA-Nr) Y=412 X=404
    steuernummer2: 'Zahl02_2',   // 1.1 Steuernummer Teil 2 Y=412 X=454
    monat: 'Text01_m',           // 2.1 Kalendermonat Y=411 X=546
    quartalVon: 'Text01_f',      // 2.2 Quartal von Y=412 X=670
    quartalBis: 'Text01_t',      // 2.2 Quartal bis Y=412 X=739
    firmenname: 'Text03',        // 3.1 BEZEICHNUNG DES UNTERNEHMENS Y=331 X=67-796
    strasse: 'Text05',           // 3.2 STRASSE Y=289 X=67-626
    hausnummer: 'Text06',        // 3.3 Hausnummer Y=289 X=647-797
    stiege: 'Text07',            // 3.4 Stiege Y=248 X=67-182
    tuernummer: 'Text07a',       // 3.5 Türnummer Y=248 X=203-318
    land: 'Text07b',             // 3.6 LAND Y=248 X=339-389
    telefon: 'Text07c',          // 3.7 Telefonnummer Y=248 X=407-794
    plz: 'Text07d',              // 3.8 Postleitzahl Y=205 X=67-234
    ort: 'Text07e',              // 3.9 ORT Y=205 X=255-796
    steuerlicheVertretung: 'Text92', // Steuerliche Vertretung Y=42
    datum: 'Tagesdatum2',        // Datum Y=47 X=365
    sonstigeBerichtigungenText: 'Text143', // 6. Sonstige Berichtigungen Text Y=179
    
    // Checkboxen
    checkboxFA: 'CheckboxFA',           // Finanzamt Österreich
    checkboxGrossbetriebe: 'Checkbox00a', // Finanzamt für Großbetriebe
    chooseMonth: 'choose_month',         // Monat-Radio
    chooseMonthRange: 'choose_month_to_from', // Quartal-Radio
    
    // Kennzahlen Seite 1
    kz000: 'Zahl101',  // Gesamtbetrag Bemessungsgrundlage
    kz001: 'Zahl102',  // Eigenverbrauch
    kz021: 'Zahl103',  // RC Abzug
    summe: 'Zahl104',  // Summe
    
    // Steuerfrei MIT Vorsteuerabzug (Seite 2)
    kz011: 'Zahl105',  // Ausfuhrlieferungen
    kz012: 'Zahl106',  // Lohnveredelungen
    kz015: 'Zahl107',  // Seeschifffahrt etc.
    kz017: 'Zahl108',  // Innergemeinschaftliche Lieferungen
    kz018: 'Zahl109',  // Fahrzeuglieferungen
    
    // Steuerfrei OHNE Vorsteuerabzug
    kz019: 'Zahl110',  // Grundstücksumsätze
    kz016: 'Zahl111',  // Kleinunternehmer
    kz020: 'Zahl113',  // Übrige steuerfreie
    steuerpflichtigGesamt: 'Zahl114',
    
    // Steuersätze (a=BMG, b=USt)
    kz022_bmg: 'Zahl115a', kz022_ust: 'Zahl115b',  // 20%
    kz029_bmg: 'Zahl116a', kz029_ust: 'Zahl116b',  // 10%
    kz006_bmg: 'Zahl117a', kz006_ust: 'Zahl117b',  // 13%
    kz037_bmg: 'Zahl118a', kz037_ust: 'Zahl118b',  // 19% Jungholz
    kz052_bmg: 'Zahl119a', kz052_ust: 'Zahl119b',  // 10% LuF
    kz007_bmg: 'Zahl120a', kz007_ust: 'Zahl120b',  // 7% LuF
    
    // Weiters zu versteuern (Seite 3)
    kz056: 'Zahl123',  // 4.20 §11/§16/Art.7 (y=524)
    kz057: 'Zahl124',  // 4.21 §19 sonstige (y=494)
    kz048: 'Zahl125',  // 4.22 Bauleistungen (y=465)
    kz044: 'Zahl125a', // 4.23 Sicherungseigentum (y=437)
    kz032: 'Zahl125b', // 4.24 Schrott etc. (y=407)
    
    // IGE (Seite 3)
    kz070: 'Zahl126',      // 4.25 IGE Gesamt BMG (y=370 LEFT)
    kz071: 'Zahl127',      // 4.26 IGE steuerfrei (y=338 LEFT)
    igeSteuerpflichtig: 'Zahl127a', // 4.27 IGE steuerpfl. Gesamt (y=352 RIGHT)
    kz072_bmg: 'Zahl128a', kz072_ust: 'Zahl128b',  // 4.28 IGE 20%
    kz073_bmg: 'Zahl129a', kz073_ust: 'Zahl129b',  // 4.29 IGE 10%
    kz008_bmg: 'Zahl129a_1', kz008_ust: 'Zahl129b_1',  // 4.30 IGE 13%
    kz088_bmg: 'Zahl130a', kz088_ust: 'Zahl130b',  // 4.31 IGE 19%
    kz076: 'Zahl131',      // 4.32 Art.3 Abs.8 besteuert (y=178)
    kz077: 'Zahl132',      // 4.33 Art.3 Abs.8 Inland (y=149)
    
    // Vorsteuer (Seite 3 unten + Seite 4)
    kz060: 'Zahl133',      // 5.1 Gesamtbetrag Vorsteuern (Seite 3, y=96)
    kz061: 'Zahl134',      // 5.2 EUSt Zollamt (Seite 3, y=66)
    kz083: 'Zahl134a',     // 5.3 EUSt Steuerkonto (Seite 4, y=523)
    kz065: 'Zahl135',      // 5.4 Vorsteuer IGE (Seite 4, y=494)
    kz066: 'Zahl136',      // 5.5 Vorsteuer RC §19 (Seite 4, y=464)
    kz082: 'Zahl136a',     // 5.6 Vorsteuer Bauleistungen (Seite 4, y=436)
    kz087: 'Zahl137',      // 5.7 Vorsteuer Sicherungseigentum (Seite 4, y=407)
    kz089: 'Zahl137a',     // 5.8 Vorsteuer Schrott (Seite 4, y=378)
    kz064: 'Zahl138',      // 5.9 Vorsteuer Fahrzeuglieferer (Seite 4, y=348)
    kz062: 'Zahl139',      // 5.10 Nicht abzugsfähig (Seite 4, y=320)
    kz063: 'Zahl140',      // 5.11 Berichtigung §12 (Seite 4, y=292)
    kz067: 'Zahl141',      // 5.12 Berichtigung §16 (Seite 4, y=262)
    vorsteuerGesamt: 'Zahl142',  // 5.13 Gesamtbetrag abziehbare Vorsteuer (Seite 4, y=233)
    
    // Sonstige Berichtigungen & Ergebnis
    kz090: 'Zahl143',      // 6. Sonstige Berichtigungen (Seite 4, y=178)
    kz095: 'Zahl999',      // 7. Vorauszahlung/Gutschrift (Seite 4, y=0)
};

const TaxConsultant: React.FC<TaxConsultantProps> = ({ invoices, assets = [], employees = [], payslips = [], companySettings }) => {
    const [selectedYear, setSelectedYear] = useState<number>(new Date().getFullYear());
    const [selectedMonth, setSelectedMonth] = useState<number>(new Date().getMonth() + 1);
    const [isExporting, setIsExporting] = useState(false);
    const [exportProgress, setExportProgress] = useState('');
    const [activeTab, setActiveTab] = useState<'overview' | 'ea' | 'bilanz' | 'guv' | 'u30' | 'export'>('overview');
    const [manualCorrections, setManualCorrections] = useState({ kz061: 0, kz067: 0, kz064: 0 });
    const fileInputRef = useRef<HTMLInputElement>(null);
    const [customU30Pdf, setCustomU30Pdf] = useState<ArrayBuffer | null>(null);

    // Bilanz Manual Entries State
    const [bilanzManual, setBilanzManual] = useState({
      kassa: 0,
      bank: 0,
      forderungenSonstige: 0,
      aktivRap: 0,
      stammkapital: companySettings.shareCapital || 35000,
      gewinnvortrag: 0,
      rueckstellungen: 0,
      verbindlichkeitenSonstige: 0,
      darlehen: 0,
      passivRap: 0
    });

    // Rechtsform-Info
    const legalForm = companySettings.legalForm || 'einzelunternehmen';
    const isSmallBusiness = companySettings.isSmallBusiness || false;
    const isCapitalCompany = legalForm === 'gmbh' || legalForm === 'ag';
    const needsBilanz = isCapitalCompany; // GmbH/AG = Bilanzierungspflicht

    const years = Array.from({ length: 5 }, (_, i) => new Date().getFullYear() - i);
    const months = [
        { val: 0, label: 'Ganzes Jahr' },
        { val: 1, label: 'Jänner' }, { val: 2, label: 'Februar' }, { val: 3, label: 'März' },
        { val: 4, label: 'April' }, { val: 5, label: 'Mai' }, { val: 6, label: 'Juni' },
        { val: 7, label: 'Juli' }, { val: 8, label: 'August' }, { val: 9, label: 'September' },
        { val: 10, label: 'Oktober' }, { val: 11, label: 'November' }, { val: 12, label: 'Dezember' }
    ];

    // Gefilterte Rechnungen
    const filteredInvoices = useMemo(() => invoices.filter(inv => {
        const d = new Date(inv.date);
        const yearMatch = d.getFullYear() === selectedYear;
        const monthMatch = selectedMonth === 0 || (d.getMonth() + 1) === selectedMonth;
        return yearMatch && monthMatch;
    }), [invoices, selectedYear, selectedMonth]);

    const incoming = filteredInvoices.filter(i => i.type === 'incoming');
    const outgoing = filteredInvoices.filter(i => i.type === 'outgoing');

    // Hilfsfunktionen
    const getVatRate = (inv: Invoice): number => {
        // Explizite vatRate
        if (inv.vatRate !== undefined && inv.vatRate !== null) return inv.vatRate;
        // Aus Items berechnen
        if (inv.items && inv.items.length > 0 && inv.items[0].taxRate) return inv.items[0].taxRate;
        // Aus Beträgen berechnen (wenn netAmount und amount vorhanden)
        if (inv.netAmount && inv.amount && inv.netAmount > 0) {
            const ratio = inv.amount / inv.netAmount;
            if (Math.abs(ratio - 1.20) < 0.01) return 20;
            if (Math.abs(ratio - 1.10) < 0.01) return 10;
            if (Math.abs(ratio - 1.13) < 0.01) return 13;
        }
        // Default
        return 20;
    };
    const getNetAmount = (inv: Invoice): number => {
        if (inv.netAmount !== undefined && inv.netAmount !== null) return Number(inv.netAmount);
        return Number(inv.amount) / (1 + getVatRate(inv)/100);
    };
    const getTaxAmount = (inv: Invoice): number => {
        if (inv.taxAmount !== undefined && inv.taxAmount !== null) return Number(inv.taxAmount);
        return Number(inv.amount) - getNetAmount(inv);
    };

    // ====== E/A-RECHNUNG (Einnahmen-Ausgaben-Rechnung) ======
    const eaData = useMemo(() => {
      // Jahresfilter für E/A (Zufluss-/Abflussprinzip = bezahlte Rechnungen)
      const yearInvoices = invoices.filter(inv => {
        const d = new Date(inv.paidDate || inv.date);
        return d.getFullYear() === selectedYear;
      });

      // Einnahmen (bezahlte AR)
      const einnahmenAR = yearInvoices
        .filter(i => i.type === 'outgoing' && i.status === 'Bezahlt')
        .reduce((sum, i) => sum + getNetAmount(i), 0);

      // Ausgaben nach Kategorie
      const ausgabenER = yearInvoices.filter(i => i.type === 'incoming' && i.status === 'Bezahlt');
      
      const kategorien: Record<string, number> = {};
      ausgabenER.forEach(inv => {
        const cat = inv.category || 'Sonstiges';
        kategorien[cat] = (kategorien[cat] || 0) + getNetAmount(inv);
      });

      const ausgabenGesamt = Object.values(kategorien).reduce((a, b) => a + b, 0);

      // AfA aus Anlagenverzeichnis
      const afaGesamt = assets.reduce((sum, asset) => {
        if (asset.disposalDate && new Date(asset.disposalDate).getFullYear() < selectedYear) return sum;
        const acquisitionYear = new Date(asset.acquisitionDate).getFullYear();
        if (acquisitionYear > selectedYear) return sum;
        
        if (asset.isGWG && asset.gwgYear === selectedYear) {
          return sum + asset.acquisitionCost;
        }
        
        if (asset.depreciationMethod === 'keine' || asset.category === 'grundstuecke' || asset.category === 'finanzanlagen') {
          return sum;
        }
        
        const annualAfa = (asset.acquisitionCost - (asset.residualValue || 0)) / asset.usefulLifeYears;
        const acquisitionMonth = new Date(asset.acquisitionDate).getMonth();
        
        if (acquisitionYear === selectedYear) {
          // Halbjahres-AfA im Anschaffungsjahr
          return sum + (acquisitionMonth >= 6 ? annualAfa * 0.5 : annualAfa);
        }
        
        // Prüfe ob noch Buchwert übrig
        const yearsUsed = selectedYear - acquisitionYear;
        if (yearsUsed >= asset.usefulLifeYears) return sum;
        
        return sum + annualAfa;
      }, 0);

      // Personalaufwand aus Lohnverrechnung
      const personalaufwand = payslips
        .filter(ps => new Date(ps.month + '-01').getFullYear() === selectedYear)
        .reduce((sum, ps) => sum + (ps.bruttoGehalt || 0) + (ps.dienstgeberAbgaben || 0), 0);

      const gewinnVorSteuer = einnahmenAR - ausgabenGesamt - afaGesamt - personalaufwand;

      // Steuerberechnung (vereinfacht)
      let einkommensteuer = 0;
      if (legalForm === 'einzelunternehmen' || legalForm === 'gesnbr') {
        // ESt-Tarif 2024 (vereinfacht)
        if (gewinnVorSteuer > 0) {
          if (gewinnVorSteuer <= 11693) einkommensteuer = 0;
          else if (gewinnVorSteuer <= 19134) einkommensteuer = (gewinnVorSteuer - 11693) * 0.20;
          else if (gewinnVorSteuer <= 32075) einkommensteuer = 1488 + (gewinnVorSteuer - 19134) * 0.30;
          else if (gewinnVorSteuer <= 62080) einkommensteuer = 5370 + (gewinnVorSteuer - 32075) * 0.40;
          else if (gewinnVorSteuer <= 93120) einkommensteuer = 17372 + (gewinnVorSteuer - 62080) * 0.48;
          else if (gewinnVorSteuer <= 1000000) einkommensteuer = 32271 + (gewinnVorSteuer - 93120) * 0.50;
          else einkommensteuer = 485711 + (gewinnVorSteuer - 1000000) * 0.55;
        }
      } else if (isCapitalCompany) {
        // KÖSt 2024: 23%
        einkommensteuer = Math.max(0, gewinnVorSteuer * 0.23);
      }

      return {
        einnahmenAR,
        ausgabenKategorien: kategorien,
        ausgabenGesamt,
        afaGesamt,
        personalaufwand,
        gewinnVorSteuer,
        steuer: einkommensteuer,
        gewinnNachSteuer: gewinnVorSteuer - einkommensteuer
      };
    }, [invoices, assets, payslips, selectedYear, legalForm, isCapitalCompany]);

    // ====== BILANZ ======
    const bilanzData = useMemo(() => {
      // AKTIVA
      // Anlagevermögen aus Asset Register
      const anlagevermögen: Record<string, number> = {};
      assets.forEach(asset => {
        if (asset.disposalDate && new Date(asset.disposalDate).getFullYear() < selectedYear) return;
        const acquisitionYear = new Date(asset.acquisitionDate).getFullYear();
        if (acquisitionYear > selectedYear) return;

        // Buchwert berechnen
        let buchwert = asset.acquisitionCost;
        if (asset.isGWG && asset.gwgYear && asset.gwgYear <= selectedYear) {
          buchwert = 0;
        } else if (asset.depreciationMethod === 'linear' && asset.usefulLifeYears > 0) {
          const annualAfa = (asset.acquisitionCost - (asset.residualValue || 0)) / asset.usefulLifeYears;
          let totalAfa = 0;
          for (let y = acquisitionYear; y <= selectedYear; y++) {
            if (y === acquisitionYear) {
              const month = new Date(asset.acquisitionDate).getMonth();
              totalAfa += month >= 6 ? annualAfa * 0.5 : annualAfa;
            } else {
              totalAfa += annualAfa;
            }
          }
          buchwert = Math.max(asset.residualValue || 0, asset.acquisitionCost - totalAfa);
        }

        const label = ({
          immaterielle: 'Immaterielle Vermögenswerte',
          grundstuecke: 'Grundstücke',
          gebaeude: 'Gebäude',
          maschinen: 'Maschinen & Anlagen',
          fahrzeuge: 'Fahrzeuge',
          bga: 'Betriebs- & Geschäftsausstattung',
          edv: 'EDV-Anlagen',
          finanzanlagen: 'Finanzanlagen'
        } as Record<AssetCategory, string>)[asset.category] || 'Sonstige Anlagen';

        anlagevermögen[label] = (anlagevermögen[label] || 0) + buchwert;
      });

      const anlagevermögenGesamt = Object.values(anlagevermögen).reduce((a, b) => a + b, 0);

      // Umlaufvermögen
      // Forderungen aus L&L (offene AR)
      const forderungenLL = invoices
        .filter(i => i.type === 'outgoing' && i.status !== 'Bezahlt' && i.status !== 'Entwurf')
        .filter(i => new Date(i.date).getFullYear() <= selectedYear)
        .reduce((sum, i) => sum + Number(i.amount), 0);

      const umlaufvermögen = {
        forderungenLL,
        forderungenSonstige: bilanzManual.forderungenSonstige,
        kassa: bilanzManual.kassa,
        bank: bilanzManual.bank
      };
      const umlaufvermögenGesamt = Object.values(umlaufvermögen).reduce((a, b) => a + b, 0);

      const aktivRap = bilanzManual.aktivRap;
      const aktivaGesamt = anlagevermögenGesamt + umlaufvermögenGesamt + aktivRap;

      // PASSIVA
      // Eigenkapital
      const stammkapital = bilanzManual.stammkapital;
      const gewinnvortrag = bilanzManual.gewinnvortrag;
      const jahresüberschuss = eaData.gewinnNachSteuer;
      const eigenkapitalGesamt = stammkapital + gewinnvortrag + jahresüberschuss;

      // Rückstellungen
      const rueckstellungen = bilanzManual.rueckstellungen;

      // Verbindlichkeiten
      // Verbindlichkeiten aus L&L (offene ER)
      const verbindlichkeitenLL = invoices
        .filter(i => i.type === 'incoming' && i.status !== 'Bezahlt' && i.status !== 'Entwurf')
        .filter(i => new Date(i.date).getFullYear() <= selectedYear)
        .reduce((sum, i) => sum + Number(i.amount), 0);

      const verbindlichkeiten = {
        verbindlichkeitenLL,
        verbindlichkeitenSonstige: bilanzManual.verbindlichkeitenSonstige,
        darlehen: bilanzManual.darlehen
      };
      const verbindlichkeitenGesamt = Object.values(verbindlichkeiten).reduce((a, b) => a + b, 0);

      const passivRap = bilanzManual.passivRap;
      const passivaGesamt = eigenkapitalGesamt + rueckstellungen + verbindlichkeitenGesamt + passivRap;

      const differenz = aktivaGesamt - passivaGesamt;

      return {
        anlagevermögen,
        anlagevermögenGesamt,
        umlaufvermögen,
        umlaufvermögenGesamt,
        aktivRap,
        aktivaGesamt,
        stammkapital,
        gewinnvortrag,
        jahresüberschuss,
        eigenkapitalGesamt,
        rueckstellungen,
        verbindlichkeiten,
        verbindlichkeitenGesamt,
        passivRap,
        passivaGesamt,
        differenz
      };
    }, [invoices, assets, selectedYear, bilanzManual, eaData]);

    // ====== GuV (Gewinn- und Verlustrechnung) ======
    const guvData = useMemo(() => {
      const yearInvoices = invoices.filter(inv => {
        const d = new Date(inv.date);
        return d.getFullYear() === selectedYear;
      });

      // 1. Umsatzerlöse
      const umsatzerloese = yearInvoices
        .filter(i => i.type === 'outgoing')
        .reduce((sum, i) => sum + getNetAmount(i), 0);

      // 2. Sonstige betriebliche Erträge
      const sonstigeErtraege = 0; // Könnte erweitert werden

      // 3. Materialaufwand
      const materialaufwand = yearInvoices
        .filter(i => i.type === 'incoming' && i.category === 'Material')
        .reduce((sum, i) => sum + getNetAmount(i), 0);

      // 4. Personalaufwand
      const personalaufwand = payslips
        .filter(ps => new Date(ps.month + '-01').getFullYear() === selectedYear)
        .reduce((sum, ps) => sum + (ps.bruttoGehalt || 0) + (ps.dienstgeberAbgaben || 0), 0);

      // 5. Abschreibungen (aus eaData)
      const abschreibungen = eaData.afaGesamt;

      // 6. Sonstige betriebliche Aufwendungen
      const sonstigeAufwendungen = yearInvoices
        .filter(i => i.type === 'incoming' && i.category !== 'Material')
        .reduce((sum, i) => sum + getNetAmount(i), 0);

      const betriebsergebnis = umsatzerloese + sonstigeErtraege - materialaufwand - personalaufwand - abschreibungen - sonstigeAufwendungen;

      // 7. Zinserträge / Zinsaufwendungen (vereinfacht)
      const zinsertraege = 0;
      const zinsaufwendungen = 0;

      const finanzergebnis = zinsertraege - zinsaufwendungen;

      const ergebnisVorSteuern = betriebsergebnis + finanzergebnis;

      // 8. Steuern
      const steuern = eaData.steuer;

      const jahresueberschuss = ergebnisVorSteuern - steuern;

      return {
        umsatzerloese,
        sonstigeErtraege,
        materialaufwand,
        personalaufwand,
        abschreibungen,
        sonstigeAufwendungen,
        betriebsergebnis,
        zinsertraege,
        zinsaufwendungen,
        finanzergebnis,
        ergebnisVorSteuern,
        steuern,
        jahresueberschuss
      };
    }, [invoices, payslips, selectedYear, eaData]);

    // ====== U30 DATEN BERECHNUNG ======
    const u30Data = useMemo(() => {
        // Normale Ausgangsrechnungen nach Steuersatz
        const normalOutgoing = outgoing.filter(i => !i.isIntraEU && !i.isReverseCharge);
        const out20 = normalOutgoing.filter(i => getVatRate(i) === 20);
        const out10 = normalOutgoing.filter(i => getVatRate(i) === 10);
        const out13 = normalOutgoing.filter(i => getVatRate(i) === 13);
        
        // Normale Eingangsrechnungen
        const normalIncoming = incoming.filter(i => !i.isIntraEU && !i.isReverseCharge);
        
        // EU Transaktionen
        const euIncoming = incoming.filter(i => i.isIntraEU);
        const euOutgoing = outgoing.filter(i => i.isIntraEU);
        
        // Reverse Charge
        const rcIncoming = incoming.filter(i => i.isReverseCharge);
        const rcOutgoing = outgoing.filter(i => i.isReverseCharge);

        // Berechnungen nach UStG
        // === UMSÄTZE (Ausgangsrechnungen) ===
        const kz022_bmg = out20.reduce((s, i) => s + getNetAmount(i), 0);
        const kz022_ust = out20.reduce((s, i) => s + getTaxAmount(i), 0);
        const kz029_bmg = out10.reduce((s, i) => s + getNetAmount(i), 0);
        const kz029_ust = out10.reduce((s, i) => s + getTaxAmount(i), 0);
        const kz006_bmg = out13.reduce((s, i) => s + getNetAmount(i), 0);
        const kz006_ust = out13.reduce((s, i) => s + getTaxAmount(i), 0);
        
        // KZ 000: Gesamtbetrag BMG für Lieferungen & sonstige Leistungen
        // Enthält ALLE AR inkl. RC-Umsätze (die werden in KZ 021 wieder abgezogen)
        const kz000 = kz022_bmg + kz029_bmg + kz006_bmg + rcOutgoing.reduce((s, i) => s + getNetAmount(i), 0);
        const kz001 = 0; // Eigenverbrauch
        // KZ 021: RC-Umsätze (§19 Abs.1) → Steuerschuld geht auf Empfänger über
        const kz021 = rcOutgoing.reduce((s, i) => s + getNetAmount(i), 0);
        // KZ Summe = 000 + 001 - 021
        const summe = kz000 + kz001 - kz021;
        
        // KZ 017: Innergemeinschaftliche Lieferungen (steuerfrei MIT Vorsteuerabzug)
        const kz017 = euOutgoing.reduce((s, i) => s + getNetAmount(i), 0);
        // Steuerpflichtiger Gesamtbetrag = Summe - steuerfreie Umsätze
        const steuerpflichtigGesamt = summe - kz017;
        
        // === STEUERSCHULD AUS EMPFANGENEN LEISTUNGEN ===
        // KZ 048: Bauleistungen (§19 Abs.1a) — Steuerschuld mit dem Steuersatz der Leistung
        const kz048 = rcIncoming.reduce((s, i) => {
            const rate = getVatRate(i);
            return s + getNetAmount(i) * (rate / 100);
        }, 0);
        
        // === INNERGEMEINSCHAFTLICHE ERWERBE (IGE) ===
        // KZ 070: Gesamtbetrag BMG aller IGE
        const kz070 = euIncoming.reduce((s, i) => s + getNetAmount(i), 0);
        // IGE nach Steuersätzen (KZ 072 = 20%, KZ 073 = 10%, KZ 008 = 13%)
        const euIn20 = euIncoming.filter(i => getVatRate(i) === 20);
        const euIn10 = euIncoming.filter(i => getVatRate(i) === 10);
        const euIn13 = euIncoming.filter(i => getVatRate(i) === 13);
        const kz072_bmg = euIn20.reduce((s, i) => s + getNetAmount(i), 0);
        const kz072_ust = kz072_bmg * 0.20;
        const kz073_bmg = euIn10.reduce((s, i) => s + getNetAmount(i), 0);
        const kz073_ust = kz073_bmg * 0.10;
        const kz008_bmg = euIn13.reduce((s, i) => s + getNetAmount(i), 0);
        const kz008_ust = kz008_bmg * 0.13;
        const igeSteuerpflichtig = kz072_bmg + kz073_bmg + kz008_bmg;
        const igeUstGesamt = kz072_ust + kz073_ust + kz008_ust;
        
        // === VORSTEUER (§12 UStG) ===
        // KZ 060: Gesamtbetrag der Vorsteuern aus normalen inländischen ER
        const kz060 = normalIncoming.reduce((s, i) => s + getTaxAmount(i), 0);
        // KZ 065: Vorsteuer aus IGE (= die oben berechnete IGE-USt)
        const kz065 = igeUstGesamt;
        // KZ 066: Vorsteuer aus RC §19 sonstige (nicht Bauleistungen)
        const kz066 = 0; // Nur für §19 Abs.1 zweiter Satz, 1c, 1e
        // KZ 082: Vorsteuer aus Bauleistungen (§19 Abs.1a) = Steuerschuld KZ 048
        const kz082 = kz048;
        
        // === BERECHNUNG ===
        // Gesamte USt-Schuld = AR-USt + RC-Steuerschuld + IGE-USt
        const uebertragUSt = kz022_ust + kz029_ust + kz006_ust;
        const gesamtSteuerschuld = uebertragUSt + kz048 + igeUstGesamt;
        
        // Gesamte Vorsteuer = KZ 060 + 065 + 066 + 082 + manuelle Korrekturen (KZ 061 EUSt)
        const vorsteuerGesamt = kz060 + kz065 + kz066 + kz082 + manualCorrections.kz061;
        
        // KZ 095: Zahllast (positiv) oder Gutschrift (negativ)
        // = Steuerschuld - Vorsteuer +/- Berichtigungen
        const kz095 = gesamtSteuerschuld - vorsteuerGesamt + manualCorrections.kz067 - manualCorrections.kz064;

        return {
            kz000, kz001, kz021, summe, kz017, steuerpflichtigGesamt,
            kz022_bmg, kz022_ust, kz029_bmg, kz029_ust, kz006_bmg, kz006_ust,
            kz048, kz070, kz072_bmg, kz072_ust, kz073_bmg, kz073_ust,
            kz008_bmg, kz008_ust, igeSteuerpflichtig, igeUstGesamt,
            kz060, kz065, kz066, kz082, vorsteuerGesamt, kz095,
            uebertragUSt, gesamtSteuerschuld
        };
    }, [filteredInvoices, manualCorrections]);

    // Format für PDF-Felder (österreichisches Format)
    const formatCurrency = (n: number): string => {
        if (n === 0) return '';
        return n.toFixed(2).replace('.', ',');
    };

    // ====== ORIGINAL U30 PDF BEFÜLLEN ======
    const fillU30PDF = async () => {
        setIsExporting(true);
        setExportProgress('Lade U30-Formular...');
        
        try {
            // PDF laden (aus Backend oder hochgeladenes)
            let pdfBytes: ArrayBuffer;
            if (customU30Pdf) {
                pdfBytes = customU30Pdf;
            } else {
                const pdfUrl = `${getBackendBaseUrl()}/api/u30-form`;
                console.log('Lade U30 von:', pdfUrl);
                const response = await fetch(pdfUrl);
                if (!response.ok) throw new Error(`U30-Formular nicht gefunden (${response.status})`);
                pdfBytes = await response.arrayBuffer();
            }
            
            setExportProgress('Befülle Formular...');
            const pdfDoc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
            const form = pdfDoc.getForm();
            
            // Font einbetten damit Appearance Streams generiert werden können
            const helvetica = await pdfDoc.embedFont(StandardFonts.Helvetica);
            
            // Debug: Alle verfügbaren Felder loggen
            const allFields = form.getFields();
            console.log('📋 PDF Felder gefunden:', allFields.length);
            console.log('📋 Feldnamen:', allFields.map(f => f.getName()).slice(0, 20));
            
            // Hilfsfunktion zum sicheren Setzen von Textfeldern
            const setTextField = (fieldName: string, value: string) => {
                try {
                    const field = form.getTextField(fieldName);
                    if (!value || value === '0,00' || value === '') {
                        return;
                    }
                    const maxLen = field.getMaxLength();
                    const truncated = maxLen && maxLen > 0 ? value.substring(0, maxLen) : value;
                    field.setFontSize(0); // Auto-size
                    field.defaultUpdateAppearances(helvetica);
                    field.setText(truncated);
                    console.log(`✅ ${fieldName} = "${truncated}"`);
                } catch (e) {
                    console.warn(`❌ Feld ${fieldName} nicht gefunden oder Fehler`);
                }
            };
            
            // Hilfsfunktion für Checkbox
            const setCheckbox = (fieldName: string, checked: boolean) => {
                try {
                    const cb = form.getCheckBox(fieldName);
                    if (checked) cb.check(); else cb.uncheck();
                    console.log(`✅ ${fieldName} = ${checked}`);
                } catch (e) {
                    console.warn(`❌ Checkbox ${fieldName} nicht gefunden`);
                }
            };

            // === KOPFDATEN ===
            // Steuernummer: Format "12/345/6789" → FA-Nr "12" + StNr "345/6789"
            const taxNum = (companySettings.taxNumber || '').trim();
            if (taxNum) {
                // "12/345/6789" → ["12", "345/6789"]
                const slashParts = taxNum.split('/');
                if (slashParts.length >= 2) {
                    setTextField(U30_FIELDS.steuernummer1, slashParts[0].trim());
                    setTextField(U30_FIELDS.steuernummer2, slashParts.slice(1).join('/').trim());
                } else {
                    // "12 3456789" oder "12-3456789"
                    const parts = taxNum.split(/[\s\-]+/);
                    if (parts.length >= 2) {
                        setTextField(U30_FIELDS.steuernummer1, parts[0]);
                        setTextField(U30_FIELDS.steuernummer2, parts.slice(1).join('/'));
                    } else {
                        setTextField(U30_FIELDS.steuernummer2, taxNum);
                    }
                }
            }
            
            // 3.1 Firmenname
            setTextField(U30_FIELDS.firmenname, companySettings.name || '');
            
            // 3.2-3.5 Adresse
            let street = (companySettings.street || '').trim();
            let houseNum = (companySettings.houseNumber || '').trim();
            let stiege = '';
            let tuer = '';
            
            // stairDoor parsen
            const stairDoor = (companySettings.stairDoor || '').trim();
            if (stairDoor) {
                const stMatch = stairDoor.match(/(?:Stiege|Stg\.?|St\.?)\s*(\S+)/i);
                const tMatch = stairDoor.match(/(?:Top|Tür|T\.?)\s*(\S+)/i);
                if (stMatch) stiege = stMatch[1];
                if (tMatch) tuer = tMatch[1];
                if (!stiege && !tuer) {
                    const simpleParts = stairDoor.split('/');
                    if (simpleParts.length === 2) {
                        stiege = simpleParts[0].trim();
                        tuer = simpleParts[1].trim();
                    } else {
                        stiege = stairDoor;
                    }
                }
            }
            
            // Fallback: Wenn street leer, aus address parsen
            if (!street && companySettings.address) {
                const addr = companySettings.address.trim();
                // "Musterstraße 12/2/5" oder "Musterstraße 12"
                const addrMatch = addr.match(/^(.+?)\s+(\d+\S*)$/);
                if (addrMatch) {
                    street = addrMatch[1];
                    const rest = addrMatch[2];
                    const restParts = rest.split('/');
                    houseNum = restParts[0] || '';
                    if (restParts.length >= 2 && !stiege) stiege = restParts[1];
                    if (restParts.length >= 3 && !tuer) tuer = restParts[2];
                } else {
                    street = addr;
                }
            }
            
            setTextField(U30_FIELDS.strasse, street);
            setTextField(U30_FIELDS.hausnummer, houseNum);
            if (stiege) setTextField(U30_FIELDS.stiege, stiege);
            if (tuer) setTextField(U30_FIELDS.tuernummer, tuer);
            
            // 3.7 Telefon
            setTextField(U30_FIELDS.telefon, companySettings.phone || '');
            
            // 3.8 PLZ und 3.9 ORT — GETRENNTE Felder!
            setTextField(U30_FIELDS.plz, companySettings.zip || '');
            setTextField(U30_FIELDS.ort, companySettings.city || '');
            
            // Zeitraum
            if (selectedMonth > 0) {
                setTextField(U30_FIELDS.monat, String(selectedMonth).padStart(2, '0'));
            }
            
            // Finanzamt Checkbox
            const isGrossbetriebe = companySettings.taxOffice === 'Finanzamt für Großbetriebe';
            setCheckbox(U30_FIELDS.checkboxFA, !isGrossbetriebe);
            setCheckbox(U30_FIELDS.checkboxGrossbetriebe, isGrossbetriebe);

            // === KENNZAHLEN SEITE 1 ===
            setTextField(U30_FIELDS.kz000, formatCurrency(u30Data.kz000));
            setTextField(U30_FIELDS.kz001, formatCurrency(u30Data.kz001));
            setTextField(U30_FIELDS.kz021, formatCurrency(u30Data.kz021));
            setTextField(U30_FIELDS.summe, formatCurrency(u30Data.summe));
            
            // === STEUERFREI MIT VORSTEUERABZUG ===
            setTextField(U30_FIELDS.kz017, formatCurrency(u30Data.kz017));
            
            // === STEUERPFLICHTIG GESAMT ===
            setTextField(U30_FIELDS.steuerpflichtigGesamt, formatCurrency(u30Data.steuerpflichtigGesamt));
            
            // === STEUERSÄTZE ===
            setTextField(U30_FIELDS.kz022_bmg, formatCurrency(u30Data.kz022_bmg));
            setTextField(U30_FIELDS.kz022_ust, formatCurrency(u30Data.kz022_ust));
            setTextField(U30_FIELDS.kz029_bmg, formatCurrency(u30Data.kz029_bmg));
            setTextField(U30_FIELDS.kz029_ust, formatCurrency(u30Data.kz029_ust));
            setTextField(U30_FIELDS.kz006_bmg, formatCurrency(u30Data.kz006_bmg));
            setTextField(U30_FIELDS.kz006_ust, formatCurrency(u30Data.kz006_ust));
            
            // === WEITERS ZU VERSTEUERN ===
            setTextField(U30_FIELDS.kz048, formatCurrency(u30Data.kz048));
            
            // === IGE ===
            setTextField(U30_FIELDS.kz070, formatCurrency(u30Data.kz070));
            setTextField(U30_FIELDS.igeSteuerpflichtig, formatCurrency(u30Data.igeSteuerpflichtig));
            setTextField(U30_FIELDS.kz072_bmg, formatCurrency(u30Data.kz072_bmg));
            setTextField(U30_FIELDS.kz072_ust, formatCurrency(u30Data.kz072_ust));
            setTextField(U30_FIELDS.kz073_bmg, formatCurrency(u30Data.kz073_bmg));
            setTextField(U30_FIELDS.kz073_ust, formatCurrency(u30Data.kz073_ust));
            setTextField(U30_FIELDS.kz008_bmg, formatCurrency(u30Data.kz008_bmg));
            setTextField(U30_FIELDS.kz008_ust, formatCurrency(u30Data.kz008_ust));
            
            // === VORSTEUER ===
            setTextField(U30_FIELDS.kz060, formatCurrency(u30Data.kz060));
            setTextField(U30_FIELDS.kz061, formatCurrency(manualCorrections.kz061));
            setTextField(U30_FIELDS.kz065, formatCurrency(u30Data.kz065));
            setTextField(U30_FIELDS.kz066, formatCurrency(u30Data.kz066));
            setTextField(U30_FIELDS.kz082, formatCurrency(u30Data.kz082));
            setTextField(U30_FIELDS.vorsteuerGesamt, formatCurrency(u30Data.vorsteuerGesamt));
            
            // === BERICHTIGUNGEN ===
            setTextField(U30_FIELDS.kz067, formatCurrency(manualCorrections.kz067));
            setTextField(U30_FIELDS.kz064, formatCurrency(manualCorrections.kz064));
            
            // === ERGEBNIS KZ 095 ===
            setTextField(U30_FIELDS.kz095, formatCurrency(Math.abs(u30Data.kz095)));
            // Zahllast (7.1) oder Gutschrift (7.2) Checkbox
            try {
                if (u30Data.kz095 > 0) {
                    setCheckbox('Checkbox100X', true);   // 7.1 Vorauszahlung (Zahllast)
                    setCheckbox('Checkbox100Xx', false);  // 7.2 Überschuss (Gutschrift)
                } else if (u30Data.kz095 < 0) {
                    setCheckbox('Checkbox100X', false);
                    setCheckbox('Checkbox100Xx', true);
                }
            } catch (e) { /* Checkboxen optional */ }
            
            // Datum setzen
            const today = new Date();
            setTextField(U30_FIELDS.datum, `${today.getDate().toString().padStart(2,'0')}.${(today.getMonth()+1).toString().padStart(2,'0')}.${today.getFullYear()}`);
            
            // PDF speichern
            setExportProgress('Speichere PDF...');
            
            // NICHT flatten - aber Appearances aktualisieren damit Browser/Vorschau die Werte anzeigen
            const filledPdfBytes = await pdfDoc.save({ updateFieldAppearances: true });
            
            // Download
            const blob = new Blob([filledPdfBytes], { type: 'application/pdf' });
            const monat = selectedMonth === 0 ? 'Jahr' : String(selectedMonth).padStart(2, '0');
            saveAs(blob, `U30_${selectedYear}_${monat}_ausgefuellt.pdf`);
            
        } catch (error) {
            console.error('Fehler beim Befüllen:', error);
            alert(`Fehler: ${error instanceof Error ? error.message : 'Unbekannter Fehler'}`);
        } finally {
            setIsExporting(false);
            setExportProgress('');
        }
    };

    // PDF-Upload Handler
    const handlePdfUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file && file.type === 'application/pdf') {
            const reader = new FileReader();
            reader.onload = (event) => {
                setCustomU30Pdf(event.target?.result as ArrayBuffer);
            };
            reader.readAsArrayBuffer(file);
        }
    };

    // ZIP Export
    const handleDownloadZip = async () => {
        setIsExporting(true);
        setExportProgress('Erstelle ZIP...');
        
        try {
            const zip = new JSZip();
            const folderName = `Steuerberater_${selectedYear}_${selectedMonth === 0 ? 'Jahr' : String(selectedMonth).padStart(2, '0')}`;
            const root = zip.folder(folderName);
            if (!root) throw new Error("ZIP Fehler");

            // Buchungsjournal CSV (alle Rechnungen)
            const csvRows = [
                ["Datum", "Beleg-Nr", "Typ", "Partner", "Netto", "USt%", "USt", "Brutto", "IGE", "RC"],
                ...filteredInvoices.map(inv => [
                    inv.date, inv.number, inv.type === 'incoming' ? 'ER' : 'AR',
                    (inv.supplier || inv.customer || '').replace(/;/g, ','),
                    getNetAmount(inv).toFixed(2).replace('.', ','),
                    `${getVatRate(inv)}%`,
                    getTaxAmount(inv).toFixed(2).replace('.', ','),
                    inv.amount.toFixed(2).replace('.', ','),
                    inv.isIntraEU ? 'Ja' : '', inv.isReverseCharge ? 'Ja' : ''
                ])
            ];
            root.file("Buchungsjournal.csv", "\ufeff" + csvRows.map(r => r.join(";")).join("\n"));

            // Eingangsrechnungen (ER) CSV
            const erRows = [
                ["Datum", "Beleg-Nr", "Lieferant", "Kategorie", "Netto", "USt%", "USt", "Brutto", "Status", "IGE", "RC", "Fälligkeit"],
                ...incoming.map(inv => [
                    inv.date,
                    inv.number,
                    (inv.supplier || '').replace(/;/g, ','),
                    inv.category || '',
                    getNetAmount(inv).toFixed(2).replace('.', ','),
                    `${getVatRate(inv)}%`,
                    getTaxAmount(inv).toFixed(2).replace('.', ','),
                    inv.amount.toFixed(2).replace('.', ','),
                    inv.status || '',
                    inv.isIntraEU ? 'Ja' : '',
                    inv.isReverseCharge ? 'Ja' : '',
                    inv.dueDate || ''
                ])
            ];
            root.file("Eingangsrechnungen.csv", "\ufeff" + erRows.map(r => r.join(";")).join("\n"));

            // Ausgangsrechnungen (AR) CSV
            const arRows = [
                ["Datum", "Beleg-Nr", "Kunde", "Netto", "USt%", "USt", "Brutto", "Status", "IGE", "RC", "Fälligkeit"],
                ...outgoing.map(inv => [
                    inv.date,
                    inv.number,
                    (inv.customer || '').replace(/;/g, ','),
                    getNetAmount(inv).toFixed(2).replace('.', ','),
                    `${getVatRate(inv)}%`,
                    getTaxAmount(inv).toFixed(2).replace('.', ','),
                    inv.amount.toFixed(2).replace('.', ','),
                    inv.status || '',
                    inv.isIntraEU ? 'Ja' : '',
                    inv.isReverseCharge ? 'Ja' : '',
                    inv.dueDate || ''
                ])
            ];
            root.file("Ausgangsrechnungen.csv", "\ufeff" + arRows.map(r => r.join(";")).join("\n"));

            // === PDF DATEIEN HERUNTERLADEN ===
            
            // Eingangsrechnungen PDFs
            const erFolder = root.folder("Eingangsrechnungen_PDF");
            if (erFolder) {
                setExportProgress(`Lade ${incoming.filter(i => i.fileUrl).length} ER-PDFs...`);
                let erCount = 0;
                for (const inv of incoming) {
                    if (inv.fileUrl) {
                        try {
                            const pdfUrl = getUploadUrl(inv.fileUrl);
                            const response = await fetch(pdfUrl);
                            if (response.ok) {
                                const blob = await response.blob();
                                // Sauberer Dateiname: ER_Datum_Lieferant_Nummer.pdf
                                const safeName = (inv.supplier || 'Unbekannt').replace(/[^a-zA-Z0-9äöüÄÖÜß]/g, '_').substring(0, 30);
                                const safeNumber = (inv.number || '').replace(/[^a-zA-Z0-9]/g, '_');
                                const fileName = `ER_${inv.date}_${safeName}_${safeNumber}.pdf`;
                                erFolder.file(fileName, blob);
                                erCount++;
                            }
                        } catch (e) {
                            console.warn(`PDF für ER ${inv.number} konnte nicht geladen werden:`, e);
                        }
                    }
                }
                console.log(`✅ ${erCount} ER-PDFs hinzugefügt`);
            }

            // Ausgangsrechnungen PDFs
            const arFolder = root.folder("Ausgangsrechnungen_PDF");
            if (arFolder) {
                setExportProgress(`Lade ${outgoing.filter(i => i.fileUrl).length} AR-PDFs...`);
                let arCount = 0;
                for (const inv of outgoing) {
                    if (inv.fileUrl) {
                        try {
                            const pdfUrl = getUploadUrl(inv.fileUrl);
                            const response = await fetch(pdfUrl);
                            if (response.ok) {
                                const blob = await response.blob();
                                // Sauberer Dateiname: AR_Datum_Kunde_Nummer.pdf
                                const safeName = (inv.customer || 'Unbekannt').replace(/[^a-zA-Z0-9äöüÄÖÜß]/g, '_').substring(0, 30);
                                const safeNumber = (inv.number || '').replace(/[^a-zA-Z0-9]/g, '_');
                                const fileName = `AR_${inv.date}_${safeName}_${safeNumber}.pdf`;
                                arFolder.file(fileName, blob);
                                arCount++;
                            }
                        } catch (e) {
                            console.warn(`PDF für AR ${inv.number} konnte nicht geladen werden:`, e);
                        }
                    }
                }
                console.log(`✅ ${arCount} AR-PDFs hinzugefügt`);
            }

            // U30 Kennzahlen
            root.file("U30_Kennzahlen.txt", `U30 KENNZAHLEN - ${selectedMonth === 0 ? 'Jahr' : months[selectedMonth].label} ${selectedYear}
${companySettings.name}
Steuernummer: ${companySettings.taxNumber || 'N/A'}
UID: ${companySettings.uid || 'N/A'}

KZ 000: ${u30Data.kz000.toFixed(2)}
KZ 021: ${u30Data.kz021.toFixed(2)}
KZ 017: ${u30Data.kz017.toFixed(2)}
KZ 022: BMG ${u30Data.kz022_bmg.toFixed(2)} | USt ${u30Data.kz022_ust.toFixed(2)}
KZ 029: BMG ${u30Data.kz029_bmg.toFixed(2)} | USt ${u30Data.kz029_ust.toFixed(2)}
KZ 006: BMG ${u30Data.kz006_bmg.toFixed(2)} | USt ${u30Data.kz006_ust.toFixed(2)}
KZ 048: ${u30Data.kz048.toFixed(2)}
KZ 070: ${u30Data.kz070.toFixed(2)}
KZ 072: BMG ${u30Data.kz072_bmg.toFixed(2)} | USt ${u30Data.kz072_ust.toFixed(2)}
KZ 060: ${u30Data.kz060.toFixed(2)}
KZ 065: ${u30Data.kz065.toFixed(2)}
KZ 066: ${u30Data.kz066.toFixed(2)}

KZ 095: ${u30Data.kz095 > 0 ? 'ZAHLLAST' : 'GUTSCHRIFT'} ${Math.abs(u30Data.kz095).toFixed(2)} EUR`);

            setExportProgress('Erstelle ZIP...');
            const content = await zip.generateAsync({ type: "blob" });
            saveAs(content, `${folderName}.zip`);
        } catch (e) {
            console.error(e);
            alert("Fehler beim Export");
        } finally {
            setIsExporting(false);
            setExportProgress('');
        }
    };

    const fmt = (n: number) => n.toLocaleString('de-AT', { minimumFractionDigits: 2 });

    // ====== PDF EXPORT FUNKTIONEN ======
    
    const generateEAPdf = async () => {
        try {
            const response = await fetch(`${getBackendBaseUrl()}/api/reports/ea-rechnung`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${localStorage.getItem('authToken')}`
                },
                body: JSON.stringify({
                    year: selectedYear,
                    eaData,
                    companySettings,
                    legalForm: companySettings.legalForm || 'einzelunternehmen',
                    isCapitalCompany,
                    isSmallBusiness: companySettings.isSmallBusiness || false
                })
            });
            
            if (!response.ok) throw new Error('PDF-Generierung fehlgeschlagen');
            
            const blob = await response.blob();
            saveAs(blob, `EA-Rechnung_${selectedYear}.pdf`);
        } catch (error) {
            console.error('E/A-Rechnung PDF Fehler:', error);
            alert('PDF konnte nicht erstellt werden: ' + (error as Error).message);
        }
    };

    const generateBilanzPdf = async () => {
        const pdfDoc = await PDFDocument.create();
        const page = pdfDoc.addPage([595, 842]);
        const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
        const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

        let y = 800;
        const leftMargin = 50;

        // Header
        page.drawText(companySettings.name || 'Firma', { x: leftMargin, y, font: fontBold, size: 16 });
        y -= 20;
        page.drawText(`Bilanz zum 31.12.${selectedYear}`, { x: leftMargin, y, font: fontBold, size: 14 });
        y -= 15;
        page.drawText(`nach § 224 UGB`, { x: leftMargin, y, font, size: 10, color: rgb(0.5, 0.5, 0.5) });
        y -= 40;

        // AKTIVA
        page.drawText('AKTIVA', { x: leftMargin, y, font: fontBold, size: 12, color: rgb(0.2, 0.4, 0.7) });
        y -= 25;
        page.drawText('A. Anlagevermögen', { x: leftMargin, y, font: fontBold, size: 10 });
        y -= 15;
        Object.entries(bilanzData.anlagevermögen).forEach(([label, val]) => {
            page.drawText(label, { x: leftMargin + 15, y, font, size: 9 });
            page.drawText(`€ ${fmt(val)}`, { x: 400, y, font, size: 9 });
            y -= 12;
        });
        page.drawText(`Summe Anlagevermögen: € ${fmt(bilanzData.anlagevermögenGesamt)}`, { x: leftMargin + 15, y, font: fontBold, size: 9 });
        y -= 20;

        page.drawText('B. Umlaufvermögen', { x: leftMargin, y, font: fontBold, size: 10 });
        y -= 15;
        page.drawText(`Forderungen aus L&L: € ${fmt(bilanzData.umlaufvermögen.forderungenLL)}`, { x: leftMargin + 15, y, font, size: 9 });
        y -= 12;
        page.drawText(`Kassa/Bank: € ${fmt(bilanzData.umlaufvermögen.kassa + bilanzData.umlaufvermögen.bank)}`, { x: leftMargin + 15, y, font, size: 9 });
        y -= 15;
        page.drawText(`Summe Umlaufvermögen: € ${fmt(bilanzData.umlaufvermögenGesamt)}`, { x: leftMargin + 15, y, font: fontBold, size: 9 });
        y -= 25;
        
        page.drawLine({ start: { x: leftMargin, y: y + 5 }, end: { x: 545, y: y + 5 }, thickness: 1.5 });
        page.drawText(`SUMME AKTIVA: € ${fmt(bilanzData.aktivaGesamt)}`, { x: leftMargin, y, font: fontBold, size: 11 });
        y -= 40;

        // PASSIVA
        page.drawText('PASSIVA', { x: leftMargin, y, font: fontBold, size: 12, color: rgb(0.2, 0.6, 0.3) });
        y -= 25;
        page.drawText('A. Eigenkapital', { x: leftMargin, y, font: fontBold, size: 10 });
        y -= 15;
        page.drawText(`Stammkapital: € ${fmt(bilanzData.stammkapital)}`, { x: leftMargin + 15, y, font, size: 9 });
        y -= 12;
        page.drawText(`Gewinnvortrag: € ${fmt(bilanzData.gewinnvortrag)}`, { x: leftMargin + 15, y, font, size: 9 });
        y -= 12;
        page.drawText(`Jahresüberschuss: € ${fmt(bilanzData.jahresüberschuss)}`, { x: leftMargin + 15, y, font, size: 9 });
        y -= 15;
        page.drawText(`Summe Eigenkapital: € ${fmt(bilanzData.eigenkapitalGesamt)}`, { x: leftMargin + 15, y, font: fontBold, size: 9 });
        y -= 20;

        page.drawText('B. Rückstellungen', { x: leftMargin, y, font: fontBold, size: 10 });
        y -= 15;
        page.drawText(`€ ${fmt(bilanzData.rueckstellungen)}`, { x: leftMargin + 15, y, font, size: 9 });
        y -= 20;

        page.drawText('C. Verbindlichkeiten', { x: leftMargin, y, font: fontBold, size: 10 });
        y -= 15;
        page.drawText(`Verbindlichkeiten aus L&L: € ${fmt(bilanzData.verbindlichkeiten.verbindlichkeitenLL)}`, { x: leftMargin + 15, y, font, size: 9 });
        y -= 12;
        page.drawText(`Darlehen: € ${fmt(bilanzData.verbindlichkeiten.darlehen)}`, { x: leftMargin + 15, y, font, size: 9 });
        y -= 15;
        page.drawText(`Summe Verbindlichkeiten: € ${fmt(bilanzData.verbindlichkeitenGesamt)}`, { x: leftMargin + 15, y, font: fontBold, size: 9 });
        y -= 25;

        page.drawLine({ start: { x: leftMargin, y: y + 5 }, end: { x: 545, y: y + 5 }, thickness: 1.5 });
        page.drawText(`SUMME PASSIVA: € ${fmt(bilanzData.passivaGesamt)}`, { x: leftMargin, y, font: fontBold, size: 11 });

        const pdfBytes = await pdfDoc.save();
        saveAs(new Blob([pdfBytes], { type: 'application/pdf' }), `Bilanz_${selectedYear}.pdf`);
    };

    const generateGuVPdf = async () => {
        const pdfDoc = await PDFDocument.create();
        const page = pdfDoc.addPage([595, 842]);
        const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
        const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

        let y = 800;
        const leftMargin = 50;

        // Header
        page.drawText(companySettings.name || 'Firma', { x: leftMargin, y, font: fontBold, size: 16 });
        y -= 20;
        page.drawText(`Gewinn- und Verlustrechnung ${selectedYear}`, { x: leftMargin, y, font: fontBold, size: 14 });
        y -= 15;
        page.drawText(`Gesamtkostenverfahren nach § 231 UGB`, { x: leftMargin, y, font, size: 10, color: rgb(0.5, 0.5, 0.5) });
        y -= 40;

        const rows = [
            { label: '1. Umsatzerlöse', value: guvData.umsatzerloese, bold: false },
            { label: '2. Sonstige betriebliche Erträge', value: guvData.sonstigeErtraege, bold: false },
            { label: '3. Materialaufwand', value: -guvData.materialaufwand, bold: false },
            { label: '4. Personalaufwand', value: -guvData.personalaufwand, bold: false },
            { label: '5. Abschreibungen', value: -guvData.abschreibungen, bold: false },
            { label: '6. Sonstige betriebliche Aufwendungen', value: -guvData.sonstigeAufwendungen, bold: false },
            { label: '= Betriebsergebnis (EBIT)', value: guvData.betriebsergebnis, bold: true },
            { label: '7. Finanzergebnis', value: guvData.finanzergebnis, bold: false },
            { label: '= Ergebnis vor Steuern (EBT)', value: guvData.ergebnisVorSteuern, bold: true },
            { label: '9. Steuern vom Einkommen', value: -guvData.steuern, bold: false },
            { label: '= Jahresüberschuss/-fehlbetrag', value: guvData.jahresueberschuss, bold: true },
        ];

        rows.forEach(row => {
            const f = row.bold ? fontBold : font;
            const size = row.bold ? 11 : 10;
            page.drawText(row.label, { x: leftMargin, y, font: f, size });
            const valueStr = row.value < 0 ? `- € ${fmt(Math.abs(row.value))}` : `€ ${fmt(row.value)}`;
            page.drawText(valueStr, { x: 420, y, font: f, size });
            y -= row.bold ? 25 : 18;
        });

        const pdfBytes = await pdfDoc.save();
        saveAs(new Blob([pdfBytes], { type: 'application/pdf' }), `GuV_${selectedYear}.pdf`);
    };

    return (
        <div className="space-y-6 animate-fade-in">
            {/* Header */}
            <div className="flex justify-between items-center">
                <div>
                    <h1 className="text-2xl font-bold text-slate-800">Steuerberater & UVA</h1>
                    <p className="text-sm text-slate-500">U30 Umsatzsteuervoranmeldung - Offizielles Formular automatisch befüllen</p>
                </div>
            </div>

            {/* Zeitraum Auswahl */}
            <div className="bg-white p-4 rounded-xl shadow-sm border border-slate-200">
                <div className="flex flex-wrap gap-4 items-end">
                    <div>
                        <label className="block text-xs font-bold text-slate-600 mb-1">Jahr</label>
                        <div className="flex gap-1">
                            {years.map(y => (
                                <button key={y} onClick={() => setSelectedYear(y)}
                                    className={`px-3 py-1.5 rounded text-sm font-medium transition-all ${selectedYear === y ? 'bg-slate-800 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>
                                    {y}
                                </button>
                            ))}
                        </div>
                    </div>
                    <div className="flex-1">
                        <label className="block text-xs font-bold text-slate-600 mb-1">Monat / Zeitraum</label>
                        <div className="flex flex-wrap gap-1">
                            {months.map(m => (
                                <button key={m.val} onClick={() => setSelectedMonth(m.val)}
                                    className={`px-2 py-1.5 rounded text-xs font-medium transition-all ${selectedMonth === m.val ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>
                                    {m.label}
                                </button>
                            ))}
                        </div>
                    </div>
                </div>
            </div>

            {/* Tabs */}
            <div className="flex gap-2 border-b border-slate-200 overflow-x-auto pb-px">
                {[
                    { id: 'overview', label: 'Übersicht', icon: Euro },
                    { id: 'ea', label: isSmallBusiness ? 'E/A-Rechnung' : 'E/A-Rechnung', icon: Calculator },
                    ...(needsBilanz ? [
                      { id: 'bilanz', label: 'Bilanz', icon: Scale },
                      { id: 'guv', label: 'GuV', icon: TrendingUp },
                    ] : []),
                    { id: 'u30', label: 'UVA / U30', icon: FileText },
                    { id: 'export', label: 'Export', icon: Download },
                ].map(tab => (
                    <button key={tab.id} onClick={() => setActiveTab(tab.id as any)}
                        className={`px-4 py-2 flex items-center gap-2 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${activeTab === tab.id ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-500 hover:text-slate-700'}`}>
                        <tab.icon className="w-4 h-4" />
                        {tab.label}
                    </button>
                ))}
            </div>

            {/* Tab Content */}
            <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-6">
                
                {/* ÜBERSICHT TAB */}
                {activeTab === 'overview' && (
                    <div className="space-y-6">
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                            <div className="p-4 bg-slate-50 rounded-lg">
                                <span className="text-xs text-slate-500 font-bold">EINGANGSRECHNUNGEN</span>
                                <p className="text-2xl font-bold text-slate-800">{incoming.length}</p>
                                <p className="text-sm text-red-600">€ {fmt(incoming.reduce((s, i) => s + i.amount, 0))}</p>
                            </div>
                            <div className="p-4 bg-slate-50 rounded-lg">
                                <span className="text-xs text-slate-500 font-bold">AUSGANGSRECHNUNGEN</span>
                                <p className="text-2xl font-bold text-slate-800">{outgoing.length}</p>
                                <p className="text-sm text-green-600">€ {fmt(outgoing.reduce((s, i) => s + i.amount, 0))}</p>
                            </div>
                            <div className="p-4 bg-blue-50 rounded-lg border border-blue-200">
                                <span className="text-xs text-blue-700 font-bold flex items-center"><Globe className="w-3 h-3 mr-1" />EU-TRANS.</span>
                                <p className="text-2xl font-bold text-blue-800">{filteredInvoices.filter(i => i.isIntraEU).length}</p>
                            </div>
                            <div className="p-4 bg-orange-50 rounded-lg border border-orange-200">
                                <span className="text-xs text-orange-700 font-bold flex items-center"><HardHat className="w-3 h-3 mr-1" />REVERSE CHARGE</span>
                                <p className="text-2xl font-bold text-orange-800">{filteredInvoices.filter(i => i.isReverseCharge).length}</p>
                            </div>
                        </div>

                        {/* Ergebnis */}
                        <div className={`p-6 rounded-xl border-2 ${u30Data.kz095 > 0 ? 'bg-red-50 border-red-300' : 'bg-green-50 border-green-300'}`}>
                            <div className="flex items-center justify-between">
                                <div>
                                    <h3 className="font-bold text-lg flex items-center">
                                        <Landmark className="w-6 h-6 mr-2" />
                                        UVA Ergebnis - {selectedMonth === 0 ? 'Gesamtjahr' : months[selectedMonth].label} {selectedYear}
                                    </h3>
                                    <p className="text-sm text-slate-600 mt-1">
                                        USt: € {fmt(u30Data.gesamtSteuerschuld)} | VSt: € {fmt(u30Data.vorsteuerGesamt)}
                                    </p>
                                </div>
                                <div className="text-right">
                                    <span className={`text-xs font-bold ${u30Data.kz095 > 0 ? 'text-red-700' : 'text-green-700'}`}>
                                        KZ 095 - {u30Data.kz095 > 0 ? 'ZAHLLAST' : 'GUTSCHRIFT'}
                                    </span>
                                    <p className={`text-3xl font-bold ${u30Data.kz095 > 0 ? 'text-red-700' : 'text-green-700'}`}>
                                        € {fmt(Math.abs(u30Data.kz095))}
                                    </p>
                                </div>
                            </div>
                        </div>

                        {/* Schnell-Export Button */}
                        <button onClick={fillU30PDF} disabled={isExporting || !companySettings.taxNumber}
                            className="w-full py-4 bg-gradient-to-r from-blue-600 to-blue-700 text-white rounded-xl font-bold text-lg hover:from-blue-700 hover:to-blue-800 disabled:from-slate-300 disabled:to-slate-400 flex items-center justify-center gap-3 shadow-lg">
                            {isExporting ? (
                                <><Loader2 className="w-6 h-6 animate-spin" /> {exportProgress}</>
                            ) : (
                                <><FileDown className="w-6 h-6" /> U30 Formular ausgefüllt herunterladen</>
                            )}
                        </button>
                        {!companySettings.taxNumber && (
                            <p className="text-center text-amber-600 text-sm">
                                ⚠️ Bitte Steuernummer in den Firmeneinstellungen hinterlegen
                            </p>
                        )}
                    </div>
                )}

                {/* E/A-RECHNUNG TAB */}
                {activeTab === 'ea' && (
                    <div className="space-y-6">
                        <div className="flex items-center justify-between">
                            <div>
                                <h3 className="text-lg font-bold text-slate-800">Einnahmen-Ausgaben-Rechnung {selectedYear}</h3>
                                <p className="text-sm text-slate-500">
                                    {isSmallBusiness && <span className="text-green-600 font-medium">Kleinunternehmerregelung aktiv • </span>}
                                    Rechtsform: {({
                                      einzelunternehmen: 'Einzelunternehmen',
                                      gmbh: 'GmbH',
                                      kg: 'KG',
                                      og: 'OG',
                                      ag: 'AG',
                                      gesnbr: 'GesbR',
                                      verein: 'Verein'
                                    } as Record<string, string>)[legalForm] || legalForm}
                                </p>
                            </div>
                            <button
                                onClick={() => generateEAPdf()}
                                className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 flex items-center"
                            >
                                <Download className="w-4 h-4 mr-2" /> PDF Export
                            </button>
                        </div>

                        {/* Einnahmen */}
                        <div className="bg-green-50 p-4 rounded-lg border border-green-200">
                            <h4 className="font-bold text-green-800 flex items-center mb-3">
                                <TrendingUp className="w-5 h-5 mr-2" /> Betriebseinnahmen
                            </h4>
                            <div className="space-y-2">
                                <div className="flex justify-between py-1">
                                    <span className="text-slate-600">Erlöse aus Ausgangsrechnungen (bezahlt)</span>
                                    <span className="font-mono font-bold text-green-700">€ {fmt(eaData.einnahmenAR)}</span>
                                </div>
                                <div className="border-t border-green-300 pt-2 flex justify-between font-bold">
                                    <span>Summe Einnahmen</span>
                                    <span className="text-green-800 text-lg">€ {fmt(eaData.einnahmenAR)}</span>
                                </div>
                            </div>
                        </div>

                        {/* Ausgaben */}
                        <div className="bg-red-50 p-4 rounded-lg border border-red-200">
                            <h4 className="font-bold text-red-800 flex items-center mb-3">
                                <TrendingDown className="w-5 h-5 mr-2" /> Betriebsausgaben
                            </h4>
                            <div className="space-y-2">
                                {Object.entries(eaData.ausgabenKategorien).map(([cat, val]) => (
                                    <div key={cat} className="flex justify-between py-1">
                                        <span className="text-slate-600">{cat}</span>
                                        <span className="font-mono text-red-700">€ {fmt(val)}</span>
                                    </div>
                                ))}
                                {eaData.afaGesamt > 0 && (
                                    <div className="flex justify-between py-1 bg-orange-100 px-2 rounded">
                                        <span className="text-slate-600 flex items-center">
                                            <Package className="w-4 h-4 mr-1" /> Abschreibungen (AfA)
                                        </span>
                                        <span className="font-mono text-orange-700">€ {fmt(eaData.afaGesamt)}</span>
                                    </div>
                                )}
                                {eaData.personalaufwand > 0 && (
                                    <div className="flex justify-between py-1 bg-purple-100 px-2 rounded">
                                        <span className="text-slate-600 flex items-center">
                                            <Users className="w-4 h-4 mr-1" /> Personalaufwand
                                        </span>
                                        <span className="font-mono text-purple-700">€ {fmt(eaData.personalaufwand)}</span>
                                    </div>
                                )}
                                <div className="border-t border-red-300 pt-2 flex justify-between font-bold">
                                    <span>Summe Ausgaben</span>
                                    <span className="text-red-800 text-lg">€ {fmt(eaData.ausgabenGesamt + eaData.afaGesamt + eaData.personalaufwand)}</span>
                                </div>
                            </div>
                        </div>

                        {/* Ergebnis */}
                        <div className={`p-4 rounded-lg border-2 ${eaData.gewinnVorSteuer >= 0 ? 'bg-emerald-50 border-emerald-300' : 'bg-red-50 border-red-300'}`}>
                            <div className="space-y-2">
                                <div className="flex justify-between py-1">
                                    <span className="font-bold">Gewinn/Verlust vor Steuern</span>
                                    <span className={`font-mono text-xl font-bold ${eaData.gewinnVorSteuer >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                                        € {fmt(eaData.gewinnVorSteuer)}
                                    </span>
                                </div>
                                <div className="flex justify-between py-1 text-slate-600">
                                    <span>{isCapitalCompany ? 'KÖSt (23%)' : 'ESt (Tarif)'}</span>
                                    <span className="font-mono text-red-600">- € {fmt(eaData.steuer)}</span>
                                </div>
                                <div className="border-t-2 pt-2 flex justify-between font-bold text-lg">
                                    <span>Gewinn/Verlust nach Steuern</span>
                                    <span className={eaData.gewinnNachSteuer >= 0 ? 'text-emerald-800' : 'text-red-800'}>
                                        € {fmt(eaData.gewinnNachSteuer)}
                                    </span>
                                </div>
                            </div>
                        </div>
                    </div>
                )}

                {/* BILANZ TAB */}
                {activeTab === 'bilanz' && needsBilanz && (
                    <div className="space-y-6">
                        <div className="flex items-center justify-between">
                            <div>
                                <h3 className="text-lg font-bold text-slate-800">Bilanz zum 31.12.{selectedYear}</h3>
                                <p className="text-sm text-slate-500">{companySettings.name} • {({
                                  gmbh: 'Gesellschaft mit beschränkter Haftung',
                                  ag: 'Aktiengesellschaft'
                                } as Record<string, string>)[legalForm]}</p>
                            </div>
                            <button
                                onClick={() => generateBilanzPdf()}
                                className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 flex items-center"
                            >
                                <Download className="w-4 h-4 mr-2" /> PDF Export
                            </button>
                        </div>

                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                            {/* AKTIVA */}
                            <div className="bg-blue-50 p-4 rounded-lg border border-blue-200">
                                <h4 className="font-bold text-blue-800 text-lg mb-4 border-b border-blue-300 pb-2">AKTIVA</h4>
                                
                                <div className="space-y-4">
                                    {/* Anlagevermögen */}
                                    <div>
                                        <h5 className="font-bold text-slate-700 text-sm mb-2">A. Anlagevermögen</h5>
                                        <div className="space-y-1 ml-4">
                                            {Object.entries(bilanzData.anlagevermögen).map(([label, val]) => (
                                                <div key={label} className="flex justify-between text-sm">
                                                    <span className="text-slate-600">{label}</span>
                                                    <span className="font-mono">{fmt(val)}</span>
                                                </div>
                                            ))}
                                            <div className="flex justify-between font-medium pt-1 border-t border-blue-200">
                                                <span>Summe Anlagevermögen</span>
                                                <span className="font-mono">{fmt(bilanzData.anlagevermögenGesamt)}</span>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Umlaufvermögen */}
                                    <div>
                                        <h5 className="font-bold text-slate-700 text-sm mb-2">B. Umlaufvermögen</h5>
                                        <div className="space-y-1 ml-4">
                                            <div className="flex justify-between text-sm">
                                                <span className="text-slate-600">Forderungen aus L&L</span>
                                                <span className="font-mono">{fmt(bilanzData.umlaufvermögen.forderungenLL)}</span>
                                            </div>
                                            <div className="flex justify-between text-sm items-center">
                                                <span className="text-slate-600">Sonstige Forderungen</span>
                                                <input type="number" className="w-24 text-right font-mono border rounded px-1 text-sm"
                                                    value={bilanzManual.forderungenSonstige || ''} 
                                                    onChange={e => setBilanzManual({...bilanzManual, forderungenSonstige: parseFloat(e.target.value) || 0})} />
                                            </div>
                                            <div className="flex justify-between text-sm items-center">
                                                <span className="text-slate-600">Kassa</span>
                                                <input type="number" className="w-24 text-right font-mono border rounded px-1 text-sm"
                                                    value={bilanzManual.kassa || ''} 
                                                    onChange={e => setBilanzManual({...bilanzManual, kassa: parseFloat(e.target.value) || 0})} />
                                            </div>
                                            <div className="flex justify-between text-sm items-center">
                                                <span className="text-slate-600">Bank</span>
                                                <input type="number" className="w-24 text-right font-mono border rounded px-1 text-sm"
                                                    value={bilanzManual.bank || ''} 
                                                    onChange={e => setBilanzManual({...bilanzManual, bank: parseFloat(e.target.value) || 0})} />
                                            </div>
                                            <div className="flex justify-between font-medium pt-1 border-t border-blue-200">
                                                <span>Summe Umlaufvermögen</span>
                                                <span className="font-mono">{fmt(bilanzData.umlaufvermögenGesamt)}</span>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Aktive RAP */}
                                    <div className="flex justify-between text-sm items-center ml-4">
                                        <span className="font-bold text-slate-700">C. Aktive RAP</span>
                                        <input type="number" className="w-24 text-right font-mono border rounded px-1 text-sm"
                                            value={bilanzManual.aktivRap || ''} 
                                            onChange={e => setBilanzManual({...bilanzManual, aktivRap: parseFloat(e.target.value) || 0})} />
                                    </div>

                                    <div className="border-t-2 border-blue-400 pt-2 flex justify-between font-bold text-lg">
                                        <span>SUMME AKTIVA</span>
                                        <span className="font-mono text-blue-800">{fmt(bilanzData.aktivaGesamt)}</span>
                                    </div>
                                </div>
                            </div>

                            {/* PASSIVA */}
                            <div className="bg-green-50 p-4 rounded-lg border border-green-200">
                                <h4 className="font-bold text-green-800 text-lg mb-4 border-b border-green-300 pb-2">PASSIVA</h4>
                                
                                <div className="space-y-4">
                                    {/* Eigenkapital */}
                                    <div>
                                        <h5 className="font-bold text-slate-700 text-sm mb-2">A. Eigenkapital</h5>
                                        <div className="space-y-1 ml-4">
                                            <div className="flex justify-between text-sm items-center">
                                                <span className="text-slate-600">{legalForm === 'ag' ? 'Grundkapital' : 'Stammkapital'}</span>
                                                <input type="number" className="w-24 text-right font-mono border rounded px-1 text-sm"
                                                    value={bilanzManual.stammkapital || ''} 
                                                    onChange={e => setBilanzManual({...bilanzManual, stammkapital: parseFloat(e.target.value) || 0})} />
                                            </div>
                                            <div className="flex justify-between text-sm items-center">
                                                <span className="text-slate-600">Gewinnvortrag</span>
                                                <input type="number" className="w-24 text-right font-mono border rounded px-1 text-sm"
                                                    value={bilanzManual.gewinnvortrag || ''} 
                                                    onChange={e => setBilanzManual({...bilanzManual, gewinnvortrag: parseFloat(e.target.value) || 0})} />
                                            </div>
                                            <div className="flex justify-between text-sm">
                                                <span className="text-slate-600">Jahresüberschuss</span>
                                                <span className={`font-mono ${bilanzData.jahresüberschuss >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                                                    {fmt(bilanzData.jahresüberschuss)}
                                                </span>
                                            </div>
                                            <div className="flex justify-between font-medium pt-1 border-t border-green-200">
                                                <span>Summe Eigenkapital</span>
                                                <span className="font-mono">{fmt(bilanzData.eigenkapitalGesamt)}</span>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Rückstellungen */}
                                    <div className="flex justify-between text-sm items-center ml-4">
                                        <span className="font-bold text-slate-700">B. Rückstellungen</span>
                                        <input type="number" className="w-24 text-right font-mono border rounded px-1 text-sm"
                                            value={bilanzManual.rueckstellungen || ''} 
                                            onChange={e => setBilanzManual({...bilanzManual, rueckstellungen: parseFloat(e.target.value) || 0})} />
                                    </div>

                                    {/* Verbindlichkeiten */}
                                    <div>
                                        <h5 className="font-bold text-slate-700 text-sm mb-2">C. Verbindlichkeiten</h5>
                                        <div className="space-y-1 ml-4">
                                            <div className="flex justify-between text-sm">
                                                <span className="text-slate-600">Verbindlichkeiten aus L&L</span>
                                                <span className="font-mono">{fmt(bilanzData.verbindlichkeiten.verbindlichkeitenLL)}</span>
                                            </div>
                                            <div className="flex justify-between text-sm items-center">
                                                <span className="text-slate-600">Sonstige Verbindlichkeiten</span>
                                                <input type="number" className="w-24 text-right font-mono border rounded px-1 text-sm"
                                                    value={bilanzManual.verbindlichkeitenSonstige || ''} 
                                                    onChange={e => setBilanzManual({...bilanzManual, verbindlichkeitenSonstige: parseFloat(e.target.value) || 0})} />
                                            </div>
                                            <div className="flex justify-between text-sm items-center">
                                                <span className="text-slate-600">Darlehen</span>
                                                <input type="number" className="w-24 text-right font-mono border rounded px-1 text-sm"
                                                    value={bilanzManual.darlehen || ''} 
                                                    onChange={e => setBilanzManual({...bilanzManual, darlehen: parseFloat(e.target.value) || 0})} />
                                            </div>
                                            <div className="flex justify-between font-medium pt-1 border-t border-green-200">
                                                <span>Summe Verbindlichkeiten</span>
                                                <span className="font-mono">{fmt(bilanzData.verbindlichkeitenGesamt)}</span>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Passive RAP */}
                                    <div className="flex justify-between text-sm items-center ml-4">
                                        <span className="font-bold text-slate-700">D. Passive RAP</span>
                                        <input type="number" className="w-24 text-right font-mono border rounded px-1 text-sm"
                                            value={bilanzManual.passivRap || ''} 
                                            onChange={e => setBilanzManual({...bilanzManual, passivRap: parseFloat(e.target.value) || 0})} />
                                    </div>

                                    <div className="border-t-2 border-green-400 pt-2 flex justify-between font-bold text-lg">
                                        <span>SUMME PASSIVA</span>
                                        <span className="font-mono text-green-800">{fmt(bilanzData.passivaGesamt)}</span>
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* Bilanz-Differenz Warnung */}
                        {Math.abs(bilanzData.differenz) > 0.01 && (
                            <div className="bg-red-100 p-4 rounded-lg border border-red-300 flex items-center">
                                <AlertCircle className="w-5 h-5 text-red-600 mr-3" />
                                <div>
                                    <span className="font-bold text-red-700">Bilanz nicht ausgeglichen!</span>
                                    <span className="ml-2 text-red-600">Differenz: € {fmt(bilanzData.differenz)}</span>
                                </div>
                            </div>
                        )}
                    </div>
                )}

                {/* GuV TAB */}
                {activeTab === 'guv' && needsBilanz && (
                    <div className="space-y-6">
                        <div className="flex items-center justify-between">
                            <div>
                                <h3 className="text-lg font-bold text-slate-800">Gewinn- und Verlustrechnung {selectedYear}</h3>
                                <p className="text-sm text-slate-500">Gesamtkostenverfahren nach § 231 UGB</p>
                            </div>
                            <button
                                onClick={() => generateGuVPdf()}
                                className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 flex items-center"
                            >
                                <Download className="w-4 h-4 mr-2" /> PDF Export
                            </button>
                        </div>

                        <div className="bg-white border rounded-lg overflow-hidden">
                            <table className="w-full text-sm">
                                <thead className="bg-slate-100">
                                    <tr>
                                        <th className="px-4 py-3 text-left font-bold text-slate-700">Position</th>
                                        <th className="px-4 py-3 text-right font-bold text-slate-700">EUR</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    <tr className="hover:bg-slate-50">
                                        <td className="px-4 py-2">1. Umsatzerlöse</td>
                                        <td className="px-4 py-2 text-right font-mono text-green-600">{fmt(guvData.umsatzerloese)}</td>
                                    </tr>
                                    <tr className="hover:bg-slate-50">
                                        <td className="px-4 py-2">2. Sonstige betriebliche Erträge</td>
                                        <td className="px-4 py-2 text-right font-mono">{fmt(guvData.sonstigeErtraege)}</td>
                                    </tr>
                                    <tr className="hover:bg-slate-50">
                                        <td className="px-4 py-2">3. Materialaufwand</td>
                                        <td className="px-4 py-2 text-right font-mono text-red-600">-{fmt(guvData.materialaufwand)}</td>
                                    </tr>
                                    <tr className="hover:bg-slate-50">
                                        <td className="px-4 py-2">4. Personalaufwand</td>
                                        <td className="px-4 py-2 text-right font-mono text-red-600">-{fmt(guvData.personalaufwand)}</td>
                                    </tr>
                                    <tr className="hover:bg-slate-50">
                                        <td className="px-4 py-2">5. Abschreibungen</td>
                                        <td className="px-4 py-2 text-right font-mono text-red-600">-{fmt(guvData.abschreibungen)}</td>
                                    </tr>
                                    <tr className="hover:bg-slate-50">
                                        <td className="px-4 py-2">6. Sonstige betriebliche Aufwendungen</td>
                                        <td className="px-4 py-2 text-right font-mono text-red-600">-{fmt(guvData.sonstigeAufwendungen)}</td>
                                    </tr>
                                    <tr className="bg-blue-50 font-bold">
                                        <td className="px-4 py-2">= Betriebsergebnis (EBIT)</td>
                                        <td className={`px-4 py-2 text-right font-mono ${guvData.betriebsergebnis >= 0 ? 'text-green-700' : 'text-red-700'}`}>
                                            {fmt(guvData.betriebsergebnis)}
                                        </td>
                                    </tr>
                                    <tr className="hover:bg-slate-50">
                                        <td className="px-4 py-2">7. Zinserträge</td>
                                        <td className="px-4 py-2 text-right font-mono">{fmt(guvData.zinsertraege)}</td>
                                    </tr>
                                    <tr className="hover:bg-slate-50">
                                        <td className="px-4 py-2">8. Zinsaufwendungen</td>
                                        <td className="px-4 py-2 text-right font-mono text-red-600">-{fmt(guvData.zinsaufwendungen)}</td>
                                    </tr>
                                    <tr className="bg-slate-100">
                                        <td className="px-4 py-2 font-medium">= Finanzergebnis</td>
                                        <td className="px-4 py-2 text-right font-mono">{fmt(guvData.finanzergebnis)}</td>
                                    </tr>
                                    <tr className="bg-yellow-50 font-bold">
                                        <td className="px-4 py-2">= Ergebnis vor Steuern (EBT)</td>
                                        <td className={`px-4 py-2 text-right font-mono ${guvData.ergebnisVorSteuern >= 0 ? 'text-green-700' : 'text-red-700'}`}>
                                            {fmt(guvData.ergebnisVorSteuern)}
                                        </td>
                                    </tr>
                                    <tr className="hover:bg-slate-50">
                                        <td className="px-4 py-2">9. Steuern vom Einkommen (KÖSt 23%)</td>
                                        <td className="px-4 py-2 text-right font-mono text-red-600">-{fmt(guvData.steuern)}</td>
                                    </tr>
                                    <tr className="bg-emerald-100 font-bold text-lg">
                                        <td className="px-4 py-3">= Jahresüberschuss/-fehlbetrag</td>
                                        <td className={`px-4 py-3 text-right font-mono ${guvData.jahresueberschuss >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                                            {fmt(guvData.jahresueberschuss)}
                                        </td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>
                    </div>
                )}

                {/* U30 KENNZAHLEN TAB */}
                {activeTab === 'u30' && (
                    <div className="space-y-4">
                        <div className="overflow-x-auto">
                            <table className="w-full text-sm">
                                <thead className="bg-slate-100">
                                    <tr>
                                        <th className="px-3 py-2 text-left font-bold">KZ</th>
                                        <th className="px-3 py-2 text-left font-bold">Bezeichnung</th>
                                        <th className="px-3 py-2 text-right font-bold">Betrag (EUR)</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    <tr className="bg-slate-50"><td colSpan={3} className="px-3 py-2 font-bold text-slate-700">Lieferungen und Leistungen</td></tr>
                                    <tr><td className="px-3 py-1 font-mono">000</td><td>Gesamtbetrag Bemessungsgrundlagen</td><td className="text-right font-mono">{fmt(u30Data.kz000)}</td></tr>
                                    <tr><td className="px-3 py-1 font-mono">021</td><td>Reverse Charge Abzug</td><td className="text-right font-mono text-red-600">-{fmt(u30Data.kz021)}</td></tr>
                                    <tr><td className="px-3 py-1 font-mono">017</td><td>Innergemeinschaftliche Lieferungen</td><td className="text-right font-mono">-{fmt(u30Data.kz017)}</td></tr>
                                    
                                    <tr className="bg-blue-50"><td colSpan={3} className="px-3 py-2 font-bold text-blue-700">Zu versteuern mit:</td></tr>
                                    <tr><td className="px-3 py-1 font-mono">022</td><td>20% Normalsteuersatz</td><td className="text-right font-mono">{fmt(u30Data.kz022_bmg)} → {fmt(u30Data.kz022_ust)}</td></tr>
                                    <tr><td className="px-3 py-1 font-mono">029</td><td>10% ermäßigt</td><td className="text-right font-mono">{fmt(u30Data.kz029_bmg)} → {fmt(u30Data.kz029_ust)}</td></tr>
                                    <tr><td className="px-3 py-1 font-mono">006</td><td>13% ermäßigt</td><td className="text-right font-mono">{fmt(u30Data.kz006_bmg)} → {fmt(u30Data.kz006_ust)}</td></tr>
                                    
                                    <tr className="bg-orange-50"><td colSpan={3} className="px-3 py-2 font-bold text-orange-700">Weiters zu versteuern:</td></tr>
                                    <tr><td className="px-3 py-1 font-mono">048</td><td>Steuerschuld §19 Abs.1a (Bauleistungen)</td><td className="text-right font-mono">{fmt(u30Data.kz048)}</td></tr>
                                    
                                    <tr className="bg-purple-50"><td colSpan={3} className="px-3 py-2 font-bold text-purple-700">Innergemeinschaftliche Erwerbe</td></tr>
                                    <tr><td className="px-3 py-1 font-mono">070</td><td>IGE Bemessungsgrundlage</td><td className="text-right font-mono">{fmt(u30Data.kz070)}</td></tr>
                                    <tr><td className="px-3 py-1 font-mono">072</td><td>20% IGE</td><td className="text-right font-mono">{fmt(u30Data.kz072_bmg)} → {fmt(u30Data.kz072_ust)}</td></tr>
                                    
                                    <tr className="bg-green-50"><td colSpan={3} className="px-3 py-2 font-bold text-green-700">Vorsteuer</td></tr>
                                    <tr><td className="px-3 py-1 font-mono">060</td><td>Gesamtbetrag Vorsteuern</td><td className="text-right font-mono">{fmt(u30Data.kz060)}</td></tr>
                                    <tr><td className="px-3 py-1 font-mono">065</td><td>Vorsteuer IGE</td><td className="text-right font-mono">{fmt(u30Data.kz065)}</td></tr>
                                    <tr><td className="px-3 py-1 font-mono">066</td><td>Vorsteuer Reverse Charge</td><td className="text-right font-mono">{fmt(u30Data.kz066)}</td></tr>
                                    
                                    <tr className={`font-bold ${u30Data.kz095 > 0 ? 'bg-red-100' : 'bg-green-100'}`}>
                                        <td className="px-3 py-2 font-mono">095</td>
                                        <td>{u30Data.kz095 > 0 ? 'VORAUSZAHLUNG' : 'GUTSCHRIFT'}</td>
                                        <td className={`text-right font-mono text-lg ${u30Data.kz095 > 0 ? 'text-red-700' : 'text-green-700'}`}>
                                            {fmt(Math.abs(u30Data.kz095))}
                                        </td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>

                        {/* Manuelle Korrekturen */}
                        <div className="mt-6 p-4 bg-yellow-50 rounded-lg border border-yellow-200">
                            <h4 className="font-bold text-yellow-800 mb-3 flex items-center">
                                <RefreshCw className="w-4 h-4 mr-2" /> Manuelle Korrekturen
                            </h4>
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                <div>
                                    <label className="block text-xs font-bold text-slate-600 mb-1">KZ 061 - EUSt Zollamt</label>
                                    <input type="number" step="0.01" value={manualCorrections.kz061}
                                        onChange={e => setManualCorrections(p => ({...p, kz061: parseFloat(e.target.value) || 0}))}
                                        className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-slate-600 mb-1">KZ 067 - + Berichtigung §16</label>
                                    <input type="number" step="0.01" value={manualCorrections.kz067}
                                        onChange={e => setManualCorrections(p => ({...p, kz067: parseFloat(e.target.value) || 0}))}
                                        className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-slate-600 mb-1">KZ 064 - - Fahrzeuglieferer</label>
                                    <input type="number" step="0.01" value={manualCorrections.kz064}
                                        onChange={e => setManualCorrections(p => ({...p, kz064: parseFloat(e.target.value) || 0}))}
                                        className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                                </div>
                            </div>
                        </div>
                    </div>
                )}

                {/* EXPORT TAB */}
                {activeTab === 'export' && (
                    <div className="space-y-6">
                        {/* Haupt-Export: Offizielles U30 */}
                        <div className="p-6 bg-gradient-to-br from-blue-50 to-indigo-50 rounded-xl border-2 border-blue-200">
                            <div className="flex items-center gap-3 mb-4">
                                <div className="p-3 bg-blue-600 rounded-lg">
                                    <FileDown className="w-8 h-8 text-white" />
                                </div>
                                <div>
                                    <h3 className="font-bold text-xl text-blue-900">Offizielles U30 Formular</h3>
                                    <p className="text-sm text-blue-700">Automatisch ausgefüllt - Abschickfertig!</p>
                                </div>
                            </div>
                            <p className="text-sm text-blue-800 mb-4">
                                Das offizielle BMF-Formular U30 wird mit allen berechneten Kennzahlen befüllt. 
                                Sie können das PDF direkt an das Finanzamt senden oder über FinanzOnline hochladen.
                            </p>
                            
                            {/* Optional: Eigenes U30 hochladen */}
                            <div className="mb-4 p-3 bg-white/50 rounded-lg">
                                <label className="block text-xs font-bold text-slate-600 mb-2">
                                    Optional: Eigenes U30-Formular hochladen
                                </label>
                                <input 
                                    ref={fileInputRef}
                                    type="file" 
                                    accept=".pdf" 
                                    onChange={handlePdfUpload}
                                    className="text-sm"
                                />
                                {customU30Pdf && (
                                    <span className="ml-2 text-green-600 text-sm">✓ Eigenes PDF geladen</span>
                                )}
                            </div>
                            
                            <button onClick={fillU30PDF} disabled={isExporting || !companySettings.taxNumber}
                                className="w-full py-4 bg-blue-600 text-white rounded-lg font-bold text-lg hover:bg-blue-700 disabled:bg-slate-300 flex items-center justify-center gap-3">
                                {isExporting ? (
                                    <><Loader2 className="w-6 h-6 animate-spin" /> {exportProgress}</>
                                ) : (
                                    <><Printer className="w-6 h-6" /> U30 ausgefüllt herunterladen</>
                                )}
                            </button>
                            
                            {!companySettings.taxNumber && (
                                <p className="text-center text-amber-600 text-sm mt-2">
                                    ⚠️ Bitte zuerst Steuernummer in System → Firmeneinstellungen hinterlegen
                                </p>
                            )}
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                            {/* ZIP Export */}
                            <div className="p-6 bg-slate-50 rounded-xl border border-slate-200">
                                <div className="flex items-center gap-3 mb-4">
                                    <div className="p-3 bg-slate-700 rounded-lg">
                                        <FileArchive className="w-6 h-6 text-white" />
                                    </div>
                                    <div>
                                        <h3 className="font-bold text-slate-900">Komplettpaket (ZIP)</h3>
                                        <p className="text-sm text-slate-600">Für den Steuerberater</p>
                                    </div>
                                </div>
                                <p className="text-sm text-slate-700 mb-4">
                                    Enthält: Buchungsjournal (CSV), Kennzahlen (TXT)
                                </p>
                                <button onClick={handleDownloadZip} disabled={isExporting}
                                    className="w-full py-3 bg-slate-800 text-white rounded-lg font-bold hover:bg-slate-900 disabled:bg-slate-300 flex items-center justify-center gap-2">
                                    <FileArchive className="w-5 h-5" /> ZIP herunterladen
                                </button>
                            </div>

                            {/* Info */}
                            <div className="p-6 bg-amber-50 rounded-xl border border-amber-200">
                                <h4 className="font-bold text-amber-800 mb-3 flex items-center">
                                    <Info className="w-5 h-5 mr-2" /> Hinweis
                                </h4>
                                <p className="text-sm text-amber-700">
                                    Das ausgefüllte U30-Formular kann direkt beim Finanzamt eingereicht oder 
                                    über <a href="https://finanzonline.bmf.gv.at" target="_blank" rel="noopener noreferrer" 
                                    className="underline font-medium">FinanzOnline</a> elektronisch übermittelt werden.
                                </p>
                            </div>
                        </div>

                        {filteredInvoices.length === 0 && (
                            <div className="text-center p-8 text-slate-400">
                                <AlertCircle className="w-12 h-12 mx-auto mb-2" />
                                <p>Keine Belege für den gewählten Zeitraum vorhanden.</p>
                            </div>
                        )}

                        {filteredInvoices.length > 0 && (
                            <div className="text-center text-green-600 flex items-center justify-center gap-2">
                                <CheckCircle className="w-5 h-5" />
                                <span className="font-medium">{filteredInvoices.length} Belege verarbeitet</span>
                            </div>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
};

export default TaxConsultant;
