#!/bin/bash
set -e

echo ""
echo "╔════════════════════════════════════════════════════════╗"
echo "║     🏢 Axion-Firmenverwaltung — SaaS Deployment        ║"
echo "║     Domain: my.axionshell.com                          ║"
echo "╚════════════════════════════════════════════════════════╝"
echo ""

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$SCRIPT_DIR"

if [ ! -f ".env" ]; then
    echo "❌ .env Datei nicht gefunden!"
    exit 1
fi

echo "📦 [1/5] Stoppe alte Container..."
docker compose down --remove-orphans 2>/dev/null || true
sleep 3

echo "🧹 [2/5] Räume alte Images auf..."
docker compose rm -f 2>/dev/null || true
docker image rm luna-modular-saas-firmenverwaltung-frontend luna-modular-saas-firmenverwaltung-backend 2>/dev/null || true
docker image rm $(docker images -q --filter "dangling=true") 2>/dev/null || true

echo "📁 [3/5] Erstelle Ordner..."
mkdir -p data uploads whatsapp-auth
chmod -R 755 data uploads 2>/dev/null || true

echo "🔐 [4/5] Prüfe Konfiguration..."
CURRENT_JWT=$(grep "^JWT_SECRET=" .env | cut -d'=' -f2)
if [ -z "$CURRENT_JWT" ] || [ "$CURRENT_JWT" = "HIER-EINEN-SICHEREN-SCHLUESSEL-EINTRAGEN" ]; then
    NEW_JWT=$(openssl rand -hex 32)
    if grep -q "^JWT_SECRET=" .env; then
        sed -i "s/^JWT_SECRET=.*/JWT_SECRET=$NEW_JWT/" .env
    else
        echo "JWT_SECRET=$NEW_JWT" >> .env
    fi
    echo "    ✅ JWT_SECRET automatisch generiert"
else
    echo "    ✅ JWT_SECRET vorhanden"
fi

FULL_CORS="https://my.axionshell.com,https://shop.axionshell.com,http://localhost:5173"
if grep -q "^CORS_ORIGIN=" .env; then
    sed -i "s|^CORS_ORIGIN=.*|CORS_ORIGIN=$FULL_CORS|" .env
else
    echo "CORS_ORIGIN=$FULL_CORS" >> .env
fi
echo "    ✅ CORS konfiguriert"

grep -q "^SAAS_HQ_API=" .env || echo "SAAS_HQ_API=https://zentrale.axionshell.com/api" >> .env
grep -q "^SAAS_HQ_APP_SLUG=" .env || echo "SAAS_HQ_APP_SLUG=luna-erp" >> .env
echo "    ✅ SaaS//HQ Integration konfiguriert"
echo "    ✅ Tunnel: Token in docker-compose.yml"

echo ""
echo "🔨 [5/5] Baue & starte Container..."
docker compose build --no-cache
docker compose up -d

echo ""
echo "⏳ Warte auf Health-Check..."
sleep 5

for i in {1..15}; do
    if docker compose exec -T saas-firmenverwaltung-backend wget -qO- http://localhost:3001/api/health > /dev/null 2>&1; then
        echo ""
        echo "╔════════════════════════════════════════════════════════╗"
        echo "║     ✅ Deployment erfolgreich!                         ║"
        echo "║                                                        ║"
        echo "║  🌐 App:   https://my.axionshell.com                   ║"
        echo "║  🔗 API:   https://my.axionshell.com/api               ║"
        echo "║                                                        ║"
        echo "║  KI-Keys:  Jeder Kunde trägt eigenen Key ein           ║"
        echo "║  Login:    Via Shop-Portal SSO oder direkt              ║"
        echo "║                                                        ║"
        echo "║  Logs:     docker compose logs -f                      ║"
        echo "║  Stop:     docker compose down                         ║"
        echo "╚════════════════════════════════════════════════════════╝"
        echo ""
        exit 0
    fi
    echo "    Versuch $i/15..."
    sleep 3
done

echo ""
echo "⚠️  Health-Check nicht bestanden. Prüfe Logs:"
echo "    docker compose logs saas-firmenverwaltung-backend"
echo ""
