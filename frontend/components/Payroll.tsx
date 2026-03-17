import React, { useState, useEffect, useRef } from 'react';
import { Employee, Payslip, EmploymentType, TaxClass, PayslipType, CostCenter } from '../types';
import { 
    Users, Plus, Search, Edit, Trash2, X, Save, Upload, FileText, 
    Euro, Calendar, Building2, Clock, UserCheck, UserX, Download,
    ChevronRight, Eye, AlertCircle, CheckCircle, Briefcase, CreditCard,
    FileUp, Sparkles, Calculator, Receipt, FileCheck, FileX, FilePlus2,
    Printer, FileSpreadsheet, Table
} from 'lucide-react';
import { getApiUrl, authFetch, getUploadUrl } from '../services/apiService';
import { generateEmployeeListPDF, EmployeeForPDF } from '../services/pdfService';

interface PayrollProps {
    employees: Employee[];
    payslips: Payslip[];
    costCenters: CostCenter[];
    companySettings: any;
    onAddEmployee: (employee: Employee) => void;
    onUpdateEmployee: (employee: Employee) => void;
    onDeleteEmployee: (id: string) => void;
    onAddPayslip: (payslip: Payslip) => void;
    onUpdatePayslip: (payslip: Payslip) => void;
    onDeletePayslip: (id: string) => void;
    prefix?: string;
}

// ============================================
// ÖSTERREICHISCHE LOHNVERRECHNUNG 2024/2025
// ============================================

// Höchstbeitragsgrundlage SV 2024
const SV_HOECHSTBEITRAGSGRUNDLAGE = 6060; // € monatlich
const SV_GERINGFUEGIGKEITSGRENZE = 518.44; // € monatlich 2024

// SV-Sätze 2024 - Normale Angestellte
const SV_RATES_NORMAL = {
    employee: {
        krankenversicherung: 3.87,
        pensionsversicherung: 10.25,
        arbeitslosenversicherung: 3.00,
        arbeiterkammerumlage: 0.50,
        wohnbaufoerderung: 0.50,
        total: 18.12
    },
    employer: {
        krankenversicherung: 3.78,
        pensionsversicherung: 12.55,
        arbeitslosenversicherung: 3.00,
        unfallversicherung: 1.10,
        iesg: 0.20,
        wohnbaufoerderung: 0.50,
        total: 21.13
    },
    other: {
        db: 3.70,           // Dienstgeberbeitrag
        dz: 0.38,           // DZ Wien (variiert nach Bundesland)
        kommunalsteuer: 3.00,
        mvk: 1.53           // MVK/Betriebliche Vorsorge
    }
};

// SV-Sätze 2024 - BUAK-pflichtige Arbeiter (Bau)
const SV_RATES_BUAK = {
    employee: {
        krankenversicherung: 3.87,
        pensionsversicherung: 10.25,
        arbeitslosenversicherung: 3.00,
        arbeiterkammerumlage: 0.50,
        wohnbaufoerderung: 0.50,
        total: 18.12
    },
    employer: {
        krankenversicherung: 3.78,
        pensionsversicherung: 12.55,
        arbeitslosenversicherung: 3.00,
        unfallversicherung: 1.10,
        iesg: 0.20,
        wohnbaufoerderung: 0.50,
        total: 21.13
    },
    buak: {
        urlaubszuschlag: 11.70,      // BUAK Urlaubszuschlag (DG)
        abfertigung: 1.53,           // BUAK Abfertigung (ersetzt MVK)
        winterbau: 0.70,             // Winterbauförderung
        schlechtwetter: 0.70,        // Schlechtwetterentschädigung
        total: 14.63                 // Gesamt BUAK-Zuschläge DG
    },
    other: {
        db: 3.70,
        dz: 0.38,
        kommunalsteuer: 3.00
    }
};

// DZ-Sätze nach Bundesland 2024
const DZ_RATES: Record<string, number> = {
    'wien': 0.38,
    'niederoesterreich': 0.39,
    'oberoesterreich': 0.36,
    'salzburg': 0.39,
    'tirol': 0.41,
    'vorarlberg': 0.39,
    'kaernten': 0.39,
    'steiermark': 0.37,
    'burgenland': 0.41
};

// Lohnsteuertarif 2024 Österreich
const LOHNSTEUER_STUFEN_2024 = [
    { bis: 12816, prozent: 0, abzug: 0 },
    { bis: 20818, prozent: 20, abzug: 2563.20 },
    { bis: 34513, prozent: 30, abzug: 4644.60 },
    { bis: 66612, prozent: 40, abzug: 8096.20 },
    { bis: 99266, prozent: 48, abzug: 13424.76 },
    { bis: 1000000, prozent: 50, abzug: 15409.96 },
    { bis: Infinity, prozent: 55, abzug: 65409.96 }
];

// Absetzbeträge 2024
const ABSETZBETRAEGE = {
    verkehrsabsetzbetrag: 463,           // € pro Jahr
    zuschlag_verkehr: 752,               // Zuschlag bei niedrigem Einkommen
    pensionistenabsetzbetrag: 954,       // Für Pensionisten
    avab_basis: 520,                     // Alleinverdienerabsetzbetrag Basis
    avab_1kind: 669,                     // mit 1 Kind
    avab_2kinder: 889,                   // mit 2 Kindern
    avab_pro_kind: 220,                  // für jedes weitere Kind
    kindermehrbetrag: 60,                // pro Kind für Geringverdiener
    // Familienbonus Plus (monatlich)
    familienbonus_0_18: 166.68,          // pro Kind unter 18
    familienbonus_18_plus: 58.34         // pro Kind über 18 in Ausbildung
};

// Pendlerpauschale 2024 (monatlich)
const PENDLERPAUSCHALE = {
    klein: { ab20km: 58, ab40km: 113, ab60km: 168 },
    gross: { ab2km: 31, ab20km: 123, ab40km: 214, ab60km: 306 }
};

// ============================================
// BERECHNUNGSFUNKTIONEN
// ============================================

interface LohnberechnungInput {
    bruttoGehalt: number;
    ueberstunden50: number;
    ueberstunden100: number;
    zulagen: number;
    sachbezuege: number;
    taxClass: TaxClass;
    childrenCount: number;
    childrenUnder18: number;
    childrenOver18InEducation: number;
    pendlerpauschale: number;
    pendlereuro: number;
    freibetrag: number;
    isBuak: boolean;
    bundesland?: string;
    sonderzahlung?: boolean;  // 13./14. Gehalt
}

interface LohnberechnungResult {
    // Brutto
    bruttoGehalt: number;
    ueberstunden50Betrag: number;
    ueberstunden100Betrag: number;
    zulagen: number;
    sachbezuege: number;
    bruttoGesamt: number;
    
    // SV Dienstnehmer
    svBasis: number;
    svDN: number;
    svDNDetails: {
        krankenversicherung: number;
        pensionsversicherung: number;
        arbeitslosenversicherung: number;
        arbeiterkammerumlage: number;
        wohnbaufoerderung: number;
    };
    
    // Lohnsteuer
    lohnsteuerBasis: number;
    lohnsteuerBrutto: number;
    absetzbetraege: number;
    familienbonus: number;
    pendlerpauschale: number;
    pendlereuro: number;
    freibetrag: number;
    lohnsteuer: number;
    
    // Netto
    nettoGehalt: number;
    
    // SV Dienstgeber
    svDG: number;
    svDGDetails: {
        krankenversicherung: number;
        pensionsversicherung: number;
        arbeitslosenversicherung: number;
        unfallversicherung: number;
        iesg: number;
        wohnbaufoerderung: number;
    };
    
    // Lohnnebenkosten DG
    db: number;
    dz: number;
    kommunalsteuer: number;
    mvk: number;
    
    // BUAK (falls zutreffend)
    buakUrlaubszuschlag: number;
    buakAbfertigung: number;
    buakWinterbau: number;
    buakSchlechtwetter: number;
    buakGesamt: number;
    
    // Gesamtkosten
    lohnnebenkostenGesamt: number;
    gesamtkostenDG: number;
}

const berechneLohnzettel = (input: LohnberechnungInput): LohnberechnungResult => {
    const rates = input.isBuak ? SV_RATES_BUAK : SV_RATES_NORMAL;
    const dzRate = DZ_RATES[input.bundesland || 'wien'] || 0.38;
    
    // 1. BRUTTO BERECHNUNG
    const stundensatz = input.bruttoGehalt / 167; // Durchschnitt Monatsstunden
    const ueberstunden50Betrag = input.ueberstunden50 * stundensatz * 1.5;
    const ueberstunden100Betrag = input.ueberstunden100 * stundensatz * 2.0;
    const bruttoGesamt = input.bruttoGehalt + ueberstunden50Betrag + ueberstunden100Betrag + input.zulagen + input.sachbezuege;
    
    // 2. SV DIENSTNEHMER
    // Höchstbeitragsgrundlage beachten
    const svBasis = Math.min(bruttoGesamt, SV_HOECHSTBEITRAGSGRUNDLAGE);
    
    const svDNDetails = {
        krankenversicherung: svBasis * rates.employee.krankenversicherung / 100,
        pensionsversicherung: svBasis * rates.employee.pensionsversicherung / 100,
        arbeitslosenversicherung: svBasis * rates.employee.arbeitslosenversicherung / 100,
        arbeiterkammerumlage: svBasis * rates.employee.arbeiterkammerumlage / 100,
        wohnbaufoerderung: svBasis * rates.employee.wohnbaufoerderung / 100
    };
    const svDN = Object.values(svDNDetails).reduce((a, b) => a + b, 0);
    
    // 3. LOHNSTEUER BERECHNUNG
    // Jahresbasis für Steuertarif (x14 wegen 13./14. Gehalt)
    const jahresBrutto = bruttoGesamt * 14;
    const jahresSV = svDN * 14;
    const lohnsteuerBasis = jahresBrutto - jahresSV;
    
    // Lohnsteuertarif anwenden
    let jahresSteuer = 0;
    for (const stufe of LOHNSTEUER_STUFEN_2024) {
        if (lohnsteuerBasis <= stufe.bis) {
            jahresSteuer = (lohnsteuerBasis * stufe.prozent / 100) - stufe.abzug;
            break;
        }
    }
    
    // Absetzbeträge (Jahreswerte)
    let absetzbetraege = ABSETZBETRAEGE.verkehrsabsetzbetrag;
    
    // AVAB/AEAB
    if (input.taxClass === TaxClass.AVAB || input.taxClass === TaxClass.AEAB) {
        if (input.childrenCount === 0) absetzbetraege += ABSETZBETRAEGE.avab_basis;
        else if (input.childrenCount === 1) absetzbetraege += ABSETZBETRAEGE.avab_1kind;
        else if (input.childrenCount === 2) absetzbetraege += ABSETZBETRAEGE.avab_2kinder;
        else absetzbetraege += ABSETZBETRAEGE.avab_2kinder + (input.childrenCount - 2) * ABSETZBETRAEGE.avab_pro_kind;
    }
    
    // Familienbonus Plus (monatlich berechnen)
    const familienbonus = (input.childrenUnder18 || 0) * ABSETZBETRAEGE.familienbonus_0_18 +
                          (input.childrenOver18InEducation || 0) * ABSETZBETRAEGE.familienbonus_18_plus;
    
    // Freibetrag (monatlich)
    const freibetragMonatlich = (input.freibetrag || 0) / 12;
    
    // Finale Lohnsteuer (monatlich)
    const steuerVorAbzuege = Math.max(0, jahresSteuer) / 12;
    const lohnsteuer = Math.max(0, steuerVorAbzuege - (absetzbetraege / 12) - familienbonus - freibetragMonatlich);
    
    // 4. NETTO
    const nettoGehalt = bruttoGesamt - svDN - lohnsteuer + (input.pendlereuro || 0);
    
    // 5. SV DIENSTGEBER
    const svDGDetails = {
        krankenversicherung: svBasis * rates.employer.krankenversicherung / 100,
        pensionsversicherung: svBasis * rates.employer.pensionsversicherung / 100,
        arbeitslosenversicherung: svBasis * rates.employer.arbeitslosenversicherung / 100,
        unfallversicherung: svBasis * rates.employer.unfallversicherung / 100,
        iesg: svBasis * rates.employer.iesg / 100,
        wohnbaufoerderung: svBasis * rates.employer.wohnbaufoerderung / 100
    };
    const svDG = Object.values(svDGDetails).reduce((a, b) => a + b, 0);
    
    // 6. LOHNNEBENKOSTEN DG
    const db = bruttoGesamt * rates.other.db / 100;
    const dz = bruttoGesamt * dzRate / 100;
    const kommunalsteuer = bruttoGesamt * rates.other.kommunalsteuer / 100;
    
    // MVK oder BUAK-Abfertigung
    let mvk = 0;
    let buakUrlaubszuschlag = 0;
    let buakAbfertigung = 0;
    let buakWinterbau = 0;
    let buakSchlechtwetter = 0;
    let buakGesamt = 0;
    
    if (input.isBuak) {
        // BUAK-Beiträge statt MVK
        buakUrlaubszuschlag = bruttoGesamt * SV_RATES_BUAK.buak.urlaubszuschlag / 100;
        buakAbfertigung = bruttoGesamt * SV_RATES_BUAK.buak.abfertigung / 100;
        buakWinterbau = bruttoGesamt * SV_RATES_BUAK.buak.winterbau / 100;
        buakSchlechtwetter = bruttoGesamt * SV_RATES_BUAK.buak.schlechtwetter / 100;
        buakGesamt = buakUrlaubszuschlag + buakAbfertigung + buakWinterbau + buakSchlechtwetter;
    } else {
        // Normale MVK
        mvk = bruttoGesamt * SV_RATES_NORMAL.other.mvk / 100;
    }
    
    // 7. GESAMTKOSTEN
    const lohnnebenkostenGesamt = svDG + db + dz + kommunalsteuer + mvk + buakGesamt;
    const gesamtkostenDG = bruttoGesamt + lohnnebenkostenGesamt;
    
    return {
        bruttoGehalt: input.bruttoGehalt,
        ueberstunden50Betrag,
        ueberstunden100Betrag,
        zulagen: input.zulagen,
        sachbezuege: input.sachbezuege,
        bruttoGesamt,
        svBasis,
        svDN,
        svDNDetails,
        lohnsteuerBasis,
        lohnsteuerBrutto: steuerVorAbzuege,
        absetzbetraege: absetzbetraege / 12,
        familienbonus,
        pendlerpauschale: input.pendlerpauschale,
        pendlereuro: input.pendlereuro,
        freibetrag: freibetragMonatlich,
        lohnsteuer,
        nettoGehalt,
        svDG,
        svDGDetails,
        db,
        dz,
        kommunalsteuer,
        mvk,
        buakUrlaubszuschlag,
        buakAbfertigung,
        buakWinterbau,
        buakSchlechtwetter,
        buakGesamt,
        lohnnebenkostenGesamt,
        gesamtkostenDG
    };
};

// Legacy-Funktion für Kompatibilität
const SV_RATES = SV_RATES_NORMAL;

const calculateIncomeTax = (yearlyGross: number, taxClass: TaxClass, childrenCount: number): number => {
    const result = berechneLohnzettel({
        bruttoGehalt: yearlyGross / 14,
        ueberstunden50: 0,
        ueberstunden100: 0,
        zulagen: 0,
        sachbezuege: 0,
        taxClass,
        childrenCount,
        childrenUnder18: 0,
        childrenOver18InEducation: 0,
        pendlerpauschale: 0,
        pendlereuro: 0,
        freibetrag: 0,
        isBuak: false
    });
    return result.lohnsteuer;
};

const Payroll: React.FC<PayrollProps> = ({ 
    employees, payslips, costCenters, companySettings,
    onAddEmployee, onUpdateEmployee, onDeleteEmployee,
    onAddPayslip, onUpdatePayslip, onDeletePayslip,
    prefix = 'nexgen_'
}) => {
    // Helper für API URLs mit Prefix
    const appendPrefix = (url: string) => {
        const separator = url.includes('?') ? '&' : '?';
        return `${url}${separator}prefix=${encodeURIComponent(prefix)}`;
    };

    // View State
    const [activeTab, setActiveTab] = useState<'employees' | 'payslips' | 'payments' | 'import'>('employees');
    const [searchQuery, setSearchQuery] = useState('');
    const [selectedPaymentYear, setSelectedPaymentYear] = useState(new Date().getFullYear());
    const [selectedPaymentMonth, setSelectedPaymentMonth] = useState(new Date().getMonth() + 1);
    
    // Payment tracking - Zahlungsstatus für Abgaben
    interface PaymentStatus {
        id: string;
        year: number;
        month: number;
        type: 'sv_oegk' | 'lohnsteuer' | 'db_dz' | 'kommunalsteuer' | 'mvk' | 'netto';
        amount: number;
        paidAt?: string;
        costCenterId?: string;
    }
    const [paymentStatuses, setPaymentStatuses] = useState<PaymentStatus[]>([]);
    
    // Employee Modal State
    const [showEmployeeModal, setShowEmployeeModal] = useState(false);
    const [editingEmployee, setEditingEmployee] = useState<Employee | null>(null);
    const [employeeForm, setEmployeeForm] = useState<Partial<Employee>>({
        employmentType: EmploymentType.FULLTIME,
        taxClass: TaxClass.SINGLE,
        weeklyHours: 38.5,
        childrenCount: 0,
        isActive: true
    });
    
    // Dienstvertrag State
    const [showContractModal, setShowContractModal] = useState(false);
    const [contractEmployee, setContractEmployee] = useState<Employee | null>(null);
    const [generatingContract, setGeneratingContract] = useState(false);
    const [uploadingContract, setUploadingContract] = useState(false);
    const contractInputRef = useRef<HTMLInputElement>(null);
    
    // Payslip Modal State
    const [showPayslipModal, setShowPayslipModal] = useState(false);
    const [selectedEmployee, setSelectedEmployee] = useState<Employee | null>(null);
    const [payslipForm, setPayslipForm] = useState<Partial<Payslip>>({
        month: new Date().getMonth() + 1,
        year: new Date().getFullYear(),
        type: PayslipType.REGULAR,
        source: 'created',
        overtime50: 0,
        overtime100: 0,
        bonuses: 0,
        benefits: 0,
        otherDeductions: 0,
        bookedToProject: false
    });
    
    // Import State
    const [importFile, setImportFile] = useState<File | null>(null);
    const [importPreview, setImportPreview] = useState<any>(null);
    const [isAnalyzing, setIsAnalyzing] = useState(false);
    const [isDragging, setIsDragging] = useState(false);
    const fileInputRef = useRef<HTMLInputElement>(null);
    
    // Detail View
    const [selectedPayslip, setSelectedPayslip] = useState<Payslip | null>(null);

    // ===== HELPER FUNCTIONS =====
    
    const formatCurrency = (amount: number) => {
        return new Intl.NumberFormat('de-AT', { style: 'currency', currency: 'EUR' }).format(amount);
    };
    
    const getEmploymentTypeLabel = (type: EmploymentType) => {
        const labels = {
            [EmploymentType.FULLTIME]: 'Vollzeit',
            [EmploymentType.PARTTIME]: 'Teilzeit',
            [EmploymentType.MARGINAL]: 'Geringfügig',
            [EmploymentType.FREELANCE]: 'Freier DN'
        };
        return labels[type] || type;
    };
    
    const getTaxClassLabel = (tc: TaxClass) => {
        const labels = {
            [TaxClass.SINGLE]: 'Ledig',
            [TaxClass.AVAB]: 'AVAB',
            [TaxClass.AEAB]: 'AEAB'
        };
        return labels[tc] || tc;
    };

    const activeEmployees = employees.filter(e => e.isActive);
    const inactiveEmployees = employees.filter(e => !e.isActive);

    // ===== PAYMENT AGGREGATION =====
    
    // Berechne monatliche Abgaben aus allen Payslips
    const getMonthlyPayments = (year: number, month: number) => {
        const monthPayslips = payslips.filter(p => p.year === year && p.month === month);
        
        if (monthPayslips.length === 0) return null;
        
        // Summen berechnen
        const totals = monthPayslips.reduce((acc, p) => ({
            svEmployee: acc.svEmployee + (p.svEmployee || 0),
            svEmployer: acc.svEmployer + (p.svEmployer || 0),
            incomeTax: acc.incomeTax + (p.incomeTax || 0),
            db: acc.db + (p.db || 0),
            dz: acc.dz + (p.dz || 0),
            kommunalsteuer: acc.kommunalsteuer + (p.kommunalsteuer || 0),
            mvk: acc.mvk + (p.mvk || 0),
            netSalary: acc.netSalary + (p.netSalary || 0),
            totalGross: acc.totalGross + (p.totalGross || 0)
        }), { svEmployee: 0, svEmployer: 0, incomeTax: 0, db: 0, dz: 0, kommunalsteuer: 0, mvk: 0, netSalary: 0, totalGross: 0 });
        
        return {
            employeeCount: monthPayslips.length,
            sv_oegk: totals.svEmployee + totals.svEmployer, // SV gesamt an ÖGK
            lohnsteuer: totals.incomeTax,
            db_dz: totals.db + totals.dz,
            kommunalsteuer: totals.kommunalsteuer,
            mvk: totals.mvk,
            netto: totals.netSalary,
            brutto: totals.totalGross
        };
    };

    // Payment-Status holen oder default erstellen
    const getPaymentStatus = (year: number, month: number, type: string) => {
        return paymentStatuses.find(p => p.year === year && p.month === month && p.type === type);
    };

    // Payment-Status aktualisieren
    const updatePaymentStatus = async (year: number, month: number, type: string, paidAt?: string, costCenterId?: string) => {
        const existing = paymentStatuses.find(p => p.year === year && p.month === month && p.type === type);
        const payments = getMonthlyPayments(year, month);
        if (!payments) return;
        
        const amounts: Record<string, number> = {
            sv_oegk: payments.sv_oegk,
            lohnsteuer: payments.lohnsteuer,
            db_dz: payments.db_dz,
            kommunalsteuer: payments.kommunalsteuer,
            mvk: payments.mvk,
            netto: payments.netto
        };
        
        if (existing) {
            const updated = { ...existing, paidAt, costCenterId };
            setPaymentStatuses(paymentStatuses.map(p => 
                p.year === year && p.month === month && p.type === type ? updated : p
            ));
            // Speichern
            try {
                await authFetch(appendPrefix(`${getApiUrl()}/payroll-payments/${existing.id}`), {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(updated)
                });
            } catch (err) { console.error('Payment update failed:', err); }
        } else {
            const newStatus: PaymentStatus = {
                id: `pp-${year}-${month}-${type}`,
                year, month, 
                type: type as any,
                amount: amounts[type] || 0,
                paidAt,
                costCenterId
            };
            setPaymentStatuses([...paymentStatuses, newStatus]);
            // Speichern
            try {
                await authFetch(`${getApiUrl()}/payroll-payments`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(newStatus)
                });
            } catch (err) { console.error('Payment create failed:', err); }
        }
    };

    // Payment-Status laden beim Start
    useEffect(() => {
        const loadPaymentStatuses = async () => {
            try {
                const response = await authFetch(appendPrefix(`${getApiUrl()}/payroll-payments`));
                if (response.ok) {
                    const data = await response.json();
                    setPaymentStatuses(data);
                }
            } catch (err) { console.error('Fehler beim Laden der Zahlungsstatus:', err); }
        };
        loadPaymentStatuses();
    }, []);

    // Filter employees
    const filteredEmployees = employees.filter(e => {
        const query = searchQuery.toLowerCase();
        return e.firstName.toLowerCase().includes(query) ||
               e.lastName.toLowerCase().includes(query) ||
               e.svNumber?.includes(query);
    });

    // ===== EMPLOYEE CRUD =====
    
    const handleSaveEmployee = () => {
        if (!employeeForm.firstName || !employeeForm.lastName || !employeeForm.svNumber) {
            alert('Bitte Vorname, Nachname und SV-Nummer angeben.');
            return;
        }
        
        if (editingEmployee) {
            onUpdateEmployee({ ...editingEmployee, ...employeeForm } as Employee);
        } else {
            const newEmployee: Employee = {
                id: `emp-${Date.now()}`,
                ...employeeForm,
                createdAt: new Date().toISOString()
            } as Employee;
            onAddEmployee(newEmployee);
        }
        
        setShowEmployeeModal(false);
        setEditingEmployee(null);
        resetEmployeeForm();
    };
    
    const resetEmployeeForm = () => {
        setEmployeeForm({
            employmentType: EmploymentType.FULLTIME,
            taxClass: TaxClass.SINGLE,
            weeklyHours: 38.5,
            childrenCount: 0,
            isActive: true
        });
    };
    
    const openEditEmployee = (employee: Employee) => {
        setEditingEmployee(employee);
        setEmployeeForm(employee);
        setShowEmployeeModal(true);
    };

    // ===== PAYSLIP CALCULATION =====
    
    const calculatePayslip = (employee: Employee, form: Partial<Payslip>): Partial<Payslip> => {
        // Verwende die vollständige Lohnberechnung
        const result = berechneLohnzettel({
            bruttoGehalt: employee.monthlyGross || 0,
            ueberstunden50: form.overtime50 || 0,
            ueberstunden100: form.overtime100 || 0,
            zulagen: form.bonuses || 0,
            sachbezuege: form.benefits || 0,
            taxClass: employee.taxClass,
            childrenCount: employee.childrenCount || 0,
            childrenUnder18: employee.childrenUnder18 || 0,
            childrenOver18InEducation: employee.childrenOver18InEducation || 0,
            pendlerpauschale: employee.pendlerPauschale || 0,
            pendlereuro: employee.pendlerEuro || 0,
            freibetrag: employee.freibetrag || 0,
            isBuak: employee.isBuak || false,
            bundesland: employee.bundesland || 'wien'
        });
        
        return {
            ...form,
            grossSalary: result.bruttoGehalt,
            overtime50: result.ueberstunden50Betrag,
            overtime100: result.ueberstunden100Betrag,
            bonuses: result.zulagen,
            benefits: result.sachbezuege,
            totalGross: result.bruttoGesamt,
            svEmployee: result.svDN,
            incomeTax: result.lohnsteuer,
            otherDeductions: form.otherDeductions || 0,
            netSalary: result.nettoGehalt - (form.otherDeductions || 0),
            svEmployer: result.svDG,
            db: result.db,
            dz: result.dz,
            kommunalsteuer: result.kommunalsteuer,
            mvk: result.mvk,
            // BUAK-spezifisch
            buakUrlaubszuschlag: result.buakUrlaubszuschlag,
            buakAbfertigung: result.buakAbfertigung,
            buakWinterbau: result.buakWinterbau,
            buakSchlechtwetter: result.buakSchlechtwetter,
            buakGesamt: result.buakGesamt,
            totalEmployerCost: result.lohnnebenkostenGesamt,
            totalCost: result.gesamtkostenDG
        };
    };

    // Detaillierte Berechnung für Anzeige
    const getDetailedCalculation = (employee: Employee, form: Partial<Payslip>): LohnberechnungResult => {
        return berechneLohnzettel({
            bruttoGehalt: employee.monthlyGross || 0,
            ueberstunden50: form.overtime50 || 0,
            ueberstunden100: form.overtime100 || 0,
            zulagen: form.bonuses || 0,
            sachbezuege: form.benefits || 0,
            taxClass: employee.taxClass,
            childrenCount: employee.childrenCount || 0,
            childrenUnder18: employee.childrenUnder18 || 0,
            childrenOver18InEducation: employee.childrenOver18InEducation || 0,
            pendlerpauschale: employee.pendlerPauschale || 0,
            pendlereuro: employee.pendlerEuro || 0,
            freibetrag: employee.freibetrag || 0,
            isBuak: employee.isBuak || false,
            bundesland: employee.bundesland || 'wien'
        });
    };

    // ===== EXPORT FUNKTIONEN =====

    // Berechne Lohnnebenkosten für einen Mitarbeiter
    const calculateEmployerCosts = (employee: Employee) => {
        const brutto = employee.monthlyGross || 0;
        const isBuak = employee.isBuak || false;
        
        const svDG = brutto * 0.2113;
        const db = brutto * 0.037;
        const dz = brutto * (DZ_RATES[employee.bundesland || 'wien'] || 0.0038);
        const kommunalsteuer = brutto * 0.03;
        
        let mvk = 0;
        let buakGesamt = 0;
        
        if (isBuak) {
            buakGesamt = brutto * 0.1463; // BUAK Gesamt
        } else {
            mvk = brutto * 0.0153;
        }
        
        return {
            svDG,
            db,
            dz,
            kommunalsteuer,
            mvk,
            buakGesamt,
            total: svDG + db + dz + kommunalsteuer + mvk + buakGesamt,
            gesamtkosten: brutto + svDG + db + dz + kommunalsteuer + mvk + buakGesamt
        };
    };

    // CSV Export
    const exportEmployeesCSV = () => {
        const headers = [
            'Nachname',
            'Vorname',
            'SV-Nummer',
            'Status',
            'BUAK',
            'Eintritt',
            'Austritt',
            'Wochenstunden',
            'Brutto/Monat',
            'SV DG',
            'DB',
            'DZ',
            'KommSt',
            'MVK/BUAK',
            'Lohnnebenkosten',
            'Gesamtkosten DG',
            'Steuerklasse',
            'Kinder',
            'Kostenstelle'
        ];
        
        const rows = employees.map(emp => {
            const costs = calculateEmployerCosts(emp);
            const costCenter = costCenters.find(cc => cc.id === emp.defaultCostCenterId);
            
            return [
                emp.lastName,
                emp.firstName,
                emp.svNumber || '',
                emp.isActive ? 'Aktiv' : 'Inaktiv',
                emp.isBuak ? 'Ja' : 'Nein',
                emp.entryDate || '',
                emp.exitDate || '',
                emp.weeklyHours || 38.5,
                (emp.monthlyGross || 0).toFixed(2).replace('.', ','),
                costs.svDG.toFixed(2).replace('.', ','),
                costs.db.toFixed(2).replace('.', ','),
                costs.dz.toFixed(2).replace('.', ','),
                costs.kommunalsteuer.toFixed(2).replace('.', ','),
                (emp.isBuak ? costs.buakGesamt : costs.mvk).toFixed(2).replace('.', ','),
                costs.total.toFixed(2).replace('.', ','),
                costs.gesamtkosten.toFixed(2).replace('.', ','),
                getTaxClassLabel(emp.taxClass),
                emp.childrenCount || 0,
                costCenter ? `${costCenter.code} - ${costCenter.name}` : ''
            ];
        });
        
        const csvContent = [
            headers.join(';'),
            ...rows.map(row => row.join(';'))
        ].join('\n');
        
        // BOM für Excel UTF-8
        const BOM = '\uFEFF';
        const blob = new Blob([BOM + csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `Mitarbeiterliste_${new Date().toISOString().split('T')[0]}.csv`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        window.URL.revokeObjectURL(url);
    };

    // PDF Export
    const exportEmployeesPDF = () => {
        try {
            const employeesForPDF: EmployeeForPDF[] = employees.map(emp => ({
                id: emp.id,
                firstName: emp.firstName,
                lastName: emp.lastName,
                svNumber: emp.svNumber,
                isActive: emp.isActive,
                isBuak: emp.isBuak,
                entryDate: emp.entryDate,
                exitDate: emp.exitDate,
                monthlyGross: emp.monthlyGross,
                costs: calculateEmployerCosts(emp)
            }));
            
            generateEmployeeListPDF(employeesForPDF, companySettings);
        } catch (e) {
            console.error('PDF Export failed:', e);
            alert('PDF-Export fehlgeschlagen');
        }
    };

    // Druckansicht öffnen
    const printEmployeeList = () => {
        const printContent = `
            <!DOCTYPE html>
            <html>
            <head>
                <title>Mitarbeiterliste</title>
                <style>
                    body { font-family: Arial, sans-serif; font-size: 10px; margin: 20px; }
                    h1 { font-size: 16px; margin-bottom: 5px; }
                    .subtitle { color: #666; margin-bottom: 15px; }
                    table { width: 100%; border-collapse: collapse; }
                    th, td { border: 1px solid #ddd; padding: 4px 6px; text-align: left; }
                    th { background: #f5f5f5; font-weight: bold; }
                    .right { text-align: right; }
                    .center { text-align: center; }
                    .active { color: green; }
                    .inactive { color: red; }
                    .buak { background: #fff7ed; }
                    .summary { margin-top: 15px; padding: 10px; background: #f8fafc; border-radius: 4px; }
                    .summary-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; }
                    .summary-item { text-align: center; }
                    .summary-value { font-size: 14px; font-weight: bold; }
                    .summary-label { font-size: 9px; color: #666; }
                    @media print { 
                        body { margin: 0; }
                        .no-print { display: none; }
                    }
                </style>
            </head>
            <body>
                <h1>Mitarbeiterliste</h1>
                <div class="subtitle">Stand: ${new Date().toLocaleDateString('de-AT')} | ${employees.length} Mitarbeiter (${activeEmployees.length} aktiv)</div>
                
                <table>
                    <thead>
                        <tr>
                            <th>Name</th>
                            <th>SV-Nr</th>
                            <th class="center">Status</th>
                            <th class="center">Eintritt</th>
                            <th class="center">Austritt</th>
                            <th class="right">Brutto</th>
                            <th class="right">LNK</th>
                            <th class="right">Gesamt DG</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${employees.sort((a, b) => a.lastName.localeCompare(b.lastName)).map(emp => {
                            const costs = calculateEmployerCosts(emp);
                            return `
                                <tr class="${emp.isBuak ? 'buak' : ''}">
                                    <td><strong>${emp.lastName}</strong>, ${emp.firstName} ${emp.isBuak ? '<span style="color:#ea580c;font-size:8px;">(BUAK)</span>' : ''}</td>
                                    <td>${emp.svNumber || '-'}</td>
                                    <td class="center ${emp.isActive ? 'active' : 'inactive'}">${emp.isActive ? '✓' : '✗'}</td>
                                    <td class="center">${emp.entryDate ? new Date(emp.entryDate).toLocaleDateString('de-AT') : '-'}</td>
                                    <td class="center">${emp.exitDate ? new Date(emp.exitDate).toLocaleDateString('de-AT') : '-'}</td>
                                    <td class="right">€ ${(emp.monthlyGross || 0).toFixed(2).replace('.', ',')}</td>
                                    <td class="right">€ ${costs.total.toFixed(2).replace('.', ',')}</td>
                                    <td class="right"><strong>€ ${costs.gesamtkosten.toFixed(2).replace('.', ',')}</strong></td>
                                </tr>
                            `;
                        }).join('')}
                    </tbody>
                    <tfoot>
                        <tr style="background:#e2e8f0;font-weight:bold;">
                            <td colspan="5">SUMME (aktive Mitarbeiter)</td>
                            <td class="right">€ ${activeEmployees.reduce((sum, e) => sum + (e.monthlyGross || 0), 0).toFixed(2).replace('.', ',')}</td>
                            <td class="right">€ ${activeEmployees.reduce((sum, e) => sum + calculateEmployerCosts(e).total, 0).toFixed(2).replace('.', ',')}</td>
                            <td class="right">€ ${activeEmployees.reduce((sum, e) => sum + calculateEmployerCosts(e).gesamtkosten, 0).toFixed(2).replace('.', ',')}</td>
                        </tr>
                    </tfoot>
                </table>
                
                <div class="summary">
                    <div class="summary-grid">
                        <div class="summary-item">
                            <div class="summary-value">${activeEmployees.length}</div>
                            <div class="summary-label">Aktive Mitarbeiter</div>
                        </div>
                        <div class="summary-item">
                            <div class="summary-value">€ ${activeEmployees.reduce((sum, e) => sum + (e.monthlyGross || 0), 0).toFixed(2).replace('.', ',')}</div>
                            <div class="summary-label">Brutto/Monat</div>
                        </div>
                        <div class="summary-item">
                            <div class="summary-value">€ ${activeEmployees.reduce((sum, e) => sum + calculateEmployerCosts(e).total, 0).toFixed(2).replace('.', ',')}</div>
                            <div class="summary-label">Lohnnebenkosten/Monat</div>
                        </div>
                        <div class="summary-item">
                            <div class="summary-value">€ ${activeEmployees.reduce((sum, e) => sum + calculateEmployerCosts(e).gesamtkosten, 0).toFixed(2).replace('.', ',')}</div>
                            <div class="summary-label">Gesamtkosten DG/Monat</div>
                        </div>
                    </div>
                </div>
                
                <script>window.onload = function() { window.print(); }</script>
            </body>
            </html>
        `;
        
        const printWindow = window.open('', '_blank');
        if (printWindow) {
            printWindow.document.write(printContent);
            printWindow.document.close();
        }
    };

    // ===== RENDER EMPLOYEE LIST =====
    
    const renderEmployeeCard = (employee: Employee) => {
        const employeePayslips = payslips.filter(p => p.employeeId === employee.id);
        const currentYear = new Date().getFullYear();
        const yearPayslips = employeePayslips.filter(p => p.year === currentYear);
        const totalPaid = yearPayslips.reduce((sum, p) => sum + (p.netSalary || 0), 0);
        const hasContract = !!employee.contractUrl;
        
        return (
            <div 
                key={employee.id} 
                className={`bg-white rounded-xl border ${employee.isActive ? (employee.isBuak ? 'border-orange-200' : 'border-slate-200') : 'border-orange-200 bg-orange-50'} p-4 hover:shadow-md transition-all`}
            >
                <div className="flex items-start justify-between">
                    <div className="flex items-center gap-3">
                        <div className={`w-12 h-12 rounded-full flex items-center justify-center text-white font-bold ${
                            !employee.isActive ? 'bg-slate-400' : 
                            employee.isBuak ? 'bg-gradient-to-br from-orange-500 to-amber-600' : 
                            'bg-gradient-to-br from-indigo-500 to-purple-600'
                        }`}>
                            {employee.firstName[0]}{employee.lastName[0]}
                        </div>
                        <div>
                            <div className="flex items-center gap-2">
                                <h3 className="font-semibold text-slate-900">{employee.firstName} {employee.lastName}</h3>
                                {employee.isBuak && (
                                    <span className="px-1.5 py-0.5 bg-orange-100 text-orange-700 rounded text-[10px] font-bold">BUAK</span>
                                )}
                            </div>
                            <p className="text-sm text-slate-500">{employee.jobTitle || 'Mitarbeiter'}</p>
                        </div>
                    </div>
                    <div className="flex items-center gap-1">
                        {/* Dienstvertrag Status */}
                        <button 
                            onClick={() => { setContractEmployee(employee); setShowContractModal(true); }}
                            className={`p-2 rounded-lg flex items-center gap-1 ${hasContract ? 'bg-green-50 hover:bg-green-100' : 'bg-red-50 hover:bg-red-100'}`}
                            title={hasContract ? 'Dienstvertrag vorhanden' : 'Dienstvertrag fehlt'}
                        >
                            {hasContract ? <FileCheck className="w-4 h-4 text-green-600" /> : <FileX className="w-4 h-4 text-red-500" />}
                        </button>
                        <button onClick={() => openEditEmployee(employee)} className="p-2 hover:bg-slate-100 rounded-lg">
                            <Edit className="w-4 h-4 text-slate-500" />
                        </button>
                        <button onClick={() => {
                            if (confirm(`${employee.firstName} ${employee.lastName} wirklich löschen?`)) {
                                onDeleteEmployee(employee.id);
                            }
                        }} className="p-2 hover:bg-red-50 rounded-lg">
                            <Trash2 className="w-4 h-4 text-red-500" />
                        </button>
                    </div>
                </div>
                
                <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
                    <div className="flex items-center gap-2 text-slate-600">
                        <CreditCard className="w-4 h-4" />
                        <span>SV: {employee.svNumber}</span>
                    </div>
                    <div className="flex items-center gap-2 text-slate-600">
                        <Clock className="w-4 h-4" />
                        <span>{employee.weeklyHours}h/Woche</span>
                    </div>
                    <div className="flex items-center gap-2 text-slate-600">
                        <Euro className="w-4 h-4" />
                        <span>{formatCurrency(employee.monthlyGross || 0)}/Monat</span>
                    </div>
                    <div className="flex items-center gap-2 text-slate-600">
                        <Briefcase className="w-4 h-4" />
                        <span>{getEmploymentTypeLabel(employee.employmentType)}</span>
                    </div>
                </div>
                
                <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between">
                    <div className="text-xs text-slate-500">
                        <span className="font-medium">{yearPayslips.length}</span> Abrechnungen {currentYear}
                    </div>
                    <button 
                        onClick={() => {
                            setSelectedEmployee(employee);
                            setPayslipForm({
                                ...payslipForm,
                                employeeId: employee.id,
                                costCenterId: employee.defaultCostCenterId
                            });
                            setShowPayslipModal(true);
                        }}
                        className="text-sm text-indigo-600 hover:text-indigo-700 font-medium flex items-center gap-1"
                    >
                        <Plus className="w-4 h-4" /> Abrechnung
                    </button>
                </div>
            </div>
        );
    };

    // ===== RENDER PAYSLIP LIST =====
    
    const renderPayslipRow = (payslip: Payslip) => {
        const employee = employees.find(e => e.id === payslip.employeeId);
        if (!employee) return null;
        
        const monthNames = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez', 'UG', 'WG'];
        
        return (
            <tr key={payslip.id} className="hover:bg-slate-50">
                <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center text-white text-xs font-bold">
                            {employee.firstName[0]}{employee.lastName[0]}
                        </div>
                        <div>
                            <p className="font-medium text-slate-900">{employee.firstName} {employee.lastName}</p>
                            <p className="text-xs text-slate-500">{employee.svNumber}</p>
                        </div>
                    </div>
                </td>
                <td className="px-4 py-3 text-center">
                    <span className="px-2 py-1 bg-slate-100 rounded text-sm font-medium">
                        {monthNames[payslip.month - 1]} {payslip.year}
                    </span>
                </td>
                <td className="px-4 py-3 text-right font-medium">{formatCurrency(payslip.totalGross || 0)}</td>
                <td className="px-4 py-3 text-right text-red-600">-{formatCurrency((payslip.svEmployee || 0) + (payslip.incomeTax || 0))}</td>
                <td className="px-4 py-3 text-right font-bold text-green-600">{formatCurrency(payslip.netSalary || 0)}</td>
                <td className="px-4 py-3 text-right text-slate-500">{formatCurrency(payslip.totalCost || 0)}</td>
                <td className="px-4 py-3 text-center">
                    {payslip.bookedToProject ? (
                        <span className="inline-flex items-center gap-1 text-green-600 text-xs">
                            <CheckCircle className="w-4 h-4" /> Gebucht
                        </span>
                    ) : (
                        <span className="inline-flex items-center gap-1 text-orange-600 text-xs">
                            <AlertCircle className="w-4 h-4" /> Offen
                        </span>
                    )}
                </td>
                <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-1">
                        {payslip.pdfUrl && (
                            <>
                                <a href={getUploadUrl(payslip.pdfUrl)} target="_blank" rel="noopener noreferrer" className="p-2 hover:bg-slate-100 rounded-lg" title="Ansehen">
                                    <Eye className="w-4 h-4 text-slate-500" />
                                </a>
                                <button 
                                    onClick={() => {
                                        // PDF in neuem Fenster öffnen und drucken
                                        const printWindow = window.open(getUploadUrl(payslip.pdfUrl), '_blank');
                                        if (printWindow) {
                                            printWindow.onload = () => {
                                                setTimeout(() => printWindow.print(), 500);
                                            };
                                        }
                                    }}
                                    className="p-2 hover:bg-slate-100 rounded-lg" 
                                    title="Drucken"
                                >
                                    <Printer className="w-4 h-4 text-slate-500" />
                                </button>
                                <button 
                                    onClick={async () => {
                                        try {
                                            const response = await fetch(getUploadUrl(payslip.pdfUrl));
                                            const blob = await response.blob();
                                            const url = window.URL.createObjectURL(blob);
                                            const a = document.createElement('a');
                                            a.href = url;
                                            a.download = `Lohnzettel_${employee.lastName}_${employee.firstName}_${payslip.month}_${payslip.year}.pdf`;
                                            document.body.appendChild(a);
                                            a.click();
                                            document.body.removeChild(a);
                                            window.URL.revokeObjectURL(url);
                                        } catch (e) {
                                            // Fallback: neues Fenster öffnen
                                            window.open(getUploadUrl(payslip.pdfUrl), '_blank');
                                        }
                                    }}
                                    className="p-2 hover:bg-slate-100 rounded-lg"
                                    title="Herunterladen"
                                >
                                    <Download className="w-4 h-4 text-slate-500" />
                                </button>
                            </>
                        )}
                        {!payslip.pdfUrl && (
                            <button 
                                onClick={async () => {
                                    // PDF generieren
                                    try {
                                        const response = await authFetch(appendPrefix(`${getApiUrl()}/payslips/${payslip.id}/pdf`), {
                                            method: 'POST'
                                        });
                                        if (response.ok) {
                                            const data = await response.json();
                                            // Seite neu laden um PDF-Link anzuzeigen
                                            window.location.reload();
                                        }
                                    } catch (e) {
                                        console.error('PDF Generation failed:', e);
                                    }
                                }}
                                className="p-2 hover:bg-slate-100 rounded-lg text-indigo-600" 
                                title="PDF generieren"
                            >
                                <FileText className="w-4 h-4" />
                            </button>
                        )}
                        <button 
                            onClick={() => {
                                if (confirm(`Lohnzettel ${employee.firstName} ${employee.lastName} ${payslip.month}/${payslip.year} löschen?`)) {
                                    onDeletePayslip(payslip.id);
                                }
                            }}
                            className="p-2 hover:bg-red-50 rounded-lg" 
                            title="Löschen"
                        >
                            <Trash2 className="w-4 h-4 text-red-500" />
                        </button>
                    </div>
                </td>
            </tr>
        );
    };

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-slate-900">Lohnverrechnung</h1>
                    <p className="text-slate-500">Mitarbeiter & Lohnzettel verwalten</p>
                </div>
                <div className="flex items-center gap-3">
                    {/* Export Dropdown */}
                    <div className="relative group">
                        <button className="flex items-center gap-2 px-3 py-2 border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50">
                            <Download className="w-4 h-4" /> Export
                        </button>
                        <div className="absolute right-0 mt-1 w-48 bg-white border border-slate-200 rounded-lg shadow-lg opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all z-50">
                            <button 
                                onClick={exportEmployeesCSV}
                                className="w-full flex items-center gap-2 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50 rounded-t-lg"
                            >
                                <FileSpreadsheet className="w-4 h-4 text-green-600" /> CSV Export
                            </button>
                            <button 
                                onClick={exportEmployeesPDF}
                                className="w-full flex items-center gap-2 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50"
                            >
                                <FileText className="w-4 h-4 text-red-600" /> PDF Export
                            </button>
                            <button 
                                onClick={printEmployeeList}
                                className="w-full flex items-center gap-2 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50 rounded-b-lg"
                            >
                                <Printer className="w-4 h-4 text-blue-600" /> Drucken
                            </button>
                        </div>
                    </div>
                    <button 
                        onClick={() => {
                            resetEmployeeForm();
                            setEditingEmployee(null);
                            setShowEmployeeModal(true);
                        }}
                        className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700"
                    >
                        <Plus className="w-4 h-4" /> Mitarbeiter
                    </button>
                </div>
            </div>

            {/* Stats */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div className="bg-white rounded-xl border border-slate-200 p-4">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 bg-indigo-100 rounded-lg flex items-center justify-center">
                            <UserCheck className="w-5 h-5 text-indigo-600" />
                        </div>
                        <div>
                            <p className="text-2xl font-bold text-slate-900">{activeEmployees.length}</p>
                            <p className="text-xs text-slate-500">Aktive MA</p>
                        </div>
                    </div>
                </div>
                <div className="bg-white rounded-xl border border-slate-200 p-4">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 bg-green-100 rounded-lg flex items-center justify-center">
                            <Euro className="w-5 h-5 text-green-600" />
                        </div>
                        <div>
                            <p className="text-2xl font-bold text-slate-900">
                                {formatCurrency(activeEmployees.reduce((sum, e) => sum + (e.monthlyGross || 0), 0))}
                            </p>
                            <p className="text-xs text-slate-500">Lohnsumme/Monat</p>
                        </div>
                    </div>
                </div>
                <div className="bg-white rounded-xl border border-slate-200 p-4">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 bg-amber-100 rounded-lg flex items-center justify-center">
                            <FileText className="w-5 h-5 text-amber-600" />
                        </div>
                        <div>
                            <p className="text-2xl font-bold text-slate-900">{payslips.filter(p => p.year === new Date().getFullYear()).length}</p>
                            <p className="text-xs text-slate-500">Abrechnungen {new Date().getFullYear()}</p>
                        </div>
                    </div>
                </div>
                <div className="bg-white rounded-xl border border-slate-200 p-4">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 bg-purple-100 rounded-lg flex items-center justify-center">
                            <Calculator className="w-5 h-5 text-purple-600" />
                        </div>
                        <div>
                            <p className="text-2xl font-bold text-slate-900">
                                {formatCurrency(payslips.filter(p => p.year === new Date().getFullYear()).reduce((sum, p) => sum + (p.totalCost || 0), 0))}
                            </p>
                            <p className="text-xs text-slate-500">Gesamtkosten {new Date().getFullYear()}</p>
                        </div>
                    </div>
                </div>
            </div>

            {/* Tabs */}
            <div className="border-b border-slate-200">
                <nav className="flex gap-6">
                    {[
                        { id: 'employees', label: 'Mitarbeiter', icon: Users },
                        { id: 'payslips', label: 'Lohnzettel', icon: FileText },
                        { id: 'payments', label: 'Zahlungen', icon: CreditCard },
                        { id: 'import', label: 'Import (KI)', icon: Sparkles }
                    ].map(tab => (
                        <button
                            key={tab.id}
                            onClick={() => setActiveTab(tab.id as any)}
                            className={`flex items-center gap-2 px-4 py-3 border-b-2 transition-colors ${
                                activeTab === tab.id 
                                    ? 'border-indigo-600 text-indigo-600' 
                                    : 'border-transparent text-slate-500 hover:text-slate-700'
                            }`}
                        >
                            <tab.icon className="w-4 h-4" />
                            {tab.label}
                        </button>
                    ))}
                </nav>
            </div>

            {/* Content */}
            {activeTab === 'employees' && (
                <div className="space-y-4">
                    {/* Search */}
                    <div className="relative">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
                        <input
                            type="text"
                            placeholder="Mitarbeiter suchen..."
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            className="w-full pl-10 pr-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                        />
                    </div>
                    
                    {/* Employee Grid */}
                    {filteredEmployees.length === 0 ? (
                        <div className="text-center py-12 bg-slate-50 rounded-xl border-2 border-dashed border-slate-200">
                            <Users className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                            <p className="text-slate-600 font-medium">Keine Mitarbeiter gefunden</p>
                            <p className="text-sm text-slate-400 mt-1">Füge deinen ersten Mitarbeiter hinzu</p>
                            <button 
                                onClick={() => setShowEmployeeModal(true)}
                                className="mt-4 px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700"
                            >
                                <Plus className="w-4 h-4 inline mr-2" /> Mitarbeiter hinzufügen
                            </button>
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                            {filteredEmployees.map(renderEmployeeCard)}
                        </div>
                    )}
                </div>
            )}

            {activeTab === 'payslips' && (
                <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                    <table className="w-full">
                        <thead className="bg-slate-50">
                            <tr>
                                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-600 uppercase">Mitarbeiter</th>
                                <th className="px-4 py-3 text-center text-xs font-semibold text-slate-600 uppercase">Zeitraum</th>
                                <th className="px-4 py-3 text-right text-xs font-semibold text-slate-600 uppercase">Brutto</th>
                                <th className="px-4 py-3 text-right text-xs font-semibold text-slate-600 uppercase">Abzüge</th>
                                <th className="px-4 py-3 text-right text-xs font-semibold text-slate-600 uppercase">Netto</th>
                                <th className="px-4 py-3 text-right text-xs font-semibold text-slate-600 uppercase">Gesamtkosten</th>
                                <th className="px-4 py-3 text-center text-xs font-semibold text-slate-600 uppercase">Status</th>
                                <th className="px-4 py-3 text-right text-xs font-semibold text-slate-600 uppercase">Aktionen</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {payslips.length === 0 ? (
                                <tr>
                                    <td colSpan={8} className="px-4 py-12 text-center text-slate-500">
                                        Noch keine Lohnzettel vorhanden
                                    </td>
                                </tr>
                            ) : (
                                payslips.sort((a, b) => {
                                    if (a.year !== b.year) return b.year - a.year;
                                    return b.month - a.month;
                                }).map(renderPayslipRow)
                            )}
                        </tbody>
                    </table>
                </div>
            )}

            {/* Zahlungsübersicht Tab */}
            {activeTab === 'payments' && (
                <div className="space-y-6">
                    {/* Monat/Jahr Auswahl */}
                    <div className="bg-white rounded-xl border border-slate-200 p-4">
                        <div className="flex items-center gap-4">
                            <div>
                                <label className="block text-xs font-medium text-slate-500 mb-1">Jahr</label>
                                <select 
                                    value={selectedPaymentYear} 
                                    onChange={(e) => setSelectedPaymentYear(parseInt(e.target.value))}
                                    className="border border-slate-300 rounded-lg px-3 py-2"
                                >
                                    {[...new Set(payslips.map(p => p.year))].sort((a, b) => b - a).map(y => (
                                        <option key={y} value={y}>{y}</option>
                                    ))}
                                    {!payslips.some(p => p.year === new Date().getFullYear()) && (
                                        <option value={new Date().getFullYear()}>{new Date().getFullYear()}</option>
                                    )}
                                </select>
                            </div>
                            <div>
                                <label className="block text-xs font-medium text-slate-500 mb-1">Monat</label>
                                <select 
                                    value={selectedPaymentMonth} 
                                    onChange={(e) => setSelectedPaymentMonth(parseInt(e.target.value))}
                                    className="border border-slate-300 rounded-lg px-3 py-2"
                                >
                                    {['Jänner', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'].map((m, i) => (
                                        <option key={i+1} value={i+1}>{m}</option>
                                    ))}
                                </select>
                            </div>
                        </div>
                    </div>

                    {/* Zahlungsübersicht */}
                    {(() => {
                        const payments = getMonthlyPayments(selectedPaymentYear, selectedPaymentMonth);
                        const monthNames = ['Jänner', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
                        
                        if (!payments) {
                            return (
                                <div className="bg-white rounded-xl border border-slate-200 p-12 text-center">
                                    <Calendar className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                                    <p className="text-slate-600 font-medium">Keine Abrechnungen für {monthNames[selectedPaymentMonth - 1]} {selectedPaymentYear}</p>
                                    <p className="text-sm text-slate-400 mt-1">Erstelle zuerst Lohnzettel für diesen Monat</p>
                                </div>
                            );
                        }

                        const paymentTypes = [
                            { id: 'netto', label: 'Netto-Gehälter', sublabel: 'Auszahlung an Mitarbeiter', icon: Users, color: 'green', amount: payments.netto },
                            { id: 'sv_oegk', label: 'SV-Beiträge', sublabel: 'An ÖGK (DN + DG)', icon: Building2, color: 'blue', amount: payments.sv_oegk },
                            { id: 'lohnsteuer', label: 'Lohnsteuer', sublabel: 'An Finanzamt', icon: Receipt, color: 'red', amount: payments.lohnsteuer },
                            { id: 'db_dz', label: 'DB + DZ', sublabel: 'An Finanzamt', icon: Receipt, color: 'orange', amount: payments.db_dz },
                            { id: 'kommunalsteuer', label: 'Kommunalsteuer', sublabel: 'An Gemeinde', icon: Building2, color: 'purple', amount: payments.kommunalsteuer },
                            { id: 'mvk', label: 'MVK/BV-Beitrag', sublabel: 'An Vorsorgekasse', icon: CreditCard, color: 'cyan', amount: payments.mvk }
                        ];

                        const totalToPay = paymentTypes.reduce((sum, p) => sum + p.amount, 0);
                        const paidCount = paymentTypes.filter(pt => getPaymentStatus(selectedPaymentYear, selectedPaymentMonth, pt.id)?.paidAt).length;

                        return (
                            <>
                                {/* Summary Header */}
                                <div className="bg-gradient-to-r from-indigo-600 to-purple-600 rounded-xl p-6 text-white">
                                    <div className="flex items-center justify-between">
                                        <div>
                                            <h2 className="text-2xl font-bold">{monthNames[selectedPaymentMonth - 1]} {selectedPaymentYear}</h2>
                                            <p className="text-indigo-200 mt-1">{payments.employeeCount} Mitarbeiter abgerechnet</p>
                                        </div>
                                        <div className="text-right">
                                            <p className="text-3xl font-bold">{formatCurrency(totalToPay)}</p>
                                            <p className="text-indigo-200">Gesamt zu zahlen</p>
                                        </div>
                                    </div>
                                    <div className="mt-4 flex items-center gap-2">
                                        <div className="flex-1 bg-white/20 rounded-full h-2">
                                            <div 
                                                className="bg-white rounded-full h-2 transition-all" 
                                                style={{ width: `${(paidCount / paymentTypes.length) * 100}%` }}
                                            />
                                        </div>
                                        <span className="text-sm">{paidCount}/{paymentTypes.length} bezahlt</span>
                                    </div>
                                </div>

                                {/* Zahlungsliste */}
                                <div className="space-y-3">
                                    {paymentTypes.map(pt => {
                                        const status = getPaymentStatus(selectedPaymentYear, selectedPaymentMonth, pt.id);
                                        const isPaid = !!status?.paidAt;
                                        const Icon = pt.icon;
                                        
                                        const colorClasses: Record<string, string> = {
                                            green: 'bg-green-100 text-green-700',
                                            blue: 'bg-blue-100 text-blue-700',
                                            red: 'bg-red-100 text-red-700',
                                            orange: 'bg-orange-100 text-orange-700',
                                            purple: 'bg-purple-100 text-purple-700',
                                            cyan: 'bg-cyan-100 text-cyan-700'
                                        };

                                        return (
                                            <div 
                                                key={pt.id}
                                                className={`bg-white rounded-xl border-2 p-4 transition-all ${isPaid ? 'border-green-300 bg-green-50/50' : 'border-slate-200'}`}
                                            >
                                                <div className="flex items-center gap-4">
                                                    {/* Icon & Label */}
                                                    <div className={`p-3 rounded-xl ${colorClasses[pt.color]}`}>
                                                        <Icon className="w-6 h-6" />
                                                    </div>
                                                    <div className="flex-1">
                                                        <div className="flex items-center gap-2">
                                                            <h3 className="font-semibold text-slate-900">{pt.label}</h3>
                                                            {isPaid && <CheckCircle className="w-5 h-5 text-green-600" />}
                                                        </div>
                                                        <p className="text-sm text-slate-500">{pt.sublabel}</p>
                                                    </div>
                                                    
                                                    {/* Betrag */}
                                                    <div className="text-right">
                                                        <p className={`text-xl font-bold ${isPaid ? 'text-green-700' : 'text-slate-900'}`}>
                                                            {formatCurrency(pt.amount)}
                                                        </p>
                                                    </div>
                                                </div>
                                                
                                                {/* Bezahlt am & Kostenstelle */}
                                                <div className="mt-4 pt-4 border-t border-slate-100 grid grid-cols-2 gap-4">
                                                    <div>
                                                        <label className="block text-xs font-medium text-slate-500 mb-1">Bezahlt am</label>
                                                        <input 
                                                            type="date"
                                                            value={status?.paidAt?.split('T')[0] || ''}
                                                            onChange={(e) => {
                                                                const paidAt = e.target.value ? new Date(e.target.value).toISOString() : undefined;
                                                                updatePaymentStatus(selectedPaymentYear, selectedPaymentMonth, pt.id, paidAt, status?.costCenterId);
                                                            }}
                                                            className={`w-full border rounded-lg px-3 py-2 text-sm ${isPaid ? 'border-green-300 bg-green-50' : 'border-slate-300'}`}
                                                        />
                                                    </div>
                                                    <div>
                                                        <label className="block text-xs font-medium text-slate-500 mb-1">Kostenstelle</label>
                                                        <select 
                                                            value={status?.costCenterId || ''}
                                                            onChange={(e) => {
                                                                updatePaymentStatus(selectedPaymentYear, selectedPaymentMonth, pt.id, status?.paidAt, e.target.value || undefined);
                                                            }}
                                                            className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                                                        >
                                                            <option value="">Keine Kostenstelle</option>
                                                            {costCenters.map(cc => (
                                                                <option key={cc.id} value={cc.id}>{cc.code} - {cc.name}</option>
                                                            ))}
                                                        </select>
                                                    </div>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>

                                {/* Jahresübersicht */}
                                <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                                    <div className="px-4 py-3 bg-slate-50 border-b border-slate-200">
                                        <h3 className="font-semibold text-slate-900">Jahresübersicht {selectedPaymentYear}</h3>
                                    </div>
                                    <div className="overflow-x-auto">
                                        <table className="w-full text-sm">
                                            <thead className="bg-slate-50">
                                                <tr>
                                                    <th className="px-3 py-2 text-left text-xs font-semibold text-slate-600">Monat</th>
                                                    <th className="px-3 py-2 text-right text-xs font-semibold text-slate-600">Netto</th>
                                                    <th className="px-3 py-2 text-right text-xs font-semibold text-slate-600">SV</th>
                                                    <th className="px-3 py-2 text-right text-xs font-semibold text-slate-600">LSt</th>
                                                    <th className="px-3 py-2 text-right text-xs font-semibold text-slate-600">DB/DZ</th>
                                                    <th className="px-3 py-2 text-right text-xs font-semibold text-slate-600">KommSt</th>
                                                    <th className="px-3 py-2 text-right text-xs font-semibold text-slate-600">MVK</th>
                                                    <th className="px-3 py-2 text-right text-xs font-semibold text-slate-600 bg-indigo-50">Gesamt</th>
                                                    <th className="px-3 py-2 text-center text-xs font-semibold text-slate-600">Status</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {monthNames.map((m, i) => {
                                                    const mp = getMonthlyPayments(selectedPaymentYear, i + 1);
                                                    if (!mp) return null;
                                                    
                                                    const monthTotal = mp.netto + mp.sv_oegk + mp.lohnsteuer + mp.db_dz + mp.kommunalsteuer + mp.mvk;
                                                    const paidTypes = ['netto', 'sv_oegk', 'lohnsteuer', 'db_dz', 'kommunalsteuer', 'mvk']
                                                        .filter(t => getPaymentStatus(selectedPaymentYear, i + 1, t)?.paidAt);
                                                    const allPaid = paidTypes.length === 6;
                                                    
                                                    return (
                                                        <tr 
                                                            key={i} 
                                                            className={`border-b border-slate-100 cursor-pointer hover:bg-slate-50 ${i + 1 === selectedPaymentMonth ? 'bg-indigo-50' : ''}`}
                                                            onClick={() => setSelectedPaymentMonth(i + 1)}
                                                        >
                                                            <td className="px-3 py-2 font-medium">{m}</td>
                                                            <td className="px-3 py-2 text-right">{formatCurrency(mp.netto)}</td>
                                                            <td className="px-3 py-2 text-right">{formatCurrency(mp.sv_oegk)}</td>
                                                            <td className="px-3 py-2 text-right">{formatCurrency(mp.lohnsteuer)}</td>
                                                            <td className="px-3 py-2 text-right">{formatCurrency(mp.db_dz)}</td>
                                                            <td className="px-3 py-2 text-right">{formatCurrency(mp.kommunalsteuer)}</td>
                                                            <td className="px-3 py-2 text-right">{formatCurrency(mp.mvk)}</td>
                                                            <td className="px-3 py-2 text-right font-bold bg-indigo-50">{formatCurrency(monthTotal)}</td>
                                                            <td className="px-3 py-2 text-center">
                                                                {allPaid ? (
                                                                    <span className="px-2 py-1 bg-green-100 text-green-700 rounded-full text-xs font-medium">✓ Bezahlt</span>
                                                                ) : paidTypes.length > 0 ? (
                                                                    <span className="px-2 py-1 bg-amber-100 text-amber-700 rounded-full text-xs font-medium">{paidTypes.length}/6</span>
                                                                ) : (
                                                                    <span className="px-2 py-1 bg-red-100 text-red-700 rounded-full text-xs font-medium">Offen</span>
                                                                )}
                                                            </td>
                                                        </tr>
                                                    );
                                                })}
                                            </tbody>
                                        </table>
                                    </div>
                                </div>
                            </>
                        );
                    })()}
                </div>
            )}

            {activeTab === 'import' && (
                <div className="max-w-3xl mx-auto space-y-6">
                    <div className="bg-white rounded-xl border border-slate-200 p-8 text-center">
                        <div className="w-16 h-16 bg-gradient-to-br from-purple-500 to-indigo-600 rounded-2xl flex items-center justify-center mx-auto mb-4">
                            <Sparkles className="w-8 h-8 text-white" />
                        </div>
                        <h2 className="text-xl font-bold text-slate-900 mb-2">Lohnzettel importieren</h2>
                        <p className="text-slate-500 mb-6">Lade einen Lohnzettel vom Steuerberater hoch. Die KI analysiert automatisch alle relevanten Daten.</p>
                        
                        <div 
                            className={`border-2 border-dashed rounded-xl p-8 transition-all cursor-pointer ${
                                isDragging ? 'border-indigo-500 bg-indigo-50' : 'border-slate-300 hover:border-indigo-400 hover:bg-slate-50'
                            }`}
                            onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
                            onDragEnter={(e) => { e.preventDefault(); setIsDragging(true); }}
                            onDragLeave={(e) => { e.preventDefault(); setIsDragging(false); }}
                            onDrop={(e) => {
                                e.preventDefault();
                                setIsDragging(false);
                                const file = e.dataTransfer.files?.[0];
                                if (file && (file.type === 'application/pdf' || file.type.startsWith('image/'))) {
                                    setImportFile(file);
                                    setImportPreview(null);
                                }
                            }}
                            onClick={() => fileInputRef.current?.click()}
                        >
                            {importFile ? (
                                <div className="flex items-center justify-center gap-3">
                                    <FileText className="w-8 h-8 text-indigo-600" />
                                    <div className="text-left">
                                        <p className="font-medium text-slate-900">{importFile.name}</p>
                                        <p className="text-sm text-slate-500">{(importFile.size / 1024).toFixed(1)} KB</p>
                                    </div>
                                    <button onClick={(e) => { e.stopPropagation(); setImportFile(null); setImportPreview(null); }} className="p-2 hover:bg-slate-200 rounded-lg">
                                        <X className="w-5 h-5 text-slate-500" />
                                    </button>
                                </div>
                            ) : (
                                <>
                                    <FileUp className={`w-12 h-12 mx-auto mb-3 ${isDragging ? 'text-indigo-500' : 'text-slate-400'}`} />
                                    <p className={`font-medium ${isDragging ? 'text-indigo-600' : 'text-slate-600'}`}>
                                        {isDragging ? 'Datei hier ablegen!' : 'PDF oder Bild hierher ziehen'}
                                    </p>
                                    <p className="text-sm text-slate-400 mt-1">PDF, JPG, PNG</p>
                                </>
                            )}
                            <input ref={fileInputRef} type="file" accept="application/pdf,image/*" onChange={(e) => { setImportFile(e.target.files?.[0] || null); setImportPreview(null); }} className="hidden" />
                        </div>
                        
                        {importFile && !importPreview && (
                            <button 
                                onClick={async () => {
                                    setIsAnalyzing(true);
                                    try {
                                        const formData = new FormData();
                                        formData.append('file', importFile);
                                        
                                        const response = await authFetch(appendPrefix(`${getApiUrl()}/analyze/payslip`), {
                                            method: 'POST',
                                            body: formData
                                        });
                                        
                                        if (response.ok) {
                                            const data = await response.json();
                                            console.log('📄 Lohnzettel analysiert:', data);
                                            setImportPreview(data);
                                        } else {
                                            const error = await response.json();
                                            alert(`Fehler: ${error.error || 'Analyse fehlgeschlagen'}`);
                                        }
                                    } catch (err) {
                                        console.error('Analyse-Fehler:', err);
                                        alert('Analyse fehlgeschlagen. Bitte versuche es erneut.');
                                    } finally {
                                        setIsAnalyzing(false);
                                    }
                                }}
                                disabled={isAnalyzing}
                                className="mt-6 px-6 py-3 bg-gradient-to-r from-purple-600 to-indigo-600 text-white rounded-lg hover:from-purple-700 hover:to-indigo-700 disabled:opacity-50 flex items-center gap-2 mx-auto"
                            >
                                {isAnalyzing ? (
                                    <>
                                        <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                        Analysiere mit KI...
                                    </>
                                ) : (
                                    <>
                                        <Sparkles className="w-5 h-5" />
                                        Mit KI analysieren
                                    </>
                                )}
                            </button>
                        )}
                    </div>
                    
                    {/* Analyse-Ergebnis */}
                    {importPreview && importPreview.analysis && (
                        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                            <div className="bg-gradient-to-r from-green-500 to-emerald-600 px-6 py-4">
                                <div className="flex items-center gap-3 text-white">
                                    <CheckCircle className="w-6 h-6" />
                                    <div>
                                        <h3 className="font-bold">Analyse erfolgreich!</h3>
                                        <p className="text-sm text-white/80">Die KI hat folgende Daten erkannt:</p>
                                    </div>
                                </div>
                            </div>
                            
                            <div className="p-6 space-y-6">
                                {/* Mitarbeiter */}
                                {importPreview.analysis.employee && (
                                    <div>
                                        <h4 className="text-sm font-semibold text-slate-500 uppercase mb-3">Mitarbeiter</h4>
                                        <div className="grid grid-cols-2 gap-4 bg-slate-50 rounded-lg p-4">
                                            <div><span className="text-xs text-slate-500">Name:</span><p className="font-medium">{importPreview.analysis.employee.firstName} {importPreview.analysis.employee.lastName}</p></div>
                                            <div><span className="text-xs text-slate-500">SV-Nummer:</span><p className="font-medium">{importPreview.analysis.employee.svNumber || '-'}</p></div>
                                        </div>
                                    </div>
                                )}
                                
                                {/* Zeitraum */}
                                {importPreview.analysis.period && (
                                    <div>
                                        <h4 className="text-sm font-semibold text-slate-500 uppercase mb-3">Zeitraum</h4>
                                        <div className="bg-slate-50 rounded-lg p-4">
                                            <p className="font-medium">
                                                {importPreview.analysis.period.month <= 12 
                                                    ? `${['Jänner', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'][importPreview.analysis.period.month - 1]} ${importPreview.analysis.period.year}`
                                                    : importPreview.analysis.period.month === 13 
                                                        ? `Urlaubsgeld ${importPreview.analysis.period.year}`
                                                        : `Weihnachtsgeld ${importPreview.analysis.period.year}`
                                                }
                                            </p>
                                        </div>
                                    </div>
                                )}
                                
                                {/* Beträge */}
                                {importPreview.analysis.earnings && (
                                    <div>
                                        <h4 className="text-sm font-semibold text-slate-500 uppercase mb-3">Bezüge & Abzüge</h4>
                                        <div className="bg-slate-50 rounded-lg p-4 space-y-2">
                                            <div className="flex justify-between"><span>Brutto Gesamt:</span><span className="font-bold">{formatCurrency(importPreview.analysis.earnings.totalGross || 0)}</span></div>
                                            {importPreview.analysis.earnings.overtime50 > 0 && <div className="flex justify-between text-sm text-slate-600"><span>davon Überstunden 50%:</span><span>{formatCurrency(importPreview.analysis.earnings.overtime50)}</span></div>}
                                            {importPreview.analysis.earnings.overtime100 > 0 && <div className="flex justify-between text-sm text-slate-600"><span>davon Überstunden 100%:</span><span>{formatCurrency(importPreview.analysis.earnings.overtime100)}</span></div>}
                                            <div className="border-t border-slate-200 pt-2 flex justify-between text-red-600"><span>- SV Dienstnehmer:</span><span>-{formatCurrency(importPreview.analysis.deductions?.svEmployee || 0)}</span></div>
                                            <div className="flex justify-between text-red-600"><span>- Lohnsteuer:</span><span>-{formatCurrency(importPreview.analysis.deductions?.incomeTax || 0)}</span></div>
                                            <div className="border-t border-slate-200 pt-2 flex justify-between text-lg font-bold text-green-600"><span>Netto Auszahlung:</span><span>{formatCurrency(importPreview.analysis.netSalary || 0)}</span></div>
                                        </div>
                                    </div>
                                )}
                                
                                {/* Dienstgeber-Kosten */}
                                {importPreview.analysis.employerCosts && (
                                    <div>
                                        <h4 className="text-sm font-semibold text-slate-500 uppercase mb-3">Dienstgeber-Abgaben</h4>
                                        <div className="bg-amber-50 rounded-lg p-4 space-y-1 text-sm">
                                            {importPreview.analysis.employerCosts.svEmployer && <div className="flex justify-between"><span>SV Dienstgeber:</span><span>{formatCurrency(importPreview.analysis.employerCosts.svEmployer)}</span></div>}
                                            {importPreview.analysis.employerCosts.db && <div className="flex justify-between"><span>DB:</span><span>{formatCurrency(importPreview.analysis.employerCosts.db)}</span></div>}
                                            {importPreview.analysis.employerCosts.dz && <div className="flex justify-between"><span>DZ:</span><span>{formatCurrency(importPreview.analysis.employerCosts.dz)}</span></div>}
                                            {importPreview.analysis.employerCosts.kommunalsteuer && <div className="flex justify-between"><span>Kommunalsteuer:</span><span>{formatCurrency(importPreview.analysis.employerCosts.kommunalsteuer)}</span></div>}
                                            {importPreview.analysis.employerCosts.mvk && <div className="flex justify-between"><span>MVK:</span><span>{formatCurrency(importPreview.analysis.employerCosts.mvk)}</span></div>}
                                        </div>
                                    </div>
                                )}
                                
                                {/* PDF Link */}
                                {importPreview.fileUrl && (
                                    <div className="flex items-center justify-between bg-indigo-50 rounded-lg p-4">
                                        <div className="flex items-center gap-3">
                                            <FileText className="w-5 h-5 text-indigo-600" />
                                            <span className="text-sm font-medium text-indigo-900">{importPreview.filename}</span>
                                        </div>
                                        <a href={getUploadUrl(importPreview.fileUrl)} target="_blank" rel="noopener noreferrer" className="text-sm text-indigo-600 hover:text-indigo-700 font-medium">
                                            Öffnen →
                                        </a>
                                    </div>
                                )}
                            </div>
                            
                            {/* Aktionen */}
                            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex justify-between">
                                <button 
                                    onClick={() => { setImportFile(null); setImportPreview(null); }}
                                    className="px-4 py-2 text-slate-600 hover:bg-slate-200 rounded-lg"
                                >
                                    Neuen Import starten
                                </button>
                                <button 
                                    onClick={() => {
                                        // Mitarbeiter finden oder neu anlegen
                                        const analysis = importPreview.analysis;
                                        const empData = analysis.employee;
                                        
                                        // Prüfen ob Mitarbeiter existiert (nach SV-Nummer)
                                        let employee = employees.find(e => e.svNumber === empData?.svNumber);
                                        
                                        if (!employee && empData) {
                                            // Neuen Mitarbeiter anlegen
                                            employee = {
                                                id: `emp-${Date.now()}`,
                                                firstName: empData.firstName || '',
                                                lastName: empData.lastName || '',
                                                svNumber: empData.svNumber || '',
                                                address: empData.address || '',
                                                zip: '',
                                                city: '',
                                                iban: analysis.bankDetails?.iban || '',
                                                bic: analysis.bankDetails?.bic || '',
                                                employmentType: EmploymentType.FULLTIME,
                                                entryDate: new Date().toISOString().split('T')[0],
                                                weeklyHours: 38.5,
                                                monthlyGross: analysis.earnings?.grossSalary || 0,
                                                taxClass: TaxClass.SINGLE,
                                                childrenCount: 0,
                                                isActive: true,
                                                createdAt: new Date().toISOString()
                                            };
                                            onAddEmployee(employee);
                                        }
                                        
                                        if (employee) {
                                            // Lohnzettel anlegen
                                            const earnings = analysis.earnings || {};
                                            const deductions = analysis.deductions || {};
                                            const employerCosts = analysis.employerCosts || {};
                                            const period = analysis.period || { month: new Date().getMonth() + 1, year: new Date().getFullYear() };
                                            
                                            const newPayslip: Payslip = {
                                                id: `ps-${Date.now()}`,
                                                employeeId: employee.id,
                                                month: period.month,
                                                year: period.year,
                                                type: period.month > 12 ? (period.month === 13 ? PayslipType.VACATION : PayslipType.CHRISTMAS) : PayslipType.REGULAR,
                                                source: 'import',
                                                grossSalary: earnings.grossSalary || 0,
                                                overtime50: earnings.overtime50 || 0,
                                                overtime100: earnings.overtime100 || 0,
                                                bonuses: earnings.bonuses || 0,
                                                benefits: earnings.benefits || 0,
                                                totalGross: earnings.totalGross || 0,
                                                svEmployee: deductions.svEmployee || 0,
                                                incomeTax: deductions.incomeTax || 0,
                                                otherDeductions: deductions.otherDeductions || 0,
                                                netSalary: analysis.netSalary || 0,
                                                svEmployer: employerCosts.svEmployer || 0,
                                                db: employerCosts.db || 0,
                                                dz: employerCosts.dz || 0,
                                                kommunalsteuer: employerCosts.kommunalsteuer || 0,
                                                mvk: employerCosts.mvk || 0,
                                                totalEmployerCost: (employerCosts.svEmployer || 0) + (employerCosts.db || 0) + (employerCosts.dz || 0) + (employerCosts.kommunalsteuer || 0) + (employerCosts.mvk || 0),
                                                totalCost: (earnings.totalGross || 0) + (employerCosts.svEmployer || 0) + (employerCosts.db || 0) + (employerCosts.dz || 0) + (employerCosts.kommunalsteuer || 0) + (employerCosts.mvk || 0),
                                                pdfUrl: importPreview.fileUrl,
                                                bookedToProject: false,
                                                createdAt: new Date().toISOString()
                                            };
                                            onAddPayslip(newPayslip);
                                            
                                            alert(`✅ Lohnzettel für ${employee.firstName} ${employee.lastName} (${period.month}/${period.year}) importiert!`);
                                            setImportFile(null);
                                            setImportPreview(null);
                                            setActiveTab('payslips');
                                        }
                                    }}
                                    className="px-6 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 flex items-center gap-2"
                                >
                                    <CheckCircle className="w-4 h-4" /> Daten übernehmen
                                </button>
                            </div>
                        </div>
                    )}
                </div>
            )}

            {/* Employee Modal */}
            {showEmployeeModal && (
                <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4 overflow-y-auto">
                    <div className="bg-white rounded-2xl shadow-xl max-w-2xl w-full my-8">
                        <div className="flex items-center justify-between p-6 border-b border-slate-200">
                            <h2 className="text-xl font-bold text-slate-900">
                                {editingEmployee ? 'Mitarbeiter bearbeiten' : 'Neuer Mitarbeiter'}
                            </h2>
                            <button onClick={() => { setShowEmployeeModal(false); setEditingEmployee(null); resetEmployeeForm(); }} className="p-2 hover:bg-slate-100 rounded-lg">
                                <X className="w-5 h-5" />
                            </button>
                        </div>
                        
                        <div className="p-6 space-y-6 max-h-[70vh] overflow-y-auto">
                            {/* Persönliche Daten */}
                            <div>
                                <h3 className="text-sm font-semibold text-slate-700 mb-3 flex items-center gap-2">
                                    <Users className="w-4 h-4" /> Persönliche Daten
                                </h3>
                                <div className="grid grid-cols-2 gap-4">
                                    <div>
                                        <label className="block text-xs font-medium text-slate-500 mb-1">Vorname *</label>
                                        <input type="text" value={employeeForm.firstName || ''} onChange={(e) => setEmployeeForm({...employeeForm, firstName: e.target.value})} className="w-full border border-slate-300 rounded-lg px-3 py-2" />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-medium text-slate-500 mb-1">Nachname *</label>
                                        <input type="text" value={employeeForm.lastName || ''} onChange={(e) => setEmployeeForm({...employeeForm, lastName: e.target.value})} className="w-full border border-slate-300 rounded-lg px-3 py-2" />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-medium text-slate-500 mb-1">Geburtsdatum</label>
                                        <input type="date" value={employeeForm.birthDate || ''} onChange={(e) => setEmployeeForm({...employeeForm, birthDate: e.target.value})} className="w-full border border-slate-300 rounded-lg px-3 py-2" />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-medium text-slate-500 mb-1">SV-Nummer *</label>
                                        <input type="text" value={employeeForm.svNumber || ''} onChange={(e) => setEmployeeForm({...employeeForm, svNumber: e.target.value})} placeholder="1234 010190" maxLength={14} className="w-full border border-slate-300 rounded-lg px-3 py-2" />
                                    </div>
                                </div>
                            </div>
                            
                            {/* Adresse */}
                            <div>
                                <h3 className="text-sm font-semibold text-slate-700 mb-3 flex items-center gap-2">
                                    <Building2 className="w-4 h-4" /> Adresse
                                </h3>
                                <div className="grid grid-cols-1 gap-4">
                                    <div>
                                        <label className="block text-xs font-medium text-slate-500 mb-1">Straße</label>
                                        <input type="text" value={employeeForm.address || ''} onChange={(e) => setEmployeeForm({...employeeForm, address: e.target.value})} className="w-full border border-slate-300 rounded-lg px-3 py-2" />
                                    </div>
                                    <div className="grid grid-cols-3 gap-4">
                                        <div>
                                            <label className="block text-xs font-medium text-slate-500 mb-1">PLZ</label>
                                            <input type="text" value={employeeForm.zip || ''} onChange={(e) => setEmployeeForm({...employeeForm, zip: e.target.value})} className="w-full border border-slate-300 rounded-lg px-3 py-2" />
                                        </div>
                                        <div className="col-span-2">
                                            <label className="block text-xs font-medium text-slate-500 mb-1">Stadt</label>
                                            <input type="text" value={employeeForm.city || ''} onChange={(e) => setEmployeeForm({...employeeForm, city: e.target.value})} className="w-full border border-slate-300 rounded-lg px-3 py-2" />
                                        </div>
                                    </div>
                                </div>
                            </div>
                            
                            {/* Bankverbindung */}
                            <div>
                                <h3 className="text-sm font-semibold text-slate-700 mb-3 flex items-center gap-2">
                                    <CreditCard className="w-4 h-4" /> Bankverbindung
                                </h3>
                                <div className="grid grid-cols-2 gap-4">
                                    <div className="col-span-2">
                                        <label className="block text-xs font-medium text-slate-500 mb-1">IBAN</label>
                                        <input type="text" value={employeeForm.iban || ''} onChange={(e) => setEmployeeForm({...employeeForm, iban: e.target.value})} placeholder="AT00 0000 0000 0000 0000" className="w-full border border-slate-300 rounded-lg px-3 py-2" />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-medium text-slate-500 mb-1">BIC</label>
                                        <input type="text" value={employeeForm.bic || ''} onChange={(e) => setEmployeeForm({...employeeForm, bic: e.target.value})} className="w-full border border-slate-300 rounded-lg px-3 py-2" />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-medium text-slate-500 mb-1">Bank</label>
                                        <input type="text" value={employeeForm.bankName || ''} onChange={(e) => setEmployeeForm({...employeeForm, bankName: e.target.value})} className="w-full border border-slate-300 rounded-lg px-3 py-2" />
                                    </div>
                                </div>
                            </div>
                            
                            {/* Beschäftigung */}
                            <div>
                                <h3 className="text-sm font-semibold text-slate-700 mb-3 flex items-center gap-2">
                                    <Briefcase className="w-4 h-4" /> Beschäftigung
                                </h3>
                                <div className="grid grid-cols-2 gap-4">
                                    <div>
                                        <label className="block text-xs font-medium text-slate-500 mb-1">Beschäftigungsart</label>
                                        <select value={employeeForm.employmentType} onChange={(e) => setEmployeeForm({...employeeForm, employmentType: e.target.value as EmploymentType})} className="w-full border border-slate-300 rounded-lg px-3 py-2">
                                            <option value={EmploymentType.FULLTIME}>Vollzeit</option>
                                            <option value={EmploymentType.PARTTIME}>Teilzeit</option>
                                            <option value={EmploymentType.MARGINAL}>Geringfügig</option>
                                            <option value={EmploymentType.FREELANCE}>Freier Dienstnehmer</option>
                                        </select>
                                    </div>
                                    <div>
                                        <label className="block text-xs font-medium text-slate-500 mb-1">Wochenstunden</label>
                                        <input type="number" step="0.5" value={employeeForm.weeklyHours || ''} onChange={(e) => setEmployeeForm({...employeeForm, weeklyHours: parseFloat(e.target.value)})} className="w-full border border-slate-300 rounded-lg px-3 py-2" />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-medium text-slate-500 mb-1">Eintrittsdatum</label>
                                        <input type="date" value={employeeForm.entryDate || ''} onChange={(e) => setEmployeeForm({...employeeForm, entryDate: e.target.value})} className="w-full border border-slate-300 rounded-lg px-3 py-2" />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-medium text-slate-500 mb-1">Monatsbrutto (€)</label>
                                        <input type="number" step="0.01" value={employeeForm.monthlyGross || ''} onChange={(e) => setEmployeeForm({...employeeForm, monthlyGross: parseFloat(e.target.value)})} className="w-full border border-slate-300 rounded-lg px-3 py-2" />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-medium text-slate-500 mb-1">Berufsbezeichnung</label>
                                        <input type="text" value={employeeForm.jobTitle || ''} onChange={(e) => setEmployeeForm({...employeeForm, jobTitle: e.target.value})} placeholder="z.B. Facharbeiter" className="w-full border border-slate-300 rounded-lg px-3 py-2" />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-medium text-slate-500 mb-1">Kollektivvertrag</label>
                                        <input type="text" value={employeeForm.collectiveAgreement || ''} onChange={(e) => setEmployeeForm({...employeeForm, collectiveAgreement: e.target.value})} placeholder="z.B. Bau-KV" className="w-full border border-slate-300 rounded-lg px-3 py-2" />
                                    </div>
                                </div>
                            </div>
                            
                            {/* BUAK-Pflicht */}
                            <div className={`rounded-xl p-4 ${employeeForm.isBuak ? 'bg-orange-50 border-2 border-orange-300' : 'bg-slate-50 border border-slate-200'}`}>
                                <label className="flex items-center gap-3 cursor-pointer">
                                    <input 
                                        type="checkbox" 
                                        checked={employeeForm.isBuak || false} 
                                        onChange={(e) => setEmployeeForm({...employeeForm, isBuak: e.target.checked})} 
                                        className="w-5 h-5 text-orange-600 rounded" 
                                    />
                                    <div>
                                        <span className="font-semibold text-slate-900">BUAK-pflichtig (Bauarbeiter)</span>
                                        <p className="text-xs text-slate-500">Bauarbeiter-Urlaubs- und Abfertigungskasse</p>
                                    </div>
                                </label>
                                {employeeForm.isBuak && (
                                    <div className="mt-3 p-3 bg-orange-100 rounded-lg text-xs text-orange-800">
                                        <p className="font-medium">BUAK-Zuschläge (DG):</p>
                                        <p>Urlaubszuschlag 11,70% • Abfertigung 1,53% • Winterbau 0,70% • Schlechtwetter 0,70%</p>
                                    </div>
                                )}
                            </div>
                            
                            {/* Steuerliche Daten */}
                            <div>
                                <h3 className="text-sm font-semibold text-slate-700 mb-3 flex items-center gap-2">
                                    <Receipt className="w-4 h-4" /> Steuerliche Daten
                                </h3>
                                <div className="grid grid-cols-2 gap-4">
                                    <div>
                                        <label className="block text-xs font-medium text-slate-500 mb-1">Steuerklasse</label>
                                        <select value={employeeForm.taxClass} onChange={(e) => setEmployeeForm({...employeeForm, taxClass: e.target.value as TaxClass})} className="w-full border border-slate-300 rounded-lg px-3 py-2">
                                            <option value={TaxClass.SINGLE}>Ledig / Keine Absetzbeträge</option>
                                            <option value={TaxClass.AVAB}>AVAB (Alleinverdiener)</option>
                                            <option value={TaxClass.AEAB}>AEAB (Alleinerzieher)</option>
                                        </select>
                                    </div>
                                    <div>
                                        <label className="block text-xs font-medium text-slate-500 mb-1">Bundesland (für DZ)</label>
                                        <select value={employeeForm.bundesland || 'wien'} onChange={(e) => setEmployeeForm({...employeeForm, bundesland: e.target.value})} className="w-full border border-slate-300 rounded-lg px-3 py-2">
                                            <option value="wien">Wien (0,38%)</option>
                                            <option value="niederoesterreich">Niederösterreich (0,39%)</option>
                                            <option value="oberoesterreich">Oberösterreich (0,36%)</option>
                                            <option value="salzburg">Salzburg (0,39%)</option>
                                            <option value="tirol">Tirol (0,41%)</option>
                                            <option value="vorarlberg">Vorarlberg (0,39%)</option>
                                            <option value="kaernten">Kärnten (0,39%)</option>
                                            <option value="steiermark">Steiermark (0,37%)</option>
                                            <option value="burgenland">Burgenland (0,41%)</option>
                                        </select>
                                    </div>
                                    <div>
                                        <label className="block text-xs font-medium text-slate-500 mb-1">Kinder (für AVAB/AEAB)</label>
                                        <input type="number" min="0" value={employeeForm.childrenCount || 0} onChange={(e) => setEmployeeForm({...employeeForm, childrenCount: parseInt(e.target.value)})} className="w-full border border-slate-300 rounded-lg px-3 py-2" />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-medium text-slate-500 mb-1">Kinder unter 18 (Familienbonus)</label>
                                        <input type="number" min="0" value={employeeForm.childrenUnder18 || 0} onChange={(e) => setEmployeeForm({...employeeForm, childrenUnder18: parseInt(e.target.value)})} className="w-full border border-slate-300 rounded-lg px-3 py-2" />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-medium text-slate-500 mb-1">Kinder 18+ in Ausbildung</label>
                                        <input type="number" min="0" value={employeeForm.childrenOver18InEducation || 0} onChange={(e) => setEmployeeForm({...employeeForm, childrenOver18InEducation: parseInt(e.target.value)})} className="w-full border border-slate-300 rounded-lg px-3 py-2" />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-medium text-slate-500 mb-1">Freibetrag (€/Jahr)</label>
                                        <input type="number" step="0.01" placeholder="aus Freibetragsbescheid" value={employeeForm.freibetrag || ''} onChange={(e) => setEmployeeForm({...employeeForm, freibetrag: parseFloat(e.target.value)})} className="w-full border border-slate-300 rounded-lg px-3 py-2" />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-medium text-slate-500 mb-1">Pendlerpauschale (€/Monat)</label>
                                        <input type="number" step="0.01" placeholder="aus L34" value={employeeForm.pendlerPauschale || ''} onChange={(e) => setEmployeeForm({...employeeForm, pendlerPauschale: parseFloat(e.target.value)})} className="w-full border border-slate-300 rounded-lg px-3 py-2" />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-medium text-slate-500 mb-1">Pendlereuro (€/Monat)</label>
                                        <input type="number" step="0.01" placeholder="Auszahlung mit Gehalt" value={employeeForm.pendlerEuro || ''} onChange={(e) => setEmployeeForm({...employeeForm, pendlerEuro: parseFloat(e.target.value)})} className="w-full border border-slate-300 rounded-lg px-3 py-2" />
                                    </div>
                                </div>
                            </div>
                            
                            {/* Kostenstelle */}
                            <div>
                                <h3 className="text-sm font-semibold text-slate-700 mb-3 flex items-center gap-2">
                                    <Building2 className="w-4 h-4" /> Kostenstelle
                                </h3>
                                <div>
                                    <label className="block text-xs font-medium text-slate-500 mb-1">Standard-Kostenstelle</label>
                                    <select value={employeeForm.defaultCostCenterId || ''} onChange={(e) => setEmployeeForm({...employeeForm, defaultCostCenterId: e.target.value})} className="w-full border border-slate-300 rounded-lg px-3 py-2">
                                        <option value="">Keine Kostenstelle</option>
                                        {costCenters.map(cc => (
                                            <option key={cc.id} value={cc.id}>{cc.code} - {cc.name}</option>
                                        ))}
                                    </select>
                                </div>
                            </div>
                            
                            {/* Status */}
                            <div className="flex items-center gap-3">
                                <input type="checkbox" id="isActive" checked={employeeForm.isActive} onChange={(e) => setEmployeeForm({...employeeForm, isActive: e.target.checked})} className="w-4 h-4 text-indigo-600 rounded" />
                                <label htmlFor="isActive" className="text-sm text-slate-700">Mitarbeiter ist aktiv</label>
                            </div>
                        </div>
                        
                        <div className="flex justify-end gap-3 p-6 border-t border-slate-200">
                            <button onClick={() => { setShowEmployeeModal(false); setEditingEmployee(null); resetEmployeeForm(); }} className="px-4 py-2 text-slate-600 hover:bg-slate-100 rounded-lg">
                                Abbrechen
                            </button>
                            <button onClick={handleSaveEmployee} className="px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 flex items-center gap-2">
                                <Save className="w-4 h-4" /> Speichern
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Payslip Creation Modal */}
            {showPayslipModal && selectedEmployee && (
                <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4 overflow-y-auto">
                    <div className="bg-white rounded-2xl shadow-xl max-w-4xl w-full my-8">
                        <div className="flex items-center justify-between p-6 border-b border-slate-200">
                            <div className="flex items-center gap-4">
                                <div className={`w-14 h-14 rounded-full flex items-center justify-center text-white font-bold text-lg ${selectedEmployee.isBuak ? 'bg-gradient-to-br from-orange-500 to-amber-600' : 'bg-gradient-to-br from-indigo-500 to-purple-600'}`}>
                                    {selectedEmployee.firstName[0]}{selectedEmployee.lastName[0]}
                                </div>
                                <div>
                                    <h2 className="text-xl font-bold text-slate-900">Lohnabrechnung erstellen</h2>
                                    <p className="text-sm text-slate-500">{selectedEmployee.firstName} {selectedEmployee.lastName} • {formatCurrency(selectedEmployee.monthlyGross || 0)} Brutto</p>
                                    {selectedEmployee.isBuak && (
                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-orange-100 text-orange-700 rounded text-xs font-medium mt-1">
                                            <Building2 className="w-3 h-3" /> BUAK-pflichtig
                                        </span>
                                    )}
                                </div>
                            </div>
                            <button onClick={() => { setShowPayslipModal(false); setSelectedEmployee(null); }} className="p-2 hover:bg-slate-100 rounded-lg">
                                <X className="w-5 h-5" />
                            </button>
                        </div>
                        
                        <div className="grid grid-cols-2 gap-6 p-6">
                            {/* Linke Spalte: Eingaben */}
                            <div className="space-y-4">
                                <h3 className="font-semibold text-slate-700 flex items-center gap-2">
                                    <Calendar className="w-4 h-4" /> Abrechnungszeitraum
                                </h3>
                                <div className="grid grid-cols-3 gap-3">
                                    <div>
                                        <label className="block text-xs font-medium text-slate-500 mb-1">Monat</label>
                                        <select value={payslipForm.month} onChange={(e) => setPayslipForm({...payslipForm, month: parseInt(e.target.value)})} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm">
                                            {[...Array(14)].map((_, i) => (
                                                <option key={i+1} value={i+1}>
                                                    {i < 12 ? ['Jän', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'][i] : i === 12 ? 'UG (13.)' : 'WG (14.)'}
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                    <div>
                                        <label className="block text-xs font-medium text-slate-500 mb-1">Jahr</label>
                                        <input type="number" value={payslipForm.year} onChange={(e) => setPayslipForm({...payslipForm, year: parseInt(e.target.value)})} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm" />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-medium text-slate-500 mb-1">Kostenstelle</label>
                                        <select value={payslipForm.costCenterId || ''} onChange={(e) => setPayslipForm({...payslipForm, costCenterId: e.target.value})} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm">
                                            <option value="">-</option>
                                            {costCenters.map(cc => (
                                                <option key={cc.id} value={cc.id}>{cc.code}</option>
                                            ))}
                                        </select>
                                    </div>
                                </div>
                                
                                <h3 className="font-semibold text-slate-700 flex items-center gap-2 pt-2">
                                    <Euro className="w-4 h-4" /> Bezüge
                                </h3>
                                <div className="grid grid-cols-2 gap-3">
                                    <div>
                                        <label className="block text-xs font-medium text-slate-500 mb-1">Überstunden 50% (Stunden)</label>
                                        <input type="number" step="0.5" value={payslipForm.overtime50 || ''} placeholder="0" onChange={(e) => setPayslipForm({...payslipForm, overtime50: parseFloat(e.target.value) || 0})} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm" />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-medium text-slate-500 mb-1">Überstunden 100% (Stunden)</label>
                                        <input type="number" step="0.5" value={payslipForm.overtime100 || ''} placeholder="0" onChange={(e) => setPayslipForm({...payslipForm, overtime100: parseFloat(e.target.value) || 0})} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm" />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-medium text-slate-500 mb-1">Zulagen/Prämien (€)</label>
                                        <input type="number" step="0.01" value={payslipForm.bonuses || ''} placeholder="0,00" onChange={(e) => setPayslipForm({...payslipForm, bonuses: parseFloat(e.target.value) || 0})} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm" />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-medium text-slate-500 mb-1">Sachbezüge (€)</label>
                                        <input type="number" step="0.01" value={payslipForm.benefits || ''} placeholder="0,00" onChange={(e) => setPayslipForm({...payslipForm, benefits: parseFloat(e.target.value) || 0})} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm" />
                                    </div>
                                    <div className="col-span-2">
                                        <label className="block text-xs font-medium text-slate-500 mb-1">Sonstige Abzüge (€)</label>
                                        <input type="number" step="0.01" value={payslipForm.otherDeductions || ''} placeholder="0,00" onChange={(e) => setPayslipForm({...payslipForm, otherDeductions: parseFloat(e.target.value) || 0})} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm" />
                                    </div>
                                </div>
                                
                                {/* Mitarbeiter-Stammdaten Anzeige */}
                                <div className="bg-slate-50 rounded-xl p-4 mt-4">
                                    <h4 className="text-xs font-semibold text-slate-600 mb-2">STAMMDATEN (aus Mitarbeiterprofil)</h4>
                                    <div className="grid grid-cols-2 gap-2 text-xs">
                                        <div className="flex justify-between"><span className="text-slate-500">Steuerklasse:</span><span>{getTaxClassLabel(selectedEmployee.taxClass)}</span></div>
                                        <div className="flex justify-between"><span className="text-slate-500">Kinder (AVAB):</span><span>{selectedEmployee.childrenCount || 0}</span></div>
                                        <div className="flex justify-between"><span className="text-slate-500">Kinder &lt;18:</span><span>{selectedEmployee.childrenUnder18 || 0}</span></div>
                                        <div className="flex justify-between"><span className="text-slate-500">Pendlerpauschale:</span><span>{formatCurrency(selectedEmployee.pendlerPauschale || 0)}</span></div>
                                        <div className="flex justify-between"><span className="text-slate-500">Pendlereuro:</span><span>{formatCurrency(selectedEmployee.pendlerEuro || 0)}</span></div>
                                        <div className="flex justify-between"><span className="text-slate-500">Freibetrag/Jahr:</span><span>{formatCurrency(selectedEmployee.freibetrag || 0)}</span></div>
                                    </div>
                                </div>
                            </div>
                            
                            {/* Rechte Spalte: Live-Berechnung */}
                            <div className="space-y-4">
                                {(() => {
                                    const calc = getDetailedCalculation(selectedEmployee, payslipForm);
                                    return (
                                        <>
                                            {/* Brutto */}
                                            <div className="bg-gradient-to-r from-indigo-50 to-purple-50 rounded-xl p-4">
                                                <h4 className="text-xs font-semibold text-indigo-600 mb-2">BRUTTO</h4>
                                                <div className="space-y-1 text-sm">
                                                    <div className="flex justify-between"><span>Grundgehalt</span><span>{formatCurrency(calc.bruttoGehalt)}</span></div>
                                                    {calc.ueberstunden50Betrag > 0 && <div className="flex justify-between text-slate-600"><span>+ Überstunden 50%</span><span>{formatCurrency(calc.ueberstunden50Betrag)}</span></div>}
                                                    {calc.ueberstunden100Betrag > 0 && <div className="flex justify-between text-slate-600"><span>+ Überstunden 100%</span><span>{formatCurrency(calc.ueberstunden100Betrag)}</span></div>}
                                                    {calc.zulagen > 0 && <div className="flex justify-between text-slate-600"><span>+ Zulagen</span><span>{formatCurrency(calc.zulagen)}</span></div>}
                                                    {calc.sachbezuege > 0 && <div className="flex justify-between text-slate-600"><span>+ Sachbezüge</span><span>{formatCurrency(calc.sachbezuege)}</span></div>}
                                                    <div className="flex justify-between font-bold pt-1 border-t border-indigo-200"><span>Brutto Gesamt</span><span>{formatCurrency(calc.bruttoGesamt)}</span></div>
                                                </div>
                                            </div>
                                            
                                            {/* Abzüge DN */}
                                            <div className="bg-red-50 rounded-xl p-4">
                                                <h4 className="text-xs font-semibold text-red-600 mb-2">ABZÜGE DIENSTNEHMER</h4>
                                                <div className="space-y-1 text-sm">
                                                    <div className="flex justify-between"><span>SV-Beiträge (18,12%)</span><span className="text-red-600">-{formatCurrency(calc.svDN)}</span></div>
                                                    <div className="text-xs text-slate-500 pl-2">
                                                        KV {formatCurrency(calc.svDNDetails.krankenversicherung)} • PV {formatCurrency(calc.svDNDetails.pensionsversicherung)} • AV {formatCurrency(calc.svDNDetails.arbeitslosenversicherung)}
                                                    </div>
                                                    <div className="flex justify-between pt-1"><span>Lohnsteuer (brutto)</span><span className="text-red-600">-{formatCurrency(calc.lohnsteuerBrutto)}</span></div>
                                                    {calc.absetzbetraege > 0 && <div className="flex justify-between text-green-600 text-xs"><span className="pl-2">+ Absetzbeträge</span><span>+{formatCurrency(calc.absetzbetraege)}</span></div>}
                                                    {calc.familienbonus > 0 && <div className="flex justify-between text-green-600 text-xs"><span className="pl-2">+ Familienbonus</span><span>+{formatCurrency(calc.familienbonus)}</span></div>}
                                                    {calc.freibetrag > 0 && <div className="flex justify-between text-green-600 text-xs"><span className="pl-2">+ Freibetrag</span><span>+{formatCurrency(calc.freibetrag)}</span></div>}
                                                    <div className="flex justify-between font-medium"><span>= Lohnsteuer (netto)</span><span className="text-red-600">-{formatCurrency(calc.lohnsteuer)}</span></div>
                                                    {(payslipForm.otherDeductions || 0) > 0 && <div className="flex justify-between"><span>Sonstige Abzüge</span><span className="text-red-600">-{formatCurrency(payslipForm.otherDeductions || 0)}</span></div>}
                                                </div>
                                            </div>
                                            
                                            {/* Netto */}
                                            <div className="bg-green-100 rounded-xl p-4">
                                                <div className="flex justify-between items-center">
                                                    <div>
                                                        <h4 className="text-xs font-semibold text-green-600">NETTO AUSZAHLUNG</h4>
                                                        {calc.pendlereuro > 0 && <p className="text-xs text-green-600">inkl. {formatCurrency(calc.pendlereuro)} Pendlereuro</p>}
                                                    </div>
                                                    <span className="text-2xl font-bold text-green-700">{formatCurrency(calc.nettoGehalt - (payslipForm.otherDeductions || 0))}</span>
                                                </div>
                                            </div>
                                            
                                            {/* Lohnnebenkosten DG */}
                                            <div className="bg-slate-100 rounded-xl p-4">
                                                <h4 className="text-xs font-semibold text-slate-600 mb-2">LOHNNEBENKOSTEN DIENSTGEBER</h4>
                                                <div className="space-y-1 text-sm">
                                                    <div className="flex justify-between"><span>SV-DG (21,13%)</span><span>{formatCurrency(calc.svDG)}</span></div>
                                                    <div className="flex justify-between"><span>DB (3,70%)</span><span>{formatCurrency(calc.db)}</span></div>
                                                    <div className="flex justify-between"><span>DZ ({selectedEmployee.bundesland || 'Wien'})</span><span>{formatCurrency(calc.dz)}</span></div>
                                                    <div className="flex justify-between"><span>Kommunalsteuer (3%)</span><span>{formatCurrency(calc.kommunalsteuer)}</span></div>
                                                    {!selectedEmployee.isBuak && <div className="flex justify-between"><span>MVK (1,53%)</span><span>{formatCurrency(calc.mvk)}</span></div>}
                                                    {selectedEmployee.isBuak && (
                                                        <>
                                                            <div className="border-t border-slate-200 pt-1 mt-1">
                                                                <div className="flex justify-between text-orange-700"><span>BUAK Urlaubszuschlag</span><span>{formatCurrency(calc.buakUrlaubszuschlag)}</span></div>
                                                                <div className="flex justify-between text-orange-700"><span>BUAK Abfertigung</span><span>{formatCurrency(calc.buakAbfertigung)}</span></div>
                                                                <div className="flex justify-between text-orange-700"><span>BUAK Winterbau</span><span>{formatCurrency(calc.buakWinterbau)}</span></div>
                                                                <div className="flex justify-between text-orange-700"><span>BUAK Schlechtwetter</span><span>{formatCurrency(calc.buakSchlechtwetter)}</span></div>
                                                            </div>
                                                        </>
                                                    )}
                                                    <div className="flex justify-between font-bold pt-1 border-t border-slate-200"><span>Lohnnebenkosten</span><span>{formatCurrency(calc.lohnnebenkostenGesamt)}</span></div>
                                                </div>
                                            </div>
                                            
                                            {/* Gesamtkosten */}
                                            <div className="bg-gradient-to-r from-slate-800 to-slate-900 rounded-xl p-4 text-white">
                                                <div className="flex justify-between items-center">
                                                    <div>
                                                        <h4 className="text-xs font-semibold text-slate-300">GESAMTKOSTEN DIENSTGEBER</h4>
                                                        <p className="text-xs text-slate-400">Brutto + Lohnnebenkosten</p>
                                                    </div>
                                                    <span className="text-2xl font-bold">{formatCurrency(calc.gesamtkostenDG)}</span>
                                                </div>
                                            </div>
                                        </>
                                    );
                                })()}
                            </div>
                        </div>
                        
                        <div className="flex justify-end gap-3 p-6 border-t border-slate-200 bg-slate-50">
                            <button onClick={() => { setShowPayslipModal(false); setSelectedEmployee(null); }} className="px-4 py-2 text-slate-600 hover:bg-slate-100 rounded-lg">
                                Abbrechen
                            </button>
                            <button 
                                onClick={() => {
                                    const calc = calculatePayslip(selectedEmployee, payslipForm);
                                    const newPayslip: Payslip = {
                                        id: `ps-${Date.now()}`,
                                        employeeId: selectedEmployee.id,
                                        month: payslipForm.month || new Date().getMonth() + 1,
                                        year: payslipForm.year || new Date().getFullYear(),
                                        ...calc,
                                        type: (payslipForm.month || 1) > 12 ? (payslipForm.month === 13 ? PayslipType.VACATION : PayslipType.CHRISTMAS) : PayslipType.REGULAR,
                                        source: 'created',
                                        bookedToProject: false,
                                        createdAt: new Date().toISOString()
                                    } as Payslip;
                                    onAddPayslip(newPayslip);
                                    setShowPayslipModal(false);
                                    setSelectedEmployee(null);
                                }}
                                className="px-6 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 flex items-center gap-2"
                            >
                                <Save className="w-4 h-4" /> Lohnzettel erstellen
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Dienstvertrag Modal */}
            {showContractModal && contractEmployee && (
                <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
                    <div className="bg-white rounded-2xl shadow-xl max-w-lg w-full">
                        <div className="p-6 border-b border-slate-200">
                            <div className="flex items-center justify-between">
                                <div className="flex items-center gap-3">
                                    <div className="w-12 h-12 bg-gradient-to-br from-indigo-500 to-purple-600 rounded-full flex items-center justify-center text-white font-bold">
                                        {contractEmployee.firstName[0]}{contractEmployee.lastName[0]}
                                    </div>
                                    <div>
                                        <h2 className="text-xl font-bold text-slate-900">Dienstvertrag</h2>
                                        <p className="text-sm text-slate-500">{contractEmployee.firstName} {contractEmployee.lastName}</p>
                                    </div>
                                </div>
                                <button onClick={() => { setShowContractModal(false); setContractEmployee(null); }} className="p-2 hover:bg-slate-100 rounded-lg">
                                    <X className="w-5 h-5 text-slate-500" />
                                </button>
                            </div>
                        </div>
                        
                        <div className="p-6 space-y-6">
                            {/* Status-Anzeige */}
                            <div className={`p-4 rounded-xl ${contractEmployee.contractUrl ? 'bg-green-50 border border-green-200' : 'bg-red-50 border border-red-200'}`}>
                                <div className="flex items-center gap-3">
                                    {contractEmployee.contractUrl ? (
                                        <>
                                            <FileCheck className="w-8 h-8 text-green-600" />
                                            <div>
                                                <p className="font-semibold text-green-800">Dienstvertrag vorhanden</p>
                                                <p className="text-sm text-green-600">
                                                    Hochgeladen am {contractEmployee.contractUploadedAt ? new Date(contractEmployee.contractUploadedAt).toLocaleDateString('de-AT') : 'unbekannt'}
                                                </p>
                                            </div>
                                        </>
                                    ) : (
                                        <>
                                            <FileX className="w-8 h-8 text-red-500" />
                                            <div>
                                                <p className="font-semibold text-red-800">Dienstvertrag fehlt</p>
                                                <p className="text-sm text-red-600">Bitte Dienstvertrag generieren und hochladen</p>
                                            </div>
                                        </>
                                    )}
                                </div>
                            </div>
                            
                            {/* Aktionen */}
                            <div className="space-y-3">
                                {/* Dienstvertrag generieren */}
                                <button 
                                    onClick={async () => {
                                        setGeneratingContract(true);
                                        try {
                                            const response = await authFetch(appendPrefix(`${getApiUrl()}/employees/${contractEmployee.id}/contract/generate`), {
                                                method: 'POST'
                                            });
                                            if (response.ok) {
                                                const data = await response.json();
                                                // PDF herunterladen
                                                window.open(getUploadUrl(data.pdfUrl), '_blank');
                                            } else {
                                                const err = await response.json();
                                                alert(`Fehler: ${err.error || 'Dienstvertrag konnte nicht generiert werden'}`);
                                            }
                                        } catch (err) {
                                            alert('Fehler beim Generieren des Dienstvertrags');
                                        } finally {
                                            setGeneratingContract(false);
                                        }
                                    }}
                                    disabled={generatingContract}
                                    className="w-full flex items-center justify-center gap-3 px-4 py-4 bg-gradient-to-r from-indigo-600 to-purple-600 text-white rounded-xl hover:from-indigo-700 hover:to-purple-700 disabled:opacity-50 transition-all"
                                >
                                    {generatingContract ? (
                                        <>
                                            <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                            Generiere...
                                        </>
                                    ) : (
                                        <>
                                            <FilePlus2 className="w-5 h-5" />
                                            Dienstvertrag generieren (AT-Recht)
                                        </>
                                    )}
                                </button>
                                
                                <p className="text-center text-xs text-slate-400">
                                    Generiert einen Dienstvertrag nach österreichischem Arbeitsrecht als PDF
                                </p>
                                
                                <div className="relative">
                                    <div className="absolute inset-0 flex items-center">
                                        <div className="w-full border-t border-slate-200"></div>
                                    </div>
                                    <div className="relative flex justify-center text-xs">
                                        <span className="px-2 bg-white text-slate-400">oder</span>
                                    </div>
                                </div>
                                
                                {/* Unterschriebenen Dienstvertrag hochladen */}
                                <input 
                                    type="file" 
                                    ref={contractInputRef}
                                    accept="application/pdf,image/*"
                                    onChange={async (e) => {
                                        const file = e.target.files?.[0];
                                        if (!file) return;
                                        
                                        setUploadingContract(true);
                                        try {
                                            const formData = new FormData();
                                            formData.append('file', file);
                                            
                                            const response = await authFetch(appendPrefix(`${getApiUrl()}/employees/${contractEmployee.id}/contract/upload`), {
                                                method: 'POST',
                                                body: formData
                                            });
                                            
                                            if (response.ok) {
                                                const data = await response.json();
                                                // Employee aktualisieren
                                                onUpdateEmployee({
                                                    ...contractEmployee,
                                                    contractUrl: data.fileUrl,
                                                    contractUploadedAt: new Date().toISOString()
                                                });
                                                setContractEmployee({
                                                    ...contractEmployee,
                                                    contractUrl: data.fileUrl,
                                                    contractUploadedAt: new Date().toISOString()
                                                });
                                                alert('✅ Dienstvertrag hochgeladen!');
                                            } else {
                                                const err = await response.json();
                                                alert(`Fehler: ${err.error || 'Upload fehlgeschlagen'}`);
                                            }
                                        } catch (err) {
                                            alert('Fehler beim Hochladen');
                                        } finally {
                                            setUploadingContract(false);
                                            if (contractInputRef.current) contractInputRef.current.value = '';
                                        }
                                    }}
                                    className="hidden"
                                />
                                <button 
                                    onClick={() => contractInputRef.current?.click()}
                                    disabled={uploadingContract}
                                    className="w-full flex items-center justify-center gap-3 px-4 py-4 border-2 border-dashed border-slate-300 text-slate-600 rounded-xl hover:border-indigo-400 hover:bg-indigo-50 disabled:opacity-50 transition-all"
                                >
                                    {uploadingContract ? (
                                        <>
                                            <div className="w-5 h-5 border-2 border-indigo-400 border-t-transparent rounded-full animate-spin" />
                                            Lade hoch...
                                        </>
                                    ) : (
                                        <>
                                            <Upload className="w-5 h-5" />
                                            Unterschriebenen Dienstvertrag hochladen
                                        </>
                                    )}
                                </button>
                            </div>
                            
                            {/* Vorhandenen Vertrag ansehen */}
                            {contractEmployee.contractUrl && (
                                <div className="pt-4 border-t border-slate-200">
                                    <a 
                                        href={getUploadUrl(contractEmployee.contractUrl)}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="flex items-center justify-center gap-2 text-indigo-600 hover:text-indigo-700 font-medium"
                                    >
                                        <Eye className="w-4 h-4" />
                                        Aktuellen Dienstvertrag ansehen
                                    </a>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default Payroll;
