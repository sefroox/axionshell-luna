// ============================================
// MCP SERVER - Model Context Protocol für AxionShell
// Ermöglicht KI-Steuerung des gesamten ERP-Systems
// ============================================

const { v4: uuidv4 } = require('uuid');

// MCP Session Management
const mcpSessions = new Map();

// ============================================
// MCP TOOL DEFINITIONS - Alle verfügbaren KI-Tools
// ============================================

const MCP_TOOLS = [
  // DASHBOARD
  { name: "get_dashboard_stats", description: "Holt Dashboard-Statistiken: offene Rechnungen, Umsatz, Aufgaben", inputSchema: { type: "object", properties: { period: { type: "string", enum: ["today", "week", "month", "year"] } } } },
  { name: "get_system_status", description: "Zeigt Systemstatus", inputSchema: { type: "object", properties: {} } },
  
  // EINGANGSRECHNUNGEN
  { name: "list_incoming_invoices", description: "Listet Eingangsrechnungen", inputSchema: { type: "object", properties: { status: { type: "string", enum: ["all", "open", "paid", "overdue", "draft"] }, supplier: { type: "string" }, from_date: { type: "string" }, to_date: { type: "string" }, project_id: { type: "string" }, limit: { type: "number" } } } },
  { name: "get_incoming_invoice", description: "Holt eine Eingangsrechnung", inputSchema: { type: "object", properties: { invoice_id: { type: "string" } }, required: ["invoice_id"] } },
  { name: "create_incoming_invoice", description: "Erstellt Eingangsrechnung", inputSchema: { type: "object", properties: { supplier: { type: "string" }, supplier_id: { type: "string" }, invoice_number: { type: "string" }, date: { type: "string" }, due_date: { type: "string" }, net_amount: { type: "number" }, tax_rate: { type: "number" }, gross_amount: { type: "number" }, description: { type: "string" }, category: { type: "string" }, project_id: { type: "string" }, iban: { type: "string" } }, required: ["supplier", "net_amount"] } },
  { name: "upload_incoming_invoice", description: "Lädt eine Eingangsrechnung (PDF/Bild) hoch und analysiert sie optional mit KI", inputSchema: { type: "object", properties: { file_base64: { type: "string", description: "Base64-encoded Datei (PDF, JPG, PNG)" }, filename: { type: "string", description: "Dateiname mit Endung z.B. rechnung.pdf" }, supplier: { type: "string", description: "Lieferantenname (optional, wird von KI erkannt)" }, analyze: { type: "boolean", description: "Mit KI analysieren und Daten extrahieren? Default: true" }, project_id: { type: "string", description: "Projekt zuordnen (optional)" }, category: { type: "string", description: "Kategorie (optional)" } }, required: ["file_base64", "filename"] } },
  { name: "update_incoming_invoice", description: "Aktualisiert Eingangsrechnung (z.B. Status ändern). Status-Werte: 'Entwurf', 'Erfasst', 'Geprüft', 'Freigegeben', 'Bezahlt'. Um zu löschen: erst status auf 'Entwurf' setzen!", inputSchema: { type: "object", properties: { invoice_id: { type: "string", description: "ID der Rechnung" }, updates: { type: "object", description: "Änderungen, z.B. { status: 'Entwurf' }" } }, required: ["invoice_id", "updates"] } },
  { name: "mark_incoming_invoice_paid", description: "Markiert Eingangsrechnung als bezahlt", inputSchema: { type: "object", properties: { invoice_id: { type: "string" }, paid_date: { type: "string" }, paid_amount: { type: "number" } }, required: ["invoice_id"] } },
  { name: "delete_incoming_invoice", description: "Löscht Eingangsrechnung (nur Entwürfe)", inputSchema: { type: "object", properties: { invoice_id: { type: "string" } }, required: ["invoice_id"] } },
  
  // AUSGANGSRECHNUNGEN
  { name: "list_outgoing_invoices", description: "Listet Ausgangsrechnungen", inputSchema: { type: "object", properties: { status: { type: "string", enum: ["all", "draft", "open", "sent", "paid", "overdue"] }, customer: { type: "string" }, from_date: { type: "string" }, to_date: { type: "string" }, project_id: { type: "string" }, limit: { type: "number" } } } },
  { name: "get_outgoing_invoice", description: "Holt eine Ausgangsrechnung", inputSchema: { type: "object", properties: { invoice_id: { type: "string" } }, required: ["invoice_id"] } },
  { name: "create_outgoing_invoice", description: "Erstellt Ausgangsrechnung", inputSchema: { type: "object", properties: { customer_id: { type: "string" }, customer_name: { type: "string" }, project_id: { type: "string" }, offer_id: { type: "string" }, date: { type: "string" }, due_days: { type: "number" }, items: { type: "array" }, intro_text: { type: "string" }, footer_text: { type: "string" }, is_partial: { type: "boolean" }, is_final: { type: "boolean" } } } },
  { name: "update_outgoing_invoice", description: "Aktualisiert Ausgangsrechnung (z.B. Status ändern). Status-Werte: 'Entwurf', 'Offen', 'Versendet', 'Bezahlt', 'Storniert'", inputSchema: { type: "object", properties: { invoice_id: { type: "string", description: "ID der Rechnung" }, updates: { type: "object", description: "Änderungen, z.B. { status: 'Entwurf' }" } }, required: ["invoice_id", "updates"] } },
  { name: "mark_outgoing_invoice_paid", description: "Markiert Ausgangsrechnung als bezahlt", inputSchema: { type: "object", properties: { invoice_id: { type: "string" }, paid_date: { type: "string" }, paid_amount: { type: "number" } }, required: ["invoice_id"] } },
  { name: "delete_outgoing_invoice", description: "Löscht Ausgangsrechnung", inputSchema: { type: "object", properties: { invoice_id: { type: "string" } }, required: ["invoice_id"] } },
  
  // KONTAKTE
  { name: "list_contacts", description: "Listet Kontakte", inputSchema: { type: "object", properties: { type: { type: "string", enum: ["all", "customer", "supplier", "both"] }, search: { type: "string" }, limit: { type: "number" } } } },
  { name: "get_contact", description: "Holt einen Kontakt", inputSchema: { type: "object", properties: { contact_id: { type: "string" } }, required: ["contact_id"] } },
  { name: "create_contact", description: "Erstellt einen Kontakt. PFLICHTFELDER (snake_case!): type, address, und company_name ODER last_name. BEISPIEL: { type: 'customer', company_name: 'Firma GmbH', address: 'Musterstr. 1' }", inputSchema: { type: "object", properties: { 
    type: { type: "string", enum: ["customer", "supplier", "both"], description: "PFLICHT: Art des Kontakts" }, 
    company_name: { type: "string", description: "Firmenname (PFLICHT wenn kein last_name)" }, 
    first_name: { type: "string", description: "Vorname" }, 
    last_name: { type: "string", description: "Nachname (PFLICHT wenn kein company_name)" }, 
    email: { type: "string", description: "E-Mail-Adresse" }, 
    phone: { type: "string", description: "Telefonnummer" }, 
    address: { type: "string", description: "PFLICHT: Straße und Hausnummer" }, 
    zip: { type: "string", description: "Postleitzahl" }, 
    city: { type: "string", description: "Stadt" }, 
    country: { type: "string", description: "Land (default: Österreich)" }, 
    uid: { type: "string", description: "UID-Nummer (Umsatzsteuer-ID)" }, 
    iban: { type: "string", description: "IBAN für Zahlungen" },
    bic: { type: "string", description: "BIC/SWIFT-Code" },
    notes: { type: "string", description: "Notizen" }
  }, required: ["type", "address"] } },
  { name: "update_contact", description: "Aktualisiert Kontakt", inputSchema: { type: "object", properties: { contact_id: { type: "string" }, updates: { type: "object" } }, required: ["contact_id", "updates"] } },
  { name: "delete_contact", description: "Löscht Kontakt", inputSchema: { type: "object", properties: { contact_id: { type: "string" } }, required: ["contact_id"] } },
  { name: "search_contacts", description: "Sucht Kontakte", inputSchema: { type: "object", properties: { query: { type: "string" } }, required: ["query"] } },
  
  // PROJEKTE
  { name: "list_projects", description: "Listet Projekte", inputSchema: { type: "object", properties: { status: { type: "string", enum: ["all", "active", "planning", "completed", "paused"] }, search: { type: "string" }, limit: { type: "number" } } } },
  { name: "get_project", description: "Holt ein Projekt", inputSchema: { type: "object", properties: { project_id: { type: "string" } }, required: ["project_id"] } },
  { name: "get_project_financials", description: "Holt Projekt-Finanzen", inputSchema: { type: "object", properties: { project_id: { type: "string" } }, required: ["project_id"] } },
  { name: "create_project", description: "Erstellt ein Projekt. PFLICHTFELDER: name (Projektname) und budget_total (Gesamtbudget > 0). Ohne diese Felder wird das Projekt ABGELEHNT.", inputSchema: { type: "object", properties: { name: { type: "string", description: "PFLICHT: Projektname" }, description: { type: "string" }, client_id: { type: "string", description: "ID des Kunden" }, address: { type: "string", description: "Projektadresse" }, budget_total: { type: "number", description: "PFLICHT: Gesamtbudget in EUR (> 0)" }, start_date: { type: "string", description: "Startdatum YYYY-MM-DD" }, end_date: { type: "string", description: "Enddatum YYYY-MM-DD" }, status: { type: "string", enum: ["Planung", "Aktiv", "Pausiert", "Abgeschlossen"] } }, required: ["name", "budget_total"] } },
  { name: "update_project", description: "Aktualisiert Projekt", inputSchema: { type: "object", properties: { project_id: { type: "string" }, updates: { type: "object" } }, required: ["project_id", "updates"] } },
  { name: "delete_project", description: "Löscht Projekt", inputSchema: { type: "object", properties: { project_id: { type: "string" } }, required: ["project_id"] } },
  
  // ANGEBOTE
  { name: "list_offers", description: "Listet Angebote", inputSchema: { type: "object", properties: { status: { type: "string", enum: ["all", "draft", "sent", "accepted", "rejected"] }, customer: { type: "string" }, limit: { type: "number" } } } },
  { name: "get_offer", description: "Holt ein Angebot", inputSchema: { type: "object", properties: { offer_id: { type: "string" } }, required: ["offer_id"] } },
  { name: "create_offer", description: "Erstellt ein Angebot. PFLICHTFELDER: customer_name (Kundenname) und items (mind. 1 Position mit description, quantity > 0, unit_price_net >= 0). Ohne diese Felder wird das Angebot ABGELEHNT.", inputSchema: { type: "object", properties: { 
    customer_name: { type: "string", description: "PFLICHT: Name des Kunden" }, 
    customer_id: { type: "string", description: "Optional: ID eines bestehenden Kontakts" }, 
    customer_address: { type: "string", description: "Adresse des Kunden" },
    project_id: { type: "string", description: "Optional: Verknüpfung zu einem Projekt" }, 
    subject: { type: "string", description: "Betreff/Titel des Angebots" }, 
    valid_days: { type: "number", description: "Gültigkeitsdauer in Tagen (default: 30)" }, 
    items: { type: "array", description: "PFLICHT: Mind. 1 Position. Jede Position braucht: description (string), quantity (number > 0), unit_price_net (number >= 0), tax_rate (number, default 20)", items: { type: "object", properties: { description: { type: "string" }, quantity: { type: "number" }, unit_price_net: { type: "number" }, tax_rate: { type: "number" } }, required: ["description", "quantity", "unit_price_net"] } }
  }, required: ["customer_name", "items"] } },
  { name: "update_offer", description: "Aktualisiert Angebot", inputSchema: { type: "object", properties: { offer_id: { type: "string" }, updates: { type: "object" } }, required: ["offer_id", "updates"] } },
  { name: "convert_offer_to_order", description: "Wandelt ein Angebot in einen Auftrag um (Freigabe). Das Angebot wird als 'Beauftragt' markiert und ein Auftrag wird erstellt. WICHTIG: Aufträge können NUR aus Angeboten erstellt werden!", inputSchema: { type: "object", properties: { offer_id: { type: "string", description: "ID des Angebots das freigegeben werden soll" } }, required: ["offer_id"] } },
  { name: "convert_offer_to_invoice", description: "Wandelt Angebot in Rechnung", inputSchema: { type: "object", properties: { offer_id: { type: "string" }, invoice_type: { type: "string", enum: ["full", "partial"] } }, required: ["offer_id"] } },
  { name: "delete_offer", description: "Löscht Angebot", inputSchema: { type: "object", properties: { offer_id: { type: "string" } }, required: ["offer_id"] } },
  
  // AUFTRÄGE (werden aus Angeboten erstellt via convert_offer_to_order)
  { name: "list_orders", description: "Listet alle Aufträge", inputSchema: { type: "object", properties: { status: { type: "string", enum: ["all", "pending", "in_progress", "completed", "billed"] }, customer: { type: "string" }, limit: { type: "number" } } } },
  { name: "get_order", description: "Holt einen Auftrag", inputSchema: { type: "object", properties: { order_id: { type: "string" } }, required: ["order_id"] } },
  { name: "update_order", description: "Aktualisiert Auftrag (z.B. Status ändern)", inputSchema: { type: "object", properties: { order_id: { type: "string" }, updates: { type: "object", description: "z.B. { status: 'Abgeschlossen' }" } }, required: ["order_id", "updates"] } },
  { name: "delete_order", description: "Löscht einen Auftrag", inputSchema: { type: "object", properties: { order_id: { type: "string" } }, required: ["order_id"] } },
  
  // AUFGABEN
  { name: "list_tasks", description: "Listet Aufgaben", inputSchema: { type: "object", properties: { status: { type: "string", enum: ["all", "open", "in_progress", "done"] }, priority: { type: "string", enum: ["all", "high", "medium", "low"] }, assigned_to: { type: "string" }, project_id: { type: "string" }, due_today: { type: "boolean" }, overdue: { type: "boolean" }, limit: { type: "number" } } } },
  { name: "get_task", description: "Holt eine Aufgabe", inputSchema: { type: "object", properties: { task_id: { type: "string" } }, required: ["task_id"] } },
  { name: "create_task", description: "Erstellt Aufgabe", inputSchema: { type: "object", properties: { title: { type: "string" }, description: { type: "string" }, due_date: { type: "string" }, priority: { type: "string", enum: ["high", "medium", "low"] }, assigned_to: { type: "string" }, project_id: { type: "string" }, tags: { type: "array" } }, required: ["title"] } },
  { name: "update_task", description: "Aktualisiert Aufgabe", inputSchema: { type: "object", properties: { task_id: { type: "string" }, updates: { type: "object" } }, required: ["task_id", "updates"] } },
  { name: "complete_task", description: "Markiert Aufgabe als erledigt", inputSchema: { type: "object", properties: { task_id: { type: "string" } }, required: ["task_id"] } },
  { name: "delete_task", description: "Löscht Aufgabe", inputSchema: { type: "object", properties: { task_id: { type: "string" } }, required: ["task_id"] } },
  
  // BANKING
  { name: "list_bank_accounts", description: "Listet Bankkonten", inputSchema: { type: "object", properties: {} } },
  { name: "get_bank_account", description: "Holt Bankkonto mit Saldo", inputSchema: { type: "object", properties: { account_id: { type: "string" } }, required: ["account_id"] } },
  { name: "list_transactions", description: "Listet Transaktionen", inputSchema: { type: "object", properties: { account_id: { type: "string" }, from_date: { type: "string" }, to_date: { type: "string" }, type: { type: "string", enum: ["all", "income", "expense"] }, unmatched_only: { type: "boolean" }, limit: { type: "number" } } } },
  { name: "create_transaction", description: "Erstellt Transaktion", inputSchema: { type: "object", properties: { account_id: { type: "string" }, date: { type: "string" }, amount: { type: "number" }, description: { type: "string" }, category: { type: "string" }, invoice_id: { type: "string" } }, required: ["account_id", "amount", "description"] } },
  { name: "match_transaction_to_invoice", description: "Verknüpft Transaktion mit Rechnung", inputSchema: { type: "object", properties: { transaction_id: { type: "string" }, invoice_id: { type: "string" }, invoice_type: { type: "string", enum: ["incoming", "outgoing"] } }, required: ["transaction_id", "invoice_id", "invoice_type"] } },
  
  // ANLAGENVERZEICHNIS (Assets/Geräte)
  { name: "list_assets", description: "Listet alle Anlagen/Geräte im Anlagenverzeichnis", inputSchema: { type: "object", properties: { category: { type: "string", enum: ["all", "immaterielle", "grundstuecke", "gebaeude", "maschinen", "fahrzeuge", "bga", "edv", "finanzanlagen"], description: "Kategorie filtern" }, search: { type: "string", description: "Suche nach Name/Beschreibung" }, include_disposed: { type: "boolean", description: "Auch ausgeschiedene Anlagen anzeigen" } } } },
  { name: "get_asset", description: "Holt eine Anlage mit allen Details inkl. Fotos und AfA-Berechnung", inputSchema: { type: "object", properties: { asset_id: { type: "string" } }, required: ["asset_id"] } },
  { name: "create_asset", description: "Erstellt eine neue Anlage. PFLICHTFELDER: name, category, acquisition_date, acquisition_cost. Kategorien: immaterielle, grundstuecke, gebaeude, maschinen, fahrzeuge, bga (Büroausstattung), edv, finanzanlagen", inputSchema: { type: "object", properties: { 
    name: { type: "string", description: "PFLICHT: Bezeichnung der Anlage" }, 
    description: { type: "string", description: "Detailbeschreibung" },
    category: { type: "string", enum: ["immaterielle", "grundstuecke", "gebaeude", "maschinen", "fahrzeuge", "bga", "edv", "finanzanlagen"], description: "PFLICHT: Kategorie" }, 
    acquisition_date: { type: "string", description: "PFLICHT: Anschaffungsdatum (YYYY-MM-DD)" }, 
    acquisition_cost: { type: "number", description: "PFLICHT: Anschaffungskosten in EUR" },
    supplier: { type: "string", description: "Lieferant" },
    serial_number: { type: "string", description: "Seriennummer/Inventarnummer" },
    location: { type: "string", description: "Standort" },
    useful_life_years: { type: "number", description: "Nutzungsdauer in Jahren (default: 10, lt. AfA-Tabelle)" },
    depreciation_method: { type: "string", enum: ["linear", "degressiv", "keine"], description: "Abschreibungsmethode (default: linear)" },
    is_gwg: { type: "boolean", description: "Geringwertiges Wirtschaftsgut (bis €1.000 - Sofortabschreibung)" },
    project_id: { type: "string", description: "Zuordnung zu Projekt" },
    cost_center_id: { type: "string", description: "Zuordnung zu Kostenstelle" },
    invoice_id: { type: "string", description: "Verknüpfte Eingangsrechnung" }
  }, required: ["name", "category", "acquisition_date", "acquisition_cost"] } },
  { name: "update_asset", description: "Aktualisiert eine Anlage", inputSchema: { type: "object", properties: { asset_id: { type: "string" }, updates: { type: "object" } }, required: ["asset_id", "updates"] } },
  { name: "dispose_asset", description: "Anlage als ausgeschieden markieren (Verkauf, Verschrottung, etc.)", inputSchema: { type: "object", properties: { asset_id: { type: "string" }, disposal_date: { type: "string", description: "Datum des Abgangs (YYYY-MM-DD)" }, disposal_reason: { type: "string", enum: ["verkauf", "verschrottung", "diebstahl", "sonstiges"] }, disposal_value: { type: "number", description: "Erlös bei Verkauf" }, disposal_note: { type: "string" } }, required: ["asset_id", "disposal_date", "disposal_reason"] } },
  { name: "delete_asset", description: "Löscht eine Anlage komplett (inkl. Fotos)", inputSchema: { type: "object", properties: { asset_id: { type: "string" } }, required: ["asset_id"] } },
  { name: "upload_asset_photo", description: "Lädt ein Foto zu einer Anlage hoch", inputSchema: { type: "object", properties: { asset_id: { type: "string", description: "ID der Anlage" }, file_base64: { type: "string", description: "Bild als Base64-String" }, filename: { type: "string", description: "Dateiname (z.B. 'foto1.jpg')" }, description: { type: "string", description: "Bildbeschreibung (optional)" } }, required: ["asset_id", "file_base64", "filename"] } },
  { name: "delete_asset_photo", description: "Löscht ein Foto von einer Anlage", inputSchema: { type: "object", properties: { asset_id: { type: "string" }, photo_path: { type: "string", description: "Pfad des zu löschenden Fotos" } }, required: ["asset_id", "photo_path"] } },
  { name: "get_asset_depreciation", description: "Berechnet AfA-Plan für eine Anlage", inputSchema: { type: "object", properties: { asset_id: { type: "string" } }, required: ["asset_id"] } },
  
  // DARLEHEN
  { name: "list_loans", description: "Listet Darlehen", inputSchema: { type: "object", properties: { status: { type: "string", enum: ["all", "active", "paid_off"] } } } },
  { name: "get_loan", description: "Holt Darlehen mit Tilgungsplan", inputSchema: { type: "object", properties: { loan_id: { type: "string" } }, required: ["loan_id"] } },
  { name: "create_loan", description: "Erstellt ein Darlehen. PFLICHTFELDER: name (Bezeichnung), amount (Betrag > 0), lender (Kreditgeber). Ohne diese Felder wird das Darlehen ABGELEHNT.", inputSchema: { type: "object", properties: { name: { type: "string", description: "PFLICHT: Bezeichnung des Darlehens" }, lender: { type: "string", description: "PFLICHT: Name des Kreditgebers (Bank, Person, etc.)" }, amount: { type: "number", description: "PFLICHT: Darlehensbetrag in EUR (> 0)" }, interest_rate: { type: "number", description: "Zinssatz in % (z.B. 3.5)" }, start_date: { type: "string", description: "Startdatum YYYY-MM-DD" }, duration_months: { type: "number", description: "Laufzeit in Monaten" } }, required: ["name", "amount", "lender"] } },
  { name: "update_loan", description: "Aktualisiert ein Darlehen", inputSchema: { type: "object", properties: { loan_id: { type: "string", description: "ID des Darlehens" }, updates: { type: "object", description: "Änderungen, z.B. { name, lender, amount, interest_rate, status }" } }, required: ["loan_id", "updates"] } },
  { name: "delete_loan", description: "Löscht ein Darlehen", inputSchema: { type: "object", properties: { loan_id: { type: "string", description: "ID des Darlehens" } }, required: ["loan_id"] } },
  
  // E-MAILS
  { name: "list_emails", description: "Listet E-Mails. Kann nach Ordner, Absender, Betreff filtern.", inputSchema: { type: "object", properties: { folder: { type: "string", enum: ["inbox", "sent", "archive", "trash", "drafts"], description: "Ordner (default: inbox)" }, unread_only: { type: "boolean", description: "Nur ungelesene" }, from: { type: "string", description: "Filter nach Absender" }, subject: { type: "string", description: "Filter nach Betreff" }, limit: { type: "number", description: "Max. Anzahl (default: 50)" } } } },
  { name: "get_email", description: "Holt eine E-Mail mit vollem Inhalt und Anhängen", inputSchema: { type: "object", properties: { email_id: { type: "string" } }, required: ["email_id"] } },
  { name: "move_email", description: "Verschiebt E-Mail in einen anderen Ordner", inputSchema: { type: "object", properties: { email_id: { type: "string", description: "ID der E-Mail" }, folder: { type: "string", enum: ["inbox", "archive", "trash", "sent", "drafts"], description: "Zielordner" } }, required: ["email_id", "folder"] } },
  { name: "mark_email_read", description: "Markiert E-Mail als gelesen", inputSchema: { type: "object", properties: { email_id: { type: "string" } }, required: ["email_id"] } },
  { name: "mark_email_unread", description: "Markiert E-Mail als ungelesen", inputSchema: { type: "object", properties: { email_id: { type: "string" } }, required: ["email_id"] } },
  { name: "star_email", description: "Markiert E-Mail mit Stern (wichtig)", inputSchema: { type: "object", properties: { email_id: { type: "string" } }, required: ["email_id"] } },
  { name: "unstar_email", description: "Entfernt Stern von E-Mail", inputSchema: { type: "object", properties: { email_id: { type: "string" } }, required: ["email_id"] } },
  { name: "flag_email", description: "Setzt Flag auf E-Mail (zur Nachverfolgung)", inputSchema: { type: "object", properties: { email_id: { type: "string" }, flag: { type: "string", enum: ["none", "follow_up", "important", "question", "todo"], description: "Flag-Typ" } }, required: ["email_id", "flag"] } },
  { name: "delete_email", description: "Löscht E-Mail (erst in Papierkorb, dann endgültig)", inputSchema: { type: "object", properties: { email_id: { type: "string" } }, required: ["email_id"] } },
  { name: "send_email", description: "Sendet eine neue E-Mail. PFLICHTFELDER: to, subject, body", inputSchema: { type: "object", properties: { to: { type: "string", description: "PFLICHT: Empfänger E-Mail-Adresse" }, subject: { type: "string", description: "PFLICHT: Betreff" }, body: { type: "string", description: "PFLICHT: E-Mail-Text (kann HTML sein)" }, cc: { type: "string", description: "CC-Empfänger" }, bcc: { type: "string", description: "BCC-Empfänger" } }, required: ["to", "subject", "body"] } },
  { name: "reply_email", description: "Antwortet auf eine E-Mail", inputSchema: { type: "object", properties: { email_id: { type: "string", description: "ID der E-Mail auf die geantwortet wird" }, body: { type: "string", description: "Antwort-Text" }, reply_all: { type: "boolean", description: "An alle antworten (inkl. CC)" } }, required: ["email_id", "body"] } },
  { name: "extract_invoice_from_email", description: "Analysiert E-Mail-Anhang und extrahiert Rechnungsdaten (Lieferant, Betrag, Datum, etc.)", inputSchema: { type: "object", properties: { email_id: { type: "string", description: "ID der E-Mail mit Rechnungsanhang" }, create_invoice: { type: "boolean", description: "Direkt Eingangsrechnung erstellen (default: false)" } }, required: ["email_id"] } },
  { name: "get_email_stats", description: "Holt E-Mail-Statistiken (Anzahl ungelesen, nach Ordner, etc.)", inputSchema: { type: "object", properties: {} } },
  
  // MITARBEITER
  { name: "list_employees", description: "Listet Mitarbeiter", inputSchema: { type: "object", properties: { status: { type: "string", enum: ["all", "active", "inactive"] } } } },
  { name: "get_employee", description: "Holt Mitarbeiter", inputSchema: { type: "object", properties: { employee_id: { type: "string" } }, required: ["employee_id"] } },
  { name: "create_employee", description: "Erstellt einen Mitarbeiter. PFLICHTFELDER: first_name, last_name. Ohne diese wird abgelehnt.", inputSchema: { type: "object", properties: { first_name: { type: "string", description: "PFLICHT: Vorname" }, last_name: { type: "string", description: "PFLICHT: Nachname" }, email: { type: "string" }, position: { type: "string", description: "Position/Jobtitel" }, salary: { type: "number", description: "Gehalt" } }, required: ["first_name", "last_name"] } },
  { name: "update_employee", description: "Aktualisiert Mitarbeiter", inputSchema: { type: "object", properties: { employee_id: { type: "string" }, updates: { type: "object" } }, required: ["employee_id", "updates"] } },
  { name: "delete_employee", description: "Löscht Mitarbeiter", inputSchema: { type: "object", properties: { employee_id: { type: "string" } }, required: ["employee_id"] } },
  
  // LOHNZETTEL
  { name: "list_payslips", description: "Listet Lohnzettel. Kann nach Jahr und Mitarbeiter gefiltert werden.", inputSchema: { type: "object", properties: { year: { type: "string", description: "Jahr (z.B. '2026')" }, employee_name: { type: "string", description: "Name des Mitarbeiters" } } } },
  { name: "upload_payslip", description: "Lädt einen Lohnzettel hoch. PFLICHTFELDER: employee_name, year, month, file_base64, filename.", inputSchema: { type: "object", properties: { employee_name: { type: "string", description: "PFLICHT: Name des Mitarbeiters (wird als Ordnername verwendet)" }, year: { type: "string", description: "PFLICHT: Jahr (z.B. '2026')" }, month: { type: "string", description: "PFLICHT: Monat (z.B. '01' für Januar)" }, file_base64: { type: "string", description: "PFLICHT: Datei als Base64-String" }, filename: { type: "string", description: "PFLICHT: Dateiname (z.B. 'Lohnzettel_Januar.pdf')" } }, required: ["employee_name", "year", "month", "file_base64", "filename"] } },
  
  // LEISTUNGSKATALOG (Dienstleistungen)
  { name: "list_services", description: "Listet alle Dienstleistungen im Leistungskatalog", inputSchema: { type: "object", properties: { search: { type: "string", description: "Suchbegriff" } } } },
  { name: "get_service", description: "Holt eine Dienstleistung", inputSchema: { type: "object", properties: { service_id: { type: "string" } }, required: ["service_id"] } },
  { name: "create_service", description: "Erstellt eine Dienstleistung im Leistungskatalog. PFLICHTFELDER: title (Name), unit_price (Einzelpreis > 0). Dienstleistungen können in Angebote eingefügt werden.", inputSchema: { type: "object", properties: { title: { type: "string", description: "PFLICHT: Name der Dienstleistung" }, description: { type: "string", description: "Beschreibung" }, unit_price: { type: "number", description: "PFLICHT: Einzelpreis netto in EUR (> 0)" }, unit_type: { type: "string", enum: ["piece", "days", "hours", "flat", "m2", "m3", "lfm"], description: "Einheit (default: piece)" }, tax_rate: { type: "number", enum: [10, 20], description: "Steuersatz in % (default: 20)" } }, required: ["title", "unit_price"] } },
  { name: "update_service", description: "Aktualisiert eine Dienstleistung", inputSchema: { type: "object", properties: { service_id: { type: "string" }, updates: { type: "object" } }, required: ["service_id", "updates"] } },
  { name: "delete_service", description: "Löscht eine Dienstleistung aus dem Katalog", inputSchema: { type: "object", properties: { service_id: { type: "string" } }, required: ["service_id"] } },
  
  // DOKUMENTE
  { name: "list_documents", description: "Listet Dokumente im Archiv", inputSchema: { type: "object", properties: { folder: { type: "string" }, search: { type: "string" } } } },
  { name: "search_documents", description: "Sucht Dokumente", inputSchema: { type: "object", properties: { query: { type: "string" }, folder: { type: "string" }, file_type: { type: "string" } }, required: ["query"] } },
  
  // PROJEKT-DOKUMENTE (Dokumentenarchiv/Projekte)
  { name: "list_project_folders", description: "Listet alle Projekt-Ordner im Dokumentenarchiv", inputSchema: { type: "object", properties: {} } },
  { name: "list_project_documents", description: "Listet alle Dokumente in einem Projekt-Ordner", inputSchema: { type: "object", properties: { project_name: { type: "string", description: "Name des Projekt-Ordners" } }, required: ["project_name"] } },
  { name: "upload_project_document", description: "Lädt ein Dokument in einen Projekt-Ordner hoch. PFLICHTFELDER: project_name, file_base64, filename", inputSchema: { type: "object", properties: { project_name: { type: "string", description: "PFLICHT: Name des Projekt-Ordners" }, file_base64: { type: "string", description: "PFLICHT: Datei als Base64" }, filename: { type: "string", description: "PFLICHT: Dateiname (z.B. 'Vertrag.pdf')" }, subfolder: { type: "string", description: "Unterordner (z.B. 'vertraege', 'fotos')" } }, required: ["project_name", "file_base64", "filename"] } },
  
  // SUCHE & REPORTS
  { name: "global_search", description: "Globale Suche über alle Daten", inputSchema: { type: "object", properties: { query: { type: "string" }, entity_types: { type: "array" }, limit: { type: "number" } }, required: ["query"] } },
  { name: "get_financial_report", description: "Erstellt Finanzbericht", inputSchema: { type: "object", properties: { from_date: { type: "string" }, to_date: { type: "string" }, group_by: { type: "string", enum: ["day", "week", "month"] } } } },
  { name: "get_tax_report", description: "Erstellt USt-Bericht", inputSchema: { type: "object", properties: { from_date: { type: "string" }, to_date: { type: "string" } } } },
  { name: "get_open_invoices_summary", description: "Übersicht offener Rechnungen (Eingang + Ausgang)", inputSchema: { type: "object", properties: { type: { type: "string", enum: ["all", "incoming", "outgoing"], description: "Art der Rechnungen (default: all)" }, overdue_only: { type: "boolean", description: "Nur überfällige" } } } },
  { name: "get_audit_log", description: "Holt Audit-Log Einträge", inputSchema: { type: "object", properties: { module: { type: "string", description: "Filter nach Modul (z.B. invoices_incoming, contacts)" }, action: { type: "string", description: "Filter nach Aktion (create, update, delete)" }, user: { type: "string", description: "Filter nach Benutzer" }, from_date: { type: "string", description: "Von Datum (YYYY-MM-DD)" }, to_date: { type: "string", description: "Bis Datum (YYYY-MM-DD)" }, limit: { type: "number", description: "Max. Einträge (default: 100)" } } } },
  { name: "delete_document", description: "Löscht ein Dokument aus dem Archiv", inputSchema: { type: "object", properties: { folder: { type: "string", description: "Ordner (eingangsrechnungen, ausgangsrechnungen, angebote, etc.)" }, filename: { type: "string", description: "Dateiname" } }, required: ["folder", "filename"] } },
  
  // EINSTELLUNGEN
  { name: "get_settings", description: "Holt Firmeneinstellungen", inputSchema: { type: "object", properties: {} } },
  { name: "update_settings", description: "Aktualisiert Einstellungen", inputSchema: { type: "object", properties: { updates: { type: "object" } }, required: ["updates"] } },
  { name: "list_users", description: "Listet Benutzer", inputSchema: { type: "object", properties: {} } },
  
  // WHATSAPP
  { name: "send_whatsapp", description: "Sendet WhatsApp", inputSchema: { type: "object", properties: { to: { type: "string" }, message: { type: "string" } }, required: ["to", "message"] } },
  { name: "get_whatsapp_status", description: "Prüft WhatsApp-Status", inputSchema: { type: "object", properties: {} } }
];

// MCP RESOURCES
const MCP_RESOURCES = [
  { uri: "axionshell://dashboard", name: "Dashboard", description: "Aktuelle KPIs", mimeType: "application/json" },
  { uri: "axionshell://invoices/incoming", name: "Eingangsrechnungen", description: "Alle Eingangsrechnungen", mimeType: "application/json" },
  { uri: "axionshell://invoices/outgoing", name: "Ausgangsrechnungen", description: "Alle Ausgangsrechnungen", mimeType: "application/json" },
  { uri: "axionshell://contacts", name: "Kontakte", description: "Alle Kontakte", mimeType: "application/json" },
  { uri: "axionshell://projects", name: "Projekte", description: "Alle Projekte", mimeType: "application/json" },
  { uri: "axionshell://offers", name: "Angebote", description: "Alle Angebote", mimeType: "application/json" },
  { uri: "axionshell://tasks", name: "Aufgaben", description: "Alle Aufgaben", mimeType: "application/json" },
  { uri: "axionshell://bank/accounts", name: "Bankkonten", description: "Alle Bankkonten", mimeType: "application/json" },
  { uri: "axionshell://employees", name: "Mitarbeiter", description: "Alle Mitarbeiter", mimeType: "application/json" },
  { uri: "axionshell://settings", name: "Einstellungen", description: "Firmeneinstellungen", mimeType: "application/json" }
];

// ============================================
// HELPER FUNCTIONS
// ============================================

function getDashboardData(prefix, getDb) {
  const invoicesIn = getDb('invoicesIncoming', prefix).getAll();
  const invoicesOut = getDb('invoicesOutgoing', prefix).getAll();
  const projects = getDb('projects', prefix).getAll();
  const tasks = getDb('tasks', prefix).getAll();
  const contacts = getDb('contacts', prefix).getAll();
  
  const now = new Date();
  const openIncoming = invoicesIn.filter(i => !['paid', 'Bezahlt'].includes(i.status));
  const overdueIncoming = openIncoming.filter(i => i.dueDate && new Date(i.dueDate) < now);
  const openOutgoing = invoicesOut.filter(i => !['paid', 'Bezahlt', 'draft', 'Entwurf'].includes(i.status));
  const overdueOutgoing = openOutgoing.filter(i => i.dueDate && new Date(i.dueDate) < now);
  const openTasks = tasks.filter(t => !['done', 'archived', 'Erledigt'].includes(t.status));
  const activeProjects = projects.filter(p => ['active', 'Aktiv', 'In Arbeit'].includes(p.status));
  
  return {
    summary: {
      totalIncomingInvoices: invoicesIn.length,
      openIncomingInvoices: openIncoming.length,
      overdueIncomingInvoices: overdueIncoming.length,
      totalIncomingAmount: openIncoming.reduce((s, i) => s + (i.amount || i.grossAmount || 0), 0),
      totalOutgoingInvoices: invoicesOut.length,
      openOutgoingInvoices: openOutgoing.length,
      overdueOutgoingInvoices: overdueOutgoing.length,
      totalOutgoingAmount: openOutgoing.reduce((s, i) => s + (i.amount || i.grossAmount || 0), 0),
      totalProjects: projects.length,
      activeProjects: activeProjects.length,
      totalContacts: contacts.length,
      totalTasks: tasks.length,
      openTasks: openTasks.length
    }
  };
}

const formatDate = (d) => d ? new Date(d).toISOString().split('T')[0] : null;
const now = () => new Date().toISOString();

// ============================================
// TOOL CALL HANDLER
// ============================================

async function handleToolCall(toolName, args, prefix, getDb, io, DATA_DIR, UPLOADS_DIR, fs, path, user = null, logActivity = null, checkPermission = null) {
  const broadcast = (type, action, data) => { if (io) io.emit('data_updated', { type, action, data, prefix }); };
  
  // MCP-Aufrufe werden immer als "Luna-KI" geloggt
  const createdBy = { id: 'luna-ki', name: 'Luna-KI', isApi: true, isMCP: true };
  
  // Audit Log Helper (falls nicht übergeben)
  const log = logActivity || ((action, module, details) => {
    console.log(`📝 [${action}] ${module}:`, details?.id || 'N/A');
  });
  
  // Berechtigung prüfen Helper
  const hasPermission = (module, action) => {
    if (!checkPermission) return true;
    if (!user || !user.isApiUser) return true;
    return checkPermission(user, module, action);
  };
  
  switch (toolName) {
    // DASHBOARD
    case 'get_dashboard_stats':
      return { content: [{ type: 'text', text: JSON.stringify(getDashboardData(prefix, getDb), null, 2) }] };
    
    case 'get_system_status':
      return { content: [{ type: 'text', text: JSON.stringify({ status: 'online', timestamp: now(), sessions: mcpSessions.size, prefix }, null, 2) }] };
    
    // EINGANGSRECHNUNGEN
    case 'list_incoming_invoices': {
      if (!hasPermission('invoices_incoming', 'read')) {
        throw new Error('Keine Berechtigung: Eingangsrechnungen lesen');
      }
      let invoices = getDb('invoicesIncoming', prefix).getAll();
      if (args.status && args.status !== 'all') {
        const statusMap = { open: ['Offen', 'open', 'Freigegeben', 'Erfasst'], paid: ['Bezahlt', 'paid'], overdue: ['Überfällig', 'overdue'], draft: ['Entwurf', 'draft'] };
        invoices = invoices.filter(i => statusMap[args.status]?.includes(i.status) || i.status === args.status);
      }
      if (args.supplier) invoices = invoices.filter(i => (i.supplier || '').toLowerCase().includes(args.supplier.toLowerCase()));
      if (args.from_date) invoices = invoices.filter(i => i.date >= args.from_date);
      if (args.to_date) invoices = invoices.filter(i => i.date <= args.to_date);
      if (args.project_id) invoices = invoices.filter(i => i.projectId === args.project_id);
      invoices = invoices.slice(0, args.limit || 50);
      return { content: [{ type: 'text', text: JSON.stringify({ count: invoices.length, invoices }, null, 2) }] };
    }
    
    case 'get_incoming_invoice': {
      if (!hasPermission('invoices_incoming', 'read')) {
        throw new Error('Keine Berechtigung: Eingangsrechnungen lesen');
      }
      const invoice = getDb('invoicesIncoming', prefix).getById(args.invoice_id);
      if (!invoice) throw new Error('Rechnung nicht gefunden');
      return { content: [{ type: 'text', text: JSON.stringify(invoice, null, 2) }] };
    }
    
    case 'create_incoming_invoice': {
      if (!hasPermission('invoices_incoming', 'write')) {
        throw new Error('Keine Berechtigung: Eingangsrechnungen erstellen');
      }
      const db = getDb('invoicesIncoming', prefix);
      const taxRate = args.tax_rate || 20;
      const netAmount = args.net_amount || 0;
      const grossAmount = args.gross_amount || netAmount * (1 + taxRate / 100);
      const invoice = db.create({
        supplier: args.supplier, supplierId: args.supplier_id, number: args.invoice_number || '',
        date: args.date || formatDate(new Date()), dueDate: args.due_date,
        amount: netAmount, netAmount, taxRate, taxAmount: grossAmount - netAmount, grossAmount,
        description: args.description || '', category: args.category, projectId: args.project_id, iban: args.iban,
        status: 'Entwurf', createdBy, createdAt: now()  // MCP erstellt immer als Entwurf!
      });
      broadcast('invoice_incoming', 'create', invoice);
      log('create', 'invoices_incoming', { id: invoice.id, supplier: invoice.supplier, amount: invoice.grossAmount }, createdBy, prefix);
      const responseData = {
        success: true,
        id: invoice.id,
        supplier: args.supplier,
        gross_amount: args.gross_amount,
        net_amount: args.net_amount,
        status: 'Entwurf',
        message: `✅ Eingangsrechnung erstellt (Entwurf). Lieferant: ${args.supplier}, Brutto: €${args.gross_amount}`,
        delete_command: `delete_incoming_invoice mit invoice_id="${invoice.id}"`
      };
      return { content: [{ type: 'text', text: JSON.stringify(responseData) + `\n###ID=${invoice.id}###` }] };
    }
    
    case 'upload_incoming_invoice': {
      if (!hasPermission('invoices_incoming', 'write')) {
        throw new Error('Keine Berechtigung: Eingangsrechnungen hochladen');
      }
      // 1. Datei speichern
      const fileBuffer = Buffer.from(args.file_base64, 'base64');
      const ext = path.extname(args.filename).toLowerCase();
      const allowedExt = ['.pdf', '.jpg', '.jpeg', '.png', '.gif', '.webp'];
      if (!allowedExt.includes(ext)) {
        throw new Error(`Ungültiger Dateityp: ${ext}. Erlaubt: ${allowedExt.join(', ')}`);
      }
      
      // Erstelle Ordner falls nicht vorhanden
      const safePrefix = prefix.replace(/[^a-zA-Z0-9_]/g, '').replace(/_$/, '');
      const uploadDir = path.join(UPLOADS_DIR, safePrefix, 'eingangsrechnungen');
      if (!fs.existsSync(uploadDir)) {
        fs.mkdirSync(uploadDir, { recursive: true });
      }
      
      // Generiere eindeutigen Dateinamen
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
      const safeFilename = args.filename.replace(/[^a-zA-Z0-9._-]/g, '_');
      const finalFilename = `${timestamp}_${safeFilename}`;
      const filePath = path.join(uploadDir, finalFilename);
      
      // Speichere Datei
      fs.writeFileSync(filePath, fileBuffer);
      const fileUrl = `/uploads/${safePrefix}/eingangsrechnungen/${finalFilename}`;
      
      console.log(`📤 MCP Upload: ${finalFilename} (${(fileBuffer.length / 1024).toFixed(1)} KB)`);
      
      // 2. Optional: KI-Analyse
      let analysisResult = null;
      const shouldAnalyze = args.analyze !== false; // Default: true
      
      if (shouldAnalyze) {
        try {
          const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
          if (GEMINI_API_KEY) {
            const mimeType = ext === '.pdf' ? 'application/pdf' : `image/${ext.replace('.', '')}`;
            
            const geminiResponse = await fetch(
              `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent?key=${GEMINI_API_KEY}`,
              {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  contents: [{
                    parts: [
                      { text: `Analysiere diese Eingangsrechnung und extrahiere folgende Daten als JSON:
{
  "supplier": "Firmenname des Lieferanten",
  "invoiceNumber": "Rechnungsnummer",
  "date": "Rechnungsdatum (YYYY-MM-DD)",
  "dueDate": "Fälligkeitsdatum (YYYY-MM-DD) oder null",
  "netAmount": Nettobetrag als Zahl,
  "taxRate": Steuersatz als Zahl (10 oder 20),
  "grossAmount": Bruttobetrag als Zahl,
  "iban": "IBAN falls vorhanden oder null",
  "description": "Kurze Beschreibung der Leistung/Waren",
  "category": "Kategorie (z.B. Büromaterial, Software, Dienstleistung)"
}
Antworte NUR mit dem JSON, ohne Erklärung.` },
                      { inline_data: { mime_type: mimeType, data: args.file_base64 } }
                    ]
                  }],
                  generationConfig: { temperature: 0.1 }
                })
              }
            );
            
            if (geminiResponse.ok) {
              const geminiData = await geminiResponse.json();
              const text = geminiData.candidates?.[0]?.content?.parts?.[0]?.text || '';
              // JSON aus Antwort extrahieren
              const jsonMatch = text.match(/\{[\s\S]*\}/);
              if (jsonMatch) {
                analysisResult = JSON.parse(jsonMatch[0]);
                console.log(`🤖 KI-Analyse erfolgreich: ${analysisResult.supplier}`);
              }
            }
          }
        } catch (aiError) {
          console.error('❌ KI-Analyse fehlgeschlagen:', aiError.message);
        }
      }
      
      // 3. Rechnung erstellen
      const db = getDb('invoicesIncoming', prefix);
      const invoiceData = {
        supplier: args.supplier || analysisResult?.supplier || 'Unbekannt',
        number: analysisResult?.invoiceNumber || '',
        date: analysisResult?.date || formatDate(new Date()),
        dueDate: analysisResult?.dueDate || null,
        netAmount: analysisResult?.netAmount || 0,
        taxRate: analysisResult?.taxRate || 20,
        grossAmount: analysisResult?.grossAmount || analysisResult?.netAmount || 0,
        taxAmount: (analysisResult?.grossAmount || 0) - (analysisResult?.netAmount || 0),
        amount: analysisResult?.netAmount || 0,
        iban: analysisResult?.iban || null,
        description: analysisResult?.description || '',
        category: args.category || analysisResult?.category || '',
        projectId: args.project_id || null,
        status: 'Erfasst',
        fileUrl: fileUrl,
        fileName: finalFilename,
        originalFileName: args.filename,
        aiAnalyzed: shouldAnalyze && !!analysisResult,
        createdBy, createdAt: now()
      };
      
      const invoice = db.create(invoiceData);
      broadcast('invoice_incoming', 'create', invoice);
      log('upload', 'invoices_incoming', { id: invoice.id, filename: finalFilename, supplier: invoice.supplier, amount: invoice.grossAmount }, createdBy, prefix);
      
      return { 
        content: [{ 
          type: 'text', 
          text: `✅ Eingangsrechnung hochgeladen und ${analysisResult ? 'mit KI analysiert' : 'erstellt'}:
- ID: ${invoice.id}
- Datei: ${fileUrl}
- Lieferant: ${invoice.supplier}
- Betrag: €${invoice.grossAmount?.toFixed(2) || '0.00'}
- Status: ${invoice.status}

${JSON.stringify(invoice, null, 2)}` 
        }] 
      };
    }
    
    case 'update_incoming_invoice': {
      const db = getDb('invoicesIncoming', prefix);
      const existing = db.getById(args.invoice_id);
      if (!existing) throw new Error('Rechnung nicht gefunden');
      
      const invoice = db.update(args.invoice_id, { ...args.updates, updatedBy: createdBy, updatedAt: now() });
      broadcast('invoice_incoming', 'update', invoice);
      log('update', 'invoices_incoming', { id: invoice.id, changes: Object.keys(args.updates) }, createdBy, prefix);
      
      const statusChanged = args.updates.status && args.updates.status !== existing.status;
      let response = `✅ Eingangsrechnung aktualisiert\n📋 ID: ${invoice.id}`;
      if (statusChanged) {
        response += `\n📋 Status: ${existing.status} → ${invoice.status}`;
        if (invoice.status === 'Entwurf') {
          response += `\n📋 Rechnung kann jetzt gelöscht werden!`;
        }
      }
      return { content: [{ type: 'text', text: response }] };
    }
    
    case 'mark_incoming_invoice_paid': {
      const db = getDb('invoicesIncoming', prefix);
      const invoice = db.getById(args.invoice_id);
      if (!invoice) throw new Error('Rechnung nicht gefunden');
      const updated = db.update(args.invoice_id, {
        status: 'Bezahlt', paidDate: args.paid_date || formatDate(new Date()),
        paidAmount: args.paid_amount || invoice.grossAmount || invoice.amount
      });
      broadcast('invoice_incoming', 'update', updated);
      log('mark_paid', 'invoices_incoming', { id: invoice.id, supplier: invoice.supplier, amount: updated.paidAmount }, createdBy, prefix);
      return { content: [{ type: 'text', text: `Rechnung ${invoice.number || invoice.id} als bezahlt markiert` }] };
    }
    
    case 'delete_incoming_invoice': {
      const db = getDb('invoicesIncoming', prefix);
      const invoice = db.getById(args.invoice_id);
      if (!invoice) throw new Error('Rechnung nicht gefunden');
      if (!['Entwurf', 'draft'].includes(invoice.status)) throw new Error('Nur Entwürfe können gelöscht werden');
      db.delete(args.invoice_id);
      broadcast('invoice_incoming', 'delete', { id: args.invoice_id });
      log('delete', 'invoices_incoming', { id: invoice.id, supplier: invoice.supplier, number: invoice.invoiceNumber }, createdBy, prefix);
      return { content: [{ type: 'text', text: `Rechnung gelöscht` }] };
    }
    
    // AUSGANGSRECHNUNGEN
    case 'list_outgoing_invoices': {
      let invoices = getDb('invoicesOutgoing', prefix).getAll();
      if (args.status && args.status !== 'all') invoices = invoices.filter(i => i.status?.toLowerCase().includes(args.status.toLowerCase()));
      if (args.customer) invoices = invoices.filter(i => (i.customer || i.customerName || '').toLowerCase().includes(args.customer.toLowerCase()));
      if (args.from_date) invoices = invoices.filter(i => i.date >= args.from_date);
      if (args.to_date) invoices = invoices.filter(i => i.date <= args.to_date);
      if (args.project_id) invoices = invoices.filter(i => i.projectId === args.project_id);
      invoices = invoices.slice(0, args.limit || 50);
      return { content: [{ type: 'text', text: JSON.stringify({ count: invoices.length, invoices }, null, 2) }] };
    }
    
    case 'get_outgoing_invoice': {
      const invoice = getDb('invoicesOutgoing', prefix).getById(args.invoice_id);
      if (!invoice) throw new Error('Rechnung nicht gefunden');
      return { content: [{ type: 'text', text: JSON.stringify(invoice, null, 2) }] };
    }
    
    case 'create_outgoing_invoice': {
      const db = getDb('invoicesOutgoing', prefix);
      const seqDb = getDb('sequences', prefix);
      const currentYear = new Date().getFullYear();
      let sequences = seqDb.get() || {};
      let seq = sequences.invoice || { prefix: 'RE', current: 0, year: currentYear };
      if (seq.year !== currentYear) { seq.current = 0; seq.year = currentYear; }
      seq.current++;
      sequences.invoice = seq;
      seqDb.set(sequences);
      const number = `${seq.prefix}-${currentYear}-${String(seq.current).padStart(5, '0')}`;
      
      const items = (args.items || []).map(item => {
        const qty = item.quantity || 1;
        const price = item.unit_price || 0;
        const tax = item.tax_rate || 20;
        const totalNet = qty * price;
        const totalGross = totalNet * (1 + tax / 100);
        return { description: item.description, quantity: qty, unit: item.unit || 'piece', unitPrice: price, taxRate: tax, totalNet, totalGross };
      });
      
      const netAmount = items.reduce((s, i) => s + i.totalNet, 0);
      const grossAmount = items.reduce((s, i) => s + i.totalGross, 0);
      
      const invoice = db.create({
        number, date: args.date || formatDate(new Date()),
        dueDate: args.due_days ? formatDate(new Date(Date.now() + args.due_days * 86400000)) : formatDate(new Date(Date.now() + 14 * 86400000)),
        customerId: args.customer_id, customer: args.customer_name, projectId: args.project_id, offerId: args.offer_id,
        items, netAmount, grossAmount, amount: grossAmount,
        introText: args.intro_text, footerText: args.footer_text,
        isPartialInvoice: args.is_partial, isFinalInvoice: args.is_final, status: 'Entwurf',
        createdBy, createdAt: now()
      });
      broadcast('invoice_outgoing', 'create', invoice);
      log('create', 'invoices_outgoing', { id: invoice.id, number, customer: args.customer_name, amount: grossAmount }, createdBy, prefix);
      const responseData = {
        success: true,
        id: invoice.id,
        number: number,
        customer: args.customer_name,
        gross_amount: grossAmount,
        status: 'Entwurf',
        message: `✅ Ausgangsrechnung ${number} erstellt (Entwurf). Brutto: €${grossAmount.toFixed(2)}`,
        delete_command: `delete_outgoing_invoice mit invoice_id="${invoice.id}"`
      };
      return { content: [{ type: 'text', text: JSON.stringify(responseData) + `\n###ID=${invoice.id}###` }] };
    }
    
    case 'update_outgoing_invoice': {
      const db = getDb('invoicesOutgoing', prefix);
      const existing = db.getById(args.invoice_id);
      if (!existing) throw new Error('Rechnung nicht gefunden');
      
      const invoice = db.update(args.invoice_id, { ...args.updates, updatedBy: createdBy, updatedAt: now() });
      broadcast('invoice_outgoing', 'update', invoice);
      log('update', 'invoices_outgoing', { id: invoice.id, number: invoice.number, changes: Object.keys(args.updates) }, createdBy, prefix);
      
      const statusChanged = args.updates.status && args.updates.status !== existing.status;
      let response = `✅ Ausgangsrechnung ${invoice.number} aktualisiert\n📋 ID: ${invoice.id}`;
      if (statusChanged) {
        response += `\n📋 Status: ${existing.status} → ${invoice.status}`;
      }
      return { content: [{ type: 'text', text: response }] };
    }
    
    case 'mark_outgoing_invoice_paid': {
      const db = getDb('invoicesOutgoing', prefix);
      const invoice = db.getById(args.invoice_id);
      if (!invoice) throw new Error('Rechnung nicht gefunden');
      const paidAmount = args.paid_amount || invoice.grossAmount || invoice.amount;
      const totalPaid = (invoice.paidAmount || 0) + paidAmount;
      const isFullyPaid = totalPaid >= (invoice.grossAmount || invoice.amount);
      const updated = db.update(args.invoice_id, {
        status: isFullyPaid ? 'Bezahlt' : 'Teilbezahlt',
        paidDate: args.paid_date || formatDate(new Date()), paidAmount: totalPaid
      });
      broadcast('invoice_outgoing', 'update', updated);
      log('mark_paid', 'invoices_outgoing', { id: invoice.id, number: invoice.number, amount: paidAmount, totalPaid, status: updated.status }, createdBy, prefix);
      return { content: [{ type: 'text', text: `Rechnung ${invoice.number} als ${isFullyPaid ? 'bezahlt' : 'teilbezahlt'} markiert` }] };
    }
    
    case 'delete_outgoing_invoice': {
      const db = getDb('invoicesOutgoing', prefix);
      const invoice = db.getById(args.invoice_id);
      if (!invoice) throw new Error('Rechnung nicht gefunden');
      if (!['Entwurf', 'draft'].includes(invoice.status)) throw new Error('Nur Entwürfe können gelöscht werden');
      db.delete(args.invoice_id);
      broadcast('invoice_outgoing', 'delete', { id: args.invoice_id });
      log('delete', 'invoices_outgoing', { id: invoice.id, number: invoice.number, customer: invoice.customerName }, createdBy, prefix);
      return { content: [{ type: 'text', text: `Rechnung gelöscht` }] };
    }
    
    // KONTAKTE
    case 'list_contacts': {
      let contacts = getDb('contacts', prefix).getAll();
      if (args.type && args.type !== 'all') contacts = contacts.filter(c => c.type === args.type || c.type === 'both');
      if (args.search) {
        const q = args.search.toLowerCase();
        contacts = contacts.filter(c => (c.companyName || '').toLowerCase().includes(q) || (c.firstName || '').toLowerCase().includes(q) || (c.lastName || '').toLowerCase().includes(q));
      }
      contacts = contacts.slice(0, args.limit || 100);
      return { content: [{ type: 'text', text: JSON.stringify({ count: contacts.length, contacts }, null, 2) }] };
    }
    
    case 'get_contact': {
      const contact = getDb('contacts', prefix).getById(args.contact_id);
      if (!contact) throw new Error('Kontakt nicht gefunden');
      return { content: [{ type: 'text', text: JSON.stringify(contact, null, 2) }] };
    }
    
    case 'create_contact': {
      // Akzeptiere sowohl snake_case als auch camelCase
      const companyName = args.company_name || args.companyName;
      const firstName = args.first_name || args.firstName;
      const lastName = args.last_name || args.lastName;
      const address = args.address || args.companyAddress;
      const type = args.type;
      
      // Validierung der Pflichtfelder
      if (!type || !['customer', 'supplier', 'both'].includes(type)) {
        throw new Error('PFLICHTFELD FEHLT: type muss "customer", "supplier" oder "both" sein');
      }
      if (!companyName && !lastName) {
        throw new Error('PFLICHTFELD FEHLT: Entweder company_name ODER last_name muss angegeben werden');
      }
      if (!address || address.trim() === '') {
        throw new Error('PFLICHTFELD FEHLT: address (Straße und Hausnummer) ist erforderlich');
      }
      
      const db = getDb('contacts', prefix);
      const contact = db.create({
        type, companyName, firstName, lastName,
        email: args.email, phone: args.phone, address, zip: args.zip, city: args.city,
        country: args.country || 'Österreich', uid: args.uid, iban: args.iban, bic: args.bic, notes: args.notes,
        createdBy, createdAt: now()
      });
      broadcast('contact', 'create', contact);
      log('create', 'contacts', { id: contact.id, name: companyName || `${firstName} ${lastName}` }, createdBy, prefix);
      const displayName = contact.companyName || `${contact.firstName || ''} ${contact.lastName || ''}`.trim();
      const responseData = {
        success: true,
        id: contact.id,
        name: displayName,
        type: type,
        email: contact.email,
        message: `✅ Kontakt erstellt: ${displayName} (${type})`,
        delete_command: `delete_contact mit contact_id="${contact.id}"`
      };
      return { content: [{ type: 'text', text: JSON.stringify(responseData) + `\n###ID=${contact.id}###` }] };
    }
    
    case 'update_contact': {
      const db = getDb('contacts', prefix);
      const contact = db.update(args.contact_id, args.updates);
      if (!contact) throw new Error('Kontakt nicht gefunden');
      broadcast('contact', 'update', contact);
      log('update', 'contacts', { id: contact.id, changes: Object.keys(args.updates) }, createdBy, prefix);
      return { content: [{ type: 'text', text: `Kontakt aktualisiert` }] };
    }
    
    case 'delete_contact': {
      const db = getDb('contacts', prefix);
      let contactId = args.contact_id;
      
      // Falls eine E-Mail statt ID übergeben wurde, suche den Kontakt
      if (contactId && contactId.includes('@')) {
        const contacts = db.getAll();
        const found = contacts.find(c => c.email === contactId);
        if (found) {
          contactId = found.id;
        } else {
          throw new Error(`Kontakt mit E-Mail "${args.contact_id}" nicht gefunden`);
        }
      }
      
      // Prüfe ob Kontakt existiert
      const contact = db.getById(contactId);
      if (!contact) {
        throw new Error(`Kontakt mit ID "${contactId}" nicht gefunden`);
      }
      
      const displayName = contact.companyName || `${contact.firstName || ''} ${contact.lastName || ''}`.trim();
      db.delete(contactId);
      broadcast('contact', 'delete', { id: contactId });
      log('delete', 'contacts', { id: contactId, name: displayName }, createdBy, prefix);
      return { content: [{ type: 'text', text: `✅ Kontakt "${displayName}" gelöscht\n📋 ID: ${contactId}` }] };
    }
    
    case 'search_contacts': {
      const contacts = getDb('contacts', prefix).getAll();
      const q = args.query.toLowerCase();
      const results = contacts.filter(c => (c.companyName || '').toLowerCase().includes(q) || (c.firstName || '').toLowerCase().includes(q) || (c.lastName || '').toLowerCase().includes(q) || (c.email || '').toLowerCase().includes(q));
      return { content: [{ type: 'text', text: JSON.stringify({ query: args.query, count: results.length, results }, null, 2) }] };
    }
    
    // PROJEKTE
    case 'list_projects': {
      let projects = getDb('projects', prefix).getAll();
      if (args.status && args.status !== 'all') {
        const statusMap = { active: ['Aktiv', 'active', 'In Arbeit'], planning: ['Planung', 'planning'], completed: ['Abgeschlossen', 'completed'] };
        projects = projects.filter(p => statusMap[args.status]?.includes(p.status) || p.status === args.status);
      }
      if (args.search) {
        const q = args.search.toLowerCase();
        projects = projects.filter(p => (p.name || '').toLowerCase().includes(q));
      }
      projects = projects.slice(0, args.limit || 50);
      return { content: [{ type: 'text', text: JSON.stringify({ count: projects.length, projects }, null, 2) }] };
    }
    
    case 'get_project': {
      const project = getDb('projects', prefix).getById(args.project_id);
      if (!project) throw new Error('Projekt nicht gefunden');
      const invoicesIn = getDb('invoicesIncoming', prefix).getAll().filter(i => i.projectId === args.project_id);
      const invoicesOut = getDb('invoicesOutgoing', prefix).getAll().filter(i => i.projectId === args.project_id);
      const tasks = getDb('tasks', prefix).getAll().filter(t => t.projectId === args.project_id);
      return { content: [{ type: 'text', text: JSON.stringify({ project, invoicesIncoming: invoicesIn.length, invoicesOutgoing: invoicesOut.length, tasks: tasks.length }, null, 2) }] };
    }
    
    case 'get_project_financials': {
      const project = getDb('projects', prefix).getById(args.project_id);
      if (!project) throw new Error('Projekt nicht gefunden');
      const invoicesIn = getDb('invoicesIncoming', prefix).getAll().filter(i => i.projectId === args.project_id);
      const invoicesOut = getDb('invoicesOutgoing', prefix).getAll().filter(i => i.projectId === args.project_id);
      const expenses = invoicesIn.reduce((s, i) => s + (i.grossAmount || i.amount || 0), 0);
      const income = invoicesOut.reduce((s, i) => s + (i.grossAmount || i.amount || 0), 0);
      return { content: [{ type: 'text', text: JSON.stringify({ projectName: project.name, budget: project.budgetTotal || 0, expenses, income, profit: income - expenses }, null, 2) }] };
    }
    
    case 'create_project': {
      // Validierung der Pflichtfelder
      if (!args.name || args.name.trim() === '') {
        throw new Error('PFLICHTFELD FEHLT: name (Projektname) ist erforderlich');
      }
      if (typeof args.budget_total !== 'number' || args.budget_total <= 0) {
        throw new Error('PFLICHTFELD FEHLT: budget_total muss eine Zahl > 0 sein');
      }
      
      const db = getDb('projects', prefix);
      const project = db.create({
        name: args.name, description: args.description, clientId: args.client_id, address: args.address,
        budgetTotal: args.budget_total, budgetUsed: 0, startDate: args.start_date, endDate: args.end_date,
        status: args.status || 'Planung', createdBy, createdAt: now()
      });
      broadcast('project', 'create', project);
      
      // ✅ Projekt-Ordnerstruktur in BEIDEN Locations erstellen
      const safePrefix = prefix.replace(/[^a-zA-Z0-9_]/g, '').replace(/_$/, '');
      const projectFolderName = (project.name || project.id).replace(/[^a-zA-Z0-9äöüÄÖÜß_-]/g, '_').substring(0, 50);
      
      // Unterordner-Struktur (wie im Frontend)
      const PROJECT_SUBFOLDERS = [
        'eingangsrechnungen', 'ausgangsrechnungen', 'subangebote', 'angebote', 'bautagebuch',
        'dokumente/plaene', 'dokumente/baugenehmigungen', 'dokumente/kauf', 'dokumente/verkauf', 'dokumente/sonstiges'
      ];
      
      // 1. Quellordner: /uploads/nexgen/projekte/[Name]/
      const sourceDir = path.join(UPLOADS_DIR, safePrefix, 'projekte', projectFolderName);
      // 2. Archiv-Ordner: /uploads/nexgen/dokumentenarchiv/projekte/[Name]/
      const archiveDir = path.join(UPLOADS_DIR, safePrefix, 'dokumentenarchiv', 'projekte', projectFolderName);
      
      [sourceDir, archiveDir].forEach(baseDir => {
        PROJECT_SUBFOLDERS.forEach(subfolder => {
          const fullPath = path.join(baseDir, subfolder);
          if (!fs.existsSync(fullPath)) {
            fs.mkdirSync(fullPath, { recursive: true });
          }
        });
      });
      console.log(`📁 Projekt-Ordnerstruktur erstellt: ${projectFolderName}`);
      
      log('create', 'projects', { id: project.id, name: project.name, budget: args.budget_total, archiveFolder: projectFolderName }, createdBy, prefix);
      // Strukturierte JSON-Antwort + einfacher ID-Marker für Regex-Fallback
      const responseData = {
        success: true,
        id: project.id,
        name: project.name,
        budget: args.budget_total,
        status: project.status,
        message: `✅ Projekt erstellt: ${project.name}. Budget: €${args.budget_total.toLocaleString('de-DE')}`,
        delete_command: `delete_project mit project_id="${project.id}"`
      };
      return { content: [{ type: 'text', text: JSON.stringify(responseData) + `\n###ID=${project.id}###` }] };
    }
    
    case 'update_project': {
      const db = getDb('projects', prefix);
      const project = db.update(args.project_id, args.updates);
      if (!project) throw new Error('Projekt nicht gefunden');
      broadcast('project', 'update', project);
      log('update', 'projects', { id: project.id, name: project.name, changes: Object.keys(args.updates) }, createdBy, prefix);
      return { content: [{ type: 'text', text: `Projekt aktualisiert` }] };
    }
    
    case 'delete_project': {
      const db = getDb('projects', prefix);
      let projectId = args.project_id;
      
      // Falls ein Name statt ID übergeben wurde, suche das Projekt
      if (projectId && !projectId.includes('-')) {
        const projects = db.getAll();
        const found = projects.find(p => p.name?.toLowerCase() === projectId.toLowerCase());
        if (found) {
          projectId = found.id;
        }
      }
      
      // Prüfe ob Projekt existiert
      const project = db.getById(projectId);
      if (!project) {
        throw new Error(`Projekt mit ID "${args.project_id}" nicht gefunden`);
      }
      
      db.delete(projectId);
      broadcast('project', 'delete', { id: projectId });
      log('delete', 'projects', { id: projectId, name: project.name }, createdBy, prefix);
      return { content: [{ type: 'text', text: `✅ Projekt "${project.name}" gelöscht\n📋 ID: ${projectId}` }] };
    }
    
    // ANGEBOTE
    case 'list_offers': {
      let offers = getDb('offers', prefix).getAll();
      if (args.status && args.status !== 'all') offers = offers.filter(o => o.status?.toLowerCase().includes(args.status.toLowerCase()));
      if (args.customer) offers = offers.filter(o => (o.customerName || '').toLowerCase().includes(args.customer.toLowerCase()));
      offers = offers.slice(0, args.limit || 50);
      return { content: [{ type: 'text', text: JSON.stringify({ count: offers.length, offers }, null, 2) }] };
    }
    
    case 'get_offer': {
      const offer = getDb('offers', prefix).getById(args.offer_id);
      if (!offer) throw new Error('Angebot nicht gefunden');
      return { content: [{ type: 'text', text: JSON.stringify(offer, null, 2) }] };
    }
    
    case 'create_offer': {
      // Validierung der Pflichtfelder
      if (!args.customer_name || args.customer_name.trim() === '') {
        throw new Error('PFLICHTFELD FEHLT: customer_name ist erforderlich');
      }
      if (!args.items || !Array.isArray(args.items) || args.items.length === 0) {
        throw new Error('PFLICHTFELD FEHLT: items muss mindestens eine Position enthalten. Jede Position braucht: description, quantity (> 0), unit_price_net (>= 0)');
      }
      
      // Items validieren
      for (let i = 0; i < args.items.length; i++) {
        const item = args.items[i];
        if (!item.description || item.description.trim() === '') {
          throw new Error(`Position ${i + 1}: description ist erforderlich`);
        }
        if (typeof item.quantity !== 'number' || item.quantity <= 0) {
          throw new Error(`Position ${i + 1}: quantity muss eine Zahl > 0 sein`);
        }
        if (typeof item.unit_price_net !== 'number' || item.unit_price_net < 0) {
          throw new Error(`Position ${i + 1}: unit_price_net muss eine Zahl >= 0 sein`);
        }
      }
      
      const db = getDb('offers', prefix);
      const seqDb = getDb('sequences', prefix);
      const currentYear = new Date().getFullYear();
      let sequences = seqDb.get() || {};
      let seq = sequences.offer || { prefix: 'AN', current: 0, year: currentYear };
      if (seq.year !== currentYear) { seq.current = 0; seq.year = currentYear; }
      seq.current++;
      sequences.offer = seq;
      seqDb.set(sequences);
      const number = `${seq.prefix}-${currentYear}-${String(seq.current).padStart(5, '0')}`;
      
      const items = (args.items || []).map(item => ({
        id: `item-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
        description: item.description, 
        quantity: item.quantity || 1, 
        unitType: item.unit || 'piece',
        unitPriceNet: item.unit_price_net || item.unit_price || 0, 
        taxRate: item.tax_rate || 20,
        totalNet: (item.quantity || 1) * (item.unit_price_net || item.unit_price || 0),
        totalGross: (item.quantity || 1) * (item.unit_price_net || item.unit_price || 0) * (1 + (item.tax_rate || 20) / 100)
      }));
      
      const netAmount = items.reduce((s, i) => s + i.totalNet, 0);
      const grossAmount = items.reduce((s, i) => s + i.totalGross, 0);
      const taxAmount = grossAmount - netAmount;
      
      const offer = db.create({
        number, date: formatDate(new Date()),
        validUntil: formatDate(new Date(Date.now() + (args.valid_days || 30) * 86400000)),
        customerId: args.customer_id, 
        customerName: args.customer_name,
        customerAddress: args.customer_address || '',
        projectId: args.project_id,
        subject: args.subject, 
        items,
        netAmount, grossAmount, taxAmount,
        // Für Kompatibilität auch totalNet/totalGross setzen
        totalNet: netAmount, totalGross: grossAmount,
        status: 'Entwurf', createdBy, createdAt: now()
      });
      broadcast('offer', 'create', offer);
      log('create', 'offers', { id: offer.id, number, customer: args.customer_name, amount: grossAmount }, createdBy, prefix);
      const responseData = {
        success: true,
        id: offer.id,
        number: number,
        customer: args.customer_name,
        net_amount: netAmount,
        gross_amount: grossAmount,
        status: 'Entwurf',
        message: `✅ Angebot ${number} erstellt für ${args.customer_name}. Netto: €${netAmount.toFixed(2)}, Brutto: €${grossAmount.toFixed(2)}`,
        delete_command: `delete_offer mit offer_id="${offer.id}"`
      };
      return { content: [{ type: 'text', text: JSON.stringify(responseData) + `\n###ID=${offer.id}###` }] };
    }
    
    case 'update_offer': {
      const db = getDb('offers', prefix);
      const offer = db.update(args.offer_id, args.updates);
      if (!offer) throw new Error('Angebot nicht gefunden');
      broadcast('offer', 'update', offer);
      log('update', 'offers', { id: offer.id, number: offer.number, changes: Object.keys(args.updates) }, createdBy, prefix);
      return { content: [{ type: 'text', text: `Angebot aktualisiert` }] };
    }
    
    case 'convert_offer_to_invoice': {
      const offerDb = getDb('offers', prefix);
      const offer = offerDb.getById(args.offer_id);
      if (!offer) throw new Error('Angebot nicht gefunden');
      const result = await handleToolCall('create_outgoing_invoice', {
        customer_id: offer.customerId, customer_name: offer.customerName, project_id: offer.projectId, offer_id: args.offer_id,
        items: offer.items?.map(i => ({ description: i.description, quantity: i.quantity, unit: i.unit, unit_price: i.unitPrice, tax_rate: i.taxRate })),
        is_partial: args.invoice_type === 'partial'
      }, prefix, getDb, io, DATA_DIR, UPLOADS_DIR, fs, path, user);
      offerDb.update(args.offer_id, { status: 'Beauftragt' });
      return result;
    }
    
    case 'delete_offer': {
      const db = getDb('offers', prefix);
      const offer = db.getById(args.offer_id);
      if (!offer) {
        throw new Error(`Angebot mit ID "${args.offer_id}" nicht gefunden`);
      }
      
      db.delete(args.offer_id);
      broadcast('offer', 'delete', { id: args.offer_id });
      log('delete', 'offers', { id: args.offer_id, number: offer.number, customer: offer.customerName }, createdBy, prefix);
      return { content: [{ type: 'text', text: `✅ Angebot "${offer.number}" gelöscht\n📋 ID: ${args.offer_id}` }] };
    }
    
    // AUFTRÄGE (aus Angeboten)
    case 'convert_offer_to_order': {
      const offerDb = getDb('offers', prefix);
      const orderDb = getDb('orders', prefix);
      const seqDb = getDb('sequences', prefix);
      
      const offer = offerDb.getById(args.offer_id);
      if (!offer) throw new Error('Angebot nicht gefunden');
      
      if (offer.status === 'Beauftragt' || offer.status === 'Abgeschlossen') {
        throw new Error(`Angebot wurde bereits in Auftrag umgewandelt (Status: ${offer.status})`);
      }
      
      // Auftragsnummer generieren
      const currentYear = new Date().getFullYear();
      let sequences = seqDb.get() || {};
      let seq = sequences.order || { prefix: 'AU', current: 0, year: currentYear };
      if (seq.year !== currentYear) { seq.current = 0; seq.year = currentYear; }
      seq.current++;
      sequences.order = seq;
      seqDb.set(sequences);
      const orderNumber = `${seq.prefix}-${currentYear}-${String(seq.current).padStart(5, '0')}`;
      
      // Auftrag erstellen
      const order = orderDb.create({
        number: orderNumber,
        offerId: offer.id,
        date: formatDate(new Date()),
        contactId: offer.contactId,
        customerName: offer.customerName,
        customerAddress: offer.customerAddress,
        projectId: offer.projectId,
        status: 'Offen',
        items: offer.items,
        netAmount: offer.netAmount || offer.totalNet || 0,
        taxAmount: offer.taxAmount || 0,
        grossAmount: offer.grossAmount || offer.totalGross || 0,
        createdBy, createdAt: now()
      });
      
      // Angebot auf "Beauftragt" setzen
      offerDb.update(args.offer_id, { status: 'Beauftragt' });
      
      broadcast('order', 'create', order);
      broadcast('offer', 'update', { id: args.offer_id, status: 'Beauftragt' });
      log('convert', 'offer_to_order', { offerId: offer.id, offerNumber: offer.number, orderId: order.id, orderNumber }, createdBy, prefix);
      
      return { content: [{ type: 'text', text: `✅ Angebot ${offer.number} wurde freigegeben!\n📋 Auftrag erstellt: ${orderNumber}\n📋 Auftrags-ID: ${order.id}\n📋 Kunde: ${offer.customerName}\n📋 Betrag: €${(order.grossAmount || 0).toFixed(2)} brutto` }] };
    }
    
    case 'list_orders': {
      let orders = getDb('orders', prefix).getAll();
      if (args.status && args.status !== 'all') {
        const statusMap = { pending: ['Offen', 'Pending'], in_progress: ['In Arbeit', 'In Progress'], completed: ['Abgeschlossen', 'Completed'], billed: ['Abgerechnet', 'Billed'] };
        orders = orders.filter(o => statusMap[args.status]?.includes(o.status) || o.status?.toLowerCase().includes(args.status.toLowerCase()));
      }
      if (args.customer) orders = orders.filter(o => (o.customerName || '').toLowerCase().includes(args.customer.toLowerCase()));
      orders = orders.slice(0, args.limit || 50);
      return { content: [{ type: 'text', text: JSON.stringify({ count: orders.length, orders }, null, 2) }] };
    }
    
    case 'get_order': {
      const order = getDb('orders', prefix).getById(args.order_id);
      if (!order) throw new Error('Auftrag nicht gefunden');
      return { content: [{ type: 'text', text: JSON.stringify(order, null, 2) }] };
    }
    
    case 'update_order': {
      const db = getDb('orders', prefix);
      const order = db.update(args.order_id, args.updates);
      if (!order) throw new Error('Auftrag nicht gefunden');
      broadcast('order', 'update', order);
      log('update', 'orders', { id: order.id, number: order.number, changes: Object.keys(args.updates) }, createdBy, prefix);
      return { content: [{ type: 'text', text: `✅ Auftrag ${order.number} aktualisiert` }] };
    }
    
    case 'delete_order': {
      const db = getDb('orders', prefix);
      const order = db.getById(args.order_id);
      if (!order) {
        throw new Error(`Auftrag mit ID "${args.order_id}" nicht gefunden`);
      }
      
      db.delete(args.order_id);
      broadcast('order', 'delete', { id: args.order_id });
      log('delete', 'orders', { id: args.order_id, number: order.number, customer: order.customerName }, createdBy, prefix);
      return { content: [{ type: 'text', text: `✅ Auftrag "${order.number}" gelöscht\n📋 ID: ${args.order_id}` }] };
    }
    
    // AUFGABEN
    case 'list_tasks': {
      let tasks = getDb('tasks', prefix).getAll();
      if (args.status && args.status !== 'all') {
        const statusMap = { open: ['offen', 'open', 'todo'], in_progress: ['in_progress', 'In Arbeit'], done: ['done', 'erledigt', 'Erledigt'] };
        tasks = tasks.filter(t => statusMap[args.status]?.includes(t.status) || t.status === args.status);
      }
      if (args.priority && args.priority !== 'all') tasks = tasks.filter(t => t.priority === args.priority);
      if (args.assigned_to) tasks = tasks.filter(t => t.assignedTo === args.assigned_to);
      if (args.project_id) tasks = tasks.filter(t => t.projectId === args.project_id);
      if (args.due_today) { const today = formatDate(new Date()); tasks = tasks.filter(t => t.dueDate === today); }
      if (args.overdue) { const today = formatDate(new Date()); tasks = tasks.filter(t => t.dueDate && t.dueDate < today && !['done', 'erledigt'].includes(t.status)); }
      tasks = tasks.slice(0, args.limit || 50);
      return { content: [{ type: 'text', text: JSON.stringify({ count: tasks.length, tasks }, null, 2) }] };
    }
    
    case 'get_task': {
      const task = getDb('tasks', prefix).getById(args.task_id);
      if (!task) throw new Error('Aufgabe nicht gefunden');
      return { content: [{ type: 'text', text: JSON.stringify(task, null, 2) }] };
    }
    
    case 'create_task': {
      const db = getDb('tasks', prefix);
      const task = db.create({
        title: args.title, description: args.description, dueDate: args.due_date,
        priority: args.priority || 'medium', assignedTo: args.assigned_to,
        projectId: args.project_id, tags: args.tags || [], status: 'offen',
        createdBy, createdAt: now()
      });
      broadcast('task', 'create', task);
      log('create', 'tasks', { id: task.id, title: task.title, priority: task.priority }, createdBy, prefix);
      const responseData = {
        success: true,
        id: task.id,
        title: task.title,
        priority: task.priority,
        status: 'offen',
        message: `✅ Aufgabe "${task.title}" erstellt`,
        delete_command: `delete_task mit task_id="${task.id}"`
      };
      return { content: [{ type: 'text', text: JSON.stringify(responseData) + `\n###ID=${task.id}###` }] };
    }
    
    case 'update_task': {
      const db = getDb('tasks', prefix);
      const task = db.update(args.task_id, args.updates);
      if (!task) throw new Error('Aufgabe nicht gefunden');
      broadcast('task', 'update', task);
      log('update', 'tasks', { id: task.id, title: task.title, changes: Object.keys(args.updates) }, createdBy, prefix);
      return { content: [{ type: 'text', text: `Aufgabe aktualisiert` }] };
    }
    
    case 'complete_task': {
      const db = getDb('tasks', prefix);
      const task = db.update(args.task_id, { status: 'erledigt', completedAt: now() });
      if (!task) throw new Error('Aufgabe nicht gefunden');
      broadcast('task', 'update', task);
      log('complete', 'tasks', { id: task.id, title: task.title }, createdBy, prefix);
      return { content: [{ type: 'text', text: `Aufgabe "${task.title}" erledigt` }] };
    }
    
    case 'delete_task': {
      const db = getDb('tasks', prefix);
      const task = db.getById(args.task_id);
      if (!task) {
        throw new Error(`Aufgabe mit ID "${args.task_id}" nicht gefunden`);
      }
      
      db.delete(args.task_id);
      broadcast('task', 'delete', { id: args.task_id });
      log('delete', 'tasks', { id: args.task_id, title: task.title }, createdBy, prefix);
      return { content: [{ type: 'text', text: `✅ Aufgabe "${task.title}" gelöscht\n📋 ID: ${args.task_id}` }] };
    }
    
    // BANKING
    case 'list_bank_accounts': {
      const accounts = getDb('bankAccounts', prefix).getAll();
      return { content: [{ type: 'text', text: JSON.stringify({ count: accounts.length, accounts }, null, 2) }] };
    }
    
    case 'get_bank_account': {
      const account = getDb('bankAccounts', prefix).getById(args.account_id);
      if (!account) throw new Error('Konto nicht gefunden');
      const transactions = getDb('transactions', prefix).getAll().filter(t => t.accountId === args.account_id);
      const balance = transactions.reduce((s, t) => s + (t.amount || 0), account.initialBalance || 0);
      return { content: [{ type: 'text', text: JSON.stringify({ account, currentBalance: balance, transactionCount: transactions.length }, null, 2) }] };
    }
    
    case 'list_transactions': {
      let transactions = getDb('transactions', prefix).getAll();
      if (args.account_id) transactions = transactions.filter(t => t.accountId === args.account_id);
      if (args.from_date) transactions = transactions.filter(t => t.date >= args.from_date);
      if (args.to_date) transactions = transactions.filter(t => t.date <= args.to_date);
      if (args.type === 'income') transactions = transactions.filter(t => t.amount > 0);
      if (args.type === 'expense') transactions = transactions.filter(t => t.amount < 0);
      if (args.unmatched_only) transactions = transactions.filter(t => !t.invoiceId);
      transactions = transactions.slice(0, args.limit || 100);
      return { content: [{ type: 'text', text: JSON.stringify({ count: transactions.length, transactions }, null, 2) }] };
    }
    
    case 'create_transaction': {
      const db = getDb('transactions', prefix);
      const transaction = db.create({
        accountId: args.account_id, date: args.date || formatDate(new Date()),
        amount: args.amount, description: args.description, category: args.category, invoiceId: args.invoice_id
      });
      broadcast('transaction', 'create', transaction);
      log('create', 'transactions', { id: transaction.id, amount: args.amount, description: args.description }, createdBy, prefix);
      return { content: [{ type: 'text', text: `✅ Transaktion erstellt: ${args.amount}€\n📋 ID: ${transaction.id}` }] };
    }
    
    case 'match_transaction_to_invoice': {
      const transDb = getDb('transactions', prefix);
      const invoiceDb = getDb(args.invoice_type === 'incoming' ? 'invoicesIncoming' : 'invoicesOutgoing', prefix);
      const transaction = transDb.update(args.transaction_id, { invoiceId: args.invoice_id });
      if (!transaction) throw new Error('Transaktion nicht gefunden');
      const invoice = invoiceDb.getById(args.invoice_id);
      if (invoice && Math.abs(transaction.amount) >= (invoice.grossAmount || invoice.amount) * 0.99) {
        invoiceDb.update(args.invoice_id, { status: 'Bezahlt', paidDate: transaction.date });
      }
      broadcast('transaction', 'update', transaction);
      log('match', 'transaction_invoice', { transactionId: args.transaction_id, invoiceId: args.invoice_id, type: args.invoice_type, amount: transaction.amount }, createdBy, prefix);
      return { content: [{ type: 'text', text: `Transaktion mit Rechnung verknüpft` }] };
    }
    
    // ANLAGENVERZEICHNIS (Assets)
    case 'list_assets': {
      let assets = getDb('assets', prefix).getAll();
      
      // Filter nach Kategorie
      if (args.category && args.category !== 'all') {
        assets = assets.filter(a => a.category === args.category);
      }
      
      // Ausgeschiedene ausblenden (default)
      if (!args.include_disposed) {
        assets = assets.filter(a => !a.disposalDate);
      }
      
      // Suche
      if (args.search) {
        const q = args.search.toLowerCase();
        assets = assets.filter(a => 
          (a.name || '').toLowerCase().includes(q) || 
          (a.description || '').toLowerCase().includes(q) ||
          (a.serialNumber || '').toLowerCase().includes(q) ||
          (a.location || '').toLowerCase().includes(q)
        );
      }
      
      return { content: [{ type: 'text', text: JSON.stringify({ 
        count: assets.length, 
        assets: assets.map(a => ({
          id: a.id,
          name: a.name,
          category: a.category,
          acquisitionCost: a.acquisitionCost,
          currentBookValue: a.currentBookValue,
          location: a.location,
          photoCount: (a.photos || []).length,
          isDisposed: !!a.disposalDate
        }))
      }, null, 2) }] };
    }
    
    case 'get_asset': {
      const asset = getDb('assets', prefix).getById(args.asset_id);
      if (!asset) throw new Error('Anlage nicht gefunden');
      
      // AfA berechnen
      const currentYear = new Date().getFullYear();
      const acquisitionYear = new Date(asset.acquisitionDate).getFullYear();
      const yearsSinceAcquisition = currentYear - acquisitionYear;
      
      let annualDepreciation = 0;
      let totalDepreciation = 0;
      let currentBookValue = asset.acquisitionCost;
      
      if (asset.depreciationMethod === 'linear' && asset.usefulLifeYears > 0 && asset.category !== 'grundstuecke') {
        annualDepreciation = asset.acquisitionCost / asset.usefulLifeYears;
        totalDepreciation = Math.min(annualDepreciation * yearsSinceAcquisition, asset.acquisitionCost);
        currentBookValue = Math.max(asset.acquisitionCost - totalDepreciation, asset.residualValue || 0);
      }
      
      if (asset.isGWG) {
        totalDepreciation = asset.acquisitionCost;
        currentBookValue = 0;
      }
      
      return { content: [{ type: 'text', text: JSON.stringify({
        ...asset,
        calculated: {
          annualDepreciation: Math.round(annualDepreciation * 100) / 100,
          totalDepreciation: Math.round(totalDepreciation * 100) / 100,
          currentBookValue: Math.round(currentBookValue * 100) / 100,
          yearsSinceAcquisition
        }
      }, null, 2) }] };
    }
    
    case 'create_asset': {
      // Validierung
      if (!args.name || args.name.trim() === '') {
        throw new Error('PFLICHTFELD FEHLT: name (Bezeichnung der Anlage) ist erforderlich');
      }
      const validCategories = ['immaterielle', 'grundstuecke', 'gebaeude', 'maschinen', 'fahrzeuge', 'bga', 'edv', 'finanzanlagen'];
      if (!args.category || !validCategories.includes(args.category)) {
        throw new Error(`PFLICHTFELD FEHLT: category muss eine der folgenden sein: ${validCategories.join(', ')}`);
      }
      if (!args.acquisition_date || !/^\d{4}-\d{2}-\d{2}$/.test(args.acquisition_date)) {
        throw new Error('PFLICHTFELD FEHLT: acquisition_date muss im Format YYYY-MM-DD sein');
      }
      if (typeof args.acquisition_cost !== 'number' || args.acquisition_cost <= 0) {
        throw new Error('PFLICHTFELD FEHLT: acquisition_cost muss > 0 sein');
      }
      
      const db = getDb('assets', prefix);
      
      // GWG automatisch erkennen (Österreich: bis €1.000)
      const isGWG = args.is_gwg || (args.acquisition_cost <= 1000 && args.category !== 'grundstuecke' && args.category !== 'finanzanlagen');
      
      const asset = db.create({
        name: args.name,
        description: args.description || '',
        category: args.category,
        acquisitionDate: args.acquisition_date,
        acquisitionCost: args.acquisition_cost,
        supplier: args.supplier,
        serialNumber: args.serial_number,
        location: args.location,
        usefulLifeYears: args.useful_life_years || 10,
        depreciationMethod: args.depreciation_method || 'linear',
        residualValue: 0,
        isGWG: isGWG,
        gwgYear: isGWG ? new Date().getFullYear() : undefined,
        projectId: args.project_id,
        costCenterId: args.cost_center_id,
        invoiceId: args.invoice_id,
        currentBookValue: isGWG ? 0 : args.acquisition_cost,
        totalDepreciation: isGWG ? args.acquisition_cost : 0,
        annualDepreciation: isGWG ? 0 : (args.acquisition_cost / (args.useful_life_years || 10)),
        photos: [],
        createdBy, createdAt: now()
      });
      
      broadcast('asset', 'create', asset);
      log('create', 'assets', { id: asset.id, name: asset.name, category: asset.category, cost: asset.acquisitionCost }, createdBy, prefix);
      const gwgHint = isGWG ? ' (GWG - Sofortabschreibung)' : '';
      const responseData = {
        success: true,
        id: asset.id,
        name: asset.name,
        category: asset.category,
        acquisition_cost: asset.acquisitionCost,
        is_gwg: isGWG,
        message: `✅ Anlage "${asset.name}" erstellt. Kategorie: ${asset.category}, Kosten: €${asset.acquisitionCost.toFixed(2)}${gwgHint}`,
        delete_command: `delete_asset mit asset_id="${asset.id}"`
      };
      return { content: [{ type: 'text', text: JSON.stringify(responseData) + `\n###ID=${asset.id}###` }] };
    }
    
    case 'update_asset': {
      const db = getDb('assets', prefix);
      const asset = db.update(args.asset_id, args.updates);
      if (!asset) throw new Error('Anlage nicht gefunden');
      broadcast('asset', 'update', asset);
      log('update', 'assets', { id: asset.id, name: asset.name, changes: Object.keys(args.updates) }, createdBy, prefix);
      return { content: [{ type: 'text', text: `✅ Anlage "${asset.name}" aktualisiert` }] };
    }
    
    case 'dispose_asset': {
      const db = getDb('assets', prefix);
      const asset = db.getById(args.asset_id);
      if (!asset) throw new Error('Anlage nicht gefunden');
      
      const updated = db.update(args.asset_id, {
        disposalDate: args.disposal_date,
        disposalReason: args.disposal_reason,
        disposalValue: args.disposal_value || 0,
        disposalNote: args.disposal_note
      });
      
      broadcast('asset', 'update', updated);
      log('dispose', 'assets', { id: asset.id, name: asset.name, reason: args.disposal_reason, value: args.disposal_value }, createdBy, prefix);
      const reasonLabels = { verkauf: 'Verkauf', verschrottung: 'Verschrottung', diebstahl: 'Diebstahl', sonstiges: 'Sonstiges' };
      return { content: [{ type: 'text', text: `✅ Anlage "${asset.name}" als ausgeschieden markiert\n📋 Grund: ${reasonLabels[args.disposal_reason]}\n📋 Datum: ${args.disposal_date}${args.disposal_value ? `\n📋 Erlös: €${args.disposal_value.toFixed(2)}` : ''}` }] };
    }
    
    case 'delete_asset': {
      const db = getDb('assets', prefix);
      const asset = db.getById(args.asset_id);
      if (!asset) throw new Error('Anlage nicht gefunden');
      
      // Fotos löschen
      if (asset.photos && asset.photos.length > 0) {
        for (const photoPath of asset.photos) {
          const fullPath = path.join(UPLOADS_DIR, photoPath.replace('/uploads/', ''));
          if (fs.existsSync(fullPath)) {
            fs.unlinkSync(fullPath);
          }
        }
      }
      
      db.delete(args.asset_id);
      broadcast('asset', 'delete', { id: args.asset_id });
      log('delete', 'assets', { id: asset.id, name: asset.name }, createdBy, prefix);
      return { content: [{ type: 'text', text: `Anlage "${asset.name}" gelöscht` }] };
    }
    
    case 'upload_asset_photo': {
      const db = getDb('assets', prefix);
      const asset = db.getById(args.asset_id);
      if (!asset) throw new Error('Anlage nicht gefunden');
      
      if (!args.file_base64) {
        throw new Error('PFLICHTFELD FEHLT: file_base64 ist erforderlich');
      }
      if (!args.filename) {
        throw new Error('PFLICHTFELD FEHLT: filename ist erforderlich');
      }
      
      const safePrefix = prefix.replace(/[^a-zA-Z0-9_]/g, '').replace(/_$/, '');
      const assetDir = path.join(UPLOADS_DIR, safePrefix, 'assets', args.asset_id);
      
      // Ordner erstellen
      if (!fs.existsSync(assetDir)) {
        fs.mkdirSync(assetDir, { recursive: true });
      }
      
      // Eindeutiger Dateiname
      const ext = path.extname(args.filename);
      const baseName = path.basename(args.filename, ext);
      const timestamp = Date.now();
      const finalFilename = `${baseName}_${timestamp}${ext}`;
      const filePath = path.join(assetDir, finalFilename);
      
      // Datei speichern
      const fileBuffer = Buffer.from(args.file_base64, 'base64');
      fs.writeFileSync(filePath, fileBuffer);
      
      const relativePath = `/uploads/${safePrefix}/assets/${args.asset_id}/${finalFilename}`;
      
      // Asset aktualisieren
      const photos = asset.photos || [];
      photos.push(relativePath);
      db.update(args.asset_id, { photos });
      
      broadcast('asset', 'update', { id: args.asset_id, photos });
      log('upload', 'asset_photos', { assetId: args.asset_id, assetName: asset.name, filename: finalFilename, totalPhotos: photos.length }, createdBy, prefix);
      return { content: [{ type: 'text', text: `✅ Foto hochgeladen für Anlage "${asset.name}"\n📋 Datei: ${finalFilename}\n📋 Anzahl Fotos: ${photos.length}` }] };
    }
    
    case 'delete_asset_photo': {
      const db = getDb('assets', prefix);
      const asset = db.getById(args.asset_id);
      if (!asset) throw new Error('Anlage nicht gefunden');
      
      if (!asset.photos || !asset.photos.includes(args.photo_path)) {
        throw new Error('Foto nicht gefunden');
      }
      
      // Datei löschen
      const fullPath = path.join(UPLOADS_DIR, args.photo_path.replace('/uploads/', ''));
      if (fs.existsSync(fullPath)) {
        fs.unlinkSync(fullPath);
      }
      
      // Asset aktualisieren
      const photos = asset.photos.filter(p => p !== args.photo_path);
      db.update(args.asset_id, { photos });
      
      broadcast('asset', 'update', { id: args.asset_id, photos });
      log('delete', 'asset_photos', { assetId: args.asset_id, assetName: asset.name, photo: args.photo_path }, createdBy, prefix);
      return { content: [{ type: 'text', text: `Foto gelöscht. Verbleibende Fotos: ${photos.length}` }] };
    }
    
    case 'get_asset_depreciation': {
      const asset = getDb('assets', prefix).getById(args.asset_id);
      if (!asset) throw new Error('Anlage nicht gefunden');
      
      if (asset.category === 'grundstuecke' || asset.category === 'finanzanlagen' || asset.depreciationMethod === 'keine') {
        return { content: [{ type: 'text', text: JSON.stringify({
          asset: asset.name,
          message: 'Keine Abschreibung für diese Anlagekategorie',
          acquisitionCost: asset.acquisitionCost,
          currentBookValue: asset.acquisitionCost
        }, null, 2) }] };
      }
      
      if (asset.isGWG) {
        return { content: [{ type: 'text', text: JSON.stringify({
          asset: asset.name,
          type: 'GWG (Geringwertiges Wirtschaftsgut)',
          acquisitionCost: asset.acquisitionCost,
          gwgYear: asset.gwgYear,
          message: 'Sofortabschreibung im Anschaffungsjahr',
          currentBookValue: 0
        }, null, 2) }] };
      }
      
      // AfA-Plan berechnen
      const plan = [];
      const annualDepreciation = asset.acquisitionCost / asset.usefulLifeYears;
      const acquisitionYear = new Date(asset.acquisitionDate).getFullYear();
      let remainingValue = asset.acquisitionCost;
      
      for (let i = 0; i < asset.usefulLifeYears; i++) {
        const year = acquisitionYear + i;
        const depreciation = Math.min(annualDepreciation, remainingValue);
        remainingValue = Math.max(remainingValue - depreciation, 0);
        plan.push({
          year,
          depreciation: Math.round(depreciation * 100) / 100,
          accumulatedDepreciation: Math.round((asset.acquisitionCost - remainingValue) * 100) / 100,
          bookValue: Math.round(remainingValue * 100) / 100
        });
      }
      
      return { content: [{ type: 'text', text: JSON.stringify({
        asset: asset.name,
        category: asset.category,
        acquisitionCost: asset.acquisitionCost,
        usefulLifeYears: asset.usefulLifeYears,
        annualDepreciation: Math.round(annualDepreciation * 100) / 100,
        depreciationMethod: asset.depreciationMethod,
        plan
      }, null, 2) }] };
    }
    
    // DARLEHEN
    case 'list_loans': {
      let loans = getDb('loans', prefix).getAll();
      if (args.status === 'active') loans = loans.filter(l => l.status !== 'paid_off');
      if (args.status === 'paid_off') loans = loans.filter(l => l.status === 'paid_off');
      return { content: [{ type: 'text', text: JSON.stringify({ count: loans.length, loans }, null, 2) }] };
    }
    
    case 'get_loan': {
      const loan = getDb('loans', prefix).getById(args.loan_id);
      if (!loan) throw new Error('Darlehen nicht gefunden');
      return { content: [{ type: 'text', text: JSON.stringify(loan, null, 2) }] };
    }
    
    case 'create_loan': {
      // Validierung der Pflichtfelder
      if (!args.name || args.name.trim() === '') {
        throw new Error('PFLICHTFELD FEHLT: name (Bezeichnung des Darlehens) ist erforderlich');
      }
      if (!args.lender || args.lender.trim() === '') {
        throw new Error('PFLICHTFELD FEHLT: lender (Kreditgeber) ist erforderlich');
      }
      if (typeof args.amount !== 'number' || args.amount <= 0) {
        throw new Error('PFLICHTFELD FEHLT: amount muss eine Zahl > 0 sein');
      }
      
      const db = getDb('loans', prefix);
      const loan = db.create({
        name: args.name, lender: args.lender, amount: args.amount,
        interestRate: args.interest_rate || 0, startDate: args.start_date || formatDate(new Date()),
        durationMonths: args.duration_months || 12, status: 'active'
      });
      broadcast('loan', 'create', loan);
      log('create', 'loans', { id: loan.id, name: loan.name, lender: args.lender, amount: args.amount }, createdBy, prefix);
      const responseData = {
        success: true,
        id: loan.id,
        name: loan.name,
        lender: args.lender,
        amount: args.amount,
        interest_rate: args.interest_rate || 0,
        message: `✅ Darlehen "${loan.name}" erstellt. Kreditgeber: ${args.lender}, Betrag: €${args.amount.toLocaleString('de-DE')}`,
        delete_command: `delete_loan mit loan_id="${loan.id}"`
      };
      return { content: [{ type: 'text', text: JSON.stringify(responseData) + `\n###ID=${loan.id}###` }] };
    }
    
    case 'update_loan': {
      const db = getDb('loans', prefix);
      const existing = db.getById(args.loan_id);
      if (!existing) throw new Error(`Darlehen mit ID "${args.loan_id}" nicht gefunden`);
      
      const loan = db.update(args.loan_id, { ...args.updates, updatedBy: createdBy, updatedAt: now() });
      broadcast('loan', 'update', loan);
      log('update', 'loans', { id: loan.id, name: loan.name, changes: Object.keys(args.updates) }, createdBy, prefix);
      return { content: [{ type: 'text', text: `✅ Darlehen "${loan.name}" aktualisiert` }] };
    }
    
    case 'delete_loan': {
      const db = getDb('loans', prefix);
      const loan = db.getById(args.loan_id);
      if (!loan) throw new Error(`Darlehen mit ID "${args.loan_id}" nicht gefunden`);
      
      db.delete(args.loan_id);
      broadcast('loan', 'delete', { id: args.loan_id });
      log('delete', 'loans', { id: loan.id, name: loan.name, lender: loan.lender }, createdBy, prefix);
      return { content: [{ type: 'text', text: `✅ Darlehen "${loan.name}" gelöscht` }] };
    }
    
    // E-MAILS
    case 'list_emails': {
      let emails = getDb('emails', prefix).getAll();
      if (args.folder) emails = emails.filter(e => (e.folder || 'inbox') === args.folder);
      if (args.unread_only) emails = emails.filter(e => !e.isRead);
      if (args.from) emails = emails.filter(e => (e.from || e.senderEmail || '').toLowerCase().includes(args.from.toLowerCase()));
      if (args.subject) emails = emails.filter(e => (e.subject || '').toLowerCase().includes(args.subject.toLowerCase()));
      // Sort by date descending
      emails.sort((a, b) => new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime());
      emails = emails.slice(0, args.limit || 50);
      return { content: [{ type: 'text', text: JSON.stringify({ 
        count: emails.length, 
        emails: emails.map(e => ({ 
          id: e.id, 
          from: e.from || e.senderEmail, 
          subject: e.subject, 
          date: e.date, 
          isRead: e.isRead,
          isStarred: e.isStarred,
          folder: e.folder || 'inbox',
          hasAttachments: !!(e.attachments && e.attachments.length > 0)
        })) 
      }, null, 2) }] };
    }
    
    case 'get_email': {
      const email = getDb('emails', prefix).getById(args.email_id);
      if (!email) throw new Error('E-Mail nicht gefunden');
      return { content: [{ type: 'text', text: JSON.stringify(email, null, 2) }] };
    }
    
    case 'move_email': {
      const db = getDb('emails', prefix);
      const email = db.getById(args.email_id);
      if (!email) throw new Error('E-Mail nicht gefunden');
      const updated = db.update(args.email_id, { folder: args.folder });
      broadcast('email', 'update', updated);
      log('move', 'emails', { id: args.email_id, subject: email.subject, folder: args.folder }, createdBy, prefix);
      return { content: [{ type: 'text', text: `✅ E-Mail "${email.subject}" verschoben nach ${args.folder}` }] };
    }
    
    case 'mark_email_read': {
      const db = getDb('emails', prefix);
      const email = db.getById(args.email_id);
      if (!email) throw new Error('E-Mail nicht gefunden');
      db.update(args.email_id, { isRead: true });
      broadcast('email', 'update', { id: args.email_id, isRead: true });
      return { content: [{ type: 'text', text: `✅ E-Mail als gelesen markiert` }] };
    }
    
    case 'mark_email_unread': {
      const db = getDb('emails', prefix);
      const email = db.getById(args.email_id);
      if (!email) throw new Error('E-Mail nicht gefunden');
      db.update(args.email_id, { isRead: false });
      broadcast('email', 'update', { id: args.email_id, isRead: false });
      return { content: [{ type: 'text', text: `✅ E-Mail als ungelesen markiert` }] };
    }
    
    case 'star_email': {
      const db = getDb('emails', prefix);
      const email = db.getById(args.email_id);
      if (!email) throw new Error('E-Mail nicht gefunden');
      db.update(args.email_id, { isStarred: true });
      broadcast('email', 'update', { id: args.email_id, isStarred: true });
      return { content: [{ type: 'text', text: `⭐ E-Mail mit Stern markiert` }] };
    }
    
    case 'unstar_email': {
      const db = getDb('emails', prefix);
      const email = db.getById(args.email_id);
      if (!email) throw new Error('E-Mail nicht gefunden');
      db.update(args.email_id, { isStarred: false });
      broadcast('email', 'update', { id: args.email_id, isStarred: false });
      return { content: [{ type: 'text', text: `E-Mail: Stern entfernt` }] };
    }
    
    case 'flag_email': {
      const db = getDb('emails', prefix);
      const email = db.getById(args.email_id);
      if (!email) throw new Error('E-Mail nicht gefunden');
      db.update(args.email_id, { flag: args.flag });
      broadcast('email', 'update', { id: args.email_id, flag: args.flag });
      const flagLabels = { none: 'entfernt', follow_up: 'Nachverfolgen', important: 'Wichtig', question: 'Frage', todo: 'Aufgabe' };
      return { content: [{ type: 'text', text: `🚩 E-Mail-Flag: ${flagLabels[args.flag] || args.flag}` }] };
    }
    
    case 'delete_email': {
      const db = getDb('emails', prefix);
      const email = db.getById(args.email_id);
      if (!email) throw new Error('E-Mail nicht gefunden');
      
      if ((email.folder || 'inbox') === 'trash') {
        // Endgültig löschen
        db.delete(args.email_id);
        broadcast('email', 'delete', { id: args.email_id });
        log('delete', 'emails', { id: args.email_id, subject: email.subject, permanent: true }, createdBy, prefix);
        return { content: [{ type: 'text', text: `🗑️ E-Mail endgültig gelöscht` }] };
      } else {
        // In Papierkorb verschieben
        db.update(args.email_id, { folder: 'trash' });
        broadcast('email', 'update', { id: args.email_id, folder: 'trash' });
        log('trash', 'emails', { id: args.email_id, subject: email.subject }, createdBy, prefix);
        return { content: [{ type: 'text', text: `🗑️ E-Mail in Papierkorb verschoben` }] };
      }
    }
    
    case 'send_email': {
      // Validierung
      if (!args.to || !args.to.includes('@')) {
        throw new Error('PFLICHTFELD FEHLT: to muss eine gültige E-Mail-Adresse sein');
      }
      if (!args.subject || args.subject.trim() === '') {
        throw new Error('PFLICHTFELD FEHLT: subject (Betreff) ist erforderlich');
      }
      if (!args.body || args.body.trim() === '') {
        throw new Error('PFLICHTFELD FEHLT: body (E-Mail-Text) ist erforderlich');
      }
      
      // E-Mail über SMTP senden
      try {
        const settingsDb = getDb('settings', prefix);
        const settings = settingsDb.get() || {};
        
        // Neue emailAccounts haben Priorität über Legacy emailConfig
        const emailAccounts = settings.emailAccounts || [];
        const defaultAccount = emailAccounts.find(a => a.isDefault) || emailAccounts[0];
        const emailConfig = defaultAccount || settings.emailConfig;
        
        if (!emailConfig?.outgoingHost || !emailConfig?.outgoingUser || !emailConfig?.outgoingPass) {
          throw new Error('E-Mail-Konfiguration fehlt. Bitte SMTP-Einstellungen in den Firmeneinstellungen konfigurieren.');
        }
        
        const nodemailer = require('nodemailer');
        const transporter = nodemailer.createTransport({
          host: emailConfig.outgoingHost,
          port: parseInt(emailConfig.outgoingPort) || 587,
          secure: emailConfig.outgoingPort === '465',
          auth: { user: emailConfig.outgoingUser, pass: emailConfig.outgoingPass }
        });
        
        // E-Mail-Adresse als Absender (nicht SMTP-Benutzername)
        const fromAddress = emailConfig.email || emailConfig.outgoingUser;
        const fromName = emailConfig.senderName || fromAddress;
        
        const mailOptions = {
          from: `"${fromName}" <${fromAddress}>`,
          to: args.to,
          cc: args.cc || undefined,
          bcc: args.bcc || undefined,
          subject: args.subject,
          html: args.body
        };
        
        await transporter.sendMail(mailOptions);
        
        // E-Mail in "Gesendet" speichern
        const db = getDb('emails', prefix);
        const sentEmail = db.create({
          folder: 'sent',
          from: fromAddress,
          to: args.to,
          cc: args.cc,
          subject: args.subject,
          body: args.body,
          date: new Date().toISOString(),
          isRead: true,
          createdBy, createdAt: now()
        });
        
        broadcast('email', 'create', sentEmail);
        log('send', 'emails', { to: args.to, subject: args.subject }, createdBy, prefix);
      return { content: [{ type: 'text', text: `✅ E-Mail gesendet an ${args.to}\n📋 Betreff: ${args.subject}` }] };
      } catch (err) {
        throw new Error(`E-Mail-Versand fehlgeschlagen: ${err.message}`);
      }
    }
    
    case 'reply_email': {
      const db = getDb('emails', prefix);
      const originalEmail = db.getById(args.email_id);
      if (!originalEmail) throw new Error('Original-E-Mail nicht gefunden');
      
      // Empfänger bestimmen
      const replyTo = originalEmail.from || originalEmail.senderEmail || originalEmail.replyTo;
      if (!replyTo) throw new Error('Kein Absender in Original-E-Mail gefunden');
      
      // CC bei reply_all
      let cc = '';
      if (args.reply_all && originalEmail.cc) {
        cc = originalEmail.cc;
      }
      
      // Betreff
      const subject = originalEmail.subject?.startsWith('Re:') ? originalEmail.subject : `Re: ${originalEmail.subject}`;
      
      // Body mit Zitat
      const quotedBody = `
        ${args.body}
        <br><br>
        <hr>
        <p><strong>Am ${originalEmail.date} schrieb ${replyTo}:</strong></p>
        <blockquote style="border-left: 2px solid #ccc; padding-left: 10px; margin-left: 0;">
          ${originalEmail.body || originalEmail.textContent || ''}
        </blockquote>
      `;
      
      // Senden via send_email Handler
      return await handleToolCall('send_email', { to: replyTo, cc, subject, body: quotedBody }, prefix, getDb, io, DATA_DIR, UPLOADS_DIR, fs, path, user);
    }
    
    case 'extract_invoice_from_email': {
      const db = getDb('emails', prefix);
      const email = db.getById(args.email_id);
      if (!email) throw new Error('E-Mail nicht gefunden');
      
      // Prüfen ob Anhänge vorhanden
      if (!email.attachments || email.attachments.length === 0) {
        throw new Error('E-Mail hat keine Anhänge');
      }
      
      // ════════════════════════════════════════════
      // HELPER: XRechnung/ZUGFeRD XML Parsen
      // ════════════════════════════════════════════
      const parseInvoiceXml = (xmlContent) => {
        try {
          // Namespace-Prefixes entfernen für einfacheres Parsing
          const xml = xmlContent.replace(/<([a-zA-Z]+):/g, '<').replace(/<\/([a-zA-Z]+):/g, '</');
          
          // Helper: Wert aus XML extrahieren
          const getVal = (tag) => {
            const match = xml.match(new RegExp(`<${tag}[^>]*>([^<]*)</${tag}>`, 'i'));
            return match ? match[1].trim() : null;
          };
          
          // Helper: Mehrere mögliche Tags versuchen
          const getValMulti = (...tags) => {
            for (const tag of tags) {
              const val = getVal(tag);
              if (val) return val;
            }
            return null;
          };
          
          // Lieferant (mehrere mögliche Pfade)
          let supplier = getValMulti('SellerName', 'Name', 'RegistrationName', 'CompanyName');
          if (!supplier) {
            const sellerMatch = xml.match(/<SellerTradeParty[^>]*>[\s\S]*?<Name>([^<]+)<\/Name>/i);
            if (sellerMatch) supplier = sellerMatch[1].trim();
          }
          if (!supplier) {
            const partyMatch = xml.match(/<AccountingSupplierParty[^>]*>[\s\S]*?<Name>([^<]+)<\/Name>/i);
            if (partyMatch) supplier = partyMatch[1].trim();
          }
          
          // Rechnungsnummer
          const invoiceNumber = getValMulti('ID', 'InvoiceNumber', 'DocumentNumber', 'IssuerAssignedID');
          
          // Datum
          let invoiceDate = getValMulti('IssueDate', 'IssueDateTime', 'InvoiceDate');
          if (invoiceDate && invoiceDate.length === 8 && !invoiceDate.includes('-')) {
            // Format YYYYMMDD -> YYYY-MM-DD
            invoiceDate = `${invoiceDate.slice(0,4)}-${invoiceDate.slice(4,6)}-${invoiceDate.slice(6,8)}`;
          }
          
          // Fälligkeitsdatum
          let dueDate = getValMulti('DueDate', 'DueDateDateTime', 'PaymentDueDate');
          if (dueDate && dueDate.length === 8 && !dueDate.includes('-')) {
            dueDate = `${dueDate.slice(0,4)}-${dueDate.slice(4,6)}-${dueDate.slice(6,8)}`;
          }
          
          // Beträge
          const parseAmount = (val) => val ? parseFloat(val.replace(',', '.')) : 0;
          
          let grossAmount = parseAmount(getValMulti('GrandTotalAmount', 'TaxInclusiveAmount', 'PayableAmount', 'DuePayableAmount'));
          let netAmount = parseAmount(getValMulti('TaxBasisTotalAmount', 'TaxExclusiveAmount', 'LineTotalAmount'));
          let taxAmount = parseAmount(getValMulti('TaxTotalAmount', 'TaxAmount', 'CalculatedAmount'));
          
          // Fallback: Wenn nur Brutto, berechne Rest
          if (grossAmount && !netAmount && !taxAmount) {
            taxAmount = grossAmount * 0.1667; // ~20% USt
            netAmount = grossAmount - taxAmount;
          }
          if (netAmount && taxAmount && !grossAmount) {
            grossAmount = netAmount + taxAmount;
          }
          
          // Steuersatz
          let taxRate = parseAmount(getValMulti('RateApplicablePercent', 'Percent', 'TaxRate'));
          if (!taxRate && netAmount && taxAmount && netAmount > 0) {
            taxRate = Math.round((taxAmount / netAmount) * 100);
          }
          
          // IBAN
          const iban = getValMulti('IBANID', 'IBAN', 'PaymentAccountIdentifier');
          
          // UID
          const uid = getValMulti('VATID', 'CompanyID', 'TaxRegistrationID', 'SellerTaxID');
          
          // Beschreibung
          const description = getValMulti('Description', 'InvoiceNote', 'Note', 'FreeFormDescription');
          
          // Nur zurückgeben wenn mindestens Lieferant oder Betrag gefunden
          if (!supplier && !grossAmount) return null;
          
          return {
            supplier: supplier || 'Unbekannt',
            invoiceNumber: invoiceNumber || null,
            invoiceDate: invoiceDate || new Date().toISOString().split('T')[0],
            dueDate: dueDate || null,
            netAmount: netAmount || 0,
            taxAmount: taxAmount || 0,
            grossAmount: grossAmount || 0,
            taxRate: taxRate || 20,
            iban: iban || null,
            uid: uid || null,
            description: description || null,
            source: 'XRechnung/ZUGFeRD'
          };
        } catch (e) {
          console.log('XML Parse Error:', e.message);
          return null;
        }
      };
      
      // ════════════════════════════════════════════
      // HELPER: ZUGFeRD XML aus PDF extrahieren
      // ════════════════════════════════════════════
      const extractZugferdFromPdf = (pdfBuffer) => {
        try {
          // ZUGFeRD/Factur-X XML ist im PDF als eingebettete Datei
          // Es gibt typische Marker im PDF-Binary
          const pdfString = pdfBuffer.toString('latin1');
          
          // Suche nach XML-Start-Markern
          const xmlMarkers = [
            '<?xml',
            '<rsm:CrossIndustryInvoice',
            '<CrossIndustryInvoice',
            '<Invoice',
            '<ubl:Invoice'
          ];
          
          for (const marker of xmlMarkers) {
            const startIdx = pdfString.indexOf(marker);
            if (startIdx !== -1) {
              // Finde das Ende des XML
              const possibleEnds = [
                '</rsm:CrossIndustryInvoice>',
                '</CrossIndustryInvoice>',
                '</Invoice>',
                '</ubl:Invoice>'
              ];
              
              for (const endMarker of possibleEnds) {
                const endIdx = pdfString.indexOf(endMarker, startIdx);
                if (endIdx !== -1) {
                  const xmlContent = pdfString.substring(startIdx, endIdx + endMarker.length);
                  // Validiere dass es wirklich XML ist
                  if (xmlContent.includes('<') && xmlContent.includes('>')) {
                    console.log('📄 ZUGFeRD XML gefunden in PDF');
                    return xmlContent;
                  }
                }
              }
            }
          }
          return null;
        } catch (e) {
          return null;
        }
      };
      
      // ════════════════════════════════════════════
      // SCHRITT 1: Suche nach XRechnung (.xml) Anhang
      // ════════════════════════════════════════════
      let invoiceData = null;
      let extractionMethod = null;
      
      const xmlAttachment = email.attachments.find(a => 
        a.filename?.toLowerCase().endsWith('.xml') ||
        a.contentType?.includes('xml')
      );
      
      if (xmlAttachment) {
        let xmlContent = null;
        
        if (xmlAttachment.path && fs.existsSync(xmlAttachment.path)) {
          xmlContent = fs.readFileSync(xmlAttachment.path, 'utf-8');
        } else if (xmlAttachment.content) {
          xmlContent = Buffer.from(xmlAttachment.content, 'base64').toString('utf-8');
        }
        
        if (xmlContent) {
          invoiceData = parseInvoiceXml(xmlContent);
          if (invoiceData) {
            extractionMethod = 'XRechnung (XML-Anhang)';
            console.log('✅ XRechnung XML erfolgreich geparst');
          }
        }
      }
      
      // ════════════════════════════════════════════
      // SCHRITT 2: Suche ZUGFeRD in PDF
      // ════════════════════════════════════════════
      if (!invoiceData) {
        const pdfAttachment = email.attachments.find(a => 
          a.filename?.toLowerCase().endsWith('.pdf') || 
          a.contentType?.includes('pdf')
        );
        
        if (pdfAttachment) {
          let pdfBuffer = null;
          
          if (pdfAttachment.path && fs.existsSync(pdfAttachment.path)) {
            pdfBuffer = fs.readFileSync(pdfAttachment.path);
          } else if (pdfAttachment.content) {
            pdfBuffer = Buffer.from(pdfAttachment.content, 'base64');
          }
          
          if (pdfBuffer) {
            const zugferdXml = extractZugferdFromPdf(pdfBuffer);
            if (zugferdXml) {
              invoiceData = parseInvoiceXml(zugferdXml);
              if (invoiceData) {
                extractionMethod = 'ZUGFeRD (PDF mit eingebettetem XML)';
                console.log('✅ ZUGFeRD XML aus PDF erfolgreich geparst');
              }
            }
          }
        }
      }
      
      // ════════════════════════════════════════════
      // SCHRITT 3: FALLBACK - Gemini AI Analyse
      // ════════════════════════════════════════════
      if (!invoiceData) {
        console.log('📊 Kein XML gefunden - verwende KI-Analyse...');
        
        // PDF oder Bild-Anhang finden
        const attachment = email.attachments.find(a => 
          a.filename?.toLowerCase().endsWith('.pdf') || 
          a.contentType?.includes('pdf') ||
          a.contentType?.includes('image')
        );
        
        if (!attachment) {
          throw new Error('Kein PDF, Bild oder XML-Anhang gefunden');
        }
        
        let fileContent, mimeType;
        
        if (attachment.path && fs.existsSync(attachment.path)) {
          fileContent = fs.readFileSync(attachment.path).toString('base64');
          mimeType = attachment.contentType || 'application/pdf';
        } else if (attachment.content) {
          fileContent = attachment.content;
          mimeType = attachment.contentType || 'application/pdf';
        } else {
          throw new Error('Anhang-Inhalt nicht verfügbar');
        }
        
        // KI-Analyse
        const ai = require(path.join(__dirname, 'services/ai'));
        const prompt = `Analysiere diese Rechnung und extrahiere folgende Daten im JSON-Format:
{
  "supplier": "Lieferantenname",
  "invoiceNumber": "Rechnungsnummer",
  "invoiceDate": "Datum (YYYY-MM-DD)",
  "dueDate": "Fälligkeitsdatum (YYYY-MM-DD)",
  "netAmount": 0.00,
  "taxAmount": 0.00,
  "grossAmount": 0.00,
  "taxRate": 20,
  "description": "Beschreibung/Leistung",
  "iban": "IBAN falls vorhanden",
  "uid": "UID-Nummer falls vorhanden"
}
Antworte NUR mit dem JSON, keine zusätzlichen Erklärungen.`;
        
        try {
          const aiResponse = await ai.analyzeWithGemini(fileContent, mimeType, prompt);
          
          const jsonMatch = aiResponse.match(/\{[\s\S]*\}/);
          if (jsonMatch) {
            invoiceData = JSON.parse(jsonMatch[0]);
            invoiceData.source = 'Gemini AI';
            extractionMethod = 'KI-Analyse (Gemini)';
          } else {
            throw new Error('KI konnte keine Rechnungsdaten extrahieren');
          }
        } catch (aiErr) {
          throw new Error(`Rechnungsanalyse fehlgeschlagen: ${aiErr.message}`);
        }
      }
      
      // ════════════════════════════════════════════
      // ERGEBNIS: Rechnung erstellen oder zurückgeben
      // ════════════════════════════════════════════
      if (args.create_invoice) {
        // PDF speichern
        const pdfAttachment = email.attachments.find(a => 
          a.filename?.toLowerCase().endsWith('.pdf') || 
          a.contentType?.includes('pdf')
        );
        
        let filePath = null, safeFilename = null;
        
        if (pdfAttachment) {
          const invoicesDir = path.join(UPLOADS_DIR, prefix, 'invoices');
          if (!fs.existsSync(invoicesDir)) fs.mkdirSync(invoicesDir, { recursive: true });
          
          const timestamp = Date.now();
          safeFilename = pdfAttachment.filename?.replace(/[^a-zA-Z0-9.-]/g, '_') || `rechnung_${timestamp}.pdf`;
          filePath = path.join(invoicesDir, `${timestamp}_${safeFilename}`);
          
          let pdfContent;
          if (pdfAttachment.path && fs.existsSync(pdfAttachment.path)) {
            pdfContent = fs.readFileSync(pdfAttachment.path);
          } else if (pdfAttachment.content) {
            pdfContent = Buffer.from(pdfAttachment.content, 'base64');
          }
          
          if (pdfContent) {
            fs.writeFileSync(filePath, pdfContent);
          }
        }
        
        // Eingangsrechnung erstellen
        const invoiceDb = getDb('invoicesIncoming', prefix);
        const invoice = invoiceDb.create({
          supplier: invoiceData.supplier || 'Unbekannt',
          invoiceNumber: invoiceData.invoiceNumber || `E-${Date.now()}`,
          date: invoiceData.invoiceDate || new Date().toISOString().split('T')[0],
          dueDate: invoiceData.dueDate,
          netAmount: invoiceData.netAmount || 0,
          taxAmount: invoiceData.taxAmount || 0,
          grossAmount: invoiceData.grossAmount || invoiceData.netAmount || 0,
          taxRate: invoiceData.taxRate || 20,
          description: invoiceData.description || `Aus E-Mail: ${email.subject}`,
          iban: invoiceData.iban,
          uid: invoiceData.uid,
          filePath: filePath,
          fileName: safeFilename,
          emailId: email.id,
          extractionMethod: extractionMethod,
          status: 'Entwurf',
          createdBy: 'Luna-KI',
          createdAt: new Date().toISOString()
        });
        
        broadcast('invoice_incoming', 'create', invoice);
        log('create', 'invoices_incoming', { id: invoice.id, supplier: invoice.supplier, fromEmail: email.id, method: extractionMethod }, 'Luna-KI', prefix);
        
        // E-Mail als verarbeitet markieren
        db.update(email.id, { processed: true, linkedInvoiceId: invoice.id });
        
        const responseData = {
          success: true,
          id: invoice.id,
          supplier: invoice.supplier,
          gross_amount: invoice.grossAmount,
          invoice_number: invoice.invoiceNumber,
          status: 'Entwurf',
          has_pdf: !!filePath,
          extraction_method: extractionMethod,
          email_subject: email.subject,
          message: `✅ Rechnung importiert (${extractionMethod}): ${invoice.supplier} - €${invoice.grossAmount}`,
          delete_command: `delete_incoming_invoice mit invoice_id="${invoice.id}"`
        };
        return { content: [{ type: 'text', text: JSON.stringify(responseData) + `\n###ID=${invoice.id}###` }] };
      }
      
      // Nur extrahierte Daten zurückgeben
      return { content: [{ type: 'text', text: `✅ Rechnung aus E-Mail extrahiert (${extractionMethod}):\n${JSON.stringify(invoiceData, null, 2)}\n\n📋 Um die Rechnung zu erstellen, rufe extract_invoice_from_email mit create_invoice=true auf.` }] };
    }
    
    case 'get_email_stats': {
      const emails = getDb('emails', prefix).getAll();
      const stats = {
        total: emails.length,
        unread: emails.filter(e => !e.isRead).length,
        starred: emails.filter(e => e.isStarred).length,
        byFolder: {}
      };
      
      emails.forEach(e => {
        const folder = e.folder || 'inbox';
        stats.byFolder[folder] = (stats.byFolder[folder] || 0) + 1;
      });
      
      return { content: [{ type: 'text', text: JSON.stringify(stats, null, 2) }] };
    }
    
    // MITARBEITER
    case 'list_employees': {
      let employees = getDb('employees', prefix).getAll();
      if (args.status === 'active') employees = employees.filter(e => e.status !== 'inactive');
      if (args.status === 'inactive') employees = employees.filter(e => e.status === 'inactive');
      return { content: [{ type: 'text', text: JSON.stringify({ count: employees.length, employees }, null, 2) }] };
    }
    
    case 'get_employee': {
      const employee = getDb('employees', prefix).getById(args.employee_id);
      if (!employee) throw new Error('Mitarbeiter nicht gefunden');
      return { content: [{ type: 'text', text: JSON.stringify(employee, null, 2) }] };
    }
    
    case 'create_employee': {
      // Validierung
      if (!args.first_name || args.first_name.trim() === '') {
        throw new Error('PFLICHTFELD FEHLT: first_name (Vorname) ist erforderlich');
      }
      if (!args.last_name || args.last_name.trim() === '') {
        throw new Error('PFLICHTFELD FEHLT: last_name (Nachname) ist erforderlich');
      }
      
      const db = getDb('employees', prefix);
      const employee = db.create({
        firstName: args.first_name, lastName: args.last_name, email: args.email,
        position: args.position, salary: args.salary, status: 'active',
        createdBy, createdAt: now()
      });
      broadcast('employee', 'create', employee);
      log('create', 'employees', { id: employee.id, name: `${employee.firstName} ${employee.lastName}` }, createdBy, prefix);
      const responseData = {
        success: true,
        id: employee.id,
        name: `${employee.firstName} ${employee.lastName}`,
        first_name: employee.firstName,
        last_name: employee.lastName,
        email: employee.email,
        position: employee.position,
        message: `✅ Mitarbeiter ${employee.firstName} ${employee.lastName} erstellt`,
        delete_command: `delete_employee mit employee_id="${employee.id}"`
      };
      return { content: [{ type: 'text', text: JSON.stringify(responseData) + `\n###ID=${employee.id}###` }] };
    }
    
    case 'update_employee': {
      const db = getDb('employees', prefix);
      const employee = db.update(args.employee_id, args.updates);
      if (!employee) throw new Error('Mitarbeiter nicht gefunden');
      broadcast('employee', 'update', employee);
      log('update', 'employees', { id: employee.id, name: `${employee.firstName} ${employee.lastName}`, changes: Object.keys(args.updates) }, createdBy, prefix);
      return { content: [{ type: 'text', text: `✅ Mitarbeiter ${employee.firstName} ${employee.lastName} aktualisiert` }] };
    }
    
    case 'delete_employee': {
      const db = getDb('employees', prefix);
      const employee = db.getById(args.employee_id);
      if (!employee) {
        throw new Error(`Mitarbeiter mit ID "${args.employee_id}" nicht gefunden`);
      }
      
      const displayName = `${employee.firstName || ''} ${employee.lastName || ''}`.trim();
      db.delete(args.employee_id);
      broadcast('employee', 'delete', { id: args.employee_id });
      log('delete', 'employees', { id: args.employee_id, name: displayName }, createdBy, prefix);
      return { content: [{ type: 'text', text: `✅ Mitarbeiter "${displayName}" gelöscht\n📋 ID: ${args.employee_id}` }] };
    }
    
    // LOHNZETTEL
    case 'list_payslips': {
      const safePrefix = prefix.replace(/[^a-zA-Z0-9_]/g, '').replace(/_$/, '');
      const lohnzettelDir = path.join(UPLOADS_DIR, safePrefix, 'dokumentenarchiv', 'lohnzettel');
      
      if (!fs.existsSync(lohnzettelDir)) {
        return { content: [{ type: 'text', text: JSON.stringify({ years: [], message: 'Noch keine Lohnzettel vorhanden' }, null, 2) }] };
      }
      
      const result = { years: [] };
      const years = fs.readdirSync(lohnzettelDir).filter(f => fs.statSync(path.join(lohnzettelDir, f)).isDirectory());
      
      for (const year of years) {
        if (args.year && args.year !== year) continue;
        
        const yearPath = path.join(lohnzettelDir, year);
        const employees = fs.readdirSync(yearPath).filter(f => fs.statSync(path.join(yearPath, f)).isDirectory());
        const yearData = { year, employees: [] };
        
        for (const emp of employees) {
          if (args.employee_name && !emp.toLowerCase().includes(args.employee_name.toLowerCase())) continue;
          
          const empPath = path.join(yearPath, emp);
          const files = fs.readdirSync(empPath).filter(f => fs.statSync(path.join(empPath, f)).isFile());
          yearData.employees.push({
            name: emp,
            fileCount: files.length,
            files: files.map(f => ({
              name: f,
              path: `/uploads/${safePrefix}/dokumentenarchiv/lohnzettel/${year}/${emp}/${f}`
            }))
          });
        }
        
        if (yearData.employees.length > 0) {
          result.years.push(yearData);
        }
      }
      
      return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
    }
    
    case 'upload_payslip': {
      // Validierung
      if (!args.employee_name || args.employee_name.trim() === '') {
        throw new Error('PFLICHTFELD FEHLT: employee_name ist erforderlich');
      }
      if (!args.year || !/^\d{4}$/.test(args.year)) {
        throw new Error('PFLICHTFELD FEHLT: year muss ein gültiges Jahr sein (z.B. "2026")');
      }
      if (!args.month || !/^(0[1-9]|1[0-2])$/.test(args.month)) {
        throw new Error('PFLICHTFELD FEHLT: month muss 01-12 sein');
      }
      if (!args.file_base64) {
        throw new Error('PFLICHTFELD FEHLT: file_base64 (Datei als Base64) ist erforderlich');
      }
      if (!args.filename) {
        throw new Error('PFLICHTFELD FEHLT: filename ist erforderlich');
      }
      
      const safePrefix = prefix.replace(/[^a-zA-Z0-9_]/g, '').replace(/_$/, '');
      const safeName = args.employee_name.replace(/[^a-zA-Z0-9äöüÄÖÜß\s_-]/g, '').trim();
      const targetDir = path.join(UPLOADS_DIR, safePrefix, 'dokumentenarchiv', 'lohnzettel', args.year, safeName);
      
      // Ordner erstellen
      if (!fs.existsSync(targetDir)) {
        fs.mkdirSync(targetDir, { recursive: true });
      }
      
      // Dateiname mit Monat prefix
      const ext = path.extname(args.filename);
      const baseName = path.basename(args.filename, ext);
      const finalFilename = `${args.year}-${args.month}_${baseName}${ext}`;
      const filePath = path.join(targetDir, finalFilename);
      
      // Datei speichern
      const fileBuffer = Buffer.from(args.file_base64, 'base64');
      fs.writeFileSync(filePath, fileBuffer);
      
      const relativePath = `/uploads/${safePrefix}/dokumentenarchiv/lohnzettel/${args.year}/${safeName}/${finalFilename}`;
      
      log('upload', 'payslips', { employee: args.employee_name, year: args.year, month: args.month, filename: finalFilename }, createdBy, prefix);
      return { content: [{ type: 'text', text: `✅ Lohnzettel hochgeladen!\n📋 Mitarbeiter: ${args.employee_name}\n📋 Zeitraum: ${args.month}/${args.year}\n📋 Datei: ${finalFilename}\n📋 Pfad: ${relativePath}` }] };
    }
    
    // LEISTUNGSKATALOG (Dienstleistungen)
    case 'list_services': {
      let services = getDb('services', prefix).getAll();
      if (args.search) {
        const q = args.search.toLowerCase();
        services = services.filter(s => 
          (s.title || '').toLowerCase().includes(q) || 
          (s.description || '').toLowerCase().includes(q)
        );
      }
      return { content: [{ type: 'text', text: JSON.stringify({ count: services.length, services }, null, 2) }] };
    }
    
    case 'get_service': {
      const service = getDb('services', prefix).getById(args.service_id);
      if (!service) throw new Error('Dienstleistung nicht gefunden');
      return { content: [{ type: 'text', text: JSON.stringify(service, null, 2) }] };
    }
    
    case 'create_service': {
      // Validierung
      if (!args.title || args.title.trim() === '') {
        throw new Error('PFLICHTFELD FEHLT: title (Name der Dienstleistung) ist erforderlich');
      }
      if (typeof args.unit_price !== 'number' || args.unit_price <= 0) {
        throw new Error('PFLICHTFELD FEHLT: unit_price muss eine Zahl > 0 sein');
      }
      
      const db = getDb('services', prefix);
      const service = db.create({
        title: args.title,
        description: args.description || '',
        unitPrice: args.unit_price,
        unitType: args.unit_type || 'piece',
        taxRate: args.tax_rate || 20,
        createdBy, createdAt: now()
      });
      broadcast('service', 'create', service);
      log('create', 'services', { id: service.id, title: service.title, price: args.unit_price }, createdBy, prefix);
      const responseData = {
        success: true,
        id: service.id,
        title: service.title,
        unit_price: args.unit_price,
        unit_type: args.unit_type || 'piece',
        tax_rate: args.tax_rate || 20,
        message: `✅ Dienstleistung "${service.title}" erstellt. Preis: €${args.unit_price.toFixed(2)}`,
        delete_command: `delete_service mit service_id="${service.id}"`
      };
      return { content: [{ type: 'text', text: JSON.stringify(responseData) + `\n###ID=${service.id}###` }] };
    }
    
    case 'update_service': {
      const db = getDb('services', prefix);
      const service = db.update(args.service_id, args.updates);
      if (!service) throw new Error('Dienstleistung nicht gefunden');
      broadcast('service', 'update', service);
      log('update', 'services', { id: service.id, title: service.title, changes: Object.keys(args.updates) }, createdBy, prefix);
      return { content: [{ type: 'text', text: `✅ Dienstleistung "${service.title}" aktualisiert` }] };
    }
    
    case 'delete_service': {
      const db = getDb('services', prefix);
      const service = db.getById(args.service_id);
      if (!service) throw new Error(`Dienstleistung mit ID "${args.service_id}" nicht gefunden`);
      db.delete(args.service_id);
      broadcast('service', 'delete', { id: args.service_id });
      log('delete', 'services', { id: args.service_id, title: service.title }, createdBy, prefix);
      return { content: [{ type: 'text', text: `✅ Dienstleistung "${service.title}" gelöscht\n📋 ID: ${args.service_id}` }] };
    }
    
    // DOKUMENTE
    case 'list_documents': {
      const folder = args.folder || 'eingangsrechnungen';
      const safePrefix = prefix.replace(/[^a-zA-Z0-9_]/g, '').replace(/_$/, '');
      const archiveDir = path.join(UPLOADS_DIR, safePrefix, 'dokumentenarchiv', folder);
      if (!fs.existsSync(archiveDir)) return { content: [{ type: 'text', text: JSON.stringify({ folder, count: 0, files: [] }, null, 2) }] };
      let files = fs.readdirSync(archiveDir).filter(f => fs.statSync(path.join(archiveDir, f)).isFile());
      if (args.search) files = files.filter(f => f.toLowerCase().includes(args.search.toLowerCase()));
      return { content: [{ type: 'text', text: JSON.stringify({ folder, count: files.length, files }, null, 2) }] };
    }
    
    case 'search_documents': {
      const folders = ['eingangsrechnungen', 'ausgangsrechnungen', 'angebote', 'projekte', 'emails', 'sonstiges'];
      const searchFolders = args.folder ? [args.folder] : folders;
      const q = args.query.toLowerCase();
      const results = [];
      const safePrefix = prefix.replace(/[^a-zA-Z0-9_]/g, '').replace(/_$/, '');
      for (const folder of searchFolders) {
        const archiveDir = path.join(UPLOADS_DIR, safePrefix, 'dokumentenarchiv', folder);
        if (fs.existsSync(archiveDir)) {
          const files = fs.readdirSync(archiveDir).filter(f => {
            if (!fs.statSync(path.join(archiveDir, f)).isFile()) return false;
            if (!f.toLowerCase().includes(q)) return false;
            if (args.file_type && !f.toLowerCase().endsWith(args.file_type.toLowerCase())) return false;
            return true;
          });
          files.forEach(f => results.push({ folder, file: f }));
        }
      }
      return { content: [{ type: 'text', text: JSON.stringify({ query: args.query, count: results.length, results }, null, 2) }] };
    }
    
    // PROJEKT-DOKUMENTE
    case 'list_project_folders': {
      const safePrefix = prefix.replace(/[^a-zA-Z0-9_]/g, '').replace(/_$/, '');
      const projekteDir = path.join(UPLOADS_DIR, safePrefix, 'dokumentenarchiv', 'projekte');
      
      if (!fs.existsSync(projekteDir)) {
        return { content: [{ type: 'text', text: JSON.stringify({ count: 0, folders: [], message: 'Keine Projekt-Ordner vorhanden' }, null, 2) }] };
      }
      
      const folders = fs.readdirSync(projekteDir)
        .filter(f => fs.statSync(path.join(projekteDir, f)).isDirectory())
        .map(name => {
          const folderPath = path.join(projekteDir, name);
          const files = fs.readdirSync(folderPath).filter(f => {
            try { return fs.statSync(path.join(folderPath, f)).isFile(); } catch(e) { return false; }
          });
          const subfolders = fs.readdirSync(folderPath).filter(f => {
            try { return fs.statSync(path.join(folderPath, f)).isDirectory(); } catch(e) { return false; }
          });
          return { 
            name, 
            fileCount: files.length,
            subfolders: subfolders,
            path: `/uploads/${safePrefix}/dokumentenarchiv/projekte/${name}`
          };
        });
      
      return { content: [{ type: 'text', text: JSON.stringify({ count: folders.length, folders }, null, 2) }] };
    }
    
    case 'list_project_documents': {
      const safePrefix = prefix.replace(/[^a-zA-Z0-9_]/g, '').replace(/_$/, '');
      const projectName = args.project_name.replace(/[^a-zA-Z0-9äöüÄÖÜß_-]/g, '_');
      const projectDir = path.join(UPLOADS_DIR, safePrefix, 'dokumentenarchiv', 'projekte', projectName);
      
      if (!fs.existsSync(projectDir)) {
        throw new Error(`Projekt-Ordner "${args.project_name}" nicht gefunden`);
      }
      
      const getAllFiles = (dir, basePath = '') => {
        const results = [];
        const items = fs.readdirSync(dir);
        for (const item of items) {
          const itemPath = path.join(dir, item);
          const relativePath = basePath ? `${basePath}/${item}` : item;
          try {
            const stat = fs.statSync(itemPath);
            if (stat.isFile()) {
              results.push({
                name: item,
                path: relativePath,
                fullPath: `/uploads/${safePrefix}/dokumentenarchiv/projekte/${projectName}/${relativePath}`,
                size: stat.size,
                modified: stat.mtime
              });
            } else if (stat.isDirectory()) {
              results.push(...getAllFiles(itemPath, relativePath));
            }
          } catch(e) {}
        }
        return results;
      };
      
      const files = getAllFiles(projectDir);
      return { content: [{ type: 'text', text: JSON.stringify({ 
        project: args.project_name, 
        count: files.length, 
        files 
      }, null, 2) }] };
    }
    
    case 'upload_project_document': {
      if (!args.project_name) throw new Error('PFLICHTFELD FEHLT: project_name');
      if (!args.file_base64) throw new Error('PFLICHTFELD FEHLT: file_base64');
      if (!args.filename) throw new Error('PFLICHTFELD FEHLT: filename');
      
      const safePrefix = prefix.replace(/[^a-zA-Z0-9_]/g, '').replace(/_$/, '');
      const projectName = args.project_name.replace(/[^a-zA-Z0-9äöüÄÖÜß_-]/g, '_');
      
      let destDir = path.join(UPLOADS_DIR, safePrefix, 'dokumentenarchiv', 'projekte', projectName);
      if (args.subfolder) {
        const safeSubfolder = args.subfolder.replace(/[^a-zA-Z0-9äöüÄÖÜß_-]/g, '_');
        destDir = path.join(destDir, safeSubfolder);
      }
      
      if (!fs.existsSync(destDir)) {
        fs.mkdirSync(destDir, { recursive: true });
      }
      
      const timestamp = Date.now();
      const safeFilename = args.filename.replace(/[^a-zA-Z0-9äöüÄÖÜß._-]/g, '_');
      const filePath = path.join(destDir, `${timestamp}_${safeFilename}`);
      
      fs.writeFileSync(filePath, Buffer.from(args.file_base64, 'base64'));
      
      const relativePath = args.subfolder 
        ? `${projectName}/${args.subfolder}/${timestamp}_${safeFilename}`
        : `${projectName}/${timestamp}_${safeFilename}`;
      
      log('upload', 'project_documents', { project: args.project_name, file: safeFilename }, createdBy, prefix);
      
      const responseData = {
        success: true,
        project: args.project_name,
        filename: `${timestamp}_${safeFilename}`,
        path: `/uploads/${safePrefix}/dokumentenarchiv/projekte/${relativePath}`,
        message: `✅ Dokument "${safeFilename}" in Projekt "${args.project_name}" hochgeladen`
      };
      return { content: [{ type: 'text', text: JSON.stringify(responseData) }] };
    }
    
    // SUCHE & REPORTS
    case 'global_search': {
      const q = args.query.toLowerCase();
      const limit = args.limit || 10;
      const results = {};
      const invoicesIn = getDb('invoicesIncoming', prefix).getAll().filter(i => (i.supplier || '').toLowerCase().includes(q) || (i.number || '').toLowerCase().includes(q)).slice(0, limit);
      const invoicesOut = getDb('invoicesOutgoing', prefix).getAll().filter(i => (i.customer || '').toLowerCase().includes(q) || (i.number || '').toLowerCase().includes(q)).slice(0, limit);
      const contacts = getDb('contacts', prefix).getAll().filter(c => (c.companyName || '').toLowerCase().includes(q) || (c.firstName || '').toLowerCase().includes(q)).slice(0, limit);
      const projects = getDb('projects', prefix).getAll().filter(p => (p.name || '').toLowerCase().includes(q)).slice(0, limit);
      results.invoicesIncoming = invoicesIn;
      results.invoicesOutgoing = invoicesOut;
      results.contacts = contacts;
      results.projects = projects;
      return { content: [{ type: 'text', text: JSON.stringify({ query: args.query, results }, null, 2) }] };
    }
    
    case 'get_financial_report': {
      const fromDate = args.from_date || formatDate(new Date(Date.now() - 30 * 86400000));
      const toDate = args.to_date || formatDate(new Date());
      const invoicesIn = getDb('invoicesIncoming', prefix).getAll().filter(i => i.date >= fromDate && i.date <= toDate);
      const invoicesOut = getDb('invoicesOutgoing', prefix).getAll().filter(i => i.date >= fromDate && i.date <= toDate);
      const totalExpenses = invoicesIn.reduce((s, i) => s + (i.grossAmount || i.amount || 0), 0);
      const totalIncome = invoicesOut.reduce((s, i) => s + (i.grossAmount || i.amount || 0), 0);
      return { content: [{ type: 'text', text: JSON.stringify({ period: { from: fromDate, to: toDate }, income: totalIncome, expenses: totalExpenses, profit: totalIncome - totalExpenses }, null, 2) }] };
    }
    
    case 'get_tax_report': {
      const fromDate = args.from_date || formatDate(new Date(new Date().getFullYear(), 0, 1));
      const toDate = args.to_date || formatDate(new Date());
      const invoicesIn = getDb('invoicesIncoming', prefix).getAll().filter(i => i.date >= fromDate && i.date <= toDate);
      const invoicesOut = getDb('invoicesOutgoing', prefix).getAll().filter(i => i.date >= fromDate && i.date <= toDate);
      const vatIn = invoicesIn.reduce((s, i) => s + (i.taxAmount || 0), 0);
      const vatOut = invoicesOut.reduce((s, i) => s + (i.taxAmount || 0), 0);
      return { content: [{ type: 'text', text: JSON.stringify({ period: { from: fromDate, to: toDate }, vatReceived: vatOut, vatPaid: vatIn, vatPayable: vatOut - vatIn }, null, 2) }] };
    }
    
    case 'get_open_invoices_summary': {
      const today = formatDate(new Date());
      const result = { incoming: null, outgoing: null, summary: {} };
      
      // Eingangsrechnungen (offene)
      if (!args.type || args.type === 'all' || args.type === 'incoming') {
        const allIncoming = getDb('invoicesIncoming', prefix).getAll();
        let openIncoming = allIncoming.filter(i => !['Bezahlt', 'paid', 'Storniert'].includes(i.status));
        if (args.overdue_only) {
          openIncoming = openIncoming.filter(i => i.dueDate && i.dueDate < today);
        }
        const totalOpen = openIncoming.reduce((s, i) => s + (i.grossAmount || i.amount || 0), 0);
        const overdue = openIncoming.filter(i => i.dueDate && i.dueDate < today);
        const totalOverdue = overdue.reduce((s, i) => s + (i.grossAmount || i.amount || 0), 0);
        result.incoming = {
          count: openIncoming.length,
          totalAmount: totalOpen,
          overdueCount: overdue.length,
          overdueAmount: totalOverdue,
          invoices: openIncoming.map(i => ({
            id: i.id,
            supplier: i.supplier,
            number: i.invoiceNumber || i.number,
            amount: i.grossAmount || i.amount,
            dueDate: i.dueDate,
            isOverdue: i.dueDate && i.dueDate < today
          }))
        };
      }
      
      // Ausgangsrechnungen (offene)
      if (!args.type || args.type === 'all' || args.type === 'outgoing') {
        const allOutgoing = getDb('invoicesOutgoing', prefix).getAll();
        let openOutgoing = allOutgoing.filter(i => !['Bezahlt', 'paid', 'Storniert'].includes(i.status));
        if (args.overdue_only) {
          openOutgoing = openOutgoing.filter(i => i.dueDate && i.dueDate < today);
        }
        const totalOpen = openOutgoing.reduce((s, i) => s + (i.grossAmount || i.amount || 0), 0);
        const overdue = openOutgoing.filter(i => i.dueDate && i.dueDate < today);
        const totalOverdue = overdue.reduce((s, i) => s + (i.grossAmount || i.amount || 0), 0);
        result.outgoing = {
          count: openOutgoing.length,
          totalAmount: totalOpen,
          overdueCount: overdue.length,
          overdueAmount: totalOverdue,
          invoices: openOutgoing.map(i => ({
            id: i.id,
            customer: i.customerName || i.customer,
            number: i.number,
            amount: i.grossAmount || i.amount,
            dueDate: i.dueDate,
            isOverdue: i.dueDate && i.dueDate < today
          }))
        };
      }
      
      // Zusammenfassung
      result.summary = {
        toPay: result.incoming?.totalAmount || 0,
        toReceive: result.outgoing?.totalAmount || 0,
        balance: (result.outgoing?.totalAmount || 0) - (result.incoming?.totalAmount || 0)
      };
      
      return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
    }
    
    case 'get_audit_log': {
      const auditDb = getDb('auditLog', prefix);
      let logs = auditDb.getAll ? auditDb.getAll() : [];
      
      // Filter
      if (args.module) {
        logs = logs.filter(l => l.module === args.module);
      }
      if (args.action) {
        logs = logs.filter(l => l.action === args.action);
      }
      if (args.user) {
        logs = logs.filter(l => (l.user || l.createdBy || '').toLowerCase().includes(args.user.toLowerCase()));
      }
      if (args.from_date) {
        logs = logs.filter(l => l.timestamp >= args.from_date || l.createdAt >= args.from_date);
      }
      if (args.to_date) {
        logs = logs.filter(l => l.timestamp <= args.to_date + 'T23:59:59' || l.createdAt <= args.to_date + 'T23:59:59');
      }
      
      // Sortieren (neueste zuerst) und limitieren
      logs.sort((a, b) => new Date(b.timestamp || b.createdAt || 0) - new Date(a.timestamp || a.createdAt || 0));
      logs = logs.slice(0, args.limit || 100);
      
      return { content: [{ type: 'text', text: JSON.stringify({ count: logs.length, logs }, null, 2) }] };
    }
    
    case 'delete_document': {
      const safePrefix = prefix.replace(/[^a-zA-Z0-9_]/g, '').replace(/_$/, '');
      const allowedFolders = ['eingangsrechnungen', 'ausgangsrechnungen', 'angebote', 'emails', 'projekte', 'kontakte', 'darlehen', 'subunternehmer', 'lohnzettel', 'sonstiges'];
      
      if (!allowedFolders.includes(args.folder)) {
        throw new Error(`Ungültiger Ordner: ${args.folder}. Erlaubt: ${allowedFolders.join(', ')}`);
      }
      
      const filePath = path.join(UPLOADS_DIR, safePrefix, 'dokumentenarchiv', args.folder, args.filename);
      
      if (!fs.existsSync(filePath)) {
        throw new Error(`Datei nicht gefunden: ${args.folder}/${args.filename}`);
      }
      
      fs.unlinkSync(filePath);
      log('delete', 'documents', { folder: args.folder, filename: args.filename }, createdBy, prefix);
      
      return { content: [{ type: 'text', text: `✅ Dokument gelöscht: ${args.folder}/${args.filename}` }] };
    }
    
    // EINSTELLUNGEN
    case 'get_settings': {
      const settings = getDb('settings', prefix).get();
      return { content: [{ type: 'text', text: JSON.stringify(settings, null, 2) }] };
    }
    
    case 'update_settings': {
      const db = getDb('settings', prefix);
      const settings = db.set(args.updates);
      broadcast('settings', 'update', settings);
      log('update', 'settings', { changes: Object.keys(args.updates) }, createdBy, prefix);
      return { content: [{ type: 'text', text: `Einstellungen aktualisiert` }] };
    }
    
    case 'list_users':
      return { content: [{ type: 'text', text: `Benutzer über /api/users abrufen` }] };
    
    // WHATSAPP
    case 'send_whatsapp':
      log('send', 'whatsapp', { to: args.to, message: args.message?.substring(0, 50) }, createdBy, prefix);
      return { content: [{ type: 'text', text: `WhatsApp über /api/whatsapp/send: to=${args.to}` }] };
    
    case 'get_whatsapp_status':
      return { content: [{ type: 'text', text: `WhatsApp-Status über /api/whatsapp/status` }] };
    
    default:
      throw new Error(`Unbekanntes Tool: ${toolName}`);
  }
}

// ============================================
// RESOURCE HANDLER
// ============================================

async function handleResourceRead(uri, prefix, getDb) {
  const path = uri.replace('axionshell://', '');
  switch (path) {
    case 'dashboard': return { contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(getDashboardData(prefix, getDb)) }] };
    case 'invoices/incoming': return { contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(getDb('invoicesIncoming', prefix).getAll()) }] };
    case 'invoices/outgoing': return { contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(getDb('invoicesOutgoing', prefix).getAll()) }] };
    case 'contacts': return { contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(getDb('contacts', prefix).getAll()) }] };
    case 'projects': return { contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(getDb('projects', prefix).getAll()) }] };
    case 'offers': return { contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(getDb('offers', prefix).getAll()) }] };
    case 'tasks': return { contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(getDb('tasks', prefix).getAll()) }] };
    case 'bank/accounts': return { contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(getDb('bankAccounts', prefix).getAll()) }] };
    case 'employees': return { contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(getDb('employees', prefix).getAll()) }] };
    case 'settings': return { contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(getDb('settings', prefix).get()) }] };
    default: throw new Error(`Unknown resource: ${uri}`);
  }
}

// ============================================
// MAIN MCP ROUTES CREATOR
// ============================================

function createMcpRoutes(app, getTenantDb, io, authenticateApiKey, DATA_DIR, UPLOADS_DIR, fs, path, db, globalDb) {
  const getDb = (type, prefix = 'nexgen_') => getTenantDb(type, prefix);
  
  // ============================================
  // AUDIT LOG HELPER
  // ============================================
  const logActivity = (action, module, details, user, prefix = 'nexgen_') => {
    try {
      const auditDb = getTenantDb('auditLogs', prefix);
      const logEntry = {
        id: uuidv4(),
        timestamp: new Date().toISOString(),
        action,
        module,
        details,
        user: user ? {
          id: user.id,
          name: user.name,
          email: user.email,
          isApi: user.isApiUser || false
        } : { id: 'system', name: 'System', isApi: false },
        prefix
      };
      auditDb.create(logEntry);
      console.log(`📝 Audit: [${action}] ${module} by ${user?.name || 'System'}`);
      io.emit('audit_log', logEntry);
      return logEntry;
    } catch (error) {
      console.error('❌ Audit-Log Fehler:', error);
    }
  };

  // ============================================
  // BERECHTIGUNGS-PRÜFUNG
  // ============================================
  const checkPermission = (user, module, action) => {
    // Nicht-API User haben erstmal alle Rechte (wird woanders geprüft)
    if (!user.isApiUser) return true;
    
    const permissions = user.modulePermissions || {};
    const modulePerms = permissions[module];
    
    // Keine Berechtigung definiert?
    if (!modulePerms) {
      // Default: Wenn keine Berechtigungen gesetzt, erlaube alles (für Rückwärtskompatibilität)
      if (Object.keys(permissions).length === 0) return true;
      return false;
    }
    
    if (action === 'read') {
      return modulePerms === 'read' || modulePerms === 'readwrite';
    }
    if (action === 'write') {
      return modulePerms === 'readwrite';
    }
    return false;
  };

  // ============================================
  // IP-SICHERHEIT FÜR KI-BENUTZER
  // ============================================
  const blockedIPs = new Set(); // Gesperrte IPs (in-memory, wird bei Restart geleert)
  
  const getClientIP = (req) => {
    // Cloudflare / Reverse Proxy Headers
    const cfIP = req.headers['cf-connecting-ip'];
    const xForwardedFor = req.headers['x-forwarded-for'];
    const xRealIP = req.headers['x-real-ip'];
    
    // Debug-Logging für IP-Erkennung
    console.log(`🔍 IP-Headers: CF=${cfIP || 'none'}, XFF=${xForwardedFor || 'none'}, XRI=${xRealIP || 'none'}, req.ip=${req.ip || 'none'}`);
    
    if (cfIP) return cfIP;
    if (xForwardedFor) return xForwardedFor.split(',')[0].trim();
    if (xRealIP) return xRealIP;
    return req.ip || req.connection?.remoteAddress || 'unknown';
  };

  const sendSecurityAlert = async (user, attemptedIP, registeredIP) => {
    try {
      // E-Mail-Konfiguration aus Settings laden
      const settings = getTenantDb('settings', 'nexgen_').get();
      const adminEmail = settings?.email || process.env.ADMIN_EMAIL;
      
      if (!adminEmail) {
        console.log('⚠️ Keine Admin-E-Mail konfiguriert für Security Alerts');
        return;
      }
      
      const subject = `🚨 SICHERHEITSWARNUNG: Unautorisierter KI-Zugriff`;
      const message = `
SICHERHEITSWARNUNG - Unautorisierter Zugriff auf KI-Benutzer!

Benutzer: ${user.name} (${user.email})
Registrierte IP: ${registeredIP}
Versuchte IP: ${attemptedIP}
Zeitpunkt: ${new Date().toLocaleString('de-AT')}

Die IP ${attemptedIP} wurde automatisch gesperrt.
Der API-Key des Benutzers wurde NICHT deaktiviert.

Bitte prüfen Sie diesen Vorfall!
      `.trim();
      
      console.log(`📧 Security Alert wird gesendet an: ${adminEmail}`);
      
      // Versuche E-Mail zu senden (falls nodemailer konfiguriert)
      // Dies ist optional - wenn es fehlschlägt, wird nur geloggt
      const nodemailer = require('nodemailer');
      const emailAccounts = getTenantDb('emailAccounts', 'nexgen_').getAll();
      const defaultAccount = emailAccounts.find(a => a.isDefault) || emailAccounts[0];
      
      if (defaultAccount) {
        const transporter = nodemailer.createTransport({
          host: defaultAccount.outgoingHost,
          port: parseInt(defaultAccount.outgoingPort) || 587,
          secure: defaultAccount.outgoingSecure,
          auth: {
            user: defaultAccount.outgoingUser,
            pass: defaultAccount.outgoingPass
          }
        });
        
        await transporter.sendMail({
          from: defaultAccount.email,
          to: adminEmail,
          subject,
          text: message
        });
        console.log('✅ Security Alert E-Mail gesendet');
      }
    } catch (error) {
      console.error('❌ Security Alert E-Mail fehlgeschlagen:', error.message);
    }
    
    // Audit Log immer schreiben
    logActivity('security_alert', 'api_access', {
      userId: user.id,
      userName: user.name,
      registeredIP,
      attemptedIP,
      action: 'blocked_and_ip_banned'
    }, null, 'nexgen_');
  };

  // ============================================
  // MCP AUTH MIDDLEWARE
  // ============================================
  const mcpAuth = (req, res, next) => {
    const clientIP = getClientIP(req);
    
    // Prüfe ob IP gesperrt ist
    if (blockedIPs.has(clientIP)) {
      console.log(`🚫 Gesperrte IP blockiert: ${clientIP}`);
      return res.status(403).json({ error: 'IP gesperrt. Kontaktieren Sie den Administrator.' });
    }
    
    const authHeader = req.headers['authorization'];
    const apiKey = req.headers['x-api-key'] || req.query.api_key || (authHeader && authHeader.startsWith('Bearer axs_') ? authHeader.split(' ')[1] : null);
    
    if (!apiKey || !apiKey.startsWith('axs_')) {
      console.log('❌ MCP Auth: Kein gültiger API-Key');
      return res.status(401).json({ error: 'API-Key erforderlich. Verwende Header "X-API-Key" oder "Authorization: Bearer axs_..."' });
    }
    
    // Finde User mit diesem API-Key
    const users = db.users.getAll();
    const user = users.find(u => u.apiKey === apiKey && u.isApiUser);
    
    if (!user) {
      console.log('❌ MCP Auth: Ungültiger API-Key');
      return res.status(401).json({ error: 'Ungültiger API-Key' });
    }
    
    if (!user.apiKeyActive) {
      console.log('❌ MCP Auth: API-Key deaktiviert für', user.name);
      return res.status(401).json({ error: 'API-Key ist deaktiviert' });
    }
    
    // ============================================
    // IP-BINDUNG PRÜFEN
    // ============================================
    // Prüfe ob User mehrere erlaubte IPs hat (allowedIPs Array) oder nur eine (registeredIP)
    const allowedIPs = user.allowedIPs || (user.registeredIP ? [user.registeredIP] : []);
    
    if (allowedIPs.length === 0) {
      // Erste Anmeldung - IP speichern
      const updatedUser = db.users.update(user.id, { 
        registeredIP: clientIP,
        allowedIPs: [clientIP],
        firstApiAccess: new Date().toISOString()
      });
      console.log(`🔒 KI-Benutzer "${user.name}" an IP gebunden: ${clientIP}`);
      
      // WebSocket-Event senden damit Frontend aktualisiert wird
      if (io) {
        io.emit('data_updated', { type: 'user', action: 'update', data: updatedUser, prefix: 'global_' });
      }
      
      logActivity('ip_registered', 'api_security', {
        userId: user.id,
        userName: user.name,
        ip: clientIP
      }, user, 'nexgen_');
    } else if (!allowedIPs.includes(clientIP)) {
      // SICHERHEITSVERLETZUNG! IP nicht in der erlaubten Liste
      console.log(`🚨 SICHERHEITSWARNUNG: ${user.name} - Zugriff von ${clientIP} (erlaubt: ${allowedIPs.join(', ')})`);
      
      // IP sperren
      blockedIPs.add(clientIP);
      
      // Alert senden (async, blockiert nicht)
      sendSecurityAlert(user, clientIP, allowedIPs.join(', '));
      
      return res.status(403).json({ 
        error: 'Sicherheitsverletzung: Zugriff von nicht autorisierter IP. Dieser Vorfall wurde gemeldet.',
        code: 'IP_MISMATCH'
      });
    }
    
    console.log(`🤖 MCP Auth OK: ${user.name} (IP: ${clientIP})`);
    req.user = user;
    req.mcpUser = user;
    
    // Letzten Zugriff aktualisieren
    const userWithAccess = db.users.update(user.id, { lastApiAccess: new Date().toISOString() });
    // WebSocket-Event für lastApiAccess Update
    if (io) {
      io.emit('data_updated', { type: 'user', action: 'update', data: userWithAccess, prefix: 'global_' });
    }
    
    next();
  };
  
  // ============================================
  // SSE Endpoint für MCP (mit Auth)
  // ============================================
  app.get('/api/mcp/sse', mcpAuth, (req, res) => {
    const sessionId = req.query.session_id || uuidv4();
    const prefix = req.query.prefix || 'nexgen_';
    console.log(`🔌 MCP SSE Verbindung: ${sessionId} (User: ${req.mcpUser.name})`);
    
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.flushHeaders();
    
    mcpSessions.set(sessionId, { res, prefix, user: req.mcpUser, connectedAt: new Date() });
    
    const serverInfo = {
      jsonrpc: "2.0", method: "notifications/initialized",
      params: { protocolVersion: "2024-11-05", serverInfo: { name: "axionshell-mcp", version: "1.0.0" },
        capabilities: { tools: { listChanged: true }, resources: { subscribe: true, listChanged: true } } }
    };
    res.write(`data: ${JSON.stringify(serverInfo)}\n\n`);
    
    const keepalive = setInterval(() => { if (!res.writableEnded) res.write(`:keepalive\n\n`); }, 30000);
    req.on('close', () => { clearInterval(keepalive); mcpSessions.delete(sessionId); console.log(`🔌 MCP Disconnected: ${sessionId}`); });
  });

  // ============================================
  // Message Endpoint für JSON-RPC (mit Auth) - MIT BATCH SUPPORT
  // ============================================
  
  // Helper-Funktion für MCP Methodenverarbeitung
  const processMcpMethod = async (method, params, prefix, user) => {
    switch (method) {
      case 'initialize':
        return { 
          protocolVersion: "2024-11-05", 
          serverInfo: { name: "axionshell-mcp", version: "1.0.0" },
          capabilities: { tools: { listChanged: true }, resources: { subscribe: true, listChanged: true } } 
        };
      case 'tools/list': 
        return { tools: MCP_TOOLS };
      case 'resources/list': 
        return { resources: MCP_RESOURCES };
      case 'resources/read': 
        return await handleResourceRead(params.uri, prefix, getDb);
      case 'tools/call': 
        return await handleToolCall(params.name, params.arguments || {}, prefix, getDb, io, DATA_DIR, UPLOADS_DIR, fs, path, user, logActivity, checkPermission);
      case 'ping': 
        return { pong: true };
      default: 
        throw new Error(`Unknown method: ${method}`);
    }
  };
  
  app.post('/api/mcp/message', mcpAuth, async (req, res) => {
    const prefix = req.query.prefix || 'nexgen_';
    
    // Prüfe ob es ein Batch-Request ist (Array von Requests)
    if (Array.isArray(req.body)) {
      console.log(`📨 MCP Batch [${req.mcpUser.name}]: ${req.body.length} Requests`);
      
      // Verarbeite alle Requests parallel
      const results = await Promise.all(req.body.map(async (request) => {
        const { jsonrpc, id, method, params } = request;
        try {
          let result = await processMcpMethod(method, params, prefix, req.mcpUser);
          return { jsonrpc: "2.0", id, result };
        } catch (error) {
          console.error(`❌ MCP Batch Error [${method}]:`, error.message);
          return { jsonrpc: "2.0", id, error: { code: -32603, message: error.message } };
        }
      }));
      
      return res.json(results);
    }
    
    // Einzelner Request (wie bisher)
    const { jsonrpc, id, method, params } = req.body;
    console.log(`📨 MCP [${req.mcpUser.name}]: ${method}`, params ? JSON.stringify(params).substring(0, 100) : '');
    
    try {
      let result = await processMcpMethod(method, params, prefix, req.mcpUser);
      res.json({ jsonrpc: "2.0", id, result });
    } catch (error) {
      console.error(`❌ MCP Error:`, error);
      res.json({ jsonrpc: "2.0", id, error: { code: -32603, message: error.message } });
    }
  });

  // ============================================
  // Simplified HTTP API (mit Auth)
  // ============================================
  app.get('/api/mcp/tools', (req, res) => res.json({ tools: MCP_TOOLS }));
  
  app.post('/api/mcp/tools/:toolName', mcpAuth, async (req, res) => {
    try {
      console.log(`🔧 MCP Tool [${req.mcpUser.name}]: ${req.params.toolName}`);
      const result = await handleToolCall(req.params.toolName, req.body, req.query.prefix || 'nexgen_', getDb, io, DATA_DIR, UPLOADS_DIR, fs, path, req.mcpUser, logActivity, checkPermission);
      res.json(result);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });
  
  app.get('/api/mcp/resources/:resourcePath(*)', mcpAuth, async (req, res) => {
    try {
      const result = await handleResourceRead(`axionshell://${req.params.resourcePath}`, req.query.prefix || 'nexgen_', getDb);
      res.json(result);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });

  // Status Endpoint
  app.get('/api/mcp/status', (req, res) => {
    res.json({
      status: 'active', version: '1.0.0', protocol: '2024-11-05',
      sessions: mcpSessions.size, tools: MCP_TOOLS.length, resources: MCP_RESOURCES.length,
      endpoints: { sse: '/api/mcp/sse', message: '/api/mcp/message', tools: '/api/mcp/tools', resources: '/api/mcp/resources' }
    });
  });

  console.log(`🤖 MCP Server: ${MCP_TOOLS.length} Tools, ${MCP_RESOURCES.length} Resources`);
}

module.exports = { createMcpRoutes, MCP_TOOLS, MCP_RESOURCES };
