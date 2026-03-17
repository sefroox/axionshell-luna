#!/bin/bash
# ============================================
# FIRMENAPP - Automatisches Backup Script
# ============================================
# Führt tägliches Backup von Daten und Uploads durch
#
# Installation als Cronjob:
# crontab -e
# 0 3 * * * /volume1/docker/firmenapp/backup.sh
# ============================================

# Konfiguration
BACKUP_DIR="/volume1/Backups/firmenapp"
APP_DIR="/volume1/docker/firmenapp"
DATE=$(date +%Y-%m-%d_%H-%M)
KEEP_DAYS=30

# Farben für Output
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m'

echo "============================================"
echo "🔄 FIRMENAPP BACKUP - $DATE"
echo "============================================"

# Backup-Verzeichnis erstellen
mkdir -p "$BACKUP_DIR"

# Backup erstellen
BACKUP_FILE="$BACKUP_DIR/firmenapp-backup-$DATE.tar.gz"

echo -e "${YELLOW}📦 Erstelle Backup...${NC}"

tar -czvf "$BACKUP_FILE" \
    -C "$APP_DIR" \
    data/ \
    uploads/ \
    .env \
    2>/dev/null

if [ $? -eq 0 ]; then
    SIZE=$(du -h "$BACKUP_FILE" | cut -f1)
    echo -e "${GREEN}✅ Backup erstellt: $BACKUP_FILE ($SIZE)${NC}"
else
    echo -e "${RED}❌ Backup fehlgeschlagen!${NC}"
    exit 1
fi

# Alte Backups löschen (älter als KEEP_DAYS Tage)
echo -e "${YELLOW}🧹 Lösche Backups älter als $KEEP_DAYS Tage...${NC}"
find "$BACKUP_DIR" -name "firmenapp-backup-*.tar.gz" -mtime +$KEEP_DAYS -delete

# Übersicht
echo ""
echo "📊 Backup-Übersicht:"
ls -lh "$BACKUP_DIR" | grep firmenapp-backup | tail -5

echo ""
echo -e "${GREEN}✅ Backup abgeschlossen!${NC}"
echo "============================================"
