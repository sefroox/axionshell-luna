# 🤖 Luna MCP-Befehle - Vollständige Dokumentation

> **Stand:** 09.02.2026  
> **Alle Befehle werden als "Luna-KI" im Log protokolliert**

---

## 📋 INHALTSVERZEICHNIS

1. [Dashboard & System](#dashboard--system)
2. [Eingangsrechnungen](#eingangsrechnungen)
3. [Ausgangsrechnungen](#ausgangsrechnungen)
4. [Kontakte](#kontakte)
5. [Projekte](#projekte)
6. [Angebote](#angebote)
7. [Aufträge](#aufträge)
8. [Aufgaben](#aufgaben)
9. [Banking](#banking)
10. [Anlagenverzeichnis](#anlagenverzeichnis)
11. [Darlehen](#darlehen)
12. [E-Mails](#e-mails)
13. [Mitarbeiter](#mitarbeiter)
14. [Lohnzettel](#lohnzettel)
15. [Dienstleistungen](#dienstleistungen-leistungskatalog)
16. [Dokumente](#dokumente)
17. [Berichte](#berichte)
18. [Einstellungen](#einstellungen)

---

## 🔑 WICHTIGE HINWEISE

### Feldnamen-Format
Verwende **snake_case** für alle Feldnamen:
- ✅ `company_name`, `first_name`, `last_name`
- ❌ `companyName`, `firstName`, `lastName`

### ID-Rückgabe
Alle `create_*` Befehle geben die ID zurück:
```
✅ [Entity] erstellt
📋 ID: abc-123-def
📋 Zum Löschen: delete_[entity] mit [entity]_id="abc-123-def"
```

### Entwurf-Status
MCP-erstellte Rechnungen werden als **"Entwurf"** erstellt → können gelöscht werden!

---

## Dashboard & System

### `get_dashboard_stats`
Holt Dashboard-Statistiken: offene Rechnungen, Umsatz, Aufgaben

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| period | string | - | "today", "week", "month", "year" |

### `get_system_status`
Zeigt Systemstatus (keine Parameter)

---

## Eingangsrechnungen

### `list_incoming_invoices`
Listet Eingangsrechnungen

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| status | string | - | "all", "open", "paid", "overdue", "draft" |
| supplier | string | - | Lieferantenname |
| from_date | string | - | Von-Datum (YYYY-MM-DD) |
| to_date | string | - | Bis-Datum (YYYY-MM-DD) |
| project_id | string | - | Projekt-ID |
| limit | number | - | Max. Anzahl |

### `get_incoming_invoice`
Holt eine Eingangsrechnung

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| invoice_id | string | ✅ | ID der Rechnung |

### `create_incoming_invoice`
Erstellt Eingangsrechnung (Status: **Entwurf**)

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| supplier | string | ✅ | Lieferantenname |
| net_amount | number | ✅ | Nettobetrag |
| supplier_id | string | - | Lieferanten-ID |
| invoice_number | string | - | Rechnungsnummer |
| date | string | - | Datum (YYYY-MM-DD) |
| due_date | string | - | Fälligkeitsdatum |
| tax_rate | number | - | Steuersatz (default: 20) |
| gross_amount | number | - | Bruttobetrag |
| description | string | - | Beschreibung |
| category | string | - | Kategorie |
| project_id | string | - | Projekt-ID |
| iban | string | - | IBAN |

**Beispiel:**
```json
{
  "supplier": "Amazon GmbH",
  "net_amount": 100,
  "tax_rate": 20,
  "invoice_number": "INV-2026-001"
}
```

### `upload_incoming_invoice`
Lädt Rechnung hoch und analysiert mit KI

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| file_base64 | string | ✅ | Base64-encoded Datei |
| filename | string | ✅ | z.B. "rechnung.pdf" |
| supplier | string | - | Lieferant (wird von KI erkannt) |
| analyze | boolean | - | KI-Analyse? (default: true) |
| project_id | string | - | Projekt zuordnen |
| category | string | - | Kategorie |

### `update_incoming_invoice`
Aktualisiert Rechnung (z.B. Status ändern)

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| invoice_id | string | ✅ | ID der Rechnung |
| updates | object | ✅ | z.B. `{ "status": "Entwurf" }` |

**Status-Werte:** `Entwurf`, `Erfasst`, `Geprüft`, `Freigegeben`, `Bezahlt`

⚠️ **Um zu löschen:** Erst Status auf "Entwurf" setzen!

### `mark_incoming_invoice_paid`
Markiert als bezahlt

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| invoice_id | string | ✅ | ID der Rechnung |
| paid_date | string | - | Zahlungsdatum |
| paid_amount | number | - | Gezahlter Betrag |

### `delete_incoming_invoice`
Löscht Rechnung (**nur Entwürfe!**)

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| invoice_id | string | ✅ | ID der Rechnung |

---

## Ausgangsrechnungen

### `list_outgoing_invoices`
Listet Ausgangsrechnungen

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| status | string | - | "all", "draft", "open", "sent", "paid", "overdue" |
| customer | string | - | Kundenname |
| from_date | string | - | Von-Datum |
| to_date | string | - | Bis-Datum |
| project_id | string | - | Projekt-ID |
| limit | number | - | Max. Anzahl |

### `get_outgoing_invoice`
Holt eine Ausgangsrechnung

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| invoice_id | string | ✅ | ID der Rechnung |

### `create_outgoing_invoice`
Erstellt Ausgangsrechnung (Status: **Entwurf**)

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| customer_id | string | - | Kunden-ID |
| customer_name | string | - | Kundenname |
| project_id | string | - | Projekt-ID |
| offer_id | string | - | Angebots-ID |
| date | string | - | Datum |
| due_days | number | - | Zahlungsziel in Tagen |
| items | array | - | Positionen |
| intro_text | string | - | Einleitungstext |
| footer_text | string | - | Fußtext |
| is_partial | boolean | - | Teilrechnung? |
| is_final | boolean | - | Schlussrechnung? |

**Items-Format:**
```json
{
  "items": [
    {
      "description": "Beratung",
      "quantity": 5,
      "unit": "hours",
      "unit_price": 120,
      "tax_rate": 20
    }
  ]
}
```

### `update_outgoing_invoice`
Aktualisiert Rechnung

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| invoice_id | string | ✅ | ID |
| updates | object | ✅ | Änderungen |

**Status-Werte:** `Entwurf`, `Offen`, `Versendet`, `Bezahlt`, `Storniert`

### `mark_outgoing_invoice_paid`
Markiert als bezahlt

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| invoice_id | string | ✅ | ID |
| paid_date | string | - | Zahlungsdatum |
| paid_amount | number | - | Betrag |

### `delete_outgoing_invoice`
Löscht Rechnung

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| invoice_id | string | ✅ | ID |

---

## Kontakte

### `list_contacts`
Listet Kontakte

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| type | string | - | "all", "customer", "supplier", "both" |
| search | string | - | Suchbegriff |
| limit | number | - | Max. Anzahl |

### `get_contact`
Holt einen Kontakt

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| contact_id | string | ✅ | ID |

### `create_contact`
Erstellt einen Kontakt

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| type | string | ✅ | "customer", "supplier", "both" |
| address | string | ✅ | Straße und Hausnummer |
| company_name | string | ⚠️ | Firmenname (PFLICHT wenn kein last_name) |
| last_name | string | ⚠️ | Nachname (PFLICHT wenn kein company_name) |
| first_name | string | - | Vorname |
| email | string | - | E-Mail |
| phone | string | - | Telefon |
| zip | string | - | PLZ |
| city | string | - | Stadt |
| country | string | - | Land (default: Österreich) |
| uid | string | - | UID-Nummer |
| iban | string | - | IBAN |
| bic | string | - | BIC |
| notes | string | - | Notizen |

**Beispiel:**
```json
{
  "type": "customer",
  "company_name": "Muster GmbH",
  "address": "Musterstraße 1",
  "city": "Wien",
  "zip": "1010"
}
```

### `update_contact`
Aktualisiert Kontakt

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| contact_id | string | ✅ | ID |
| updates | object | ✅ | Änderungen |

### `delete_contact`
Löscht Kontakt

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| contact_id | string | ✅ | ID |

### `search_contacts`
Sucht Kontakte

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| query | string | ✅ | Suchbegriff |

---

## Projekte

### `list_projects`
Listet Projekte

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| status | string | - | "all", "active", "planning", "completed", "paused" |
| search | string | - | Suchbegriff |
| limit | number | - | Max. Anzahl |

### `get_project`
Holt ein Projekt

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| project_id | string | ✅ | ID |

### `get_project_financials`
Holt Projekt-Finanzen

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| project_id | string | ✅ | ID |

### `create_project`
Erstellt ein Projekt

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| name | string | ✅ | Projektname |
| budget_total | number | ✅ | Gesamtbudget (> 0) |
| description | string | - | Beschreibung |
| client_id | string | - | Kunden-ID |
| address | string | - | Projektadresse |
| start_date | string | - | Startdatum (YYYY-MM-DD) |
| end_date | string | - | Enddatum |
| status | string | - | "Planung", "Aktiv", "Pausiert", "Abgeschlossen" |

**Beispiel:**
```json
{
  "name": "Website Redesign",
  "budget_total": 15000,
  "status": "Planung"
}
```

### `update_project`
Aktualisiert Projekt

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| project_id | string | ✅ | ID |
| updates | object | ✅ | Änderungen |

### `delete_project`
Löscht Projekt

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| project_id | string | ✅ | ID |

---

## Angebote

### `list_offers`
Listet Angebote

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| status | string | - | "all", "draft", "sent", "accepted", "rejected" |
| customer | string | - | Kundenname |
| limit | number | - | Max. Anzahl |

### `get_offer`
Holt ein Angebot

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| offer_id | string | ✅ | ID |

### `create_offer`
Erstellt ein Angebot

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| customer_name | string | ✅ | Kundenname |
| items | array | ✅ | Mindestens 1 Position |
| customer_id | string | - | Kunden-ID |
| project_id | string | - | Projekt-ID |
| valid_until | string | - | Gültig bis |
| intro_text | string | - | Einleitung |
| footer_text | string | - | Fußtext |

**Items-Format (PFLICHT):**
```json
{
  "items": [
    {
      "description": "Webdesign",
      "quantity": 1,
      "unit_price_net": 5000,
      "tax_rate": 20
    }
  ]
}
```

### `update_offer`
Aktualisiert Angebot

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| offer_id | string | ✅ | ID |
| updates | object | ✅ | Änderungen |

### `convert_offer_to_order`
Wandelt Angebot in Auftrag um

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| offer_id | string | ✅ | ID des Angebots |

⚠️ **Aufträge können NUR aus Angeboten erstellt werden!**

### `convert_offer_to_invoice`
Wandelt Angebot in Rechnung

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| offer_id | string | ✅ | ID |
| invoice_type | string | - | "full" oder "partial" |

### `delete_offer`
Löscht Angebot

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| offer_id | string | ✅ | ID |

---

## Aufträge

### `list_orders`
Listet Aufträge

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| status | string | - | "all", "pending", "in_progress", "completed", "billed" |
| customer | string | - | Kundenname |
| limit | number | - | Max. Anzahl |

### `get_order`
Holt einen Auftrag

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| order_id | string | ✅ | ID |

### `update_order`
Aktualisiert Auftrag

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| order_id | string | ✅ | ID |
| updates | object | ✅ | z.B. `{ "status": "Abgeschlossen" }` |

### `delete_order`
Löscht Auftrag

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| order_id | string | ✅ | ID |

---

## Aufgaben

### `list_tasks`
Listet Aufgaben

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| status | string | - | "all", "open", "in_progress", "done" |
| priority | string | - | "all", "high", "medium", "low" |
| assigned_to | string | - | Zugewiesen an |
| project_id | string | - | Projekt-ID |
| due_today | boolean | - | Heute fällig? |
| overdue | boolean | - | Überfällig? |
| limit | number | - | Max. Anzahl |

### `get_task`
Holt eine Aufgabe

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| task_id | string | ✅ | ID |

### `create_task`
Erstellt Aufgabe

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| title | string | ✅ | Titel |
| description | string | - | Beschreibung |
| due_date | string | - | Fälligkeitsdatum |
| priority | string | - | "high", "medium", "low" |
| assigned_to | string | - | Zugewiesen an |
| project_id | string | - | Projekt-ID |
| tags | array | - | Tags |

### `update_task`
Aktualisiert Aufgabe

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| task_id | string | ✅ | ID |
| updates | object | ✅ | Änderungen |

### `complete_task`
Markiert als erledigt

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| task_id | string | ✅ | ID |

### `delete_task`
Löscht Aufgabe

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| task_id | string | ✅ | ID |

---

## Banking

### `list_bank_accounts`
Listet Bankkonten (keine Parameter)

### `get_bank_account`
Holt Bankkonto mit Saldo

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| account_id | string | ✅ | ID |

### `list_transactions`
Listet Transaktionen

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| account_id | string | - | Konto-ID |
| from_date | string | - | Von-Datum |
| to_date | string | - | Bis-Datum |
| type | string | - | "all", "income", "expense" |
| unmatched_only | boolean | - | Nur nicht zugeordnete |
| limit | number | - | Max. Anzahl |

### `create_transaction`
Erstellt Transaktion

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| account_id | string | ✅ | Konto-ID |
| amount | number | ✅ | Betrag |
| description | string | ✅ | Beschreibung |
| date | string | - | Datum |
| category | string | - | Kategorie |
| invoice_id | string | - | Rechnungs-ID |

### `match_transaction_to_invoice`
Verknüpft Transaktion mit Rechnung

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| transaction_id | string | ✅ | Transaktions-ID |
| invoice_id | string | ✅ | Rechnungs-ID |
| invoice_type | string | ✅ | "incoming" oder "outgoing" |

---

## Anlagenverzeichnis

### `list_assets`
Listet Anlagen/Geräte

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| category | string | - | Kategorie (siehe unten) |
| search | string | - | Suchbegriff |
| include_disposed | boolean | - | Ausgeschiedene anzeigen? |

**Kategorien:** `immaterielle`, `grundstuecke`, `gebaeude`, `maschinen`, `fahrzeuge`, `bga`, `edv`, `finanzanlagen`

### `get_asset`
Holt Anlage mit Details, Fotos, AfA-Berechnung

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| asset_id | string | ✅ | ID |

### `create_asset`
Erstellt eine Anlage

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| name | string | ✅ | Bezeichnung |
| category | string | ✅ | Kategorie |
| acquisition_date | string | ✅ | Anschaffungsdatum (YYYY-MM-DD) |
| acquisition_cost | number | ✅ | Anschaffungskosten |
| description | string | - | Beschreibung |
| supplier | string | - | Lieferant |
| serial_number | string | - | Seriennummer |
| location | string | - | Standort |
| useful_life_years | number | - | Nutzungsdauer (default: 10) |
| depreciation_method | string | - | "linear" oder "keine" |
| project_id | string | - | Projekt-ID |

**Beispiel:**
```json
{
  "name": "MacBook Pro 16",
  "category": "edv",
  "acquisition_date": "2026-02-01",
  "acquisition_cost": 3500,
  "serial_number": "C02XY123"
}
```

### `update_asset`
Aktualisiert Anlage

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| asset_id | string | ✅ | ID |
| updates | object | ✅ | Änderungen |

### `dispose_asset`
Anlage als ausgeschieden markieren

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| asset_id | string | ✅ | ID |
| disposal_date | string | ✅ | Abgangsdatum |
| disposal_reason | string | ✅ | "verkauf", "verschrottung", "diebstahl", "sonstiges" |
| disposal_value | number | - | Erlös bei Verkauf |
| disposal_note | string | - | Notiz |

### `delete_asset`
Löscht Anlage komplett (inkl. Fotos)

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| asset_id | string | ✅ | ID |

### `upload_asset_photo`
Lädt Foto zu einer Anlage hoch

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| asset_id | string | ✅ | ID der Anlage |
| file_base64 | string | ✅ | Bild als Base64 |
| filename | string | ✅ | z.B. "foto1.jpg" |
| description | string | - | Beschreibung |

### `delete_asset_photo`
Löscht Foto

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| asset_id | string | ✅ | ID |
| photo_path | string | ✅ | Pfad des Fotos |

### `get_asset_depreciation`
Berechnet AfA-Plan

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| asset_id | string | ✅ | ID |

---

## Darlehen

### `list_loans`
Listet Darlehen

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| status | string | - | "all", "active", "paid_off" |

### `get_loan`
Holt Darlehen mit Tilgungsplan

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| loan_id | string | ✅ | ID |

### `create_loan`
Erstellt ein Darlehen

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| name | string | ✅ | Bezeichnung |
| lender | string | ✅ | Kreditgeber |
| amount | number | ✅ | Betrag (> 0) |
| interest_rate | number | - | Zinssatz in % |
| start_date | string | - | Startdatum |
| duration_months | number | - | Laufzeit in Monaten |

**Beispiel:**
```json
{
  "name": "Betriebsmittelkredit",
  "lender": "Raiffeisenbank",
  "amount": 50000,
  "interest_rate": 3.5
}
```

---

## E-Mails

### `list_emails`
Listet E-Mails

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| folder | string | - | "inbox", "sent", "archive", "trash", "drafts" |
| unread_only | boolean | - | Nur ungelesene |
| from | string | - | Filter Absender |
| subject | string | - | Filter Betreff |
| limit | number | - | Max. Anzahl (default: 50) |

### `get_email`
Holt E-Mail mit Inhalt und Anhängen

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| email_id | string | ✅ | ID |

### `move_email`
Verschiebt E-Mail

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| email_id | string | ✅ | ID |
| folder | string | ✅ | Zielordner |

### `mark_email_read`
Markiert als gelesen

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| email_id | string | ✅ | ID |

### `mark_email_unread`
Markiert als ungelesen

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| email_id | string | ✅ | ID |

### `star_email`
Markiert mit Stern

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| email_id | string | ✅ | ID |

### `unstar_email`
Entfernt Stern

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| email_id | string | ✅ | ID |

### `flag_email`
Setzt Flag

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| email_id | string | ✅ | ID |
| flag | string | ✅ | "none", "follow_up", "important", "question", "todo" |

### `delete_email`
Löscht E-Mail

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| email_id | string | ✅ | ID |

### `send_email`
Sendet E-Mail

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| to | string | ✅ | Empfänger |
| subject | string | ✅ | Betreff |
| body | string | ✅ | Text (kann HTML sein) |
| cc | string | - | CC |
| bcc | string | - | BCC |

### `reply_email`
Antwortet auf E-Mail

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| email_id | string | ✅ | Original-E-Mail ID |
| body | string | ✅ | Antwort-Text |
| reply_all | boolean | - | An alle antworten? |

### `extract_invoice_from_email`
Extrahiert Rechnungsdaten aus Anhang

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| email_id | string | ✅ | ID der E-Mail |
| create_invoice | boolean | - | Direkt Rechnung erstellen? |

### `get_email_stats`
Holt E-Mail-Statistiken (keine Parameter)

---

## Mitarbeiter

### `list_employees`
Listet Mitarbeiter

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| status | string | - | "all", "active", "inactive" |

### `get_employee`
Holt Mitarbeiter

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| employee_id | string | ✅ | ID |

### `create_employee`
Erstellt Mitarbeiter

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| first_name | string | ✅ | Vorname |
| last_name | string | ✅ | Nachname |
| email | string | - | E-Mail |
| position | string | - | Position |
| salary | number | - | Gehalt |

### `update_employee`
Aktualisiert Mitarbeiter

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| employee_id | string | ✅ | ID |
| updates | object | ✅ | Änderungen |

### `delete_employee`
Löscht Mitarbeiter

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| employee_id | string | ✅ | ID |

---

## Lohnzettel

### `list_payslips`
Listet Lohnzettel

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| year | string | - | Jahr (z.B. "2026") |
| employee_name | string | - | Mitarbeitername |

### `upload_payslip`
Lädt Lohnzettel hoch

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| employee_name | string | ✅ | Name des Mitarbeiters |
| year | string | ✅ | Jahr |
| month | string | ✅ | Monat ("01" - "12") |
| file_base64 | string | ✅ | Datei als Base64 |
| filename | string | ✅ | Dateiname |

---

## Dienstleistungen (Leistungskatalog)

### `list_services`
Listet Dienstleistungen

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| search | string | - | Suchbegriff |

### `get_service`
Holt eine Dienstleistung

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| service_id | string | ✅ | ID |

### `create_service`
Erstellt Dienstleistung

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| title | string | ✅ | Name |
| unit_price | number | ✅ | Einzelpreis netto (> 0) |
| description | string | - | Beschreibung |
| unit_type | string | - | "piece", "days", "hours", "flat", "m2", "m3", "lfm" |
| tax_rate | number | - | 10 oder 20 (default: 20) |

**Beispiel:**
```json
{
  "title": "Beratungsstunde",
  "unit_price": 150,
  "unit_type": "hours",
  "tax_rate": 20
}
```

### `update_service`
Aktualisiert Dienstleistung

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| service_id | string | ✅ | ID |
| updates | object | ✅ | Änderungen |

### `delete_service`
Löscht Dienstleistung

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| service_id | string | ✅ | ID |

---

## Dokumente

### `list_documents`
Listet Dokumente im Archiv

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| folder | string | - | Ordner |
| search | string | - | Suchbegriff |

### `search_documents`
Sucht Dokumente

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| query | string | ✅ | Suchbegriff |
| folder | string | - | Ordner |
| file_type | string | - | Dateityp |

---

## Berichte

### `global_search`
Globale Suche über alle Daten

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| query | string | ✅ | Suchbegriff |
| entity_types | array | - | Einschränken auf Typen |
| limit | number | - | Max. Anzahl |

### `get_financial_report`
Erstellt Finanzbericht

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| from_date | string | - | Von-Datum |
| to_date | string | - | Bis-Datum |
| group_by | string | - | "day", "week", "month" |

### `get_tax_report`
Erstellt USt-Bericht

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| from_date | string | - | Von-Datum |
| to_date | string | - | Bis-Datum |

---

## Einstellungen

### `get_settings`
Holt Firmeneinstellungen (keine Parameter)

### `update_settings`
Aktualisiert Einstellungen

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| updates | object | ✅ | Änderungen |

### `list_users`
Listet Benutzer (keine Parameter)

---

## WhatsApp (falls konfiguriert)

### `send_whatsapp`
Sendet WhatsApp-Nachricht

| Parameter | Typ | Pflicht | Beschreibung |
|-----------|-----|---------|--------------|
| to | string | ✅ | Telefonnummer |
| message | string | ✅ | Nachricht |

### `get_whatsapp_status`
Prüft WhatsApp-Status (keine Parameter)

---

## 🔄 WORKFLOW-BEISPIELE

### Rechnung erstellen und löschen
```
1. create_incoming_invoice({ supplier: "Test", net_amount: 100 })
   → ID: inv-abc123

2. delete_incoming_invoice({ invoice_id: "inv-abc123" })
   → Gelöscht (weil Status = Entwurf)
```

### Nicht-Entwurf löschen
```
1. update_incoming_invoice({ 
     invoice_id: "inv-abc123", 
     updates: { status: "Entwurf" } 
   })
   → Status geändert

2. delete_incoming_invoice({ invoice_id: "inv-abc123" })
   → Jetzt gelöscht
```

### Angebot → Auftrag → Rechnung
```
1. create_offer({ customer_name: "Kunde", items: [...] })
   → ID: off-123

2. convert_offer_to_order({ offer_id: "off-123" })
   → Auftrag erstellt

3. convert_offer_to_invoice({ offer_id: "off-123" })
   → Rechnung erstellt
```

---

**Fragen? Fehler? → Feedback an Ben!** 🚀
