# 🚀 FIRMENAPP - Docker Installation auf UGREEN NAS

## Schnellstart (3 Schritte)

### 1. Dateien auf NAS kopieren
Kopiere den gesamten `firmenapp` Ordner auf deinen UGREEN NAS, z.B. nach:
```
/volume1/docker/firmenapp/
```

### 2. Terminal/SSH öffnen und zum Ordner wechseln
```bash
cd /volume1/docker/firmenapp
```

### 3. Docker starten
```bash
sudo docker compose up -d --build
```

**Fertig!** Die App ist erreichbar unter:
- **http://DEINE-NAS-IP:8080**
- Beispiel: http://192.168.1.100:8080

---

## 📋 Wichtige Befehle

### App starten
```bash
sudo docker compose up -d
```

### App stoppen
```bash
sudo docker compose down
```

### Logs anzeigen
```bash
sudo docker compose logs -f
```

### Nur Backend-Logs
```bash
sudo docker compose logs -f backend
```

### Neu bauen nach Updates
```bash
sudo docker compose down
sudo docker compose up -d --build
```

### Status prüfen
```bash
sudo docker compose ps
```

---

## 📁 Daten-Speicherort (ALLE PERSISTENT)

Nach dem ersten Start werden diese Ordner erstellt:

```
firmenapp/
├── data/                        # Datenbank (JSON-Dateien)
│   ├── users.json               # Benutzer & Admins
│   ├── companies.json           # Firmen/Mandanten
│   ├── settings.json            # Firmeneinstellungen
│   ├── contacts.json            # Kontakte (Kunden/Lieferanten)
│   ├── projects.json            # Projekte
│   ├── cost_centers.json        # Kostenstellen
│   ├── invoices_incoming.json   # Eingangsrechnungen
│   ├── invoices_outgoing.json   # Ausgangsrechnungen
│   ├── offers.json              # Angebote
│   ├── orders.json              # Aufträge
│   ├── loans.json               # Darlehen & Kredite
│   ├── bank_accounts.json       # Bankkonten
│   ├── transactions.json        # Bank-Transaktionen
│   ├── tasks.json               # Aufgaben
│   ├── categories.json          # Kategorien
│   ├── services.json            # Leistungskatalog
│   └── emails.json              # E-Mails (AI Inbox)
│
├── uploads/                     # Hochgeladene Dateien
│   ├── eingangsrechnungen/      # Eingangsrechnungen PDFs
│   ├── ausgangsrechnungen/      # Ausgangsrechnungen PDFs
│   ├── darlehen/                # Darlehens-/Kreditverträge
│   ├── angebote/                # Angebots-PDFs
│   ├── auftraege/               # Auftrags-PDFs
│   └── sonstiges/               # Sonstige Dokumente
```

**⚠️ Wichtig:** 
- Diese Ordner (`data/` und `uploads/`) regelmäßig sichern!
- Bei Updates NUR Sourcen ersetzen, NICHT diese Ordner löschen!

---

## ⚙️ Konfiguration anpassen

Bearbeite die `.env` Datei:

```bash
nano .env
```

Wichtige Einstellungen:
- `JWT_SECRET` - Sicherheitsschlüssel (unbedingt ändern!)
- `GEMINI_API_KEY` - Für KI-Rechnungsanalyse

---

## 🔧 Port ändern

Standard: Port 8080

Um z.B. Port 80 zu verwenden, ändere in `docker-compose.yml`:
```yaml
ports:
  - "80:80"   # statt "8080:80"
```

---

## 🔐 Login-Daten

**Admin-Zugang:**
- Benutzername: `admin`
- Passwort: `9747597b`

---

## 🔄 Updates installieren

1. Neue Dateien auf NAS kopieren (überschreiben)
2. Neu bauen:
```bash
sudo docker compose down
sudo docker compose up -d --build
```

Deine Daten in `data/` und `uploads/` bleiben erhalten!

---

## 🐛 Problemlösung

### Container startet nicht
```bash
sudo docker compose logs backend
sudo docker compose logs frontend
```

### Port bereits belegt
Anderen Port in `docker-compose.yml` verwenden.

### Keine Verbindung zum Backend
Prüfen ob beide Container laufen:
```bash
sudo docker compose ps
```

### Daten zurücksetzen (Vorsicht!)
```bash
sudo rm -rf data/ uploads/
sudo docker compose up -d
```

### Admin-Passwort vergessen
Lösche `data/users.json` und starte neu - dann wird der Standard-Admin neu erstellt.

---

## 🌐 Cloudflare Tunnel (Optional)

Für Zugriff von außen mit Cloudflare Tunnel:

1. Cloudflare Tunnel einrichten
2. Domain auf `localhost:8080` zeigen lassen
3. Die App erkennt automatisch die Domain

In den Tunnel-Settings:
- ✅ WebSockets aktivieren (für Echtzeit-Sync)

---

## 📱 Zugriff im Netzwerk

Die App ist von allen Geräten im gleichen Netzwerk erreichbar:
- PC: http://NAS-IP:8080
- Handy: http://NAS-IP:8080
- Tablet: http://NAS-IP:8080

Tipp: NAS-IP findest du in deinem Router oder mit `ip addr` auf dem NAS.

---

## 📄 Alle Funktionen (Persistent)

| Modul | Beschreibung | Dateien |
|-------|--------------|---------|
| **Benutzer** | Admin/Mitarbeiter anlegen | `users.json` |
| **Einstellungen** | Firmendaten, Logo, KI-Keys | `settings.json` |
| **Kontakte** | Kunden & Lieferanten | `contacts.json` |
| **Projekte** | Projektverwaltung | `projects.json` |
| **Kostenstellen** | Budget-Tracking | `cost_centers.json` |
| **Eingangsrechnungen** | KI-Analyse, PDF-Upload | `invoices_incoming.json` + PDFs |
| **Ausgangsrechnungen** | Erstellen, PDF-Export | `invoices_outgoing.json` + PDFs |
| **Angebote** | Angebotserstellung | `offers.json` |
| **Aufträge** | Auftragsverwaltung | `orders.json` |
| **Darlehen & Kredite** | Verträge, Tilgungspläne | `loans.json` + PDFs |
| **Banking** | Konten, Transaktionen | `bank_accounts.json`, `transactions.json` |
| **Aufgaben** | To-Do Listen | `tasks.json` |
| **Leistungskatalog** | Dienstleistungen/Produkte | `services.json` |

**Features:**
- ✅ **Echtzeit-Sync** - Alle Änderungen sofort auf allen Geräten
- ✅ **KI-Analyse** - Automatische Rechnungserkennung (Gemini Vision)
- ✅ **PDF-Stempel** - Freigabe-Stempel auf Originalrechnungen
- ✅ **Multi-User** - Mehrere Benutzer gleichzeitig
- ✅ **Cloudflare-Ready** - Funktioniert hinter Reverse Proxy
