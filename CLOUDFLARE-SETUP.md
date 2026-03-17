# 🔐 Cloudflare Tunnel & Zero Trust Setup

## Übersicht

Diese Anleitung beschreibt wie du die Firmenapp sicher über `https://app.bb-asset.net` erreichbar machst.

```
Internet → Cloudflare (SSL + DDoS-Schutz) → Zero Trust → NAS → App
```

---

## Schritt 1: Cloudflare Tunnel erstellen

### 1.1 Zero Trust Dashboard öffnen

1. Gehe zu: **https://one.dash.cloudflare.com**
2. Links im Menü: **Networks** → **Tunnels**
3. Klick auf **Create a tunnel**

### 1.2 Tunnel konfigurieren

1. **Tunnel type:** Cloudflared ✓
2. **Tunnel name:** `firmenapp` (oder `bb-asset-app`)
3. Klick **Save tunnel**

### 1.3 Token kopieren

Nach dem Erstellen siehst du einen Befehl wie:
```
cloudflared tunnel --token eyJhIjoiNGU...
```

**Kopiere NUR den Token** (der lange String nach `--token`)

### 1.4 Token in .env eintragen

Auf dem NAS:
```bash
cd /volume1/docker/firmenapp
nano .env
```

Ersetze:
```
CLOUDFLARE_TUNNEL_TOKEN=HIER_DEIN_TOKEN_EINFÜGEN
```

Mit deinem Token:
```
CLOUDFLARE_TUNNEL_TOKEN=eyJhIjoiNGU...dein-echter-token...
```

Speichern: `Ctrl+X` → `Y` → `Enter`

---

## Schritt 2: Public Hostname hinzufügen

### 2.1 Hostname konfigurieren

Zurück im Cloudflare Dashboard (der Tunnel-Seite):

1. Klick auf **Public Hostname** Tab
2. Klick **Add a public hostname**

### 2.2 Einstellungen

| Feld | Wert |
|------|------|
| **Subdomain** | `app` |
| **Domain** | `bb-asset.net` |
| **Type** | `HTTP` |
| **URL** | `firmenapp-frontend:80` |

> ⚠️ Wichtig: `firmenapp-frontend` ist der Container-Name, NICHT localhost!

3. Klick **Save hostname**

---

## Schritt 3: Container starten

```bash
cd /volume1/docker/firmenapp

# Alte Container stoppen
sudo docker compose down

# Neu starten mit Tunnel
sudo docker compose up -d --build

# Status prüfen
sudo docker compose ps
```

Alle 3 Container sollten laufen:
- `firmenapp-backend` (healthy)
- `firmenapp-frontend`
- `firmenapp-tunnel`

### Tunnel-Logs prüfen:
```bash
sudo docker compose logs cloudflared
```

Sollte zeigen:
```
INF Connection registered connIndex=0
INF Connection registered connIndex=1
```

---

## Schritt 4: Testen

Öffne im Browser:
```
https://app.bb-asset.net
```

✅ Du solltest die Login-Seite sehen!

---

## Schritt 5: Zero Trust Access (Optional aber empfohlen)

Fügt eine **zusätzliche Sicherheitsschicht** hinzu - Benutzer müssen sich erst bei Cloudflare authentifizieren, bevor sie die App sehen.

### 5.1 Access Application erstellen

1. Cloudflare Dashboard: **Access** → **Applications**
2. Klick **Add an application**
3. Wähle **Self-hosted**

### 5.2 Application konfigurieren

| Feld | Wert |
|------|------|
| **Application name** | `Firmenapp` |
| **Session Duration** | `24 hours` |
| **Subdomain** | `app` |
| **Domain** | `bb-asset.net` |

### 5.3 Policy erstellen

1. **Policy name:** `Mitarbeiter-Zugang`
2. **Action:** `Allow`
3. **Include:** 
   - Selector: `Emails`
   - Value: `deine-email@domain.com`
   
   Oder für mehrere:
   - Selector: `Emails ending in`
   - Value: `@bb-asset.net`

4. Klick **Save**

### 5.4 Ergebnis

Jetzt müssen Benutzer:
1. ✅ Cloudflare Login (E-Mail-Verifizierung)
2. ✅ App Login (admin / 9747597b)

**Doppelte Sicherheit!**

---

## 📋 Zusammenfassung

| Komponente | Status |
|------------|--------|
| Domain | `app.bb-asset.net` |
| SSL | ✅ Automatisch (Cloudflare) |
| DDoS-Schutz | ✅ Automatisch |
| Zero Trust | Optional (empfohlen) |
| Offene Ports | ❌ Keine nötig! |

---

## 🔧 Troubleshooting

### Tunnel verbindet nicht
```bash
sudo docker compose logs cloudflared
```
→ Prüfe ob Token korrekt in `.env`

### App nicht erreichbar
```bash
# Prüfe ob alle Container laufen
sudo docker compose ps

# Prüfe Backend
curl http://localhost:3001/api/health
```

### 502 Bad Gateway
→ Container-Name in Cloudflare prüfen: muss `firmenapp-frontend:80` sein

---

## 🔄 Updates

Bei App-Updates:
```bash
cd /volume1/docker/firmenapp
sudo docker compose down
# Neue Dateien einspielen...
sudo docker compose up -d --build
```

Der Tunnel verbindet sich automatisch neu.

---

*Anleitung für app.bb-asset.net - Dezember 2024*
