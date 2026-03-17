
export enum Status {
  ACTIVE = 'Aktiv',
  PENDING = 'Ausstehend',
  COMPLETED = 'Abgeschlossen',
  WARNING = 'Warnung',
  CRITICAL = 'Kritisch',
  ARCHIVED = 'Archiviert'
}

// CreatedBy kann String (alt) oder Objekt (neu, von KI) sein
export type CreatedByType = string | {
  id: string;
  name: string;
  isApi?: boolean;
};

// Helper um createdBy Namen zu extrahieren
export const getCreatedByName = (createdBy?: CreatedByType): string => {
  if (!createdBy) return 'System';
  if (typeof createdBy === 'string') return createdBy;
  return createdBy.name || 'System';
};

export const isCreatedByApi = (createdBy?: CreatedByType): boolean => {
  if (!createdBy || typeof createdBy === 'string') return false;
  return createdBy.isApi === true;
};

export enum InvoiceStatus {
  DRAFT = 'Entwurf',
  PENDING_APPROVAL = 'Warte auf Freigabe',
  APPROVED = 'Freigegeben', // Offen
  SENT = 'Versendet',
  CAPTURED = 'Erfasst',
  PAID = 'Bezahlt',
  PARTIALLY_PAID = 'Teilbezahlt',
  OVERDUE = 'Überfällig',
  CANCELLED = 'Storniert',
  // Mahnstufen
  REMINDER = 'Zahlungserinnerung',
  DUNNING_1 = '1. Mahnung',
  DUNNING_2 = '2. Mahnung',
  LEGAL = 'Inkasso'
}

// Mahnwesen Types
export interface DunningRecord {
  id: string;
  date: string;
  level: 'reminder' | 'dunning1' | 'dunning2' | 'legal';
  sentVia: 'email' | 'manual' | 'post';
  sentTo?: string;
  sentBy: string;
  notes?: string;
  emailSent?: boolean;
  responseDate?: string;
  response?: string;
}

export interface DunningSettings {
  enabled: boolean;
  reminderDaysAfterDue: number;  // Default: 3 (Tage nach Fälligkeit)
  dunning1DaysAfterReminder: number;  // Default: 7
  dunning2DaysAfterDunning1: number;  // Default: 14
  legalDaysAfterDunning2: number;  // Default: 14
  reminderFee: number;  // Mahngebühr Stufe 1
  dunning1Fee: number;  // Mahngebühr Stufe 2
  dunning2Fee: number;  // Mahngebühr Stufe 3
  autoSendEmails: boolean;
  lawyerEmail?: string;
  lawyerName?: string;
  // E-Mail Vorlagen (Platzhalter: {kunde}, {rechnungsnummer}, {betrag}, {fälligkeitsdatum}, {firma}, {mahngebühr})
  reminderSubject?: string;
  reminderText?: string;
  dunning1Subject?: string;
  dunning1Text?: string;
  dunning2Subject?: string;
  dunning2Text?: string;
  // Anwalts-Vorlage (Platzhalter: {kunde}, {kundenadresse}, {kundenuid}, {rechnungsnummer}, {rechnungsdatum}, {betrag}, {fälligkeitsdatum}, {firma}, {firmenadresse}, {mahngebühren}, {gesamtforderung}, {mahnverlauf})
  lawyerSubject?: string;
  lawyerText?: string;
}

export enum OfferStatus {
  DRAFT = 'Entwurf',
  SENT = 'Versendet',
  ACCEPTED = 'Angenommen',
  REJECTED = 'Abgelehnt',
  CONVERTED = 'Beauftragt',
  PARTIAL = 'Teilabgerechnet',
  COMPLETED = 'Abgeschlossen',
  EXCEEDED = 'Überschritten'
}

export enum OrderStatus {
  PENDING = 'Vorbereitung',
  IN_PROGRESS = 'In Arbeit',
  COMPLETED = 'Erledigt',
  BILLED = 'Abgerechnet',
  CANCELLED = 'Storniert'
}

export type UserRole = 'admin' | 'user';

export interface Company {
    id: string;
    name: string;
    dbPrefix: string; 
    created: string;
}

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  lastLogin?: string;
  password?: string;
  // Berechtigungen
  allowedModules?: string[]; // IDs der Module, die der User sehen darf
  canApprove?: boolean;      // Darf Rechnungen freigeben und löschen (außer Entwürfe)
  canCreateCompanies?: boolean; // Darf neue Firmen/Mandanten anlegen
  allowedCompanies?: string[]; // IDs der Firmen, die der User sehen darf (leer = alle)
  // API-Benutzer (für KI)
  isApiUser?: boolean;       // Ist dies ein KI/Bot-Benutzer?
  apiKey?: string;           // API-Key für Authentifizierung (nur Anfang sichtbar)
  apiKeyActive?: boolean;    // Ist der API-Key aktiv?
  apiKeyCreated?: string;    // Wann wurde der Key erstellt?
  lastApiAccess?: string;    // Letzter API-Zugriff
  // KI-Modul-Berechtigungen (granular)
  modulePermissions?: {      // 'none' | 'read' | 'readwrite' pro Modul
    [moduleId: string]: 'read' | 'readwrite';
  };
  // IP-Sicherheit für KI-Benutzer
  registeredIP?: string;     // IP-Adresse bei erster Anmeldung (KI wird daran gebunden)
  firstApiAccess?: string;   // Zeitpunkt der ersten API-Anmeldung
}

export interface Contact {
  id: string;
  type: 'customer' | 'supplier' | 'both';
  companyName?: string;
  company?: string;
  firstName?: string;
  lastName?: string;
  customerNumber?: string; 
  address: string;
  zip: string;
  city: string;
  country: string;
  uid?: string; 
  email?: string;
  phone?: string;
  iban?: string; 
  bic?: string;
  notes?: string;
}

// E-Mail Signatur
export interface EmailSignature {
  id: string;
  name: string;        // z.B. "Geschäftlich", "Privat", "Kurz"
  content: string;     // Der Signatur-Text
  isDefault?: boolean; // Standard-Signatur
  logoUrl?: string;    // Logo als Base64 Data-URL
  logoWidth?: number;  // Logo-Breite in Pixel (default: 150)
}

export interface EmailConfig {
  incomingHost: string;
  incomingPort: string;
  incomingUser: string;
  incomingPass: string;
  incomingSecure: boolean;
  outgoingHost: string;
  outgoingPort: string;
  outgoingUser: string;
  outgoingPass: string;
  outgoingSecure: boolean;
  senderName: string;
  signature?: string;           // Legacy: alte einzelne Signatur
  signatures?: EmailSignature[]; // NEU: mehrere Signaturen
  defaultSignatureId?: string;   // NEU: ID der Standard-Signatur
}

// NEU: E-Mail-Konto (für mehrere Postfächer)
export interface EmailAccount {
  id: string;
  name: string;              // "Geschäftlich", "Privat", "Info"
  email: string;             // "test@bb-asset.at"
  // IMAP (Empfang)
  incomingHost: string;
  incomingPort: string;
  incomingUser: string;
  incomingPass: string;
  incomingSecure: boolean;
  // SMTP (Senden)
  outgoingHost: string;
  outgoingPort: string;
  outgoingUser: string;
  outgoingPass: string;
  outgoingSecure: boolean;
  senderName: string;
  // Signaturen
  signatures?: EmailSignature[];
  defaultSignatureId?: string;
  // Status
  isDefault?: boolean;       // Standard-Konto
  isActive?: boolean;        // Konto aktiv/deaktiviert
  lastSync?: string;         // Letzter Sync Timestamp
  color?: string;            // Optional: Farbmarkierung
}

// NEU: FinAPI Konfiguration
export interface FinApiConfig {
  clientId: string;
  clientSecret: string;
  decryptionKey?: string;
  sandbox: boolean; 
}

export interface CompanySettings {
  name: string;
  address: string;
  street?: string;       // Straße separat für U30
  houseNumber?: string;  // Hausnummer separat für U30
  stairDoor?: string;    // Stiege/Tür z.B. "Stiege 2 / Top 5"
  zip: string;
  city: string;
  email: string;
  phone: string;
  website: string;
  uid: string;
  taxNumber?: string;    // Steuernummer für U30 (z.B. "12/345/6789")
  taxOffice?: string;    // Finanzamt für U30
  fn: string;
  court: string;
  bankName: string;
  iban: string;
  bic: string;
  owner: string;
  logoUrl?: string;
  logoWidth?: number;    // Original Logo Breite in Pixel
  logoHeight?: number;   // Original Logo Höhe in Pixel
  // aiApiKey entfernt - KI-Keys nur im Backend (.env)
  aiApiKey?: string;     // Kunden-eigener KI API Key (Gemini/OpenRouter)
  aiProvider?: 'google' | 'openrouter';
  aiModel?: string;
  whatsappConnected?: boolean;
  emailConfig?: EmailConfig;           // Legacy: einzelnes E-Mail-Konto
  emailAccounts?: EmailAccount[];      // NEU: mehrere E-Mail-Konten
  activeEmailAccountId?: string;       // NEU: aktuell aktives Konto
  finApiConfig?: FinApiConfig; // NEU
  dunningSettings?: DunningSettings; // Mahnwesen-Einstellungen
  chibiEnabled?: boolean; // KI-Assistent ein/aus
  
  // Rechtsform & Bilanzierung
  legalForm?: 'einzelunternehmen' | 'gmbh' | 'kg' | 'og' | 'ag' | 'gesnbr' | 'verein';
  isSmallBusiness?: boolean;  // Kleinunternehmerregelung (§6 Abs 1 Z 27 UStG)
  foundingDate?: string;      // Gründungsdatum
  shareCapital?: number;      // Stammkapital (bei Kapitalgesellschaften)
  fiscalYearStart?: string;   // Wirtschaftsjahr-Beginn (MM-DD), default: 01-01
  
  // Fortlaufende Nummerierung
  invoiceNumberPrefix?: string;   // z.B. "AR" oder "RE"
  invoiceNumberDigits?: number;   // Anzahl Stellen (z.B. 4 = 0001)
  nextInvoiceNumber?: number;     // Nächste fortlaufende Nummer
  
  offerNumberPrefix?: string;     // z.B. "AN" oder "ANG"
  offerNumberDigits?: number;     
  nextOfferNumber?: number;       
  
  orderNumberPrefix?: string;     // z.B. "AU" oder "AB"
  orderNumberDigits?: number;     
  nextOrderNumber?: number;
  
  // Rechnungsdesign
  invoiceDesign?: 'design_1' | 'design_2' | 'design_3' | 'design_4' | 'design_5';
  
  // Zusätzliche Firmeninfos (für Design 5)
  vatId?: string;                 // USt-ID Nummer
  ceo?: string;                   // Geschäftsführer
}

// ============================================
// ANLAGEVERMÖGEN / ASSET REGISTER
// ============================================

export type AssetCategory = 
  | 'immaterielle'     // Immaterielle Vermögenswerte (Software, Lizenzen, Patente)
  | 'grundstuecke'     // Grundstücke (keine AfA)
  | 'gebaeude'         // Gebäude
  | 'maschinen'        // Maschinen und maschinelle Anlagen
  | 'fahrzeuge'        // Fahrzeuge (PKW, LKW)
  | 'bga'              // Betriebs- und Geschäftsausstattung
  | 'edv'              // EDV-Anlagen, Computer
  | 'finanzanlagen';   // Beteiligungen, Wertpapiere

export type DepreciationMethod = 'linear' | 'degressiv' | 'keine'; // Österreich: meist linear

export interface Asset {
  id: string;
  name: string;                      // Bezeichnung der Anlage
  description?: string;              // Detailbeschreibung
  category: AssetCategory;           // Anlagekategorie
  
  // Anschaffung
  acquisitionDate: string;           // Anschaffungsdatum
  acquisitionCost: number;           // Anschaffungskosten (AK) inkl. Nebenkosten
  invoiceId?: string;                // Verknüpfte Eingangsrechnung
  supplier?: string;                 // Lieferant
  serialNumber?: string;             // Seriennummer/Inventarnummer
  location?: string;                 // Standort
  
  // Fotos/Bilder
  photos?: string[];                 // Array von Foto-URLs/Pfaden
  
  // AfA-Berechnung
  depreciationMethod: DepreciationMethod;
  usefulLifeYears: number;           // Nutzungsdauer in Jahren (lt. AfA-Tabelle)
  residualValue?: number;            // Restwert (meist 0)
  isGWG?: boolean;                   // Geringwertiges Wirtschaftsgut (bis €1.000)
  gwgYear?: number;                  // Jahr der GWG-Sofortabschreibung
  
  // Berechnete Werte (werden jährlich aktualisiert)
  currentBookValue: number;          // Aktueller Buchwert
  totalDepreciation: number;         // Kumulierte Abschreibung
  annualDepreciation: number;        // Jährliche AfA
  
  // Abgang
  disposalDate?: string;             // Datum des Abgangs
  disposalReason?: 'verkauf' | 'verschrottung' | 'diebstahl' | 'sonstiges';
  disposalValue?: number;            // Erlös bei Verkauf
  disposalNote?: string;
  
  // Projekt-Zuordnung
  projectId?: string;                // Zuordnung zu Projekt
  costCenterId?: string;             // Zuordnung zu Kostenstelle
  
  // Metadaten
  createdAt?: string;
  updatedAt?: string;
  createdBy?: string;
}

// AfA-Tabelle Österreich (Standard-Nutzungsdauern)
export const AFA_TABLE_AUSTRIA: Record<AssetCategory, { defaultYears: number; minYears: number; maxYears: number; description: string }> = {
  immaterielle: { defaultYears: 5, minYears: 3, maxYears: 15, description: 'Software, Lizenzen, Patente' },
  grundstuecke: { defaultYears: 0, minYears: 0, maxYears: 0, description: 'Grundstücke (keine AfA)' },
  gebaeude: { defaultYears: 33, minYears: 25, maxYears: 50, description: 'Gebäude (Betriebsgebäude)' },
  maschinen: { defaultYears: 10, minYears: 5, maxYears: 20, description: 'Maschinen, Produktionsanlagen' },
  fahrzeuge: { defaultYears: 8, minYears: 5, maxYears: 10, description: 'PKW, LKW, Nutzfahrzeuge' },
  bga: { defaultYears: 10, minYears: 5, maxYears: 15, description: 'Büromöbel, Einrichtung' },
  edv: { defaultYears: 3, minYears: 3, maxYears: 5, description: 'Computer, Server, Drucker' },
  finanzanlagen: { defaultYears: 0, minYears: 0, maxYears: 0, description: 'Beteiligungen (keine planm. AfA)' }
};

export interface CostCenter {
  id: string;
  name: string;
  code: string;
  budget: number;
  used: number;
  manager: string;
  createdBy: string;
  createdAt: string;
  approvedBy?: string;
}

export interface ServiceItem {
  id: string;
  title: string;
  description?: string;
  unitPrice: number;
  unitType: 'piece' | 'days' | 'hours' | 'flat' | 'm2' | 'm3' | 'lfm';
  taxRate: 10 | 20;
}

export interface InvoiceItem {
  id: string;
  offerItemId?: string; // Link back to original offer item
  description: string;
  notes?: string; 
  quantity: number;
  unitType?: 'piece' | 'days' | 'hours' | 'flat' | 'm2' | 'm3' | 'lfm'; 
  dateFrom?: string; 
  dateTo?: string;   
  unitPriceNet: number;
  taxRate: 10 | 20;
  totalNet: number;
  totalGross: number;
}

export interface InvoiceAllocation {
  id: string;
  amount: number;
  type: 'project' | 'cost_center';
  entityId: string;
  subcontractorOfferId?: string; // Verknüpfung zu SUB-Angebot
  category?: string; // Kostenart für diesen Split
  amountMode?: 'amount' | 'percent' | 'rest'; // Eingabemodus
  percentValue?: number; // Prozent-Wert wenn amountMode='percent'
}

export interface ApprovalData {
  approvedBy: string;
  approvedAt: string;
  approvedAmount?: number; // The amount written on the stamp
  originalAmount?: number; // The original amount before approval (if changed)
}

export interface InvoiceComment {
  id: string;
  text: string;
  author: string;
  date: string;
}

export interface PaymentRecord {
  id: string;
  date: string;
  amount: number;
  recordedBy: string;
  type: 'full' | 'partial';
}

// Für Rechnungen mit mehreren MwSt-Sätzen
export interface VatLine {
  id: string;
  rate: number;      // 20, 10, 13, 0
  netAmount: number;
  taxAmount: number;
  grossAmount: number;
}

export interface Invoice {
  id: string;
  number: string;
  type: 'incoming' | 'outgoing';
  contactId?: string;
  offerId?: string; // Link to Offer 
  subcontractorOfferId?: string; // Link to SUB-Angebot
  supplier?: string; 
  customer?: string; 
  customerNumber?: string; 
  showCustomerNumber?: boolean; 
  showQrCode?: boolean;  // QR-Code für Zahlung anzeigen
  customerAddress?: string;
  customerUID?: string; 
  projectId?: string; 
  costCenterId?: string; 
  locationAddress?: string; 
  amount: number;
  vatAmount?: number;
  vatRate?: number;
  taxRate?: number;
  description?: string;
  // Lieferanten-Details (aus KI-Analyse)
  supplierAddress?: string;
  supplierStreet?: string;
  supplierZip?: string;
  supplierCity?: string;
  supplierCountry?: string;
  supplierUID?: string;
  supplierUid?: string;  // Alternative Schreibweise
  supplierEmail?: string;
  supplierPhone?: string;
  iban?: string;
  bic?: string;
  paymentReference?: string;
  sourceEmailId?: string;
  
  // EU & Steuer-Sonderfälle
  isIntraEU?: boolean;           // Innergemeinschaftlicher Erwerb/Lieferung
  isReverseCharge?: boolean;     // Reverse Charge (§19 UStG Bauleistungen)
  euCountryCode?: string;        // z.B. "DE", "IT", "HU"
  
  // Zahlungslogik
  paidAmount?: number;
  paidVia?: 'reconciliation' | 'manual'; // Wie wurde bezahlt markiert
  paymentHistory?: PaymentRecord[];
  paidDate?: string; // Datum der letzten/vollständigen Zahlung
  
  // Skonto/Nachlass
  discountType?: 'percent' | 'amount';  // Art des Nachlasses
  discountValue?: number;               // Prozent oder Betrag
  discountAmount?: number;              // Berechneter Nachlass-Betrag
  discountReason?: string;              // Grund (z.B. "Skonto 14 Tage", "Mängelabzug")
  
  taxAmount?: number;
  netAmount?: number;
  vatLines?: VatLine[]; // Für Rechnungen mit mehreren MwSt-Sätzen
  items?: InvoiceItem[];
  allocations?: InvoiceAllocation[]; // Für Split-Buchungen
  date: string;
  dueDate: string;
  
  status: InvoiceStatus;
  category?: string; 
  aiSuggestion?: string;
  fileUrl?: string; 
  createdBy?: string;
  createdAt?: string;
  updatedAt?: string;
  approvalData?: ApprovalData; 
  comments?: InvoiceComment[];
  linkedTransactionId?: string;
  
  // Versand-Tracking
  sentAt?: string;        // Zeitpunkt des E-Mail-Versands (ISO)
  sentTo?: string;        // E-Mail-Adresse des Empfängers
  
  // Custom Texts
  introText?: string;
  footerText?: string;
  
  // Mahnwesen
  dunningHistory?: DunningRecord[];
  dunningLevel?: 0 | 1 | 2 | 3 | 4;  // 0=Normal, 1=Erinnerung, 2=Mahnung1, 3=Mahnung2, 4=Inkasso
  lastDunningDate?: string;
  nextDunningDate?: string;
  totalDunningFees?: number;
  dunningBlocked?: boolean;  // Mahnung gesperrt (z.B. bei Reklamation)
  dunningBlockReason?: string;
  
  // Externe Rechnungen (importiert statt intern erstellt)
  isExternal?: boolean;       // true = hochgeladene externe Rechnung
  originalFileName?: string;  // Original-Dateiname beim Upload
  
  // Status-Backup für Zuweisungs-Aufhebung
  statusBeforeAssignment?: InvoiceStatus;  // Ursprünglicher Status vor Banking-Zuweisung
  paidAmountBeforeAssignment?: number;     // Ursprünglicher paidAmount vor Banking-Zuweisung
  
  // Teilrechnungen (Partial Invoices)
  isPartialInvoice?: boolean;       // Toggle: Als Teilrechnung erstellen
  partialInvoiceNumber?: number;    // TR 1, TR 2, TR 3...
  isFinalInvoice?: boolean;         // Schlussrechnung
  contractAmount?: number;          // Auftragssumme aus Angebot (netto)
  
  // Storno
  isStorno?: boolean;               // Diese Rechnung ist eine Storno-Rechnung
  stornoOfInvoiceId?: string;       // ID der Original-Rechnung die storniert wurde
  stornedByInvoiceId?: string;      // ID der Storno-Rechnung (auf der Original-Rechnung)
}

export interface Offer {
  id: string;
  number: string;
  date: string;
  validUntil: string;
  contactId?: string;
  customerName: string;
  customerAddress: string;
  projectId?: string;
  status: OfferStatus;
  items: InvoiceItem[];
  netAmount: number;
  taxAmount: number;
  grossAmount: number;
  notes?: string;
  introText?: string;
  footerText?: string;
  createdBy: string;
  parentOfferId?: string;  // Falls Zusatzangebot → ID des Hauptangebots
}

export interface Order {
  id: string;
  number: string;
  offerId?: string; // Link to offer
  date: string;
  deliveryDate?: string;
  contactId?: string;
  customerName: string;
  customerAddress: string;
  projectId?: string;
  status: OrderStatus;
  items: InvoiceItem[];
  netAmount: number;
  taxAmount: number;
  grossAmount: number;
  notes?: string;
  createdBy: string;
}

export interface WeatherData {
  time: string;
  code: string;
  temp: number;
  icon?: string;
  weatherCode?: number;
}

export interface ConstructionDiaryEntry {
  id: string;
  date: string;
  weather: string;
  temperature: string;
  weatherData?: {
    morning: WeatherData;
    noon: WeatherData;
    evening: WeatherData;
  };
  staffCount: number;
  content: string;
  images: string[];
  author: string;
}

export interface Project {
  id: string;
  costCenterCode: string;
  name: string; 
  address: string;
  street?: string;
  zipCode?: string;
  city?: string;
  country?: string;
  budgetTotal: number;
  budgetUsed: number;
  status: Status;
  manager: string;
  thumbnail?: string;
  startDate: string;
  endDate?: string;
  diaryEntries?: ConstructionDiaryEntry[];
  budgetWarningNotified?: boolean;
  documents?: { id: string; name: string; category: string; fileUrl: string; uploadedAt: string; }[];
  customFolders?: { key: string; label: string; color: string; }[];
}

export interface Task {
  id: string;
  title: string;
  assignedTo: string;
  dueDate: string;
  priority: 'Low' | 'Medium' | 'High';
  completed: boolean;
  status?: string;
  relatedEntityId?: string; 
  description?: string;
  attachments?: string[];
}

export interface Notification {
  id: string;
  title: string;
  message: string;
  type: 'info' | 'warning' | 'error' | 'success';
  timestamp: string;
}

export interface BankAccount {
  id: string;
  name: string;
  iban: string;
  balance: number;
  currency: string;
  type: 'Checking' | 'CreditCard' | 'Savings';
  finApiId?: number; 
  lastSync?: string;
}

// Zuweisung einer Transaktion zu einer Rechnung
export interface TransactionAssignment {
  invoiceId: string;
  invoiceNumber?: string;
  amount: number;
  date: string;
  isAutoAssigned?: boolean;  // true = automatisch durch KI zugewiesen
}

export interface BankTransaction {
  id: string;
  accountId: string;
  date: string;
  amount: number;
  description: string;
  counterparty: string;
  counterpartyIban?: string;
  status: 'Pending' | 'Booked';
  relatedInvoiceId?: string; 
  finApiId?: number; 
  linkedInvoiceId?: string;  // Legacy - einzelne Zuweisung
  matchConfidence?: number;
  isAutoAssigned?: boolean;  // true = automatisch durch KI zugewiesen
  // NEU: Mehrfach-Zuweisungen (Teilzahlungen & Sammelbuchungen)
  assignments?: TransactionAssignment[];
}

export interface AgentMessage {
  id: string;
  sender: 'user' | 'agent';
  text: string;
  timestamp: Date;
}

export interface LoanScheduleItem {
  period: number;
  date: string;
  type: 'Plan' | 'Sondertilgung';
  payment: number;
  interest: number;
  principal: number;
  remainingBalance: number;
}

export interface LoanTransaction {
  id: string;
  date: string;
  amount: number;
  type: 'repayment' | 'interest_payment';
  note?: string;
}

export interface Loan {
  id: string;
  type: 'taken' | 'given';
  counterpartyName: string;
  contractInfo?: string; 
  amount: number; 
  interestRate: number; 
  interestType: 'p.a.' | 'fixed'; 
  amortizationType: 'annuity' | 'linear' | 'balloon'; 
  paymentFrequency: 1 | 3 | 6 | 12; 
  startDate: string;
  endDate: string;
  collateral?: string;
  status: 'Active' | 'Closed' | 'Defaulted';
  autoPayment?: boolean; 
  transactions?: LoanTransaction[]; 
  schedule?: LoanScheduleItem[];
  documentUrl?: string; // PDF-Vertrag
}

export interface EmailAttachment {
    name?: string;
    filename?: string;
    url?: string;
    type?: string;
    contentType?: string;
    size?: number;
}

export interface AIAnalysis {
    category: 'invoice' | 'spam' | 'werbung' | 'scam' | 'general';
    summary: string;
    suggestedReply?: string;
    invoiceData?: {
        supplier?: string;
        amount?: number;
        netAmount?: number;
        vatAmount?: number;
        date?: string;
        dueDate?: string;
        number?: string;
        description?: string;
        category?: string;
    };
}

export interface Email {
    id: string;
    messageId?: string;
    folder?: string;
    sender: string;
    senderEmail: string;
    to?: string;
    recipient?: string;
    subject: string;
    body: string;
    html?: string;
    date: string;
    status: 'new' | 'processed' | 'spam' | 'invoice_created' | 'sent' | 'done' | 'draft';
    isRead?: boolean;
    isStarred?: boolean;
    hasAttachments?: boolean;
    attachments?: EmailAttachment[];
    aiAnalysis?: AIAnalysis;
    accountId?: string;  // Zuordnung zum E-Mail-Konto
    accountEmail?: string; // E-Mail-Adresse des Kontos
    flag?: 'none' | 'yellow' | 'red'; // Flagge: none=keine, yellow=zu bearbeiten, red=dringend
}

// Subunternehmer-Angebot
export enum SubcontractorOfferStatus {
    OFFER = 'Angebot',
    COMMISSIONED = 'Beauftragt',
    IN_PROGRESS = 'In Arbeit',
    COMPLETED = 'Abgeschlossen',
    CANCELLED = 'Storniert'
}

export interface SubcontractorOffer {
    id: string;
    projectId: string;
    parentOfferId?: string; // Zuweisung zu einem Angebot des Projekts
    
    // Subunternehmer
    subcontractorName: string;
    subcontractorContactId?: string;
    subcontractorEmail?: string;
    subcontractorPhone?: string;
    
    // Angebot
    offerNumber: string;
    offerDate: string;
    description: string;
    category: string;
    offerAmount: number;
    netAmount?: number;
    taxRate?: number;
    taxAmount?: number;
    fileUrl?: string;
    
    // Status
    status: SubcontractorOfferStatus;
    commissionedDate?: string;
    completedDate?: string;
    
    // Verknüpfte Rechnungen (IDs)
    linkedInvoiceIds?: string[];
    
    // Berechnet
    paidAmount?: number;
    totalInvoiced?: number;
    openAmount?: number;
    invoiceCount?: number;
    paidInvoiceCount?: number;
    
    // Warnungen
    budgetExceeded?: boolean;
    budgetExceededNotified?: boolean;
    
    // Meta
    createdAt?: string;
    updatedAt?: string;
    notes?: string;
}

// Audit-Log Types
export interface AuditLogEntry {
    id: string;
    timestamp: string;
    userId: string;
    userName: string;
    action: 'create' | 'update' | 'delete' | 'login' | 'logout' | 'export' | 'email_sent';
    entityType: 'invoice' | 'contact' | 'project' | 'offer' | 'order' | 'loan' | 'task' | 'user' | 'settings' | 'dunning' | 'backup' | 'email' | 'category' | 'costcenter';
    entityId?: string;
    entityName?: string;
    changes?: {
        field: string;
        oldValue: any;
        newValue: any;
    }[] | Record<string, any>; // Erweitert um flexible Objekte
    metadata?: Record<string, any>;
    ipAddress?: string;
}

// System Notification Types
export interface SystemNotification {
    id: string;
    timestamp: string;
    type: 'info' | 'warning' | 'error' | 'success';
    category: 'invoice' | 'payment' | 'dunning' | 'budget' | 'system' | 'backup';
    title: string;
    message: string;
    link?: string;
    linkLabel?: string;
    read: boolean;
    userId?: string; // null = für alle
    expiresAt?: string;
}

// E-Mail Template Types
export interface EmailTemplate {
    id: string;
    name: string;
    subject: string;
    body: string;
    type: 'dunning_reminder' | 'dunning_1' | 'dunning_2' | 'dunning_legal' | 'payment_reminder' | 'invoice' | 'custom';
    isDefault?: boolean;
    createdAt?: string;
    updatedAt?: string;
}

// Backup Types
export interface BackupInfo {
    id: string;
    filename: string;
    createdAt: string;
    size: number;
    type: 'manual' | 'auto';
    createdBy?: string;
}

// Dokumenten-Archiv Types
export interface ArchiveCategory {
    id: string;
    label: string;
    color: string;
    icon: string;
    isDefault?: boolean;
}

export interface ArchiveDocument {
    id: string;
    filename: string;
    originalName: string;
    mimeType: string;
    size: number;
    category: string; // Jetzt dynamisch statt enum
    tags?: string[];
    description?: string;
    uploadedAt: string;
    uploadedBy?: string;
    // Verknüpfungen
    linkedInvoiceId?: string;
    linkedInvoiceNumber?: string;
    linkedCostCenterId?: string;  // Kostenstelle statt Projekt
    linkedCostCenterName?: string;
    linkedContactId?: string;
    linkedContactName?: string;
    linkedOfferId?: string;
    linkedOfferNumber?: string;
    linkedOrderId?: string;
    linkedOrderNumber?: string;
    // Pfad auf Server
    filePath: string;
    downloadUrl: string;
}

// ==================== LOHNVERRECHNUNG ====================

export enum EmploymentType {
    FULLTIME = 'fulltime',
    PARTTIME = 'parttime',
    MARGINAL = 'marginal',      // Geringfügig
    FREELANCE = 'freelance'     // Freier Dienstnehmer
}

export enum TaxClass {
    SINGLE = 'single',          // Ledig ohne Kinder
    AVAB = 'avab',              // Alleinverdienerabsetzbetrag
    AEAB = 'aeab'               // Alleinerzieherabsetzbetrag
}

export enum PayslipType {
    REGULAR = 'regular',        // Normales Monat 1-12
    VACATION = 'vacation',      // Urlaubsgeld (13.)
    CHRISTMAS = 'christmas'     // Weihnachtsgeld (14.)
}

export interface Employee {
    id: string;
    
    // Persönliche Daten
    firstName: string;
    lastName: string;
    birthDate: string;
    svNumber: string;           // Sozialversicherungsnummer (10-stellig)
    
    // Adresse
    address: string;
    zip: string;
    city: string;
    
    // Kontakt
    email?: string;
    phone?: string;
    
    // Bankverbindung
    iban: string;
    bic?: string;
    bankName?: string;
    
    // Beschäftigung
    employmentType: EmploymentType;
    entryDate: string;          // Eintrittsdatum
    exitDate?: string;          // Austrittsdatum
    weeklyHours: number;        // Wochenstunden (z.B. 38.5)
    
    // Gehalt
    monthlyGross: number;       // Monatsbrutto
    hourlyRate?: number;        // Stundensatz (optional)
    
    // Kollektivvertrag
    collectiveAgreement?: string;  // z.B. "Bau-KV"
    jobTitle?: string;          // z.B. "Facharbeiter"
    payGrade?: string;          // z.B. "Lohngruppe 4"
    
    // BUAK (Bauarbeiter)
    isBuak?: boolean;           // BUAK-pflichtig (Bauarbeiter)
    
    // Steuerliche Daten
    taxClass: TaxClass;
    childrenCount: number;      // Anzahl Kinder (für AVAB/AEAB)
    childrenUnder18?: number;   // Kinder unter 18 (Familienbonus)
    childrenOver18InEducation?: number; // Kinder 18+ in Ausbildung
    pendlerPauschale?: number;  // Pendlerpauschale €/Monat
    pendlerEuro?: number;       // Pendlereuro €/Monat
    freibetrag?: number;        // Freibetragsbescheid €/Jahr
    bundesland?: string;        // Für DZ-Berechnung
    
    // Kostenstelle
    defaultCostCenterId?: string;  // Standard-Kostenstelle für Buchung
    
    // Dienstvertrag
    contractUrl?: string;          // URL zum hochgeladenen Dienstvertrag
    contractUploadedAt?: string;   // Wann hochgeladen
    
    // Dokumente
    documents?: {
        id: string;
        name: string;
        type: string;           // z.B. "Führerschein", "Zertifikat"
        fileUrl: string;
        uploadedAt: string;
        expiresAt?: string;     // Ablaufdatum
    }[];
    
    // Meta
    notes?: string;
    isActive: boolean;
    createdAt: string;
    updatedAt?: string;
}

export interface Payslip {
    id: string;
    employeeId: string;
    
    // Zeitraum
    month: number;              // 1-12 (oder 13/14 für Sonderzahlungen)
    year: number;
    type: PayslipType;
    
    // Quelle
    source: 'import' | 'created';
    
    // Brutto
    grossSalary: number;        // Grundgehalt
    overtime50: number;         // Überstunden 50%
    overtime100: number;        // Überstunden 100%
    bonuses: number;            // Prämien/Zulagen
    benefits: number;           // Sachbezüge
    totalGross: number;         // Brutto Gesamt
    
    // Abzüge Dienstnehmer
    svEmployee: number;         // SV-Beitrag DN (18,12%)
    incomeTax: number;          // Lohnsteuer
    otherDeductions: number;    // Sonstige Abzüge
    netSalary: number;          // Netto Auszahlung
    
    // Abgaben Dienstgeber
    svEmployer: number;         // SV-Beitrag DG (21,23%)
    db: number;                 // Dienstgeberbeitrag (3,70%)
    dz: number;                 // DZ Zuschlag (~0,38%)
    kommunalsteuer: number;     // Kommunalsteuer (3,00%)
    mvk: number;                // MVK/BV-Beitrag (1,53%)
    
    // BUAK-Beiträge (nur für Bauarbeiter)
    buakUrlaubszuschlag?: number;  // 11,70%
    buakAbfertigung?: number;      // 1,53%
    buakWinterbau?: number;        // 0,70%
    buakSchlechtwetter?: number;   // 0,70%
    buakGesamt?: number;           // Summe BUAK
    
    totalEmployerCost: number;  // Lohnnebenkosten DG
    
    // Gesamtkosten
    totalCost: number;          // Brutto + Lohnnebenkosten
    
    // Kostenstelle
    costCenterId?: string;
    bookedToProject: boolean;
    bookedAt?: string;
    
    // Dokument
    pdfUrl?: string;
    
    // Meta
    notes?: string;
    createdAt: string;
    updatedAt?: string;
}