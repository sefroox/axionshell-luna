# 🏢 Firmenapp - Dokumentation

## Übersicht

Die **Firmenapp** ist eine webbasierte ERP-Lösung (Enterprise Resource Planning) für kleine und mittlere Unternehmen. Sie wurde speziell für den Einsatz auf einem UGREEN NAS oder ähnlichen Self-Hosted-Umgebungen entwickelt und bietet eine vollständige Firmenverwaltung mit KI-gestützter Dokumentenanalyse.

---

## 🎯 Hauptfunktionen

### 📊 Dashboard
- Übersicht über offene Rechnungen, Aufgaben und Finanzen
- Schnellzugriff auf alle Module
- Echtzeit-Synchronisation zwischen mehreren Geräten

### 👥 Kontaktverwaltung
- Kunden- und Lieferantendatenbank
- Kontakthistorie und Notizen
- Verknüpfung mit Rechnungen und Projekten

### 📁 Projektverwaltung
- Projektanlage mit Budget und Zeitrahmen
- Kostenstellen-Zuordnung
- Fortschrittsverfolgung

### 📥 Eingangsrechnungen (ER)
- **PDF-Upload** mit automatischer Speicherung
- **KI-Analyse** (Gemini Vision) extrahiert automatisch:
  - Lieferant / Rechnungssteller
  - Rechnungsnummer
  - Rechnungsdatum
  - Nettobetrag, MwSt., Bruttobetrag
  - IBAN und Zahlungsziel
- **Auto-Umbenennung** der PDFs: `{Datum}_{Lieferant}_{Rechnungsnummer}.pdf`
- Freigabe-Workflow mit digitalem Stempel
- Kategorisierung und Kostenstellen-Zuordnung

### 📤 Ausgangsrechnungen (AR)
- Rechnungserstellung mit Positionen
- Automatische Rechnungsnummern
- PDF-Generierung
- Kundenzuordnung

### 📋 Angebote & Aufträge
- Angebotserstellung aus Servicekatalog
- Umwandlung Angebot → Auftrag → Rechnung
- Versionierung von Angeboten

### 💰 Darlehen
- Darlehensverwaltung mit Vertragsupload
- **KI-Analyse** extrahiert:
  - Darlehensbetrag
  - Zinssatz
  - Laufzeit
  - Tilgungsart
- Automatischer Tilgungsplan
- Vertragsvorlagen-Generator

### 🏦 Banking
- Bankkonten-Verwaltung
- Transaktionserfassung
- Kontostandübersicht

### ✅ Aufgaben
- To-Do-Listen mit Fälligkeiten
- Prioritäten und Kategorien
- Zuweisung an Benutzer

### ⚙️ Einstellungen
- Firmenstammdaten
- Logo-Upload
- Benutzer- und Rechteverwaltung
- KI-API-Konfiguration

---

## 🔧 Technische Architektur

### Stack

| Komponente | Technologie |
|------------|-------------|
| **Frontend** | React 18 + TypeScript + Vite |
| **Backend** | Node.js + Express.js |
| **Datenbank** | JSON-Dateien (File-based) |
| **Echtzeit** | Socket.IO (WebSocket) |
| **KI-Analyse** | Google Gemini Vision API |
| **Containerisierung** | Docker + Docker Compose |
| **Webserver** | nginx (Reverse Proxy) |

### Systemanforderungen

- Docker & Docker Compose
- 1 GB RAM (minimum)
- 10 GB Speicherplatz (für Dokumente)
- Netzwerkzugang für KI-Funktionen

---

## 📁 Dateistruktur

```
firmenapp/
├── docker-compose.yml      # Container-Orchestrierung
├── .env                    # Umgebungsvariablen (API Keys)
├── backend/
│   ├── server.js           # Express Backend
│   ├── Dockerfile
│   └── package.json
├── frontend/
│   ├── src/                # React Quellcode
│   ├── dist/               # Gebautes Frontend
│   ├── Dockerfile          # inkl. nginx Config
│   └── package.json
├── data/                   # 📦 Persistente JSON-Daten
│   ├── users.json
│   ├── contacts.json
│   ├── projects.json
│   ├── invoices_incoming.json
│   ├── invoices_outgoing.json
│   ├── loans.json
│   ├── bank_accounts.json
│   ├── transactions.json
│   ├── offers.json
│   ├── orders.json
│   ├── tasks.json
│   ├── categories.json
│   ├── services.json
│   ├── companies.json
│   └── settings.json
└── uploads/                # 📄 Hochgeladene Dateien
    ├── eingangsrechnungen/
    ├── ausgangsrechnungen/
    ├── darlehen/
    └── logos/
```

---

## 🔐 Sicherheit

### Authentifizierung
- JWT-basierte Authentifizierung
- Passwort-Hashing mit bcrypt
- Session-Management

### Standard-Login
- **Benutzer:** `admin`
- **Passwort:** `9747597b`

> ⚠️ **Wichtig:** Passwort nach dem ersten Login ändern!

### API-Schlüssel
Die Gemini API-Key wird in der `.env` Datei gespeichert und niemals an den Client übertragen.

---

## 🌐 Netzwerk-Ports

| Port | Dienst | Beschreibung |
|------|--------|--------------|
| **8080** | Frontend (nginx) | Web-Interface |
| **3001** | Backend (Node.js) | API & WebSocket |

### Interner Datenfluss

```
Browser (Port 8080)
    │
    ├── /              → nginx → React SPA
    ├── /api/*         → nginx → Backend:3001
    ├── /uploads/*     → nginx → Backend:3001
    └── /socket.io/*   → nginx → Backend:3001 (WebSocket)
```

---

## 🤖 KI-Integration (Gemini Vision)

### Funktionsweise

1. **Upload:** Benutzer lädt PDF/Bild hoch
2. **Konvertierung:** Backend wandelt PDF in Base64 um
3. **API-Call:** Anfrage an Google Gemini Vision API
4. **Extraktion:** KI analysiert Dokument und extrahiert Daten
5. **Rückgabe:** Strukturierte JSON-Daten ans Frontend
6. **Auto-Fill:** Formularfelder werden automatisch ausgefüllt

### Unterstützte Dokumenttypen
- PDF (mehrseitig)
- PNG, JPG, JPEG, WebP
- TIFF

### Extrahierte Felder (Eingangsrechnungen)
```json
{
  "invoiceNumber": "RE-2024-001",
  "invoiceDate": "2024-12-01",
  "supplier": "Lieferant GmbH",
  "netAmount": 1000.00,
  "taxAmount": 200.00,
  "grossAmount": 1200.00,
  "taxRate": 20,
  "iban": "AT12 3456 7890 1234 5678",
  "dueDate": "2024-12-31",
  "description": "Büromaterial"
}
```

---

## 💾 Datenpersistenz

### Speicher-Architektur

Die App verwendet eine **JSON-basierte Datenbank** für maximale Einfachheit und Portabilität:

- **Keine externe Datenbank nötig** (kein MySQL, PostgreSQL, MongoDB)
- **Einfaches Backup:** Ordner `data/` und `uploads/` sichern
- **Menschenlesbar:** JSON-Dateien können direkt eingesehen werden
- **Versionierbar:** Kann in Git eingecheckt werden

### Sync-Mechanismus

```
┌─────────────┐     HTTP POST      ┌─────────────┐
│   Browser   │ ─────────────────► │   Backend   │
│  (React)    │                    │  (Node.js)  │
└─────────────┘                    └──────┬──────┘
                                          │
                                          ▼
                                   ┌─────────────┐
                                   │  JSON Files │
                                   │  (data/*.json)
                                   └─────────────┘
```

1. **Laden:** Beim App-Start werden alle Daten via `GET /api/data` geladen
2. **Speichern:** Bei Änderungen wird nach 2 Sekunden `POST /api/data` aufgerufen
3. **Echtzeit:** WebSocket synchronisiert Änderungen zwischen mehreren Browsern

---

## 🚀 Installation & Deployment

### Voraussetzungen
```bash
# Docker installiert?
docker --version
docker compose version
```

### Schnellstart
```bash
# 1. In das Verzeichnis wechseln
cd /volume1/docker/firmenapp

# 2. Container starten
sudo docker compose up -d --build

# 3. Status prüfen
sudo docker compose ps

# 4. Logs ansehen
sudo docker compose logs -f backend
```

### Zugriff
- **Lokal:** http://localhost:8080
- **Netzwerk:** http://[NAS-IP]:8080
- **Tailscale:** http://[Tailscale-IP]:8080

---

## 🔄 Backup & Restore

### Backup erstellen
```bash
cd /volume1/docker/firmenapp
tar -czvf backup-$(date +%Y%m%d).tar.gz data/ uploads/
```

### Backup wiederherstellen
```bash
cd /volume1/docker/firmenapp
tar -xzvf backup-20241212.tar.gz
sudo docker compose restart
```

---

## 🐛 Troubleshooting

### Container läuft nicht
```bash
sudo docker compose logs backend
sudo docker compose logs frontend
```

### KI-Analyse funktioniert nicht
1. Prüfe ob API-Key gesetzt ist:
   ```bash
   cat .env | grep GEMINI
   ```
2. Prüfe Backend-Logs:
   ```bash
   sudo docker compose logs backend | grep -i gemini
   ```

### Daten werden nicht gespeichert
1. Prüfe Berechtigungen:
   ```bash
   ls -la data/
   ls -la uploads/
   ```
2. Prüfe ob Backend API erreichbar:
   ```bash
   curl http://localhost:8080/api/health
   ```

---

## 📞 Support

Bei Fragen oder Problemen:
- Backend-Logs prüfen: `sudo docker compose logs -f backend`
- Browser-Konsole prüfen: F12 → Console
- Netzwerk-Tab prüfen: F12 → Network

---

## 📝 Changelog

### Version 1.0.0 (Dezember 2024)
- ✅ Initiale Version
- ✅ Vollständige ERP-Funktionalität
- ✅ KI-gestützte Dokumentenanalyse
- ✅ Docker-Deployment für UGREEN NAS
- ✅ Echtzeit-Synchronisation
- ✅ Multi-User-Unterstützung

---

*Dokumentation erstellt am: Dezember 2024*
