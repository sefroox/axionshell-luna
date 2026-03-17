# AxionShell ERP

Vollständige ERP-Lösung mit React Frontend, Node.js Backend und nativer Desktop-App.

## 🎯 Plattformen

| Plattform | Status | Beschreibung |
|-----------|--------|--------------|
| 🌐 **Web-App** | ✅ Fertig | Im Browser über URL |
| 🖥️ **Windows Desktop** | ✅ Fertig | Native .exe Anwendung |
| 📱 **Mobile (PWA)** | 🔜 Geplant | Progressive Web App |

## 🖥️ Desktop-App (NEU!)

Native Windows-Anwendung die sich mit deinem Server verbindet:

```
desktop/
├── src/
│   ├── main.js          # Electron Hauptprozess
│   └── pages/setup.html # Server-Verbindung
├── icons/               # App-Icons
├── build.bat            # Windows Build
└── README.md            # Ausführliche Anleitung
```

### Desktop-App bauen

```bash
cd desktop
npm install
npm run build:win    # → releases/AxionShell-Setup-1.0.0.exe
```

Siehe `desktop/README.md` für Details.

---

## 🖥️ Windows Kompatibilität (Server)

✅ **Vollständig Windows-kompatibel!** Keine Python oder Build-Tools nötig!

Voraussetzungen:
- **Node.js 18+** von https://nodejs.org/ (LTS Version empfohlen)

Das war's! Einfach `start.bat` doppelklicken.

## 📁 Projektstruktur

```
firmenapp/
├── backend/                 # Express.js Backend
│   ├── server.js           # Hauptserver mit allen API-Routes
│   ├── package.json        # Dependencies
│   ├── .env.example        # Umgebungsvariablen Vorlage
│   ├── data/               # JSON Datenbank
│   └── uploads/            # Hochgeladene Dateien
│
├── frontend/               # React/Vite Frontend
│   ├── components/         # UI Komponenten
│   ├── services/           # API Service
│   ├── index.html
│   └── package.json
│
├── desktop/                # 🆕 Electron Desktop-App
│   ├── src/
│   │   ├── main.js        # Electron Hauptprozess
│   │   ├── preload.js     # Sichere IPC-Brücke
│   │   └── pages/         # Setup-Seite
│   ├── icons/             # App-Icons
│   ├── build.bat          # Windows Build-Script
│   └── package.json       # Electron Config
│
├── releases/               # 🆕 Fertige Installer
│   └── AxionShell-Setup-x.x.x.exe
│
├── start.sh               # Startskript (Linux/Mac)
├── start.bat              # Startskript (Windows)
└── docker-compose.yml     # Docker Konfiguration
```

## 🚀 Schnellstart

### Option 1: Manuell starten

**Backend starten:**
```bash
cd backend
cp .env.example .env        # Konfiguration anpassen
npm install
npm start
```
Backend läuft auf: http://localhost:3001

**Frontend starten:**
```bash
cd frontend
cp .env.example .env        # Optional: API URL anpassen
npm install
npm run dev
```
Frontend läuft auf: http://localhost:5173

### Option 2: Mit Startskript

**Linux/Mac:**
```bash
chmod +x start.sh
./start.sh
```

**Windows:**
```cmd
start.bat
```

### Option 3: Mit Docker

```bash
sudo docker compose up -d --build
```

## 🔑 Login

Nach dem ersten Start:
- **Benutzername:** admin
- **Passwort:** 9747597b

## 📦 API Endpoints

### Authentifizierung
- `POST /api/auth/login` - Login

### Module
| Modul | Endpoints |
|-------|-----------|
| Kontakte | `/api/contacts` |
| Projekte | `/api/projects` |
| Eingangsrechnungen | `/api/invoices/incoming` |
| Ausgangsrechnungen | `/api/invoices/outgoing` |
| Angebote | `/api/offers` |
| Aufträge | `/api/orders` |
| Darlehen | `/api/loans` |
| Bankkonten | `/api/bank/accounts` |
| Transaktionen | `/api/bank/transactions` |
| Aufgaben | `/api/tasks` |
| Kategorien | `/api/categories` |
| Leistungskatalog | `/api/services` |
| E-Mails | `/api/emails` |
| Benutzer | `/api/users` |
| Einstellungen | `/api/settings` |

### File Upload
- `POST /api/upload/:type` - Einzelne Datei hochladen
- `POST /api/upload/:type/multiple` - Mehrere Dateien hochladen
- `DELETE /api/upload` - Datei löschen

Upload-Typen: `eingangsrechnungen`, `ausgangsrechnungen`, `angebote`, `auftraege`, `projekte`, `kontakte`, `darlehen`, `sonstiges`

## 🗄️ Datenbank & Echtzeit-Synchronisation

Die App verwendet **JSON-Dateien** als Datenbank - keine Python/Build-Tools nötig!

**Datenbankordner:** `backend/data/`

```
data/
├── users.json              # Benutzer
├── contacts.json           # Kontakte
├── projects.json           # Projekte
├── invoices_incoming.json  # Eingangsrechnungen
├── invoices_outgoing.json  # Ausgangsrechnungen
├── offers.json             # Angebote
├── orders.json             # Aufträge
├── loans.json              # Darlehen
├── tasks.json              # Aufgaben
├── settings.json           # Firmeneinstellungen
└── sequences.json          # Nummernkreise
```

### ⚡ Echtzeit-Synchronisation (WebSocket)

Die App synchronisiert sich **automatisch in Echtzeit** über alle Geräte:

- **WebSocket-Verbindung** für sofortige Updates
- Änderungen auf Gerät A erscheinen **sofort** auf Gerät B
- Verbindungsstatus wird in der App angezeigt
- Fallback auf HTTP falls WebSocket nicht verfügbar

**Technische Details:**
- Socket.IO für bidirektionale Kommunikation
- Jede Datenänderung wird an alle verbundenen Clients gebroadcastet
- Offline-Änderungen werden beim Reconnect synchronisiert
- Konfliktauflösung: Last-Write-Wins

### API Endpoints:

| Typ | Endpoint | Beschreibung |
|-----|----------|--------------|
| HTTP | `GET /api/data` | Alle Daten laden |
| HTTP | `POST /api/data` | Alle Daten speichern |
| WebSocket | `request_full_sync` | Vollständige Synchronisation anfordern |
| WebSocket | `data_change` | Einzelne Änderung senden |
| WebSocket | `data_updated` | Update von anderem Client empfangen |
| WebSocket | `full_sync` | Komplette Daten empfangen |

### Backup erstellen:
```bash
# Linux/Mac
cp backend/data/firmenapp.db backup_$(date +%Y%m%d).db

# Windows (CMD)
copy backend\data\firmenapp.db backup_%date:~-4%%date:~3,2%%date:~0,2%.db
```

## 🔧 Konfiguration

### Backend (.env)
```env
PORT=3001
JWT_SECRET=dein-geheimer-schluessel-hier
GEMINI_API_KEY=dein-gemini-api-key

# Für Cloud-Deployment (optional):
CORS_ORIGIN=https://meine-domain.com
```

### Frontend (.env)
```env
VITE_API_URL=http://localhost:3001/api
VITE_SOCKET_URL=http://localhost:3001
```

## ☁️ Cloud-Deployment

Die App erkennt automatisch, ob sie lokal oder in der Cloud läuft:

### Option 1: Cloudflare Tunnel (Empfohlen)

1. **Cloudflare Tunnel installieren:**
   ```bash
   # Windows
   winget install cloudflare.cloudflared
   
   # Linux
   wget https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64
   ```

2. **Tunnel starten:**
   ```bash
   cloudflared tunnel --url http://localhost:3001
   ```

3. Die App erkennt automatisch die Cloud-Domain!

### Option 2: VPS/Server Deployment

1. **Server vorbereiten:**
   ```bash
   # Node.js installieren
   curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
   sudo apt install -y nodejs
   
   # App hochladen und starten
   cd /opt/firmenapp
   npm install
   npm start
   ```

2. **Nginx Reverse Proxy:**
   ```nginx
   server {
       listen 80;
       server_name meine-domain.com;
       
       location / {
           proxy_pass http://localhost:3001;
           proxy_http_version 1.1;
           proxy_set_header Upgrade $http_upgrade;
           proxy_set_header Connection 'upgrade';
           proxy_set_header Host $host;
       }
   }
   ```

3. **SSL mit Let's Encrypt:**
   ```bash
   sudo certbot --nginx -d meine-domain.com
   ```

### Option 3: Docker auf Cloud-Server

```bash
docker-compose up -d
```

### Wichtige Hinweise für Cloud-Deployment:

- **URLs werden automatisch erkannt** - keine manuelle Konfiguration nötig
- Bei HTTPS wird automatisch WSS für WebSocket verwendet
- Daten werden in `backend/data/` gespeichert (für Backup sichern!)
- Uploads in `backend/uploads/` (ebenfalls sichern!)

## 📱 Module

- **Dashboard** - Übersicht & Statistiken
- **Kontakte** - Kunden & Lieferanten verwalten
- **Projekte / Bauakte** - Kostenstellen & Bautagebuch
- **Angebote & Aufträge** - Angebotserstellung & Auftragsverwaltung
- **Darlehen & Kredite** - Kreditverwaltung mit Tilgungsplänen
- **Banking & Finanzen** - Bankkonten & Transaktionen
- **KI-Posteingang** - E-Mail-Verarbeitung mit KI
- **Eingangsrechnungen** - Rechnungserfassung & Freigabe
- **Ausgangsrechnungen** - Rechnungserstellung (AT-konform)
- **Buchhaltung / KSt** - Kostenstellenauswertung
- **Steuerberater** - Export für Steuerberater
- **Aufgaben** - Aufgabenverwaltung
- **System & Einstellungen** - Benutzerverwaltung & Konfiguration

## 🇦🇹 Österreich-Compliance

- Fortlaufende Rechnungsnummern
- 10% / 20% USt-Sätze
- UID-Validierung
- Österreichische Adressformate

## 📝 Lizenz

Proprietär - Alle Rechte vorbehalten.

---

Entwickelt für Immobilienverwaltung in Österreich 🏠
