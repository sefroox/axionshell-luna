# AxionShell ERP - Update-Anleitung

## Schnell-Update (empfohlen)

```bash
# 1. Neue ZIP-Datei auf NAS hochladen
# 2. Update-Script ausführen:
./update.sh firmenapp-build12.zip
```

Das Script macht automatisch:
- ✅ Backup aller Daten
- ✅ Container stoppen
- ✅ Code aktualisieren
- ✅ Daten wiederherstellen
- ✅ Container neu starten

---

## Manuelles Update

Falls das Script nicht funktioniert:

```bash
# 1. Backup manuell erstellen
cp -r data ../data_backup
cp -r uploads ../uploads_backup
cp .env ../.env_backup

# 2. Container stoppen
sudo docker compose down

# 3. Neuen Code entpacken (ACHTUNG: überschreibt data!)
unzip -o firmenapp-build12.zip

# 4. Daten wiederherstellen
cp -r ../data_backup/* data/
cp -r ../uploads_backup/* uploads/
cp ../.env_backup .env

# 5. Neu starten
sudo docker compose up -d --build
```

---

## Backup-Verzeichnis

Alle Backups werden gespeichert unter:
```
/volume1/Meine App Hostings/Firmenverwaltungsapp/firmenapp-backups/
```

Struktur:
```
firmenapp-backups/
├── backup_20250101_120000/     # Vollständiges Backup
│   ├── data/
│   ├── uploads/
│   └── .env
├── deploy_20250101_130000/     # Auto-Backup vom Deploy
└── quick_20250101_140000/      # Schnell-Backup
```

---

## Wichtige Dateien (nicht überschreiben!)

| Ordner/Datei | Inhalt |
|--------------|--------|
| `data/` | Alle JSON-Datenbanken (Rechnungen, Kontakte, etc.) |
| `uploads/` | Hochgeladene Dokumente |
| `whatsapp-auth/` | WhatsApp Session |
| `.env` | API-Keys und Konfiguration |

---

## Notfall-Wiederherstellung

```bash
# Neuestes Backup finden
ls -la ../firmenapp-backups/

# Daten aus Backup wiederherstellen
./update.sh --restore-data

# Oder manuell:
cp -r ../firmenapp-backups/backup_XXXXXXXX/data/* data/
```

---

## Tipps

1. **Vor jedem Update**: Das Script macht automatisch Backups, aber ein manuelles Backup schadet nie
2. **Nach dem Update**: Teste ob die App funktioniert
3. **Bei Problemen**: Daten aus Backup wiederherstellen mit `./update.sh --restore-data`
