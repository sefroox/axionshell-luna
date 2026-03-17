# 🏢 Luna ERP - Architektur-Dokumentation

> **Modularisierung abgeschlossen:** 14.598 → 1.212 Zeilen (-92%)

---

## 📊 System-Übersicht

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                              LUNA ERP                                        │
│                         (AxionShell ERP)                                     │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                              │
│   ┌──────────────┐     ┌──────────────┐     ┌──────────────┐                │
│   │   Frontend   │     │   Backend    │     │   Desktop    │                │
│   │    React     │────▶│   Node.js    │◀────│   Electron   │                │
│   │    Vite      │     │   Express    │     │   Windows    │                │
│   └──────────────┘     └──────────────┘     └──────────────┘                │
│          │                    │                    │                         │
│          └────────────────────┼────────────────────┘                         │
│                               ▼                                              │
│                    ┌──────────────────┐                                      │
│                    │   JSON Database  │                                      │
│                    │   Multi-Tenant   │                                      │
│                    └──────────────────┘                                      │
│                                                                              │
└─────────────────────────────────────────────────────────────────────────────┘
```

---

## 📁 Ordnerstruktur

```
luna-modular/
│
├── 📁 backend/                          # ═══ NODE.JS BACKEND ═══
│   │
│   ├── 📄 server.js                     # Haupt-Entry (1.212 Zeilen)
│   ├── 📄 swagger.js                    # API-Dokumentation
│   ├── 📄 mcp-server.js                 # MCP Integration (WhatsApp Bot)
│   ├── 📄 invoiceTemplate.js            # Rechnungs-Template
│   │
│   ├── 📁 config/                       # ─── Konfiguration ───
│   │   ├── index.js                     # Config-Export
│   │   ├── app.config.js                # App-Einstellungen
│   │   ├── cors.config.js               # CORS-Regeln
│   │   ├── paths.config.js              # Pfade (DATA_DIR, UPLOADS_DIR)
│   │   └── api-keys.config.js           # API-Keys
│   │
│   ├── 📁 database/                     # ─── Datenbank-Layer ───
│   │   ├── index.js                     # DB-Export
│   │   ├── JsonDB.js                    # JSON-Datenbank Klasse
│   │   ├── SettingsDB.js                # Einstellungen-DB
│   │   ├── tenant.js                    # Multi-Tenant Logik
│   │   ├── defaults.js                  # Standard-Werte
│   │   └── migrations.js                # Schema-Migrationen
│   │
│   ├── 📁 middleware/                   # ─── Express Middleware ───
│   │   ├── index.js                     # Middleware-Export
│   │   ├── jwt-auth.middleware.js       # JWT-Token Prüfung
│   │   ├── api-key-auth.middleware.js   # API-Key Auth (MCP)
│   │   ├── api-key-generator.js         # API-Key Generierung
│   │   ├── optional-auth.middleware.js  # Optionale Auth
│   │   └── error-handler.middleware.js  # Globaler Error-Handler
│   │
│   ├── 📁 services/                     # ─── Business-Logik ───
│   │   ├── index.js                     # Services-Export
│   │   ├── crud.service.js              # Generische CRUD-Operationen
│   │   ├── archive-sync.js              # Dokumenten-Synchronisation
│   │   ├── analyze.service.js           # OCR/Vision Analyse
│   │   ├── file-operations.service.js   # Datei-Operationen
│   │   ├── 📁 ai/                       # KI-Integration
│   │   │   ├── index.js
│   │   │   └── ai-client.js             # Gemini/OpenAI Client
│   │   └── 📁 pdf/                      # PDF-Generierung
│   │
│   ├── 📁 routes/                       # ─── API-Endpunkte (44 Dateien) ───
│   │   ├── index.js                     # Route-Registrierung (Master)
│   │   │
│   │   ├── 📁 banking/                  # Bank-Modul
│   │   │   ├── index.js                 # CRUD, Reset
│   │   │   ├── import.routes.js         # CSV/PDF Import
│   │   │   ├── reconcile.routes.js      # KI-Abgleich
│   │   │   └── finapi.routes.js         # FinAPI Integration
│   │   │
│   │   ├── 📁 emails/                   # E-Mail-Modul
│   │   │   ├── index.js                 # Router-Export
│   │   │   ├── crud.routes.js           # CRUD
│   │   │   ├── search.routes.js         # Suche
│   │   │   ├── imap.routes.js           # Test/Send/Folders
│   │   │   └── sync.routes.js           # IMAP Sync/Fetch
│   │   │
│   │   ├── 📁 invoices/                 # Rechnungen-Modul
│   │   │   ├── index.js
│   │   │   ├── incoming.routes.js       # Eingangsrechnungen
│   │   │   └── outgoing.routes.js       # Ausgangsrechnungen + PDF
│   │   │
│   │   ├── 📁 system/                   # System-Routen
│   │   │   └── health.routes.js         # Health-Check
│   │   │
│   │   └── *.routes.js                  # Einzelne Module (siehe unten)
│   │
│   └── 📁 utils/                        # ─── Hilfsfunktionen ───
│       ├── index.js
│       ├── audit-log.js                 # Audit-Logging
│       ├── file-helpers.js              # Datei-Helfer
│       └── sequences.js                 # Nummern-Sequenzen
│
├── 📁 frontend/                         # ═══ REACT FRONTEND ═══
│   ├── 📁 src/
│   │   ├── 📁 components/               # React-Komponenten
│   │   ├── 📁 pages/                    # Seiten
│   │   ├── 📁 hooks/                    # Custom Hooks
│   │   └── 📁 api/                      # API-Client
│   ├── index.html
│   ├── vite.config.js
│   └── package.json
│
├── 📁 desktop-builder/                  # ═══ ELECTRON APP ═══
│   └── ...                              # Windows Desktop-Builder
│
├── 📁 data/                             # JSON-Datenbanken
├── 📁 uploads/                          # Datei-Uploads
├── 📁 releases/                         # Desktop-App Builds
│
├── 📄 docker-compose.yml                # Docker-Konfiguration
├── 📄 deploy.sh                         # Deployment-Script
├── 📄 update.sh                         # Update-Script
└── 📄 ARCHITECTURE.md                   # Diese Dokumentation
```

---

## 🔌 API-Module im Detail

### 📁 routes/ - Alle API-Endpunkte

#### 🏦 Banking-Modul (`routes/banking/`)
| Datei | Zeilen | Funktionen |
|-------|--------|------------|
| `index.js` | 173 | CRUD Bankkonten, Transaktionen, Reset |
| `import.routes.js` | 502 | CSV-Import, PDF-Import (KI) |
| `reconcile.routes.js` | 383 | KI-Abgleich, Lernfunktion |
| `finapi.routes.js` | 414 | FinAPI Connect, Accounts, Sync |

```
POST /api/bank/import/csv         → CSV-Datei importieren
POST /api/bank/import/pdf         → PDF mit KI analysieren
POST /api/bank/reconcile/auto     → Automatischer Rechnungs-Abgleich
POST /api/bank/reconcile/learn    → Abgleich-Regel lernen
POST /api/finapi/connect          → Bank verbinden
GET  /api/finapi/accounts         → Konten abrufen
POST /api/finapi/sync             → Transaktionen synchronisieren
```

---

#### 📧 E-Mail-Modul (`routes/emails/`)
| Datei | Zeilen | Funktionen |
|-------|--------|------------|
| `crud.routes.js` | 213 | Create, Read, Update, Delete |
| `search.routes.js` | 193 | Volltextsuche, Filter |
| `imap.routes.js` | 253 | Verbindungstest, Senden, Ordner |
| `sync.routes.js` | 513 | IMAP Fetch, Multi-Folder Sync, Archiv |

```
GET  /api/emails                  → Alle E-Mails
POST /api/email/test              → IMAP-Verbindungstest
POST /api/email/send              → E-Mail senden
POST /api/email/fetch             → E-Mails abrufen
POST /api/emails/sync             → Multi-Folder Sync
POST /api/email/sync-archive      → Archiv synchronisieren
```

---

#### 🧾 Rechnungen-Modul (`routes/invoices/`)
| Datei | Zeilen | Funktionen |
|-------|--------|------------|
| `incoming.routes.js` | 140 | Eingangsrechnungen CRUD |
| `outgoing.routes.js` | 224 | Ausgangsrechnungen CRUD + PDF |

```
GET/POST/PUT/DELETE /api/invoices/incoming
GET/POST/PUT/DELETE /api/invoices/outgoing
GET  /api/invoices/outgoing/:id/pdf    → PDF generieren
POST /api/invoices/incoming/:id/stamp  → Eingangsstempel
```

---

#### 🤖 KI-Module

| Datei | Zeilen | Funktionen |
|-------|--------|------------|
| `assistant.routes.js` | 747 | Bibliothekar-Assistent |
| `ai.routes.js` | 204 | Allgemeiner KI-Chat |
| `analyze.routes.js` | 514 | OCR, Vision, Import |

```
POST /api/assistant/chat          → Chat mit Bibliothekar
POST /api/assistant/voice         → Spracheingabe
POST /api/assistant/tts           → Text-to-Speech
POST /api/assistant/transcribe    → Audio transkribieren
POST /api/assistant/scan          → Dokument scannen
POST /api/analyze/ocr             → OCR-Texterkennung
POST /api/analyze/vision          → Bild-Analyse
POST /api/analyze/import          → Intelligenter Import
```

---

#### 📁 Dokumenten-Management

| Datei | Zeilen | Funktionen |
|-------|--------|------------|
| `dokumentenarchiv.routes.js` | 672 | Zentrale Bibliothek |
| `files.routes.js` | 188 | Datei-Browser |
| `employee-pdf.routes.js` | 547 | Lohnzettel, Dienstverträge |

```
GET  /api/dokumentenarchiv/folders           → Alle Ordner
GET  /api/dokumentenarchiv/projekte          → Projekt-Akten
GET  /api/dokumentenarchiv/emails/:account   → E-Mail-Archiv
GET  /api/dokumentenarchiv/lohnzettel/:year  → Lohnzettel
POST /api/dokumentenarchiv/sync              → Archiv sync
GET  /api/files/browse                       → Dateien durchsuchen
POST /api/employee/generate-payslip          → Lohnzettel generieren
POST /api/employee/generate-contract         → Vertrag generieren
```

---

#### 📊 Weitere Module

| Modul | Datei | Beschreibung |
|-------|-------|--------------|
| Projekte | `projects.routes.js` | Projektverwaltung mit Akten |
| Kontakte | `contacts.routes.js` | Kunden/Lieferanten |
| Angebote | `offers.routes.js` | Angebotsverwaltung |
| Aufträge | `orders.routes.js` | Auftragsverwaltung |
| Darlehen | `loans.routes.js` | Darlehensverwaltung |
| Subunternehmer | `subcontractor-offers.routes.js` | Sub-Angebote |
| Aufgaben | `tasks.routes.js` | Task-Management |
| Kategorien | `categories.routes.js` | Kategorie-Verwaltung |
| Kostenstellen | `cost-centers.routes.js` | Kostenstellen |
| Firmen | `companies.routes.js` | Multi-Tenant Firmen |
| Benutzer | `users.routes.js` | Benutzerverwaltung |
| Auth | `auth.routes.js` | Login/Logout/Register |
| Settings | `settings.routes.js` | Einstellungen |
| Suche | `search.routes.js` | Globale Suche |
| Upload | `upload.routes.js` | Datei-Upload |
| Backup | `backup.routes.js` | Backup/Restore |
| System | `system.routes.js` | Swagger, U30-Formular |
| Misc | `misc.routes.js` | Status, Health, Data |

---

## ⚙️ Services

### 📁 services/ - Business-Logik

```
services/
├── index.js                    # Export aller Services
├── crud.service.js             # Generische CRUD-Factory
├── archive-sync.js             # Dokumenten-Synchronisation ⭐
├── analyze.service.js          # OCR/Vision mit Gemini
├── file-operations.service.js  # Datei-Operationen
└── ai/
    ├── index.js
    └── ai-client.js            # Gemini/OpenAI Client
```

### Archive-Sync Service (NEU)
```javascript
// services/archive-sync.js - 303 Zeilen

module.exports = function(deps) {
  return {
    // Sucht Dateien in verschiedenen Pfaden (Uploads, Archiv, Legacy)
    findSourceFile(fileUrl, prefix),
    
    // Synchronisiert einen Ordner ins Archiv
    syncArchiveFolder(folder, prefix),
    
    // Synchronisiert Projekt-Akten (ER, AR, Angebote)
    syncSingleProjectArchive(projectIds, prefix),
    
    // Sync für alle Mandanten
    syncAllTenants(),
    
    // Startet Auto-Sync Timer (Standard: 5 Min)
    initAutoSync(intervalMinutes)
  };
};
```

---

## 🗄️ Datenbank-Struktur

### Multi-Tenant JSON-Datenbank
```
data/
├── global_users.json              # Benutzer (alle Mandanten)
├── global_companies.json          # Firmen-Stammdaten
│
├── nexgen_settings.json           # ─── Mandant: nexgen_ ───
├── nexgen_contacts.json
├── nexgen_projects.json
├── nexgen_invoicesIncoming.json
├── nexgen_invoicesOutgoing.json
├── nexgen_offers.json
├── nexgen_orders.json
├── nexgen_loans.json
├── nexgen_bankAccounts.json
├── nexgen_transactions.json
├── nexgen_tasks.json
├── nexgen_emails.json
├── nexgen_categories.json
├── nexgen_services.json
├── nexgen_subcontractorOffers.json
│
└── acme_*.json                    # ─── Mandant: acme_ ───
```

### Tenant-Isolation
```javascript
// Jede Firma hat eigenen Prefix
const db = getTenantDb('invoices', 'nexgen_');
// Lädt: data/nexgen_invoices.json
```

---

## 🔐 Authentifizierung

```
┌─────────────┐     ┌─────────────┐     ┌─────────────┐
│   Client    │────▶│  POST       │────▶│   JWT       │
│   Login     │     │  /api/auth  │     │   Token     │
└─────────────┘     └─────────────┘     └─────────────┘
                                               │
                    ┌──────────────────────────┘
                    ▼
┌─────────────┐     ┌─────────────┐     ┌─────────────┐
│   API       │────▶│  Bearer     │────▶│   Route     │
│   Request   │     │  Token      │     │   Handler   │
└─────────────┘     └─────────────┘     └─────────────┘
```

### Middleware
| Middleware | Datei | Verwendung |
|------------|-------|------------|
| `authenticateToken` | jwt-auth.middleware.js | Pflicht für geschützte Routen |
| `optionalAuth` | optional-auth.middleware.js | Optional (z.B. öffentliche APIs) |
| `authenticateApiKey` | api-key-auth.middleware.js | MCP/Bot Integration |

---

## 🚀 Deployment

### Docker-Compose
```yaml
services:
  frontend:     # React App (Port 3000)
  backend:      # Node.js API (Port 3001)
  desktop-builder:  # Electron Build
```

### Befehle
```bash
./deploy.sh           # Vollständiges Deployment
./update.sh <zip>     # Update mit neuer ZIP
docker compose logs   # Logs anzeigen
```

---

## 📈 Modularisierungs-Statistik

```
VORHER (Monolith):
├── server.js         14.598 Zeilen
└── Alles in einer Datei

NACHHER (Modular):
├── server.js          1.212 Zeilen  (-92%)
├── routes/           ~8.300 Zeilen  (44 Dateien)
├── services/         ~1.000 Zeilen  (6 Dateien)
├── middleware/         ~400 Zeilen  (5 Dateien)
├── database/           ~600 Zeilen  (6 Dateien)
├── config/             ~200 Zeilen  (5 Dateien)
└── utils/              ~300 Zeilen  (4 Dateien)
```

---

## 🔧 Wichtige Funktionen nach Modul

| Funktion | Modul | Beschreibung |
|----------|-------|--------------|
| Login/Register | `auth.routes.js` | Benutzer-Authentifizierung |
| Rechnungen erstellen | `invoices/outgoing.routes.js` | Mit PDF-Generierung |
| Bank-Sync | `banking/finapi.routes.js` | FinAPI Integration |
| KI-Abgleich | `banking/reconcile.routes.js` | Automatischer Rechnungs-Match |
| OCR-Scan | `analyze.routes.js` | Dokumente analysieren |
| E-Mail abrufen | `emails/sync.routes.js` | IMAP Multi-Folder |
| Archiv-Sync | `services/archive-sync.js` | Automatische Synchronisation |
| PDF-Lohnzettel | `employee-pdf.routes.js` | Puppeteer/Chromium |
| Chat-Assistent | `assistant.routes.js` | KI-Bibliothekar |

---

*Dokumentation generiert am: 2026-02-05*
*Luna ERP Version: Build 93+*
