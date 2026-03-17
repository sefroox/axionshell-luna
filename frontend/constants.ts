
import { Invoice, InvoiceStatus, Project, Status, Task, Notification, CostCenter, User, BankAccount, BankTransaction, CompanySettings, Contact, Loan, OfferStatus, OrderStatus, ServiceItem } from './types';
import { LayoutDashboard, FolderKanban, FileText, Inbox, BarChart3, Settings, CheckSquare, Search, AlertTriangle, Landmark, Send, Users, Contact as ContactIcon, Banknote, Briefcase, FileSignature, Shield, Archive, Wallet, Package } from 'lucide-react';

export const NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'contacts', label: 'Kontakte', icon: Users },
  { id: 'projects', label: 'Projekte / Bauakte', icon: FolderKanban },
  { id: 'offers', label: 'Angebote & Aufträge', icon: FileSignature },
  { id: 'loans', label: 'Darlehen & Kredite', icon: Banknote }, 
  { id: 'banking', label: 'Banking & Finanzen', icon: Landmark },
  { id: 'inbox', label: 'KI-Posteingang', icon: Inbox },
  { id: 'invoices', label: 'Eingangsrechnungen', icon: FileText },
  { id: 'outgoing', label: 'Ausgangsrechnungen', icon: Send },
  { id: 'dunning', label: 'Mahnwesen', icon: AlertTriangle },
  { id: 'accounting', label: 'Buchhaltung / KSt', icon: BarChart3 },
  { id: 'assets', label: 'Anlagenverzeichnis', icon: Package },
  { id: 'payroll', label: 'Lohnverrechnung', icon: Wallet },
  { id: 'tax', label: 'Steuerberater & UVA', icon: Briefcase },
  { id: 'tasks', label: 'Aufgaben', icon: CheckSquare },
  { id: 'archive', label: 'Dokumenten-Archiv', icon: Archive },
  { id: 'audit', label: 'Audit & Backups', icon: Shield },
  { id: 'system', label: 'System & Einstellungen', icon: Settings },
];

export const INITIAL_CATEGORIES = [
  'Sonstiges',
  'Material',
  'Dienstleistung',
  'Miete',
  'KFZ-Kosten',
  'Büromaterial',
  'Werbung',
  'Telefon & Internet',
  'Versicherung',
  'Verpflegung / Repräsentation'
];

export const INITIAL_SERVICE_CATALOG: ServiceItem[] = [
    { id: 's1', title: 'Regiestunde Facharbeiter', description: 'Facharbeiter inkl. Werkzeug', unitPrice: 65.00, unitType: 'hours', taxRate: 20 },
    { id: 's2', title: 'Regiestunde Helfer', description: 'Bauhelfer', unitPrice: 45.00, unitType: 'hours', taxRate: 20 },
    { id: 's3', title: 'Anfahrtspauschale', description: 'Zone 1', unitPrice: 55.00, unitType: 'flat', taxRate: 20 }
];

export const DEFAULT_OFFER_INTRO = "Gerne bieten wir Ihnen freibleibend folgende Leistungen an:";
export const DEFAULT_OFFER_FOOTER = "Wir freuen uns auf eine gute Zusammenarbeit.\n\nZahlungsziel: 14 Tage netto.\nEs gelten unsere allgemeinen Geschäftsbedingungen (AGB).";

export const INITIAL_COMPANY_SETTINGS: CompanySettings = {
    name: 'Meine Firma GmbH',
    address: 'Firmenstraße 1',
    zip: '1010',
    city: 'Stadt',
    email: 'office@firma.at',
    phone: '+43 1 234 56 78',
    website: 'www.firma.at',
    uid: '',
    fn: '',
    court: '',
    bankName: '',
    iban: '',
    bic: '',
    owner: '',
    logoUrl: '', 
    aiProvider: 'google', 
    aiModel: 'gemini-2.5-flash',
    whatsappConnected: false,
    chibiEnabled: true,  // KI-Assistent standardmäßig aktiv
    emailConfig: {
        incomingHost: '',
        incomingPort: '993',
        incomingUser: '',
        incomingPass: '',
        incomingSecure: true,
        outgoingHost: '',
        outgoingPort: '587',
        outgoingUser: '',
        outgoingPass: '',
        outgoingSecure: true,
        senderName: 'Buchhaltung'
    },
    finApiConfig: {
        clientId: '',
        clientSecret: '',
        sandbox: true
    },
    dunningSettings: {
        enabled: true,
        reminderDaysAfterDue: 1,
        dunning1DaysAfterReminder: 7,
        dunning2DaysAfterDunning1: 7,
        legalDaysAfterDunning2: 7,
        reminderFee: 0,
        dunning1Fee: 5,
        dunning2Fee: 10,
        autoSendEmails: false,
        lawyerEmail: '',
        lawyerName: ''
    }
};

export const MOCK_USERS: User[] = [
  { 
      id: 'admin', name: 'admin', email: 'admin', role: 'admin', lastLogin: '-',
      allowedModules: NAV_ITEMS.map(i => i.id), canApprove: true
  }
];

export const MOCK_CONTACTS: Contact[] = [];
export const MOCK_COST_CENTERS: CostCenter[] = [];
export const MOCK_PROJECTS: Project[] = [];
export const MOCK_INVOICES: Invoice[] = [];
export const MOCK_TASKS: Task[] = [];
export const MOCK_NOTIFICATIONS: Notification[] = [];
export const MOCK_BANK_ACCOUNTS: BankAccount[] = [];
export const MOCK_TRANSACTIONS: BankTransaction[] = [];
export const MOCK_LOANS: Loan[] = [];
