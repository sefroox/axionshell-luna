#!/bin/bash

echo "╔════════════════════════════════════════════════════════╗"
echo "║     🏢 Kostenstellen-Firmenapp Starter                ║"
echo "╚════════════════════════════════════════════════════════╝"
echo ""

# Prüfen ob Node.js installiert ist
if ! command -v node &> /dev/null; then
    echo "❌ Node.js ist nicht installiert!"
    echo "   Bitte installiere Node.js von https://nodejs.org/"
    exit 1
fi

echo "✅ Node.js gefunden: $(node -v)"
echo ""

# Ins Projektverzeichnis wechseln
SCRIPT_DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"
cd "$SCRIPT_DIR"

# Backend Setup
echo "📦 Backend wird vorbereitet..."
cd backend

if [ ! -f ".env" ]; then
    cp .env.example .env 2>/dev/null || echo "PORT=3001" > .env
    echo "   ⚙️  .env Datei erstellt"
fi

if [ ! -d "node_modules" ]; then
    echo "   📥 Backend Dependencies werden installiert..."
    npm install
fi

echo "   🚀 Backend wird gestartet..."
npm start &
BACKEND_PID=$!
cd ..

# Kurz warten bis Backend bereit ist
sleep 3

# Frontend Setup
echo ""
echo "📦 Frontend wird vorbereitet..."
cd frontend

if [ ! -f ".env" ]; then
    cp .env.example .env 2>/dev/null || echo "VITE_API_URL=http://localhost:3001/api" > .env
    echo "   ⚙️  .env Datei erstellt"
fi

if [ ! -d "node_modules" ]; then
    echo "   📥 Frontend Dependencies werden installiert..."
    npm install
fi

echo "   🚀 Frontend wird gestartet..."
npm run dev &
FRONTEND_PID=$!
cd ..

echo ""
echo "╔════════════════════════════════════════════════════════╗"
echo "║  ✅ Beide Server gestartet!                           ║"
echo "║                                                        ║"
echo "║  📡 Backend:  http://localhost:3001                   ║"
echo "║  🌐 Frontend: http://localhost:5173                   ║"
echo "║                                                        ║"
echo "║  🔑 Login: admin / 9747597b                           ║"
echo "║                                                        ║"
echo "║  Drücke Ctrl+C zum Beenden                            ║"
echo "╚════════════════════════════════════════════════════════╝"

# Auf Beenden warten
trap "kill $BACKEND_PID $FRONTEND_PID 2>/dev/null; exit" SIGINT SIGTERM
wait
