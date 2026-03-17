// ============================================
// CHIBI AGENT SERVICE 2.0
// Intelligenter Dialog-Assistent
// ============================================

// ============================================
// INTENT TYPES
// ============================================

export type AgentIntent = 
  // Rechnungen
  | { type: 'CREATE_INVOICE_INCOMING', data: { supplier: string, amount: number, description: string, isNet?: boolean, projectId?: string, fileData?: any } }
  | { type: 'CREATE_INVOICE_OUTGOING', data: { customer: string, amount: number, description: string, isNet?: boolean, projectId?: string } }
  // Projekte
  | { type: 'CREATE_PROJECT', data: { name: string, budget?: number, address?: string, description?: string } }
  | { type: 'EDIT_PROJECT', data: { projectName: string, field: string, value: string | number } }
  | { type: 'DELETE_PROJECT', data: { projectName: string, confirmed?: boolean } }
  // Angebote
  | { type: 'CREATE_OFFER', data: { customer: string, description: string, amount: number, isNet?: boolean, projectId?: string, validDays?: number } }
  // Kontakte
  | { type: 'CREATE_CONTACT', data: { name: string, type: 'customer' | 'supplier', email?: string, phone?: string, address?: string } }
  | { type: 'QUERY_CONTACT', data: { name: string } }
  // Aufgaben
  | { type: 'CREATE_TASK', data: { title: string, dueDate?: string, assignedTo?: string } }
  // Listen/Abfragen
  | { type: 'LIST_ENTITIES', data: { entity: 'projects' | 'invoices' | 'tasks' | 'cost_centers' | 'contacts' | 'offers', subType?: 'incoming' | 'outgoing' | 'customer' | 'supplier' | 'open' | 'paid' | 'overdue', timeFilter?: { startDate: Date; endDate: Date } } }
  | { type: 'QUERY_PROJECT_STATUS', data: { projectName: string } }
  | { type: 'QUERY_COST_CENTER', data: { identifier: string, getAll?: boolean } }
  | { type: 'QUERY_FINANCE_STATUS', data: { period?: string, timeFilter?: { startDate: Date; endDate: Date } } }
  // Schnellstatistik
  | { type: 'QUICK_STATS', data: {} }
  // Suche
  | { type: 'SEARCH', data: { query: string, entityType?: 'invoice' | 'contact' | 'project' | 'offer' | 'all' } }
  // PDF Generierung
  | { type: 'GENERATE_PDF', data: { pdfType: 'cost_center' | 'invoices_incoming' | 'invoices_outgoing' | 'dunning' | 'journal' | 'employees' | 'contacts' | 'projects', filter?: any } }
  // Navigation
  | { type: 'NAVIGATE', data: { target: string } }
  // Hilfe & Erklärung
  | { type: 'HELP', data: { topic?: string } }
  | { type: 'EXPLAIN', data: { topic: string } }
  // Löschen
  | { type: 'DELETE_ENTITY', data: { entityType: 'invoice' | 'project' | 'contact' | 'offer', identifier: string, confirmed?: boolean } }
  // Dialog-Fortsetzung
  | { type: 'DIALOG_RESPONSE', data: { value: string, skip?: boolean } }
  | { type: 'CONFIRM', data: { confirmed: boolean } }
  // Erinnerungen
  | { type: 'SET_REMINDER', data: { text: string, dueDate: Date, entityType?: string, entityId?: string } }
  | { type: 'LIST_REMINDERS', data: {} }
  // File Upload / Beleg-Analyse
  | { type: 'PROCESS_FILE_UPLOAD', data: { confirmed: boolean } }
  // Shortcut
  | { type: 'SET_SHORTCUT', data: { shortcut: string, command: string } }
  | { type: 'USE_SHORTCUT', data: { shortcut: string } }
  // Chat
  | { type: 'CHAT', data: { message: string } }
  | { type: 'UNKNOWN', data: {} };

// ============================================
// CONVERSATION STATE
// ============================================

export interface Reminder {
  id: string;
  text: string;
  dueDate: Date;
  entityType?: string;
  entityId?: string;
}

export interface ConversationState {
  activeDialog: string | null;
  dialogStep: number;
  collectedData: Record<string, any>;
  pendingAction: AgentIntent | null;
  awaitingConfirmation: boolean;
  lastIntent: AgentIntent | null;
  // Kontext-Tracking für bessere Konversation
  lastMentionedProject?: string;
  lastMentionedContact?: string;
  lastMentionedInvoice?: string;
  lastEntityType?: string;
  // Erinnerungen
  reminders: Reminder[];
  // Shortcuts
  shortcuts: Record<string, string>;
  // Pending file upload
  pendingFileUpload?: { file: File; preview: string; analyzedData?: any };
}

export const createInitialConversationState = (): ConversationState => ({
  activeDialog: null,
  dialogStep: 0,
  collectedData: {},
  pendingAction: null,
  awaitingConfirmation: false,
  lastIntent: null,
  reminders: [],
  shortcuts: {}
});

// ============================================
// TIME PARSING HELPERS
// ============================================

export const parseTimeReference = (text: string): { startDate: Date; endDate: Date } | null => {
  const now = new Date();
  const lower = text.toLowerCase();
  
  // Heute
  if (lower.includes('heute')) {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);
    return { startDate: start, endDate: end };
  }
  
  // Gestern
  if (lower.includes('gestern')) {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 23, 59, 59);
    return { startDate: start, endDate: end };
  }
  
  // Diese Woche
  if (lower.includes('diese woche') || lower.includes('dieser woche')) {
    const dayOfWeek = now.getDay();
    const start = new Date(now);
    start.setDate(now.getDate() - dayOfWeek + (dayOfWeek === 0 ? -6 : 1)); // Montag
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setDate(start.getDate() + 6);
    end.setHours(23, 59, 59);
    return { startDate: start, endDate: end };
  }
  
  // Letzte Woche
  if (lower.includes('letzte woche') || lower.includes('letzter woche') || lower.includes('vorige woche')) {
    const dayOfWeek = now.getDay();
    const start = new Date(now);
    start.setDate(now.getDate() - dayOfWeek + (dayOfWeek === 0 ? -6 : 1) - 7);
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setDate(start.getDate() + 6);
    end.setHours(23, 59, 59);
    return { startDate: start, endDate: end };
  }
  
  // Diesen Monat
  if (lower.includes('diesen monat') || lower.includes('diesem monat') || lower.includes('aktueller monat')) {
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    const end = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);
    return { startDate: start, endDate: end };
  }
  
  // Letzten Monat
  if (lower.includes('letzten monat') || lower.includes('letzter monat') || lower.includes('vorigen monat') || lower.includes('vormonat')) {
    const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const end = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59);
    return { startDate: start, endDate: end };
  }
  
  // Dieses Jahr
  if (lower.includes('dieses jahr') || lower.includes('diesem jahr')) {
    const start = new Date(now.getFullYear(), 0, 1);
    const end = new Date(now.getFullYear(), 11, 31, 23, 59, 59);
    return { startDate: start, endDate: end };
  }
  
  // Letztes Jahr
  if (lower.includes('letztes jahr') || lower.includes('voriges jahr')) {
    const start = new Date(now.getFullYear() - 1, 0, 1);
    const end = new Date(now.getFullYear() - 1, 11, 31, 23, 59, 59);
    return { startDate: start, endDate: end };
  }
  
  // Monatsnamen (Januar, Februar, etc.)
  const months = ['januar', 'februar', 'märz', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'dezember'];
  for (let i = 0; i < months.length; i++) {
    if (lower.includes(months[i])) {
      const year = lower.includes((now.getFullYear() - 1).toString()) ? now.getFullYear() - 1 : now.getFullYear();
      const start = new Date(year, i, 1);
      const end = new Date(year, i + 1, 0, 23, 59, 59);
      return { startDate: start, endDate: end };
    }
  }
  
  // Q1, Q2, Q3, Q4
  const quarterMatch = lower.match(/q([1-4])/);
  if (quarterMatch) {
    const q = parseInt(quarterMatch[1]);
    const year = now.getFullYear();
    const start = new Date(year, (q - 1) * 3, 1);
    const end = new Date(year, q * 3, 0, 23, 59, 59);
    return { startDate: start, endDate: end };
  }
  
  return null;
};

// ============================================
// CHAINED ACTIONS PARSING
// ============================================

export const splitChainedCommands = (text: string): string[] => {
  // Erkenne "und dann", "und auch", "danach", "außerdem"
  const chainPatterns = [
    / und dann /i,
    / und auch /i,
    / danach /i,
    / außerdem /i,
    / sowie /i,
    / zusätzlich /i,
  ];
  
  let commands = [text];
  
  for (const pattern of chainPatterns) {
    const newCommands: string[] = [];
    for (const cmd of commands) {
      const parts = cmd.split(pattern);
      newCommands.push(...parts.map(p => p.trim()).filter(p => p.length > 0));
    }
    commands = newCommands;
  }
  
  return commands;
};

// ============================================
// QUICK STATISTICS INTENT
// ============================================

export const isQuickStatsRequest = (text: string): boolean => {
  const lower = text.toLowerCase();
  const statsPatterns = [
    'wie läuft',
    'wie läufts',
    'wie gehts',
    'wie geht es',
    'status',
    'übersicht',
    'überblick',
    'zusammenfassung',
    'schnellübersicht',
    'kurzer status',
    'was gibts neues',
    'was gibt es neues',
    'was ist los',
  ];
  
  return statsPatterns.some(p => lower.includes(p));
};

// ============================================
// REMINDER PARSING
// ============================================

export const parseReminderRequest = (text: string): { text: string; dueDate: Date } | null => {
  const lower = text.toLowerCase();
  
  if (!lower.includes('erinner') && !lower.includes('remind')) {
    return null;
  }
  
  let dueDate = new Date();
  let reminderText = text;
  
  // "morgen"
  if (lower.includes('morgen')) {
    dueDate.setDate(dueDate.getDate() + 1);
    dueDate.setHours(9, 0, 0, 0);
  }
  // "in X stunden"
  const hoursMatch = lower.match(/in (\d+) stunde/);
  if (hoursMatch) {
    dueDate.setHours(dueDate.getHours() + parseInt(hoursMatch[1]));
  }
  // "in X tagen"
  const daysMatch = lower.match(/in (\d+) tag/);
  if (daysMatch) {
    dueDate.setDate(dueDate.getDate() + parseInt(daysMatch[1]));
    dueDate.setHours(9, 0, 0, 0);
  }
  // "nächste woche"
  if (lower.includes('nächste woche') || lower.includes('nächster woche')) {
    dueDate.setDate(dueDate.getDate() + 7);
    dueDate.setHours(9, 0, 0, 0);
  }
  
  // Extrahiere den Erinnerungstext
  const textMatch = text.match(/erinner.*?(?:an|wegen|für)\s+(.+?)(?:\s+(?:morgen|in \d|nächste))?$/i);
  if (textMatch) {
    reminderText = textMatch[1].trim();
  }
  
  return { text: reminderText, dueDate };
};

// ============================================
// SKIP/AUSLASSEN ERKENNUNG
// ============================================

const SKIP_PHRASES = [
  // Direkte Auslassen-Befehle
  'auslassen', 'weglassen', 'überspringen', 'skip',
  'lass aus', 'lass weg', 'lass das', 'lass es',
  'lassen wir', 'lassen wir aus', 'lassen wir weg',
  // "Nicht nötig" Varianten
  'nicht nötig', 'nicht notwendig', 'nicht wichtig',
  'brauche ich nicht', 'brauche nicht', 'brauch ich nicht', 'brauch nicht',
  'muss nicht', 'muss ich nicht',
  'ist nicht nötig', 'ist nicht wichtig',
  // Negationen
  'nein', 'nö', 'ne', 'nee', 'nope',
  'ohne', 'leer', 'leer lassen',
  'kein', 'keine', 'keinen', 'keiner', 'keines',
  // Egal/Unwichtig
  'egal', 'unwichtig', 'wurscht', 'wurst', 'wayne',
  // Standard/Default
  'standard', 'default', 'normal',
  // Weiter ohne
  'weiter', 'weiter ohne', 'nächste', 'nächstes', 'next',
  // Englisch
  'pass', 'none', 'empty', 'blank',
  // Spezifische Phrasen
  'dieses feld auslassen', 'feld auslassen', 'das feld auslassen',
  'dieses auslassen', 'das auslassen', 'einfach auslassen',
  'kann weg', 'kann man weglassen', 'muss nicht sein',
  'hab ich nicht', 'habe ich nicht', 'weiß ich nicht', 'keine ahnung',
  'später', 'später eintragen', 'trag ich später ein'
];

export const isSkipResponse = (text: string): boolean => {
  const lower = text.toLowerCase().trim();
  
  // Exakte kurze Antworten
  if (['-', '/', '.', '..', '...', 'x', 'n', 'no'].includes(lower)) {
    return true;
  }
  
  // Phrase-basierte Erkennung
  return SKIP_PHRASES.some(phrase => lower.includes(phrase));
};

// ============================================
// NAVIGATION MAPPINGS
// ============================================

export const NAVIGATION_TARGETS: Record<string, string> = {
  // Dashboard
  'dashboard': 'dashboard',
  'übersicht': 'dashboard',
  'startseite': 'dashboard',
  'home': 'dashboard',
  'start': 'dashboard',
  
  // Eingangsrechnungen
  'eingangsrechnung': 'invoices',
  'eingangsrechnungen': 'invoices',
  'er': 'invoices',
  'lieferantenrechnung': 'invoices',
  'lieferantenrechnungen': 'invoices',
  
  // Ausgangsrechnungen
  'ausgangsrechnung': 'outgoing',
  'ausgangsrechnungen': 'outgoing',
  'ar': 'outgoing',
  'kundenrechnung': 'outgoing',
  'kundenrechnungen': 'outgoing',
  
  // Angebote
  'angebot': 'offers',
  'angebote': 'offers',
  'offerte': 'offers',
  'offerten': 'offers',
  
  // Projekte
  'projekt': 'projects',
  'projekte': 'projects',
  'baustelle': 'projects',
  'baustellen': 'projects',
  'kostenstelle': 'projects',
  'kostenstellen': 'projects',
  
  // Kontakte
  'kontakt': 'contacts',
  'kontakte': 'contacts',
  'kunde': 'contacts',
  'kunden': 'contacts',
  'lieferant': 'contacts',
  'lieferanten': 'contacts',
  
  // Buchhaltung
  'buchhaltung': 'accounting',
  'buchungsjournal': 'accounting',
  'journal': 'accounting',
  'buchungen': 'accounting',
  
  // Lohnverrechnung
  'lohn': 'payroll',
  'lohnverrechnung': 'payroll',
  'mitarbeiter': 'payroll',
  'personal': 'payroll',
  'gehalt': 'payroll',
  'gehälter': 'payroll',
  
  // Mahnwesen
  'mahnung': 'dunning',
  'mahnungen': 'dunning',
  'mahnwesen': 'dunning',
  
  // E-Mail
  'email': 'email',
  'e-mail': 'email',
  'posteingang': 'email',
  'ki posteingang': 'email',
  'ki-posteingang': 'email',
  'mail': 'email',
  
  // Dokumentenarchiv
  'dokument': 'archive',
  'dokumente': 'archive',
  'dokumentenarchiv': 'archive',
  'archiv': 'archive',
  
  // Einstellungen
  'einstellung': 'settings',
  'einstellungen': 'settings',
  'system': 'settings',
  'konfiguration': 'settings',
  'config': 'settings',
  
  // Audit
  'audit': 'audit',
  'backup': 'audit',
  'backups': 'audit',
  'protokoll': 'audit',
  
  // Banking
  'bank': 'banking',
  'banking': 'banking',
  'finapi': 'banking',
  'konto': 'banking',
  'konten': 'banking',
  
  // Darlehen
  'darlehen': 'loans',
  'kredit': 'loans',
  'kredite': 'loans'
};

// ============================================
// HELP TOPICS
// ============================================

export const HELP_TOPICS: Record<string, string> = {
  'app': `🏢 **AxionShell Firmenapp - Übersicht**

Ich bin Chibi, dein digitaler Assistent für die komplette Firmenverwaltung:

📊 **Dashboard** - Überblick über alles
📥 **Eingangsrechnungen** - Rechnungen von Lieferanten
📤 **Ausgangsrechnungen** - Rechnungen an Kunden
📝 **Angebote** - Angebote erstellen & verwalten
📁 **Projekte** - Baustellen & Kostenstellen
👥 **Kontakte** - Kunden & Lieferanten
💰 **Buchhaltung** - Buchungsjournal & Auswertungen
👷 **Lohnverrechnung** - Mitarbeiter & Gehälter
📧 **KI-Posteingang** - E-Mails automatisch verarbeiten
⚙️ **Einstellungen** - Firmendaten & System

Sag 'erkläre [Bereich]' für Details oder 'gehe zu [Bereich]' zur Navigation!`,

  'eingangsrechnungen': `📥 **Eingangsrechnungen** - So geht's:

1️⃣ **Erfassen**: Neue Rechnung von Lieferant eingeben
   • Lieferant, Betrag, Datum, Fälligkeit
   • Optional: Projekt/Kostenstelle zuweisen

2️⃣ **Status verfolgen**: 
   • Entwurf → Offen → Bezahlt
   • Überfällige werden rot markiert

3️⃣ **Bezahlen**: 
   • Als bezahlt markieren
   • Skonto-Abzug möglich

4️⃣ **Auswerten**:
   • Nach Lieferant, Projekt, Zeitraum filtern
   • PDF-Export & Excel-Export

💡 **Tipp**: Weise Rechnungen einem Projekt zu für die Kostenstellenauswertung!

Soll ich dich zu den Eingangsrechnungen bringen?`,

  'ausgangsrechnungen': `📤 **Ausgangsrechnungen** - So geht's:

1️⃣ **Erstellen**: Neue Rechnung an Kunde
   • Kunde auswählen oder neu anlegen
   • Positionen hinzufügen (Leistung, Menge, Preis)
   • MwSt wird automatisch berechnet

2️⃣ **PDF erstellen**: 
   • Professionelles Layout mit Logo
   • QR-Code für Banküberweisung (EPC)

3️⃣ **Versenden**:
   • Per E-Mail direkt aus der App
   • Oder PDF herunterladen

4️⃣ **Mahnen**:
   • Überfällige werden erkannt
   • Mahnungen können erstellt werden

💡 **Schneller**: Sag mir 'Rechnung an [Kunde] über [Betrag]'!`,

  'angebote': `📝 **Angebote** - So geht's:

1️⃣ **Erstellen**: Neues Angebot an Kunde
   • Positionen mit Beschreibung & Preis
   • Gültigkeitsdauer festlegen

2️⃣ **Verwalten**:
   • Status: Entwurf → Gesendet → Angenommen/Abgelehnt
   • PDF erstellen und versenden

3️⃣ **In Rechnung umwandeln**:
   • Angenommenes Angebot → 1 Klick → Rechnung

💡 **Tipp**: Sag 'Angebot an [Kunde] über [Betrag]' und ich erstelle es!`,

  'projekte': `📁 **Projekte & Kostenstellen**

Ein Projekt ist gleichzeitig eine Kostenstelle - ein 'Sammeltopf' für alle Kosten.

**So nutzt du es:**
1. Projekt anlegen (Name, Budget, Adresse)
2. Bei jeder Rechnung das Projekt auswählen
3. Kostenübersicht im Projekt sehen

**Beispiel:**
Projekt 'Umbau Musterstraße' = Kostenstelle
→ Alle Rechnungen für dieses Projekt zuweisen
→ Am Ende siehst du: Was hat das Projekt gekostet?

💡 Sag 'Erstelle Projekt [Name]' zum Anlegen!`,

  'kontakte': `👥 **Kontakte** - Kunden & Lieferanten

Hier verwaltest du alle Geschäftspartner:

**Kunden** - Die an die du Rechnungen stellst
**Lieferanten** - Von denen du Rechnungen bekommst

**Gespeichert werden:**
• Firmenname / Name
• Adresse, PLZ, Ort
• E-Mail, Telefon
• Kundennummer
• UID-Nummer

💡 Sag 'Neuer Kunde [Name]' oder 'Neuer Lieferant [Name]'!`,

  'buchhaltung': `💰 **Buchhaltung**

Das Buchungsjournal zeigt alle Buchungen chronologisch:

• Einnahmen (Ausgangsrechnungen)
• Ausgaben (Eingangsrechnungen)
• Pro Kostenstelle/Projekt

**Export möglich:**
• PDF (Buchungsjournal)
• Excel
• BMD/DATEV Format für Steuerberater

💡 Sag 'Buchungsjournal als PDF' für den Export!`,

  'kostenstelle': `📊 **Kostenstellen** erklärt:

Eine Kostenstelle ist ein 'Sammeltopf' für Kosten - meistens ein Projekt oder eine Baustelle.

**So funktioniert's:**
1. Projekt anlegen (wird automatisch Kostenstelle)
2. Bei jeder Rechnung das Projekt auswählen
3. Im Projekt → 'Kostenübersicht' sehen

**Auswertung:**
• Alle Einnahmen und Ausgaben pro Projekt
• Saldo (Gewinn/Verlust)
• Export als PDF

💡 Sag 'Kostenstellenauszug für [Projekt]' für die Auswertung!`,

  'commands': `🎀 **Was ich alles kann:**

**Erstellen:**
• "Erstelle Rechnung an [Kunde] über [Betrag]"
• "Neue Eingangsrechnung von [Lieferant] über [Betrag]"
• "Erstelle Angebot an [Kunde]"
• "Neues Projekt [Name]"
• "Neuer Kunde/Lieferant [Name]"

**Suchen & Finden:**
• "Finde Rechnung von [Name]"
• "Suche [Begriff]"
• "Offene Rechnungen"
• "Überfällige Mahnungen"

**PDF erstellen:**
• "Kostenstellenauszug für [Projekt]"
• "Liste Eingangsrechnungen als PDF"
• "Mahnübersicht"

**Navigation:**
• "Gehe zu [Bereich]"
• "Öffne [Bereich]"

**Hilfe:**
• "Hilfe"
• "Erkläre [Thema]"
• "Was kann diese App?"`,

  'tipps': `💡 **Tipps für effizientes Arbeiten:**

1️⃣ **Projekte nutzen**
   Weise jede Rechnung einem Projekt zu - so hast du immer den Kostenüberblick!

2️⃣ **Regelmäßig Backup**
   Unter 'Audit & Backups' → Backup herunterladen. Sichere auf NAS oder Cloud!

3️⃣ **Mahnwesen nutzen**
   Überfällige Rechnungen werden automatisch erkannt. Mahnungen mit einem Klick!

4️⃣ **Mich benutzen! 😊**
   Ich bin Chibi - sag einfach was du brauchst und ich erledige es!

5️⃣ **Tastenkürzel**
   In vielen Bereichen: Enter = Speichern, Escape = Abbrechen`
};

// ============================================
// HELPER FUNCTIONS
// ============================================

export const extractAmount = (str: string): number => {
  // Entferne Jahreszahlen und andere störende Nummern
  const cleanStr = str.replace(/202\d/g, '').replace(/258789/g, '');
  // Finde Beträge wie 1000, 1.000, 1000,50, 1.000,50
  const match = cleanStr.match(/(\d{1,3}(?:[.,]\d{3})*(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)/);
  if (!match) return 0;
  
  let numStr = match[0];
  // Deutsches Format: 1.000,50 → 1000.50
  if (numStr.includes(',') && numStr.includes('.')) {
    numStr = numStr.replace(/\./g, '').replace(',', '.');
  } else if (numStr.includes(',')) {
    // Könnte 1,50 (dezimal) oder 1,000 (tausender) sein
    const parts = numStr.split(',');
    if (parts[1] && parts[1].length === 3) {
      // Tausendertrennzeichen
      numStr = numStr.replace(/,/g, '');
    } else {
      // Dezimaltrennzeichen
      numStr = numStr.replace(',', '.');
    }
  }
  
  return parseFloat(numStr) || 0;
};

const extractBetween = (str: string, startMarkers: string[], endMarkers: string[]): string => {
  let startIndex = -1;
  for (const marker of startMarkers) {
    const idx = str.toLowerCase().indexOf(marker);
    if (idx !== -1) {
      startIndex = idx + marker.length;
      break;
    }
  }
  if (startIndex === -1) return "";

  const sub = str.substring(startIndex);
  let endIndex = sub.length;

  for (const marker of endMarkers) {
    const idx = sub.toLowerCase().indexOf(marker);
    if (idx !== -1 && idx < endIndex) {
      endIndex = idx;
    }
  }
  
  return sub.substring(0, endIndex).trim();
};

const findNavigationTarget = (text: string): string | null => {
  const lower = text.toLowerCase();
  
  for (const [keyword, target] of Object.entries(NAVIGATION_TARGETS)) {
    if (lower.includes(keyword)) {
      return target;
    }
  }
  return null;
};

// ============================================
// MAIN PARSER
// ============================================

export const parseAgentCommand = (text: string, conversationState?: ConversationState): AgentIntent => {
  const lowerText = text.toLowerCase().trim();
  
  // ============================================
  // DIALOG RESPONSE (wenn im aktiven Dialog)
  // ============================================
  if (conversationState?.activeDialog) {
    if (isSkipResponse(text)) {
      return { type: 'DIALOG_RESPONSE', data: { value: '', skip: true } };
    }
    return { type: 'DIALOG_RESPONSE', data: { value: text, skip: false } };
  }
  
  // ============================================
  // BESTÄTIGUNG (Ja/Nein Antworten)
  // ============================================
  if (conversationState?.awaitingConfirmation) {
    const yesWords = ['ja', 'yes', 'ok', 'okay', 'bestätigen', 'machen', 'löschen', 'sicher', 'genau', 'richtig', 'korrekt', 'stimmt', 'passt'];
    const noWords = ['nein', 'no', 'abbrechen', 'stop', 'stopp', 'nicht', 'doch nicht', 'cancel'];
    
    if (yesWords.some(w => lowerText.includes(w))) {
      return { type: 'CONFIRM', data: { confirmed: true } };
    }
    if (noWords.some(w => lowerText.includes(w))) {
      return { type: 'CONFIRM', data: { confirmed: false } };
    }
  }
  
  // ============================================
  // GREETINGS
  // ============================================
  if (['hallo', 'hi', 'servus', 'moin', 'guten tag', 'guten morgen', 'guten abend', 'hey', 'grüß gott', 'grüß dich'].some(g => lowerText.startsWith(g) || lowerText === g)) {
    return { type: 'CHAT', data: { message: "Hallo! 👋 Ich bin Chibi, dein KI-Assistent. Ich kann Rechnungen schreiben, Projekte verwalten, PDFs erstellen und vieles mehr!\n\nSag 'Hilfe' für eine Übersicht oder frag mich einfach!" } };
  }
  
  // ============================================
  // SCHNELLSTATISTIK ("wie läufts")
  // ============================================
  if (isQuickStatsRequest(lowerText)) {
    return { type: 'QUICK_STATS', data: {} };
  }
  
  // ============================================
  // ERINNERUNGEN
  // ============================================
  const reminderData = parseReminderRequest(text);
  if (reminderData) {
    return { type: 'SET_REMINDER', data: { text: reminderData.text, dueDate: reminderData.dueDate } };
  }
  
  if (lowerText.includes('erinnerungen') || lowerText.includes('reminder') || lowerText === 'was steht an') {
    return { type: 'LIST_REMINDERS', data: {} };
  }
  
  // ============================================
  // FILE UPLOAD BESTÄTIGUNG
  // ============================================
  if (conversationState?.pendingFileUpload) {
    const yesWords = ['ja', 'yes', 'ok', 'okay', 'erfassen', 'speichern', 'anlegen', 'erstellen', 'richtig', 'stimmt', 'passt'];
    const noWords = ['nein', 'no', 'abbrechen', 'falsch', 'korrigieren', 'ändern'];
    
    if (yesWords.some(w => lowerText.includes(w))) {
      return { type: 'PROCESS_FILE_UPLOAD', data: { confirmed: true } };
    }
    if (noWords.some(w => lowerText.includes(w))) {
      return { type: 'PROCESS_FILE_UPLOAD', data: { confirmed: false } };
    }
  }
  
  // ============================================
  // SHORTCUTS
  // ============================================
  if (lowerText.startsWith('shortcut ') || lowerText.startsWith('kürzel ')) {
    // "shortcut müller = zeig rechnungen von müller"
    const match = text.match(/(?:shortcut|kürzel)\s+(\w+)\s*=\s*(.+)/i);
    if (match) {
      return { type: 'SET_SHORTCUT', data: { shortcut: match[1].toLowerCase(), command: match[2] } };
    }
  }
  
  // Check if input matches a shortcut
  if (conversationState?.shortcuts && conversationState.shortcuts[lowerText]) {
    // Recursively parse the shortcut command
    return parseAgentCommand(conversationState.shortcuts[lowerText], conversationState);
  }
  
  // ============================================
  // SCHNELLE ABKÜRZUNGEN (ER, AR, etc.)
  // ============================================
  // "welche er haben wir", "zeig er", "er liste", "offene er"
  const erPatterns = [' er ', ' er?', ' er.', 'welche er', 'zeig er', 'offene er', 'alle er', 'er liste', 'unsere er'];
  const arPatterns = [' ar ', ' ar?', ' ar.', 'welche ar', 'zeig ar', 'offene ar', 'alle ar', 'ar liste', 'unsere ar'];
  
  // Parse time filter if present
  const timeFilter = parseTimeReference(text);
  
  if (erPatterns.some(p => lowerText.includes(p)) || lowerText === 'er' || lowerText.startsWith('er ')) {
    let subType: 'incoming' | 'open' | 'paid' | 'overdue' = 'incoming';
    if (lowerText.includes('offen')) subType = 'open';
    if (lowerText.includes('bezahlt')) subType = 'paid';
    if (lowerText.includes('überfällig')) subType = 'overdue';
    return { type: 'LIST_ENTITIES', data: { entity: 'invoices', subType, timeFilter: timeFilter || undefined } };
  }
  
  if (arPatterns.some(p => lowerText.includes(p)) || lowerText === 'ar' || lowerText.startsWith('ar ')) {
    let subType: 'outgoing' | 'open' | 'paid' | 'overdue' = 'outgoing';
    if (lowerText.includes('offen')) subType = 'open';
    if (lowerText.includes('bezahlt')) subType = 'paid';
    if (lowerText.includes('überfällig')) subType = 'overdue';
    return { type: 'LIST_ENTITIES', data: { entity: 'invoices', subType, timeFilter: timeFilter || undefined } };
  }
  
  // ============================================
  // HILFE & ERKLÄRUNG
  // ============================================
  if (lowerText === 'hilfe' || lowerText === 'help' || lowerText === '?' || lowerText === 'was kannst du') {
    return { type: 'HELP', data: { topic: 'commands' } };
  }
  
  if (lowerText.includes('was kann') && (lowerText.includes('app') || lowerText.includes('programm') || lowerText.includes('anwendung'))) {
    return { type: 'HELP', data: { topic: 'app' } };
  }
  
  if (lowerText.includes('tipp') || lowerText.includes('tipps') || lowerText.includes('best practice')) {
    return { type: 'HELP', data: { topic: 'tipps' } };
  }
  
  if (lowerText.includes('erklär') || lowerText.includes('was ist') || lowerText.includes('was sind') || lowerText.includes('wie funktioniert')) {
    // Finde das Thema
    let topic = '';
    if (lowerText.includes('kostenstelle')) topic = 'kostenstelle';
    else if (lowerText.includes('eingangsrechnung')) topic = 'eingangsrechnungen';
    else if (lowerText.includes('ausgangsrechnung')) topic = 'ausgangsrechnungen';
    else if (lowerText.includes('angebot')) topic = 'angebote';
    else if (lowerText.includes('projekt') || lowerText.includes('baustelle')) topic = 'projekte';
    else if (lowerText.includes('kontakt') || lowerText.includes('kunde') || lowerText.includes('lieferant')) topic = 'kontakte';
    else if (lowerText.includes('buchhaltung') || lowerText.includes('buchung')) topic = 'buchhaltung';
    else if (lowerText.includes('app') || lowerText.includes('programm')) topic = 'app';
    
    if (topic) {
      return { type: 'EXPLAIN', data: { topic } };
    }
    
    // Generische Erklärungsanfrage
    const explainTopic = extractBetween(text, ['erkläre ', 'erklär ', 'was ist ', 'was sind ', 'wie funktioniert '], ['?', '.', '!']);
    return { type: 'EXPLAIN', data: { topic: explainTopic || 'app' } };
  }
  
  // ============================================
  // NAVIGATION
  // ============================================
  if (lowerText.includes('gehe zu') || lowerText.includes('geh zu') || lowerText.includes('öffne') || lowerText.includes('zeig mir') || 
      lowerText.includes('navigiere') || lowerText.includes('bring mich') || lowerText.startsWith('zu ')) {
    const target = findNavigationTarget(lowerText);
    if (target) {
      return { type: 'NAVIGATE', data: { target } };
    }
  }
  
  // ============================================
  // SUCHE
  // ============================================
  if (lowerText.startsWith('suche') || lowerText.startsWith('finde') || lowerText.startsWith('such ')) {
    let entityType: 'invoice' | 'contact' | 'project' | 'offer' | 'all' = 'all';
    if (lowerText.includes('rechnung')) entityType = 'invoice';
    else if (lowerText.includes('kontakt') || lowerText.includes('kunde') || lowerText.includes('lieferant')) entityType = 'contact';
    else if (lowerText.includes('projekt') || lowerText.includes('baustelle')) entityType = 'project';
    else if (lowerText.includes('angebot')) entityType = 'offer';
    
    const query = extractBetween(text, ['suche ', 'finde ', 'such '], ['?', '.', '!']) || text.replace(/suche|finde|such/gi, '').trim();
    return { type: 'SEARCH', data: { query, entityType } };
  }
  
  // ============================================
  // PDF GENERIERUNG
  // ============================================
  if (lowerText.includes('pdf') || lowerText.includes('export') || lowerText.includes('drucke') || lowerText.includes('erstelle liste') || lowerText.includes('auszug')) {
    // Kostenstellenauszug
    if (lowerText.includes('kostenstelle') || lowerText.includes('kst') || lowerText.includes('projektauszug')) {
      const projectName = extractBetween(text, ['für ', 'von ', 'projekt ', 'kostenstelle '], ['als', 'pdf', '.', '?']);
      return { type: 'GENERATE_PDF', data: { pdfType: 'cost_center', filter: { projectName } } };
    }
    
    // Eingangsrechnungen
    if (lowerText.includes('eingangsrechnung') || lowerText.includes(' er ') || lowerText.includes('lieferantenrechnung')) {
      let status = 'all';
      if (lowerText.includes('offen')) status = 'open';
      if (lowerText.includes('bezahlt')) status = 'paid';
      if (lowerText.includes('überfällig')) status = 'overdue';
      return { type: 'GENERATE_PDF', data: { pdfType: 'invoices_incoming', filter: { status } } };
    }
    
    // Ausgangsrechnungen
    if (lowerText.includes('ausgangsrechnung') || lowerText.includes(' ar ') || lowerText.includes('kundenrechnung')) {
      let status = 'all';
      if (lowerText.includes('offen')) status = 'open';
      if (lowerText.includes('bezahlt')) status = 'paid';
      if (lowerText.includes('überfällig')) status = 'overdue';
      return { type: 'GENERATE_PDF', data: { pdfType: 'invoices_outgoing', filter: { status } } };
    }
    
    // Mahnungen
    if (lowerText.includes('mahnung') || lowerText.includes('mahnübersicht')) {
      let level = 'all';
      if (lowerText.includes('1.') || lowerText.includes('erste')) level = '1';
      if (lowerText.includes('2.') || lowerText.includes('zweite')) level = '2';
      if (lowerText.includes('3.') || lowerText.includes('dritte')) level = '3';
      return { type: 'GENERATE_PDF', data: { pdfType: 'dunning', filter: { level } } };
    }
    
    // Buchungsjournal
    if (lowerText.includes('buchungsjournal') || lowerText.includes('journal')) {
      return { type: 'GENERATE_PDF', data: { pdfType: 'journal' } };
    }
    
    // Mitarbeiter
    if (lowerText.includes('mitarbeiter') || lowerText.includes('personal') || lowerText.includes('lohn')) {
      return { type: 'GENERATE_PDF', data: { pdfType: 'employees' } };
    }
    
    // Kontakte
    if (lowerText.includes('kontakt') || lowerText.includes('kunden') || lowerText.includes('lieferanten')) {
      let type = 'all';
      if (lowerText.includes('kunde')) type = 'customer';
      if (lowerText.includes('lieferant')) type = 'supplier';
      return { type: 'GENERATE_PDF', data: { pdfType: 'contacts', filter: { type } } };
    }
    
    // Projekte
    if (lowerText.includes('projekt') || lowerText.includes('baustelle')) {
      return { type: 'GENERATE_PDF', data: { pdfType: 'projects' } };
    }
  }
  
  // ============================================
  // LÖSCHEN
  // ============================================
  if (lowerText.includes('lösch') || lowerText.includes('entfern')) {
    let entityType: 'invoice' | 'project' | 'contact' | 'offer' = 'invoice';
    if (lowerText.includes('projekt') || lowerText.includes('baustelle')) entityType = 'project';
    else if (lowerText.includes('kontakt') || lowerText.includes('kunde') || lowerText.includes('lieferant')) entityType = 'contact';
    else if (lowerText.includes('angebot')) entityType = 'offer';
    
    const identifier = extractBetween(text, ['lösche ', 'entferne ', 'projekt ', 'kontakt ', 'rechnung ', 'angebot '], ['.', '!', '?', ' mit']);
    return { type: 'DELETE_ENTITY', data: { entityType, identifier } };
  }
  
  // ============================================
  // PROJEKT ERSTELLEN
  // ============================================
  if ((lowerText.includes('projekt') || lowerText.includes('baustelle')) && 
      (lowerText.includes('neu') || lowerText.includes('erstell') || lowerText.includes('anlegen') || lowerText.includes('hinzufügen'))) {
    const name = extractBetween(text, ['projekt ', 'baustelle ', 'namens '], [' mit', ' budget', ' kosten', ' adresse', '.', '!']);
    const budget = extractAmount(text);
    const address = extractBetween(text, ['adresse ', 'in '], ['.', '!', ' budget', ' mit']);
    
    return { 
      type: 'CREATE_PROJECT', 
      data: { 
        name: name || '', 
        budget: budget > 0 ? budget : undefined,
        address: address || undefined
      } 
    };
  }
  
  // ============================================
  // PROJEKT BEARBEITEN
  // ============================================
  if ((lowerText.includes('projekt') || lowerText.includes('baustelle')) && 
      (lowerText.includes('änder') || lowerText.includes('bearbeit') || lowerText.includes('setz') || lowerText.includes('aktualisier'))) {
    const projectName = extractBetween(text, ['projekt ', 'baustelle '], [' auf ', ' zu ', ' ändern', '.']);
    
    let field = '';
    let value: string | number = '';
    
    if (lowerText.includes('budget')) {
      field = 'budget';
      value = extractAmount(text);
    } else if (lowerText.includes('status')) {
      field = 'status';
      if (lowerText.includes('abgeschlossen') || lowerText.includes('fertig')) value = 'COMPLETED';
      else if (lowerText.includes('aktiv')) value = 'ACTIVE';
      else if (lowerText.includes('pausiert')) value = 'ON_HOLD';
    } else if (lowerText.includes('name')) {
      field = 'name';
      value = extractBetween(text, ['auf ', 'zu ', 'in '], ['.', '!']);
    }
    
    return { type: 'EDIT_PROJECT', data: { projectName, field, value } };
  }
  
  // ============================================
  // PROJEKT ABFRAGEN
  // ============================================
  if ((lowerText.includes('projekt') || lowerText.includes('baustelle')) && !lowerText.includes('neu') && !lowerText.includes('erstell')) {
    if (lowerText.includes('alle') || lowerText.includes('liste') || lowerText.includes('was habe ich') || lowerText.includes('zeig')) {
      return { type: 'LIST_ENTITIES', data: { entity: 'projects' } };
    }
    
    // Status eines bestimmten Projekts
    if (lowerText.includes('status') || lowerText.includes('wie steht') || lowerText.includes('was macht')) {
      const projectName = text.replace(/status|wie|steht|es|um|das|projekt|baustelle|was|macht|\?/gi, '').trim();
      return { type: 'QUERY_PROJECT_STATUS', data: { projectName } };
    }
  }
  
  // ============================================
  // ANGEBOT ERSTELLEN
  // ============================================
  if (lowerText.includes('angebot') && (lowerText.includes('erstell') || lowerText.includes('neu') || lowerText.includes('schreib') || lowerText.includes(' an '))) {
    const customer = extractBetween(text, [' an ', ' für '], [' über ', '€', ' euro', ' mit']);
    const amount = extractAmount(text);
    const isNet = lowerText.includes('netto') || lowerText.includes('zzgl');
    const description = extractBetween(text, ['für ', 'betreff ', 'leistung '], [' über ', '€', '.']);
    
    return { 
      type: 'CREATE_OFFER', 
      data: { 
        customer: customer || '', 
        description: description || '',
        amount,
        isNet
      } 
    };
  }
  
  // ============================================
  // KONTAKTE
  // ============================================
  if (lowerText.includes('kontakt') || lowerText.includes('kunde') || lowerText.includes('lieferant')) {
    // Neuen Kontakt erstellen
    if (lowerText.includes('neu') || lowerText.includes('erstell') || lowerText.includes('anlegen') || lowerText.includes('hinzufügen')) {
      const name = extractBetween(text, ['kunde ', 'lieferant ', 'kontakt ', 'namens ', 'firma '], [' mit', ' email', ' tel', ' nummer', '.']);
      const type = lowerText.includes('lieferant') ? 'supplier' : 'customer';
      
      let email = undefined;
      if (lowerText.includes('@')) {
        const words = text.split(' ');
        email = words.find(w => w.includes('@'));
      }

      return {
        type: 'CREATE_CONTACT',
        data: { name: name || '', type, email }
      };
    }
    
    // Kontakt suchen
    if (lowerText.includes('zeig') || lowerText.includes('suche') || lowerText.includes('info') || lowerText.includes('adresse') || lowerText.includes('wer ist') || lowerText.includes('telefon') || lowerText.includes('email')) {
      const name = extractBetween(text, ['zu ', 'über ', 'kontakt ', 'kunde ', 'lieferant ', 'von ', 'für '], [' ', '?', '.']);
      return { type: 'QUERY_CONTACT', data: { name: name || '' } };
    }
    
    // Alle Kontakte listen
    if (lowerText.includes('alle') || lowerText.includes('liste')) {
      let subType: 'customer' | 'supplier' | undefined = undefined;
      if (lowerText.includes('kunde')) subType = 'customer';
      if (lowerText.includes('lieferant')) subType = 'supplier';
      return { type: 'LIST_ENTITIES', data: { entity: 'contacts', subType } };
    }
  }
  
  // ============================================
  // AUFGABEN
  // ============================================
  if (lowerText.includes('aufgabe') || lowerText.includes('erinner') || lowerText.includes('task') || lowerText.includes('todo')) {
    if (lowerText.includes('alle') || lowerText.includes('liste') || lowerText.includes('offen')) {
      return { type: 'LIST_ENTITIES', data: { entity: 'tasks' } };
    }
    
    const title = extractBetween(text, ['aufgabe ', 'dass ', 'erinnern ', 'todo ', 'erinner mich '], ['.', '!', ' am ', ' bis ']);
    return { type: 'CREATE_TASK', data: { title: title || text } };
  }
  
  // ============================================
  // RECHNUNGEN
  // ============================================
  if (lowerText.includes('rechnung') || lowerText.includes('beleg')) {
    // Listen
    if (lowerText.includes('zeig') || lowerText.includes('liste') || lowerText.includes('alle') || lowerText.includes('offen') || lowerText.includes('überfällig')) {
      let subType: 'incoming' | 'outgoing' | 'open' | 'paid' | 'overdue' | undefined = undefined;
      if (lowerText.includes('ausgang') || lowerText.includes('kunde')) subType = 'outgoing';
      if (lowerText.includes('eingang') || lowerText.includes('lieferant')) subType = 'incoming';
      if (lowerText.includes('offen')) subType = 'open';
      if (lowerText.includes('bezahlt')) subType = 'paid';
      if (lowerText.includes('überfällig')) subType = 'overdue';
      return { type: 'LIST_ENTITIES', data: { entity: 'invoices', subType } };
    }
    
    const amount = extractAmount(text);
    const isNet = lowerText.includes('netto') || lowerText.includes('zzgl');
    
    // Ausgangsrechnung (AN jemanden)
    if (lowerText.includes(' an ')) {
      const customer = extractBetween(text, [' an '], [' über ', ' euro', '€', ' für ', ' mit ']);
      const description = extractBetween(text, [' für ', ' betreff ', ' zweck '], [' über ', ' euro', '€', '.']);
      return { type: 'CREATE_INVOICE_OUTGOING', data: { customer: customer || '', amount, description: description || '', isNet } };
    }
    
    // Eingangsrechnung (VON jemandem)
    if (lowerText.includes(' von ')) {
      const supplier = extractBetween(text, [' von '], [' über ', ' euro', '€', ' für ', ' mit ']);
      const description = extractBetween(text, [' für ', ' betreff ', ' zweck '], [' über ', ' euro', '€', '.']);
      return { type: 'CREATE_INVOICE_INCOMING', data: { supplier: supplier || '', amount, description: description || '', isNet } };
    }
  }
  
  // ============================================
  // STATISTIKEN / FINANZEN
  // ============================================
  if (lowerText.includes('umsatz') || lowerText.includes('einnahmen') || lowerText.includes('ausgaben') || lowerText.includes('statistik') || lowerText.includes('bilanz')) {
    let period = '';
    if (lowerText.includes('heute')) period = 'today';
    else if (lowerText.includes('woche')) period = 'week';
    else if (lowerText.includes('monat')) period = 'month';
    else if (lowerText.includes('jahr')) period = 'year';
    
    return { type: 'QUERY_FINANCE_STATUS', data: { period } };
  }
  
  // ============================================
  // KOSTENSTELLEN
  // ============================================
  if (lowerText.includes('kostenstelle') || lowerText.includes('kst')) {
    if (lowerText.includes('alle') || lowerText.includes('liste')) {
      return { type: 'LIST_ENTITIES', data: { entity: 'cost_centers' } };
    }
    const identifier = extractBetween(text, ['kostenstelle ', 'kst ', 'für ', 'über '], [' ', '.', '?', ' als']);
    return { type: 'QUERY_COST_CENTER', data: { identifier: identifier || '', getAll: !identifier } };
  }
  
  // ============================================
  // DANKE / VERABSCHIEDUNG
  // ============================================
  if (['danke', 'vielen dank', 'dankeschön', 'merci', 'thx', 'thanks'].some(t => lowerText.includes(t))) {
    return { type: 'CHAT', data: { message: "Gerne! 😊 Kann ich sonst noch etwas für dich tun?" } };
  }
  
  if (['tschüss', 'bye', 'auf wiedersehen', 'bis dann', 'ciao', 'bis später'].some(t => lowerText.includes(t))) {
    return { type: 'CHAT', data: { message: "Bis bald! 👋 Ich bin hier wenn du mich brauchst." } };
  }
  
  // ============================================
  // FALLBACK
  // ============================================
  return { type: 'UNKNOWN', data: {} };
};

// ============================================
// DIALOG DEFINITIONS
// ============================================

export interface DialogStep {
  field: string;
  question: string;
  required: boolean;
  validate?: (value: string) => boolean;
  transform?: (value: string) => any;
}

export const DIALOG_DEFINITIONS: Record<string, DialogStep[]> = {
  'CREATE_PROJECT': [
    { field: 'name', question: '📁 Wie soll das Projekt heißen?', required: true },
    { field: 'budget', question: '💰 Budget? (z.B. 50000€ oder "auslassen")', required: false, transform: (v) => extractAmount(v) || undefined },
    { field: 'address', question: '📍 Adresse des Projekts? (oder "auslassen")', required: false },
    { field: 'description', question: '📝 Kurze Beschreibung? (oder "auslassen")', required: false }
  ],
  'CREATE_OFFER': [
    { field: 'customer', question: '👤 An welchen Kunden geht das Angebot?', required: true },
    { field: 'description', question: '📝 Welche Leistung/Beschreibung?', required: true },
    { field: 'amount', question: '💰 Betrag? (z.B. 5000€)', required: true, transform: (v) => extractAmount(v) },
    { field: 'isNet', question: '🧾 Ist das netto oder brutto? (netto/brutto)', required: false, transform: (v) => v.toLowerCase().includes('netto') },
    { field: 'validDays', question: '📅 Gültigkeitsdauer in Tagen? (Standard: 30)', required: false, transform: (v) => parseInt(v) || 30 }
  ],
  'CREATE_INVOICE_INCOMING': [
    { field: 'supplier', question: '🏢 Von welchem Lieferanten ist die Rechnung?', required: true },
    { field: 'amount', question: '💰 Betrag? (z.B. 500€)', required: true, transform: (v) => extractAmount(v) },
    { field: 'isNet', question: '🧾 Netto oder brutto? (netto/brutto)', required: false, transform: (v) => v.toLowerCase().includes('netto') },
    { field: 'description', question: '📝 Beschreibung/Leistung? (oder "auslassen")', required: false }
  ],
  'CREATE_INVOICE_OUTGOING': [
    { field: 'customer', question: '👤 An welchen Kunden geht die Rechnung?', required: true },
    { field: 'amount', question: '💰 Betrag? (z.B. 1500€)', required: true, transform: (v) => extractAmount(v) },
    { field: 'isNet', question: '🧾 Netto oder brutto? (netto/brutto)', required: false, transform: (v) => v.toLowerCase().includes('netto') },
    { field: 'description', question: '📝 Beschreibung/Leistung? (oder "auslassen")', required: false }
  ],
  'CREATE_CONTACT': [
    { field: 'name', question: '👤 Name der Firma/Person?', required: true },
    { field: 'type', question: '🏷️ Kunde oder Lieferant?', required: true, transform: (v) => v.toLowerCase().includes('liefer') ? 'supplier' : 'customer' },
    { field: 'email', question: '📧 E-Mail-Adresse? (oder "auslassen")', required: false },
    { field: 'phone', question: '📞 Telefonnummer? (oder "auslassen")', required: false },
    { field: 'address', question: '📍 Adresse? (oder "auslassen")', required: false }
  ]
};

// ============================================
// DIALOG HELPERS
// ============================================

export const getNextDialogQuestion = (dialogType: string, currentStep: number, collectedData: Record<string, any>): { question: string; field: string; stepIndex: number } | null => {
  const steps = DIALOG_DEFINITIONS[dialogType];
  if (!steps) return null;
  
  // Finde den nächsten Schritt, für den wir noch keine Daten haben
  for (let i = currentStep; i < steps.length; i++) {
    const step = steps[i];
    if (collectedData[step.field] === undefined || collectedData[step.field] === '') {
      return { question: step.question, field: step.field, stepIndex: i };
    }
  }
  
  return null; // Alle Schritte abgeschlossen
};

export const processDialogResponse = (
  dialogType: string, 
  currentStep: number, 
  value: string, 
  skip: boolean,
  collectedData: Record<string, any>
): { nextStep: number; updatedData: Record<string, any>; complete: boolean; error?: string } => {
  const steps = DIALOG_DEFINITIONS[dialogType];
  if (!steps || currentStep >= steps.length) {
    return { nextStep: currentStep, updatedData: collectedData, complete: true };
  }
  
  const step = steps[currentStep];
  const updatedData = { ...collectedData };
  
  if (skip) {
    if (step.required) {
      // Required Feld kann nicht ausgelassen werden
      return { 
        nextStep: currentStep, 
        updatedData, 
        complete: false,
        error: `⚠️ "${step.field}" ist ein Pflichtfeld und kann nicht ausgelassen werden.`
      };
    }
    // Feld wird ausgelassen
    updatedData[step.field] = undefined;
  } else if (value) {
    // Transformiere den Wert falls nötig
    const transformedValue = step.transform ? step.transform(value) : value;
    updatedData[step.field] = transformedValue;
  } else if (step.required) {
    // Leere Antwort bei Pflichtfeld
    return { 
      nextStep: currentStep, 
      updatedData, 
      complete: false,
      error: `⚠️ Bitte gib einen Wert für "${step.field}" ein.`
    };
  }
  
  // Finde den nächsten Schritt
  const nextQuestion = getNextDialogQuestion(dialogType, currentStep + 1, updatedData);
  
  if (!nextQuestion) {
    // Dialog abgeschlossen
    return { nextStep: steps.length, updatedData, complete: true };
  }
  
  return { nextStep: nextQuestion.stepIndex, updatedData, complete: false };
};

// ============================================
// UTILITY: Check if data is complete for action
// ============================================

export const isDataCompleteForAction = (intentType: string, data: Record<string, any>): { complete: boolean; missingFields: string[] } => {
  const steps = DIALOG_DEFINITIONS[intentType];
  if (!steps) return { complete: true, missingFields: [] };
  
  const missingFields: string[] = [];
  
  for (const step of steps) {
    if (step.required && (data[step.field] === undefined || data[step.field] === '')) {
      missingFields.push(step.field);
    }
  }
  
  return { complete: missingFields.length === 0, missingFields };
};
