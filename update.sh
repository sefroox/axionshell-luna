#!/bin/bash

# ============================================
# AxionShell ERP - Intelligentes Update Script
# ============================================
# Dieses Script aktualisiert die App OHNE Datenverlust
# 
# Verwendung:
#   1. Neues ZIP hochladen (z.B. firmenapp-build12.zip)
#   2. ./update.sh firmenapp-build12.zip
# ============================================

set -e

# Farben
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Konfiguration
APP_DIR="$(cd "$(dirname "$0")" && pwd)"
DATA_DIRS=("data" "uploads" "whatsapp-auth" "releases")
BACKUP_DIR="$APP_DIR/../firmenapp-backups"
TIMESTAMP=$(date +%Y%m%d_%H%M%S)

echo -e "${BLUE}========================================${NC}"
echo -e "${BLUE}  AxionShell ERP - Update Script${NC}"
echo -e "${BLUE}========================================${NC}"
echo ""

# Prüfe ob ZIP angegeben
if [ -z "$1" ]; then
    echo -e "${YELLOW}Verwendung: ./update.sh <update.zip>${NC}"
    echo ""
    echo "Beispiel:"
    echo "  ./update.sh firmenapp-build12.zip"
    echo ""
    echo -e "${BLUE}Oder manuell:${NC}"
    echo "  1. ./update.sh --backup-only    (nur Backup erstellen)"
    echo "  2. ZIP manuell entpacken"
    echo "  3. ./update.sh --restore-data   (Daten wiederherstellen)"
    exit 1
fi

# ============================================
# FUNKTION: Backup erstellen
# ============================================
create_backup() {
    echo -e "${BLUE}[1/4] Erstelle Backup...${NC}"
    
    mkdir -p "$BACKUP_DIR"
    BACKUP_PATH="$BACKUP_DIR/backup_$TIMESTAMP"
    mkdir -p "$BACKUP_PATH"
    
    for dir in "${DATA_DIRS[@]}"; do
        if [ -d "$APP_DIR/$dir" ]; then
            echo "  📦 Sichere $dir..."
            cp -r "$APP_DIR/$dir" "$BACKUP_PATH/"
        fi
    done
    
    # Auch .env sichern
    if [ -f "$APP_DIR/.env" ]; then
        cp "$APP_DIR/.env" "$BACKUP_PATH/"
    fi
    
    echo -e "${GREEN}  ✅ Backup erstellt: $BACKUP_PATH${NC}"
}

# ============================================
# FUNKTION: Nur Backup (--backup-only)
# ============================================
if [ "$1" == "--backup-only" ]; then
    create_backup
    echo ""
    echo -e "${GREEN}Backup abgeschlossen!${NC}"
    echo "Pfad: $BACKUP_PATH"
    exit 0
fi

# ============================================
# FUNKTION: Daten wiederherstellen (--restore-data)
# ============================================
if [ "$1" == "--restore-data" ]; then
    echo -e "${BLUE}Suche neuestes Backup...${NC}"
    
    LATEST_BACKUP=$(ls -td "$BACKUP_DIR"/backup_* 2>/dev/null | head -1)
    
    if [ -z "$LATEST_BACKUP" ]; then
        echo -e "${RED}❌ Kein Backup gefunden in $BACKUP_DIR${NC}"
        exit 1
    fi
    
    echo "  Gefunden: $LATEST_BACKUP"
    
    for dir in "${DATA_DIRS[@]}"; do
        if [ -d "$LATEST_BACKUP/$dir" ]; then
            echo "  📥 Stelle $dir wieder her..."
            rm -rf "$APP_DIR/$dir"
            cp -r "$LATEST_BACKUP/$dir" "$APP_DIR/"
        fi
    done
    
    if [ -f "$LATEST_BACKUP/.env" ]; then
        cp "$LATEST_BACKUP/.env" "$APP_DIR/"
    fi
    
    echo -e "${GREEN}✅ Daten wiederhergestellt!${NC}"
    exit 0
fi

# ============================================
# HAUPT-UPDATE PROZESS
# ============================================

ZIP_FILE="$1"

# Prüfe ob ZIP existiert
if [ ! -f "$ZIP_FILE" ]; then
    echo -e "${RED}❌ Datei nicht gefunden: $ZIP_FILE${NC}"
    exit 1
fi

echo -e "${YELLOW}Update von: $ZIP_FILE${NC}"
echo ""

# 1. Backup erstellen
create_backup

# 2. Container stoppen
echo -e "${BLUE}[2/4] Stoppe Container...${NC}"
cd "$APP_DIR"
docker compose down 2>/dev/null || docker-compose down 2>/dev/null || true
echo -e "${GREEN}  ✅ Container gestoppt${NC}"

# 3. Daten temporär sichern
echo -e "${BLUE}[3/4] Sichere Daten temporär...${NC}"
TEMP_DATA="/tmp/firmenapp_data_$TIMESTAMP"
mkdir -p "$TEMP_DATA"

for dir in "${DATA_DIRS[@]}"; do
    if [ -d "$APP_DIR/$dir" ]; then
        mv "$APP_DIR/$dir" "$TEMP_DATA/"
    fi
done

# .env auch sichern
if [ -f "$APP_DIR/.env" ]; then
    cp "$APP_DIR/.env" "$TEMP_DATA/"
fi

echo -e "${GREEN}  ✅ Daten gesichert${NC}"

# 4. ZIP entpacken
echo -e "${BLUE}[4/4] Entpacke Update...${NC}"

# Finde heraus ob ZIP einen Unterordner hat
FIRST_ENTRY=$(unzip -l "$ZIP_FILE" | awk 'NR==4 {print $4}')
HAS_SUBDIR=false

if [[ "$FIRST_ENTRY" == *"/"* ]]; then
    SUBDIR=$(echo "$FIRST_ENTRY" | cut -d'/' -f1)
    if [ "$SUBDIR" == "firmenapp" ]; then
        HAS_SUBDIR=true
    fi
fi

# Entpacken
cd "$APP_DIR/.."
rm -rf "$APP_DIR"/*

if [ "$HAS_SUBDIR" = true ]; then
    # ZIP hat firmenapp/ Unterordner
    unzip -o "$ZIP_FILE" -d "$APP_DIR/.."
    # Falls nötig, verschiebe Inhalt
    if [ -d "$APP_DIR/../firmenapp" ] && [ "$APP_DIR" != "$APP_DIR/../firmenapp" ]; then
        mv "$APP_DIR/../firmenapp"/* "$APP_DIR/" 2>/dev/null || true
        rmdir "$APP_DIR/../firmenapp" 2>/dev/null || true
    fi
else
    # ZIP hat keinen Unterordner
    unzip -o "$ZIP_FILE" -d "$APP_DIR"
fi

echo -e "${GREEN}  ✅ Update entpackt${NC}"

# 5. Daten wiederherstellen
echo -e "${BLUE}[5/5] Stelle Daten wieder her...${NC}"

for dir in "${DATA_DIRS[@]}"; do
    if [ -d "$TEMP_DATA/$dir" ]; then
        rm -rf "$APP_DIR/$dir"
        mv "$TEMP_DATA/$dir" "$APP_DIR/"
        echo "  📥 $dir wiederhergestellt"
    fi
done

# .env wiederherstellen
if [ -f "$TEMP_DATA/.env" ]; then
    cp "$TEMP_DATA/.env" "$APP_DIR/"
fi

# Aufräumen
rm -rf "$TEMP_DATA"

echo -e "${GREEN}  ✅ Daten wiederhergestellt${NC}"

# 6. Container neu starten
echo ""
echo -e "${BLUE}Starte Container neu...${NC}"
cd "$APP_DIR"
docker compose up -d --build 2>/dev/null || docker-compose up -d --build 2>/dev/null

echo ""
echo -e "${GREEN}========================================${NC}"
echo -e "${GREEN}  ✅ Update erfolgreich!${NC}"
echo -e "${GREEN}========================================${NC}"
echo ""
echo "Backup gespeichert unter:"
echo "  $BACKUP_PATH"
echo ""
echo "App erreichbar unter:"
echo "  Lokal:  http://localhost:8080"
echo "  Extern: https://app.bb-asset.net"
echo ""

# Alte Backups aufräumen (behalte letzte 5)
echo -e "${BLUE}Räume alte Backups auf (behalte letzte 5)...${NC}"
cd "$BACKUP_DIR"
ls -td backup_* 2>/dev/null | tail -n +6 | xargs rm -rf 2>/dev/null || true
echo -e "${GREEN}✅ Fertig!${NC}"
