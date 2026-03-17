// ============================================
// i18n SERVICE - MULTILINGUAL SUPPORT
// ============================================

export type Language = 'de' | 'en' | 'tr' | 'sr' | 'pl' | 'uk';

export interface LanguageInfo {
  code: Language;
  name: string;
  nativeName: string;
  flag: string;
}

export const LANGUAGES: LanguageInfo[] = [
  { code: 'de', name: 'German', nativeName: 'Deutsch', flag: '🇩🇪' },
  { code: 'en', name: 'English', nativeName: 'English', flag: '🇬🇧' },
  { code: 'tr', name: 'Turkish', nativeName: 'Türkçe', flag: '🇹🇷' },
  { code: 'sr', name: 'Serbian', nativeName: 'Srpski', flag: '🇷🇸' },
  { code: 'pl', name: 'Polish', nativeName: 'Polski', flag: '🇵🇱' },
  { code: 'uk', name: 'Ukrainian', nativeName: 'Українська', flag: '🇺🇦' },
];

// ============================================
// TRANSLATIONS
// ============================================

export const translations: Record<Language, Record<string, string>> = {
  // ==========================================
  // DEUTSCH (Standard)
  // ==========================================
  de: {
    // Navigation
    'nav.dashboard': 'Dashboard',
    'nav.invoicesIncoming': 'Eingangsrechnungen',
    'nav.invoicesOutgoing': 'Ausgangsrechnungen',
    'nav.offers': 'Angebote & Aufträge',
    'nav.projects': 'Projekte / Bauakte',
    'nav.contacts': 'Kontakte',
    'nav.accounting': 'Buchhaltung / KSt',
    'nav.payroll': 'Lohnverrechnung',
    'nav.dunning': 'Mahnwesen',
    'nav.email': 'KI-Posteingang',
    'nav.archive': 'Dokumenten-Archiv',
    'nav.settings': 'System & Einstellungen',
    'nav.audit': 'Audit & Backups',
    'nav.banking': 'Banking & Finanzen',
    'nav.loans': 'Darlehen & Kredite',
    'nav.tasks': 'Aufgaben',
    'nav.tax': 'Steuerberater & UVA',
    'nav.assets': 'Anlagenverzeichnis',
    'nav.more': 'Mehr',
    'nav.home': 'Home',
    'nav.invoices': 'Rechnungen',
    'nav.inbox': 'Postfach',
    
    // User Menu
    'user.logout': 'Abmelden',
    'user.admin': 'Administrator',
    'user.employee': 'Mitarbeiter',
    
    // Common
    'common.save': 'Speichern',
    'common.cancel': 'Abbrechen',
    'common.delete': 'Löschen',
    'common.edit': 'Bearbeiten',
    'common.create': 'Erstellen',
    'common.search': 'Suchen',
    'common.filter': 'Filtern',
    'common.export': 'Exportieren',
    'common.import': 'Importieren',
    'common.close': 'Schließen',
    'common.yes': 'Ja',
    'common.no': 'Nein',
    'common.loading': 'Laden...',
    'common.noData': 'Keine Daten vorhanden',
    'common.actions': 'Aktionen',
    'common.status': 'Status',
    'common.date': 'Datum',
    'common.amount': 'Betrag',
    'common.total': 'Gesamt',
    'common.net': 'Netto',
    'common.gross': 'Brutto',
    'common.vat': 'MwSt',
    'common.description': 'Beschreibung',
    'common.notes': 'Notizen',
    'common.all': 'Alle',
    'common.open': 'Offen',
    'common.paid': 'Bezahlt',
    'common.overdue': 'Überfällig',
    'common.draft': 'Entwurf',
    'common.new': 'Neu',
    
    // Dashboard
    'dashboard.title': 'Dashboard',
    'dashboard.welcome': 'Willkommen',
    'dashboard.overview': 'Übersicht',
    'dashboard.openInvoices': 'Offene Rechnungen',
    'dashboard.revenue': 'Einnahmen',
    'dashboard.expenses': 'Ausgaben',
    'dashboard.profit': 'Gewinn',
    'dashboard.activeProjects': 'Aktive Projekte',
    'dashboard.pendingTasks': 'Offene Aufgaben',
    
    // Invoices
    'invoices.incoming': 'Eingangsrechnungen',
    'invoices.outgoing': 'Ausgangsrechnungen',
    'invoices.new': 'Neue Rechnung',
    'invoices.number': 'Rechnungsnummer',
    'invoices.supplier': 'Lieferant',
    'invoices.customer': 'Kunde',
    'invoices.dueDate': 'Fälligkeitsdatum',
    'invoices.paymentDate': 'Zahlungsdatum',
    'invoices.markAsPaid': 'Als bezahlt markieren',
    'invoices.createPdf': 'PDF erstellen',
    
    // Projects
    'projects.title': 'Projekte',
    'projects.new': 'Neues Projekt',
    'projects.name': 'Projektname',
    'projects.budget': 'Budget',
    'projects.address': 'Adresse',
    'projects.status': 'Status',
    'projects.active': 'Aktiv',
    'projects.completed': 'Abgeschlossen',
    'projects.onHold': 'Pausiert',
    'projects.costCenter': 'Kostenstelle',
    
    // Contacts
    'contacts.title': 'Kontakte',
    'contacts.new': 'Neuer Kontakt',
    'contacts.customer': 'Kunde',
    'contacts.supplier': 'Lieferant',
    'contacts.company': 'Firma',
    'contacts.email': 'E-Mail',
    'contacts.phone': 'Telefon',
    'contacts.address': 'Adresse',
    
    // Offers
    'offers.title': 'Angebote',
    'offers.new': 'Neues Angebot',
    'offers.validUntil': 'Gültig bis',
    'offers.accepted': 'Angenommen',
    'offers.rejected': 'Abgelehnt',
    'offers.sent': 'Gesendet',
    'offers.convertToInvoice': 'In Rechnung umwandeln',
    
    // Settings
    'settings.title': 'Einstellungen',
    'settings.company': 'Unternehmen',
    'settings.users': 'Benutzer',
    'settings.language': 'Sprache',
    'settings.selectLanguage': 'Sprache auswählen',
    'settings.languageChanged': 'Sprache wurde geändert',
    'settings.categories': 'Kategorien',
    'settings.backup': 'Backup',
    'settings.reset': 'Zurücksetzen',
    
    // Chibi Assistant
    'chibi.greeting': 'Hallo! 👋 Ich bin Chibi, dein KI-Assistent.',
    'chibi.help': 'Sag "Hilfe" für eine Übersicht was ich kann!',
    'chibi.unknown': 'Das habe ich nicht verstanden. Sag "Hilfe" für eine Übersicht!',
    'chibi.created': 'Erstellt',
    'chibi.navigating': 'Navigiere zu',
    'chibi.searching': 'Suche nach',
    'chibi.noResults': 'Keine Ergebnisse gefunden',
    
    // Messages
    'msg.saved': 'Erfolgreich gespeichert',
    'msg.deleted': 'Erfolgreich gelöscht',
    'msg.error': 'Ein Fehler ist aufgetreten',
    'msg.confirmDelete': 'Möchten Sie wirklich löschen?',
    'msg.unsavedChanges': 'Es gibt ungespeicherte Änderungen',
  },

  // ==========================================
  // ENGLISH
  // ==========================================
  en: {
    // Navigation
    'nav.dashboard': 'Dashboard',
    'nav.invoicesIncoming': 'Incoming Invoices',
    'nav.invoicesOutgoing': 'Outgoing Invoices',
    'nav.offers': 'Offers & Orders',
    'nav.projects': 'Projects / Files',
    'nav.contacts': 'Contacts',
    'nav.accounting': 'Accounting',
    'nav.payroll': 'Payroll',
    'nav.dunning': 'Dunning',
    'nav.email': 'AI Inbox',
    'nav.archive': 'Document Archive',
    'nav.settings': 'System & Settings',
    'nav.audit': 'Audit & Backups',
    'nav.banking': 'Banking & Finance',
    'nav.loans': 'Loans & Credits',
    'nav.tasks': 'Tasks',
    'nav.tax': 'Tax Advisor & VAT',
    'nav.assets': 'Asset Register',
    'nav.more': 'More',
    'nav.home': 'Home',
    'nav.invoices': 'Invoices',
    'nav.inbox': 'Inbox',
    
    // User Menu
    'user.logout': 'Log out',
    'user.admin': 'Administrator',
    'user.employee': 'Employee',
    
    // Common
    'common.save': 'Save',
    'common.cancel': 'Cancel',
    'common.delete': 'Delete',
    'common.edit': 'Edit',
    'common.create': 'Create',
    'common.search': 'Search',
    'common.filter': 'Filter',
    'common.export': 'Export',
    'common.import': 'Import',
    'common.close': 'Close',
    'common.yes': 'Yes',
    'common.no': 'No',
    'common.loading': 'Loading...',
    'common.noData': 'No data available',
    'common.actions': 'Actions',
    'common.status': 'Status',
    'common.date': 'Date',
    'common.amount': 'Amount',
    'common.total': 'Total',
    'common.net': 'Net',
    'common.gross': 'Gross',
    'common.vat': 'VAT',
    'common.description': 'Description',
    'common.notes': 'Notes',
    'common.all': 'All',
    'common.open': 'Open',
    'common.paid': 'Paid',
    'common.overdue': 'Overdue',
    'common.draft': 'Draft',
    'common.new': 'New',
    
    // Dashboard
    'dashboard.title': 'Dashboard',
    'dashboard.welcome': 'Welcome',
    'dashboard.overview': 'Overview',
    'dashboard.openInvoices': 'Open Invoices',
    'dashboard.revenue': 'Revenue',
    'dashboard.expenses': 'Expenses',
    'dashboard.profit': 'Profit',
    'dashboard.activeProjects': 'Active Projects',
    'dashboard.pendingTasks': 'Pending Tasks',
    
    // Invoices
    'invoices.incoming': 'Incoming Invoices',
    'invoices.outgoing': 'Outgoing Invoices',
    'invoices.new': 'New Invoice',
    'invoices.number': 'Invoice Number',
    'invoices.supplier': 'Supplier',
    'invoices.customer': 'Customer',
    'invoices.dueDate': 'Due Date',
    'invoices.paymentDate': 'Payment Date',
    'invoices.markAsPaid': 'Mark as Paid',
    'invoices.createPdf': 'Create PDF',
    
    // Projects
    'projects.title': 'Projects',
    'projects.new': 'New Project',
    'projects.name': 'Project Name',
    'projects.budget': 'Budget',
    'projects.address': 'Address',
    'projects.status': 'Status',
    'projects.active': 'Active',
    'projects.completed': 'Completed',
    'projects.onHold': 'On Hold',
    'projects.costCenter': 'Cost Center',
    
    // Contacts
    'contacts.title': 'Contacts',
    'contacts.new': 'New Contact',
    'contacts.customer': 'Customer',
    'contacts.supplier': 'Supplier',
    'contacts.company': 'Company',
    'contacts.email': 'Email',
    'contacts.phone': 'Phone',
    'contacts.address': 'Address',
    
    // Offers
    'offers.title': 'Offers',
    'offers.new': 'New Offer',
    'offers.validUntil': 'Valid Until',
    'offers.accepted': 'Accepted',
    'offers.rejected': 'Rejected',
    'offers.sent': 'Sent',
    'offers.convertToInvoice': 'Convert to Invoice',
    
    // Settings
    'settings.title': 'Settings',
    'settings.company': 'Company',
    'settings.users': 'Users',
    'settings.language': 'Language',
    'settings.selectLanguage': 'Select Language',
    'settings.languageChanged': 'Language has been changed',
    'settings.categories': 'Categories',
    'settings.backup': 'Backup',
    'settings.reset': 'Reset',
    
    // Chibi Assistant
    'chibi.greeting': 'Hello! 👋 I\'m Chibi, your AI assistant.',
    'chibi.help': 'Say "Help" to see what I can do!',
    'chibi.unknown': 'I didn\'t understand that. Say "Help" for an overview!',
    'chibi.created': 'Created',
    'chibi.navigating': 'Navigating to',
    'chibi.searching': 'Searching for',
    'chibi.noResults': 'No results found',
    
    // Messages
    'msg.saved': 'Successfully saved',
    'msg.deleted': 'Successfully deleted',
    'msg.error': 'An error occurred',
    'msg.confirmDelete': 'Are you sure you want to delete?',
    'msg.unsavedChanges': 'There are unsaved changes',
  },

  // ==========================================
  // TÜRKÇE (Turkish)
  // ==========================================
  tr: {
    // Navigation
    'nav.dashboard': 'Gösterge Paneli',
    'nav.invoicesIncoming': 'Gelen Faturalar',
    'nav.invoicesOutgoing': 'Giden Faturalar',
    'nav.offers': 'Teklifler ve Siparişler',
    'nav.projects': 'Projeler / Dosyalar',
    'nav.contacts': 'Kişiler',
    'nav.accounting': 'Muhasebe',
    'nav.payroll': 'Bordro',
    'nav.dunning': 'Ödeme Hatırlatma',
    'nav.email': 'AI Gelen Kutusu',
    'nav.archive': 'Belge Arşivi',
    'nav.settings': 'Sistem ve Ayarlar',
    'nav.audit': 'Denetim ve Yedekleme',
    'nav.banking': 'Bankacılık ve Finans',
    'nav.loans': 'Krediler',
    'nav.tasks': 'Görevler',
    'nav.tax': 'Vergi Danışmanı',
    'nav.assets': 'Varlık Kaydı',
    'nav.more': 'Daha Fazla',
    'nav.home': 'Ana Sayfa',
    'nav.invoices': 'Faturalar',
    'nav.inbox': 'Gelen Kutusu',
    
    // User Menu
    'user.logout': 'Çıkış',
    'user.admin': 'Yönetici',
    'user.employee': 'Çalışan',
    
    // Common
    'common.save': 'Kaydet',
    'common.cancel': 'İptal',
    'common.delete': 'Sil',
    'common.edit': 'Düzenle',
    'common.create': 'Oluştur',
    'common.search': 'Ara',
    'common.filter': 'Filtrele',
    'common.export': 'Dışa Aktar',
    'common.import': 'İçe Aktar',
    'common.close': 'Kapat',
    'common.yes': 'Evet',
    'common.no': 'Hayır',
    'common.loading': 'Yükleniyor...',
    'common.noData': 'Veri bulunamadı',
    'common.actions': 'İşlemler',
    'common.status': 'Durum',
    'common.date': 'Tarih',
    'common.amount': 'Tutar',
    'common.total': 'Toplam',
    'common.net': 'Net',
    'common.gross': 'Brüt',
    'common.vat': 'KDV',
    'common.description': 'Açıklama',
    'common.notes': 'Notlar',
    'common.all': 'Tümü',
    'common.open': 'Açık',
    'common.paid': 'Ödendi',
    'common.overdue': 'Gecikmiş',
    'common.draft': 'Taslak',
    'common.new': 'Yeni',
    
    // Dashboard
    'dashboard.title': 'Gösterge Paneli',
    'dashboard.welcome': 'Hoş Geldiniz',
    'dashboard.overview': 'Genel Bakış',
    'dashboard.openInvoices': 'Açık Faturalar',
    'dashboard.revenue': 'Gelir',
    'dashboard.expenses': 'Giderler',
    'dashboard.profit': 'Kâr',
    'dashboard.activeProjects': 'Aktif Projeler',
    'dashboard.pendingTasks': 'Bekleyen Görevler',
    
    // Invoices
    'invoices.incoming': 'Gelen Faturalar',
    'invoices.outgoing': 'Giden Faturalar',
    'invoices.new': 'Yeni Fatura',
    'invoices.number': 'Fatura Numarası',
    'invoices.supplier': 'Tedarikçi',
    'invoices.customer': 'Müşteri',
    'invoices.dueDate': 'Vade Tarihi',
    'invoices.paymentDate': 'Ödeme Tarihi',
    'invoices.markAsPaid': 'Ödendi Olarak İşaretle',
    'invoices.createPdf': 'PDF Oluştur',
    
    // Projects
    'projects.title': 'Projeler',
    'projects.new': 'Yeni Proje',
    'projects.name': 'Proje Adı',
    'projects.budget': 'Bütçe',
    'projects.address': 'Adres',
    'projects.status': 'Durum',
    'projects.active': 'Aktif',
    'projects.completed': 'Tamamlandı',
    'projects.onHold': 'Beklemede',
    'projects.costCenter': 'Maliyet Merkezi',
    
    // Contacts
    'contacts.title': 'Kişiler',
    'contacts.new': 'Yeni Kişi',
    'contacts.customer': 'Müşteri',
    'contacts.supplier': 'Tedarikçi',
    'contacts.company': 'Şirket',
    'contacts.email': 'E-posta',
    'contacts.phone': 'Telefon',
    'contacts.address': 'Adres',
    
    // Offers
    'offers.title': 'Teklifler',
    'offers.new': 'Yeni Teklif',
    'offers.validUntil': 'Geçerlilik Tarihi',
    'offers.accepted': 'Kabul Edildi',
    'offers.rejected': 'Reddedildi',
    'offers.sent': 'Gönderildi',
    'offers.convertToInvoice': 'Faturaya Dönüştür',
    
    // Settings
    'settings.title': 'Ayarlar',
    'settings.company': 'Şirket',
    'settings.users': 'Kullanıcılar',
    'settings.language': 'Dil',
    'settings.selectLanguage': 'Dil Seçin',
    'settings.languageChanged': 'Dil değiştirildi',
    'settings.categories': 'Kategoriler',
    'settings.backup': 'Yedekleme',
    'settings.reset': 'Sıfırla',
    
    // Chibi Assistant
    'chibi.greeting': 'Merhaba! 👋 Ben Chibi, AI asistanınız.',
    'chibi.help': '"Yardım" deyin neler yapabileceğimi görün!',
    'chibi.unknown': 'Anlayamadım. Genel bakış için "Yardım" deyin!',
    'chibi.created': 'Oluşturuldu',
    'chibi.navigating': 'Yönlendiriliyor',
    'chibi.searching': 'Aranıyor',
    'chibi.noResults': 'Sonuç bulunamadı',
    
    // Messages
    'msg.saved': 'Başarıyla kaydedildi',
    'msg.deleted': 'Başarıyla silindi',
    'msg.error': 'Bir hata oluştu',
    'msg.confirmDelete': 'Silmek istediğinizden emin misiniz?',
    'msg.unsavedChanges': 'Kaydedilmemiş değişiklikler var',
  },

  // ==========================================
  // SRPSKI (Serbian)
  // ==========================================
  sr: {
    // Navigation
    'nav.dashboard': 'Kontrolna tabla',
    'nav.invoicesIncoming': 'Ulazne fakture',
    'nav.invoicesOutgoing': 'Izlazne fakture',
    'nav.offers': 'Ponude i narudžbe',
    'nav.projects': 'Projekti / Dosijei',
    'nav.contacts': 'Kontakti',
    'nav.accounting': 'Računovodstvo',
    'nav.payroll': 'Obračun plata',
    'nav.dunning': 'Opomene',
    'nav.email': 'AI Prijemno sanduče',
    'nav.archive': 'Arhiva dokumenata',
    'nav.settings': 'Sistem i podešavanja',
    'nav.audit': 'Revizija i rezervne kopije',
    'nav.banking': 'Bankarstvo i finansije',
    'nav.loans': 'Krediti',
    'nav.tasks': 'Zadaci',
    'nav.tax': 'Poreski savetnik',
    'nav.assets': 'Registar imovine',
    'nav.more': 'Više',
    'nav.home': 'Početna',
    'nav.invoices': 'Fakture',
    'nav.inbox': 'Prijemno sanduče',
    
    // User Menu
    'user.logout': 'Odjava',
    'user.admin': 'Administrator',
    'user.employee': 'Zaposleni',
    
    // Common
    'common.save': 'Sačuvaj',
    'common.cancel': 'Otkaži',
    'common.delete': 'Obriši',
    'common.edit': 'Izmeni',
    'common.create': 'Kreiraj',
    'common.search': 'Pretraži',
    'common.filter': 'Filtriraj',
    'common.export': 'Izvezi',
    'common.import': 'Uvezi',
    'common.close': 'Zatvori',
    'common.yes': 'Da',
    'common.no': 'Ne',
    'common.loading': 'Učitavanje...',
    'common.noData': 'Nema podataka',
    'common.actions': 'Akcije',
    'common.status': 'Status',
    'common.date': 'Datum',
    'common.amount': 'Iznos',
    'common.total': 'Ukupno',
    'common.net': 'Neto',
    'common.gross': 'Bruto',
    'common.vat': 'PDV',
    'common.description': 'Opis',
    'common.notes': 'Napomene',
    'common.all': 'Sve',
    'common.open': 'Otvoreno',
    'common.paid': 'Plaćeno',
    'common.overdue': 'Zakasnelo',
    'common.draft': 'Nacrt',
    'common.new': 'Novo',
    
    // Dashboard
    'dashboard.title': 'Kontrolna tabla',
    'dashboard.welcome': 'Dobrodošli',
    'dashboard.overview': 'Pregled',
    'dashboard.openInvoices': 'Otvorene fakture',
    'dashboard.revenue': 'Prihodi',
    'dashboard.expenses': 'Rashodi',
    'dashboard.profit': 'Profit',
    'dashboard.activeProjects': 'Aktivni projekti',
    'dashboard.pendingTasks': 'Zadaci na čekanju',
    
    // Invoices
    'invoices.incoming': 'Ulazne fakture',
    'invoices.outgoing': 'Izlazne fakture',
    'invoices.new': 'Nova faktura',
    'invoices.number': 'Broj fakture',
    'invoices.supplier': 'Dobavljač',
    'invoices.customer': 'Kupac',
    'invoices.dueDate': 'Rok plaćanja',
    'invoices.paymentDate': 'Datum plaćanja',
    'invoices.markAsPaid': 'Označi kao plaćeno',
    'invoices.createPdf': 'Kreiraj PDF',
    
    // Projects
    'projects.title': 'Projekti',
    'projects.new': 'Novi projekat',
    'projects.name': 'Naziv projekta',
    'projects.budget': 'Budžet',
    'projects.address': 'Adresa',
    'projects.status': 'Status',
    'projects.active': 'Aktivan',
    'projects.completed': 'Završen',
    'projects.onHold': 'Na čekanju',
    'projects.costCenter': 'Mesto troška',
    
    // Contacts
    'contacts.title': 'Kontakti',
    'contacts.new': 'Novi kontakt',
    'contacts.customer': 'Kupac',
    'contacts.supplier': 'Dobavljač',
    'contacts.company': 'Kompanija',
    'contacts.email': 'E-pošta',
    'contacts.phone': 'Telefon',
    'contacts.address': 'Adresa',
    
    // Offers
    'offers.title': 'Ponude',
    'offers.new': 'Nova ponuda',
    'offers.validUntil': 'Važi do',
    'offers.accepted': 'Prihvaćeno',
    'offers.rejected': 'Odbijeno',
    'offers.sent': 'Poslato',
    'offers.convertToInvoice': 'Pretvori u fakturu',
    
    // Settings
    'settings.title': 'Podešavanja',
    'settings.company': 'Kompanija',
    'settings.users': 'Korisnici',
    'settings.language': 'Jezik',
    'settings.selectLanguage': 'Izaberite jezik',
    'settings.languageChanged': 'Jezik je promenjen',
    'settings.categories': 'Kategorije',
    'settings.backup': 'Rezervna kopija',
    'settings.reset': 'Resetuj',
    
    // Chibi Assistant
    'chibi.greeting': 'Zdravo! 👋 Ja sam Chibi, vaš AI asistent.',
    'chibi.help': 'Recite "Pomoć" da vidite šta mogu!',
    'chibi.unknown': 'Nisam razumeo. Recite "Pomoć" za pregled!',
    'chibi.created': 'Kreirano',
    'chibi.navigating': 'Navigacija do',
    'chibi.searching': 'Pretraga',
    'chibi.noResults': 'Nema rezultata',
    
    // Messages
    'msg.saved': 'Uspešno sačuvano',
    'msg.deleted': 'Uspešno obrisano',
    'msg.error': 'Došlo je do greške',
    'msg.confirmDelete': 'Da li ste sigurni da želite da obrišete?',
    'msg.unsavedChanges': 'Postoje nesačuvane izmene',
  },

  // ==========================================
  // POLSKI (Polish)
  // ==========================================
  pl: {
    // Navigation
    'nav.dashboard': 'Pulpit',
    'nav.invoicesIncoming': 'Faktury przychodzące',
    'nav.invoicesOutgoing': 'Faktury wychodzące',
    'nav.offers': 'Oferty i zamówienia',
    'nav.projects': 'Projekty / Akta',
    'nav.contacts': 'Kontakty',
    'nav.accounting': 'Księgowość',
    'nav.payroll': 'Płace',
    'nav.dunning': 'Monity',
    'nav.email': 'Skrzynka AI',
    'nav.archive': 'Archiwum dokumentów',
    'nav.settings': 'System i ustawienia',
    'nav.audit': 'Audyt i kopie zapasowe',
    'nav.banking': 'Bankowość i finanse',
    'nav.loans': 'Pożyczki i kredyty',
    'nav.tasks': 'Zadania',
    'nav.tax': 'Doradca podatkowy',
    'nav.assets': 'Rejestr środków trwałych',
    'nav.more': 'Więcej',
    'nav.home': 'Strona główna',
    'nav.invoices': 'Faktury',
    'nav.inbox': 'Skrzynka odbiorcza',
    
    // User Menu
    'user.logout': 'Wyloguj',
    'user.admin': 'Administrator',
    'user.employee': 'Pracownik',
    
    // Common
    'common.save': 'Zapisz',
    'common.cancel': 'Anuluj',
    'common.delete': 'Usuń',
    'common.edit': 'Edytuj',
    'common.create': 'Utwórz',
    'common.search': 'Szukaj',
    'common.filter': 'Filtruj',
    'common.export': 'Eksportuj',
    'common.import': 'Importuj',
    'common.close': 'Zamknij',
    'common.yes': 'Tak',
    'common.no': 'Nie',
    'common.loading': 'Ładowanie...',
    'common.noData': 'Brak danych',
    'common.actions': 'Akcje',
    'common.status': 'Status',
    'common.date': 'Data',
    'common.amount': 'Kwota',
    'common.total': 'Razem',
    'common.net': 'Netto',
    'common.gross': 'Brutto',
    'common.vat': 'VAT',
    'common.description': 'Opis',
    'common.notes': 'Notatki',
    'common.all': 'Wszystkie',
    'common.open': 'Otwarte',
    'common.paid': 'Opłacone',
    'common.overdue': 'Zaległe',
    'common.draft': 'Szkic',
    'common.new': 'Nowy',
    
    // Dashboard
    'dashboard.title': 'Pulpit',
    'dashboard.welcome': 'Witaj',
    'dashboard.overview': 'Przegląd',
    'dashboard.openInvoices': 'Otwarte faktury',
    'dashboard.revenue': 'Przychody',
    'dashboard.expenses': 'Wydatki',
    'dashboard.profit': 'Zysk',
    'dashboard.activeProjects': 'Aktywne projekty',
    'dashboard.pendingTasks': 'Oczekujące zadania',
    
    // Invoices
    'invoices.incoming': 'Faktury przychodzące',
    'invoices.outgoing': 'Faktury wychodzące',
    'invoices.new': 'Nowa faktura',
    'invoices.number': 'Numer faktury',
    'invoices.supplier': 'Dostawca',
    'invoices.customer': 'Klient',
    'invoices.dueDate': 'Termin płatności',
    'invoices.paymentDate': 'Data płatności',
    'invoices.markAsPaid': 'Oznacz jako opłacone',
    'invoices.createPdf': 'Utwórz PDF',
    
    // Projects
    'projects.title': 'Projekty',
    'projects.new': 'Nowy projekt',
    'projects.name': 'Nazwa projektu',
    'projects.budget': 'Budżet',
    'projects.address': 'Adres',
    'projects.status': 'Status',
    'projects.active': 'Aktywny',
    'projects.completed': 'Zakończony',
    'projects.onHold': 'Wstrzymany',
    'projects.costCenter': 'Centrum kosztów',
    
    // Contacts
    'contacts.title': 'Kontakty',
    'contacts.new': 'Nowy kontakt',
    'contacts.customer': 'Klient',
    'contacts.supplier': 'Dostawca',
    'contacts.company': 'Firma',
    'contacts.email': 'E-mail',
    'contacts.phone': 'Telefon',
    'contacts.address': 'Adres',
    
    // Offers
    'offers.title': 'Oferty',
    'offers.new': 'Nowa oferta',
    'offers.validUntil': 'Ważna do',
    'offers.accepted': 'Zaakceptowana',
    'offers.rejected': 'Odrzucona',
    'offers.sent': 'Wysłana',
    'offers.convertToInvoice': 'Zamień na fakturę',
    
    // Settings
    'settings.title': 'Ustawienia',
    'settings.company': 'Firma',
    'settings.users': 'Użytkownicy',
    'settings.language': 'Język',
    'settings.selectLanguage': 'Wybierz język',
    'settings.languageChanged': 'Język został zmieniony',
    'settings.categories': 'Kategorie',
    'settings.backup': 'Kopia zapasowa',
    'settings.reset': 'Resetuj',
    
    // Chibi Assistant
    'chibi.greeting': 'Cześć! 👋 Jestem Chibi, twój asystent AI.',
    'chibi.help': 'Powiedz "Pomoc" żeby zobaczyć co potrafię!',
    'chibi.unknown': 'Nie zrozumiałem. Powiedz "Pomoc" po przegląd!',
    'chibi.created': 'Utworzono',
    'chibi.navigating': 'Przechodzę do',
    'chibi.searching': 'Szukam',
    'chibi.noResults': 'Brak wyników',
    
    // Messages
    'msg.saved': 'Zapisano pomyślnie',
    'msg.deleted': 'Usunięto pomyślnie',
    'msg.error': 'Wystąpił błąd',
    'msg.confirmDelete': 'Czy na pewno chcesz usunąć?',
    'msg.unsavedChanges': 'Są niezapisane zmiany',
  },

  // ==========================================
  // УКРАЇНСЬКА (Ukrainian)
  // ==========================================
  uk: {
    // Navigation
    'nav.dashboard': 'Панель керування',
    'nav.invoicesIncoming': 'Вхідні рахунки',
    'nav.invoicesOutgoing': 'Вихідні рахунки',
    'nav.offers': 'Пропозиції та замовлення',
    'nav.projects': 'Проекти / Справи',
    'nav.contacts': 'Контакти',
    'nav.accounting': 'Бухгалтерія',
    'nav.payroll': 'Заробітна плата',
    'nav.dunning': 'Нагадування',
    'nav.email': 'AI Поштова скринька',
    'nav.archive': 'Архів документів',
    'nav.settings': 'Система та налаштування',
    'nav.audit': 'Аудит та резервні копії',
    'nav.banking': 'Банкінг та фінанси',
    'nav.loans': 'Кредити та позики',
    'nav.tasks': 'Завдання',
    'nav.tax': 'Податковий консультант',
    'nav.assets': 'Реєстр активів',
    'nav.more': 'Більше',
    'nav.home': 'Головна',
    'nav.invoices': 'Рахунки',
    'nav.inbox': 'Вхідні',
    
    // User Menu
    'user.logout': 'Вийти',
    'user.admin': 'Адміністратор',
    'user.employee': 'Співробітник',
    
    // Common
    'common.save': 'Зберегти',
    'common.cancel': 'Скасувати',
    'common.delete': 'Видалити',
    'common.edit': 'Редагувати',
    'common.create': 'Створити',
    'common.search': 'Пошук',
    'common.filter': 'Фільтр',
    'common.export': 'Експорт',
    'common.import': 'Імпорт',
    'common.close': 'Закрити',
    'common.yes': 'Так',
    'common.no': 'Ні',
    'common.loading': 'Завантаження...',
    'common.noData': 'Немає даних',
    'common.actions': 'Дії',
    'common.status': 'Статус',
    'common.date': 'Дата',
    'common.amount': 'Сума',
    'common.total': 'Всього',
    'common.net': 'Нетто',
    'common.gross': 'Брутто',
    'common.vat': 'ПДВ',
    'common.description': 'Опис',
    'common.notes': 'Примітки',
    'common.all': 'Всі',
    'common.open': 'Відкриті',
    'common.paid': 'Оплачені',
    'common.overdue': 'Прострочені',
    'common.draft': 'Чернетка',
    'common.new': 'Новий',
    
    // Dashboard
    'dashboard.title': 'Панель керування',
    'dashboard.welcome': 'Ласкаво просимо',
    'dashboard.overview': 'Огляд',
    'dashboard.openInvoices': 'Відкриті рахунки',
    'dashboard.revenue': 'Доходи',
    'dashboard.expenses': 'Витрати',
    'dashboard.profit': 'Прибуток',
    'dashboard.activeProjects': 'Активні проекти',
    'dashboard.pendingTasks': 'Очікуючі завдання',
    
    // Invoices
    'invoices.incoming': 'Вхідні рахунки',
    'invoices.outgoing': 'Вихідні рахунки',
    'invoices.new': 'Новий рахунок',
    'invoices.number': 'Номер рахунку',
    'invoices.supplier': 'Постачальник',
    'invoices.customer': 'Клієнт',
    'invoices.dueDate': 'Термін оплати',
    'invoices.paymentDate': 'Дата оплати',
    'invoices.markAsPaid': 'Позначити як оплачений',
    'invoices.createPdf': 'Створити PDF',
    
    // Projects
    'projects.title': 'Проекти',
    'projects.new': 'Новий проект',
    'projects.name': 'Назва проекту',
    'projects.budget': 'Бюджет',
    'projects.address': 'Адреса',
    'projects.status': 'Статус',
    'projects.active': 'Активний',
    'projects.completed': 'Завершений',
    'projects.onHold': 'Призупинений',
    'projects.costCenter': 'Центр витрат',
    
    // Contacts
    'contacts.title': 'Контакти',
    'contacts.new': 'Новий контакт',
    'contacts.customer': 'Клієнт',
    'contacts.supplier': 'Постачальник',
    'contacts.company': 'Компанія',
    'contacts.email': 'Електронна пошта',
    'contacts.phone': 'Телефон',
    'contacts.address': 'Адреса',
    
    // Offers
    'offers.title': 'Пропозиції',
    'offers.new': 'Нова пропозиція',
    'offers.validUntil': 'Дійсна до',
    'offers.accepted': 'Прийнята',
    'offers.rejected': 'Відхилена',
    'offers.sent': 'Надіслана',
    'offers.convertToInvoice': 'Конвертувати в рахунок',
    
    // Settings
    'settings.title': 'Налаштування',
    'settings.company': 'Компанія',
    'settings.users': 'Користувачі',
    'settings.language': 'Мова',
    'settings.selectLanguage': 'Виберіть мову',
    'settings.languageChanged': 'Мову змінено',
    'settings.categories': 'Категорії',
    'settings.backup': 'Резервна копія',
    'settings.reset': 'Скинути',
    
    // Chibi Assistant
    'chibi.greeting': 'Привіт! 👋 Я Chibi, ваш AI асистент.',
    'chibi.help': 'Скажіть "Допомога" щоб побачити що я можу!',
    'chibi.unknown': 'Не зрозумів. Скажіть "Допомога" для огляду!',
    'chibi.created': 'Створено',
    'chibi.navigating': 'Перехід до',
    'chibi.searching': 'Пошук',
    'chibi.noResults': 'Результатів не знайдено',
    
    // Messages
    'msg.saved': 'Успішно збережено',
    'msg.deleted': 'Успішно видалено',
    'msg.error': 'Сталася помилка',
    'msg.confirmDelete': 'Ви впевнені, що хочете видалити?',
    'msg.unsavedChanges': 'Є незбережені зміни',
  },
};

// ============================================
// TRANSLATION FUNCTION
// ============================================

export const t = (key: string, lang: Language = 'de'): string => {
  return translations[lang]?.[key] || translations['de']?.[key] || key;
};

// ============================================
// CHIBI MULTILINGUAL RESPONSES
// ============================================

export const getChibiResponses = (lang: Language) => {
  const responses: Record<Language, Record<string, string>> = {
    de: {
      greeting: "Hallo! 👋 Ich bin Chibi, dein KI-Assistent. Ich kann Rechnungen schreiben, Projekte verwalten, PDFs erstellen und vieles mehr!\n\nSag 'Hilfe' für eine Übersicht!",
      thanks: "Gerne! 😊 Kann ich sonst noch etwas für dich tun?",
      bye: "Bis bald! 👋 Ich bin hier wenn du mich brauchst.",
      unknown: "🤔 Das habe ich nicht verstanden.\n\nSag **'Hilfe'** für eine Übersicht was ich kann!",
      created: "✅ Erstellt!",
      navigating: "📍 Navigiere zu",
      searching: "🔍 Suche nach",
      noResults: "Keine Ergebnisse gefunden.",
      confirmDelete: "⚠️ Möchtest du wirklich löschen?\n\nAntworte mit **Ja** oder **Nein**.",
      deleted: "✅ Gelöscht.",
      cancelled: "👍 Abgebrochen.",
      helpTitle: "🎀 **Was ich alles kann:**",
    },
    en: {
      greeting: "Hello! 👋 I'm Chibi, your AI assistant. I can write invoices, manage projects, create PDFs and much more!\n\nSay 'Help' for an overview!",
      thanks: "You're welcome! 😊 Can I help you with anything else?",
      bye: "See you soon! 👋 I'm here when you need me.",
      unknown: "🤔 I didn't understand that.\n\nSay **'Help'** for an overview of what I can do!",
      created: "✅ Created!",
      navigating: "📍 Navigating to",
      searching: "🔍 Searching for",
      noResults: "No results found.",
      confirmDelete: "⚠️ Do you really want to delete?\n\nAnswer with **Yes** or **No**.",
      deleted: "✅ Deleted.",
      cancelled: "👍 Cancelled.",
      helpTitle: "🎀 **What I can do:**",
    },
    tr: {
      greeting: "Merhaba! 👋 Ben Chibi, AI asistanınız. Fatura yazabilir, proje yönetebilir, PDF oluşturabilir ve daha fazlasını yapabilirim!\n\n'Yardım' deyin!",
      thanks: "Rica ederim! 😊 Başka bir konuda yardımcı olabilir miyim?",
      bye: "Görüşürüz! 👋 İhtiyacınız olduğunda buradayım.",
      unknown: "🤔 Anlayamadım.\n\n**'Yardım'** diyerek neler yapabileceğimi öğrenin!",
      created: "✅ Oluşturuldu!",
      navigating: "📍 Yönlendiriliyor:",
      searching: "🔍 Aranıyor:",
      noResults: "Sonuç bulunamadı.",
      confirmDelete: "⚠️ Silmek istediğinize emin misiniz?\n\n**Evet** veya **Hayır** ile yanıtlayın.",
      deleted: "✅ Silindi.",
      cancelled: "👍 İptal edildi.",
      helpTitle: "🎀 **Neler yapabilirim:**",
    },
    sr: {
      greeting: "Zdravo! 👋 Ja sam Chibi, vaš AI asistent. Mogu pisati fakture, upravljati projektima, kreirati PDF i još mnogo toga!\n\nRecite 'Pomoć'!",
      thanks: "Nema na čemu! 😊 Mogu li vam još nešto pomoći?",
      bye: "Vidimo se! 👋 Tu sam kad zatrebam.",
      unknown: "🤔 Nisam razumeo.\n\nRecite **'Pomoć'** za pregled mojih mogućnosti!",
      created: "✅ Kreirano!",
      navigating: "📍 Navigacija do:",
      searching: "🔍 Pretraga:",
      noResults: "Nema rezultata.",
      confirmDelete: "⚠️ Da li zaista želite da obrišete?\n\nOdgovorite sa **Da** ili **Ne**.",
      deleted: "✅ Obrisano.",
      cancelled: "👍 Otkazano.",
      helpTitle: "🎀 **Šta sve mogu:**",
    },
    pl: {
      greeting: "Cześć! 👋 Jestem Chibi, twój asystent AI. Mogę pisać faktury, zarządzać projektami, tworzyć PDF i wiele więcej!\n\nPowiedz 'Pomoc'!",
      thanks: "Nie ma za co! 😊 Czy mogę w czymś jeszcze pomóc?",
      bye: "Do zobaczenia! 👋 Jestem tu gdy mnie potrzebujesz.",
      unknown: "🤔 Nie zrozumiałem.\n\nPowiedz **'Pomoc'** żeby zobaczyć co potrafię!",
      created: "✅ Utworzono!",
      navigating: "📍 Przechodzę do:",
      searching: "🔍 Szukam:",
      noResults: "Brak wyników.",
      confirmDelete: "⚠️ Czy na pewno chcesz usunąć?\n\nOdpowiedz **Tak** lub **Nie**.",
      deleted: "✅ Usunięto.",
      cancelled: "👍 Anulowano.",
      helpTitle: "🎀 **Co potrafię:**",
    },
    uk: {
      greeting: "Привіт! 👋 Я Chibi, ваш AI асистент. Я можу писати рахунки, керувати проектами, створювати PDF та багато іншого!\n\nСкажіть 'Допомога'!",
      thanks: "Будь ласка! 😊 Чи можу я ще чимось допомогти?",
      bye: "До зустрічі! 👋 Я тут коли знадоблюся.",
      unknown: "🤔 Не зрозумів.\n\nСкажіть **'Допомога'** щоб побачити що я можу!",
      created: "✅ Створено!",
      navigating: "📍 Перехід до:",
      searching: "🔍 Пошук:",
      noResults: "Результатів не знайдено.",
      confirmDelete: "⚠️ Ви дійсно хочете видалити?\n\nВідповідайте **Так** або **Ні**.",
      deleted: "✅ Видалено.",
      cancelled: "👍 Скасовано.",
      helpTitle: "🎀 **Що я вмію:**",
    },
  };
  
  return responses[lang] || responses['de'];
};

// ============================================
// HELP TOPICS MULTILINGUAL
// ============================================

export const getHelpTopics = (lang: Language): Record<string, string> => {
  const helpByLang: Record<Language, Record<string, string>> = {
    de: {
      commands: `🎀 **Was ich alles kann:**

**Erstellen:**
• "Erstelle Rechnung an [Kunde] über [Betrag]"
• "Neue Eingangsrechnung von [Lieferant] über [Betrag]"
• "Neues Projekt [Name]"
• "Neuer Kunde/Lieferant [Name]"

**Navigation:**
• "Gehe zu [Bereich]"
• "Öffne [Bereich]"

**Suchen:**
• "Suche [Begriff]"
• "Zeige offene Rechnungen"

**Hilfe:**
• "Erkläre [Thema]"
• "Was kann diese App?"`,
      app: `🏢 **AxionShell Firmenapp**

Ich bin Chibi, dein Assistent für:

📊 Dashboard - Überblick
📥 Eingangsrechnungen
📤 Ausgangsrechnungen  
📁 Projekte & Kostenstellen
👥 Kontakte
💰 Buchhaltung
⚙️ Einstellungen`,
    },
    en: {
      commands: `🎀 **What I can do:**

**Create:**
• "Create invoice to [Customer] for [Amount]"
• "New incoming invoice from [Supplier] for [Amount]"
• "New project [Name]"
• "New customer/supplier [Name]"

**Navigation:**
• "Go to [Section]"
• "Open [Section]"

**Search:**
• "Search [Term]"
• "Show open invoices"

**Help:**
• "Explain [Topic]"
• "What can this app do?"`,
      app: `🏢 **AxionShell Business App**

I'm Chibi, your assistant for:

📊 Dashboard - Overview
📥 Incoming Invoices
📤 Outgoing Invoices
📁 Projects & Cost Centers
👥 Contacts
💰 Accounting
⚙️ Settings`,
    },
    tr: {
      commands: `🎀 **Neler yapabilirim:**

**Oluştur:**
• "[Müşteri]'ye [Tutar] için fatura oluştur"
• "[Tedarikçi]'den [Tutar] için gelen fatura"
• "Yeni proje [Ad]"
• "Yeni müşteri/tedarikçi [Ad]"

**Navigasyon:**
• "[Bölüm]'e git"
• "[Bölüm] aç"

**Ara:**
• "[Terim] ara"
• "Açık faturaları göster"`,
      app: `🏢 **AxionShell İşletme Uygulaması**

Ben Chibi, asistanınız:

📊 Gösterge Paneli
📥 Gelen Faturalar
📤 Giden Faturalar
📁 Projeler
👥 Kişiler
💰 Muhasebe`,
    },
    sr: {
      commands: `🎀 **Šta sve mogu:**

**Kreiranje:**
• "Kreiraj fakturu za [Kupac] na [Iznos]"
• "Nova ulazna faktura od [Dobavljač] na [Iznos]"
• "Novi projekat [Ime]"
• "Novi kupac/dobavljač [Ime]"

**Navigacija:**
• "Idi na [Sekcija]"
• "Otvori [Sekcija]"

**Pretraga:**
• "Traži [Termin]"
• "Prikaži otvorene fakture"`,
      app: `🏢 **AxionShell Poslovna Aplikacija**

Ja sam Chibi, vaš asistent za:

📊 Kontrolna tabla
📥 Ulazne fakture
📤 Izlazne fakture
📁 Projekti
👥 Kontakti
💰 Računovodstvo`,
    },
    pl: {
      commands: `🎀 **Co potrafię:**

**Tworzenie:**
• "Utwórz fakturę dla [Klient] na [Kwota]"
• "Nowa faktura przychodząca od [Dostawca] na [Kwota]"
• "Nowy projekt [Nazwa]"
• "Nowy klient/dostawca [Nazwa]"

**Nawigacja:**
• "Idź do [Sekcja]"
• "Otwórz [Sekcja]"

**Szukaj:**
• "Szukaj [Termin]"
• "Pokaż otwarte faktury"`,
      app: `🏢 **AxionShell Aplikacja Biznesowa**

Jestem Chibi, twój asystent do:

📊 Pulpit
📥 Faktury przychodzące
📤 Faktury wychodzące
📁 Projekty
👥 Kontakty
💰 Księgowość`,
    },
    uk: {
      commands: `🎀 **Що я вмію:**

**Створення:**
• "Створи рахунок для [Клієнт] на [Сума]"
• "Новий вхідний рахунок від [Постачальник] на [Сума]"
• "Новий проект [Назва]"
• "Новий клієнт/постачальник [Назва]"

**Навігація:**
• "Перейти до [Розділ]"
• "Відкрити [Розділ]"

**Пошук:**
• "Шукати [Термін]"
• "Показати відкриті рахунки"`,
      app: `🏢 **AxionShell Бізнес Додаток**

Я Chibi, ваш асистент для:

📊 Панель керування
📥 Вхідні рахунки
📤 Вихідні рахунки
📁 Проекти
👥 Контакти
💰 Бухгалтерія`,
    },
  };
  
  return helpByLang[lang] || helpByLang['de'];
};
