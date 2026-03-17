@echo off
chcp 65001 >nul
echo ╔════════════════════════════════════════════════════════╗
echo ║     🏢 Kostenstellen-Firmenapp Starter                ║
echo ╚════════════════════════════════════════════════════════╝
echo.

:: Prüfen ob Node.js installiert ist
where node >nul 2>nul
if %errorlevel% neq 0 (
    echo ❌ Node.js ist nicht installiert!
    echo    Bitte installiere Node.js von https://nodejs.org/
    pause
    exit /b 1
)

for /f "tokens=*" %%i in ('node -v') do echo ✅ Node.js gefunden: %%i
echo.

:: Backend Setup
echo 📦 Backend wird vorbereitet...
cd backend

:: .env sollte bereits vorhanden sein (mit API Key)
if not exist ".env" (
    echo    ⚠️  Keine .env gefunden - erstelle aus .env.example
    if exist ".env.example" (
        copy .env.example .env >nul
    ) else (
        echo PORT=3001 > .env
        echo JWT_SECRET=mein-super-geheimer-schluessel >> .env
        echo GEMINI_API_KEY=AIzaSyAdP30lbixE6SyGU1PuhQDwtFRQBdJF2H4 >> .env
    )
)

:: Falls node_modules kaputt ist, löschen und neu installieren
if exist "node_modules\better-sqlite3" (
    echo    🧹 Alte node_modules werden bereinigt...
    rmdir /s /q node_modules 2>nul
)

if not exist "node_modules" (
    echo    📥 Backend Dependencies werden installiert...
    call npm install
)

echo    🚀 Backend wird gestartet...
start "Backend" cmd /c "npm start"
cd ..

:: Kurz warten
timeout /t 3 /nobreak >nul

:: Frontend Setup
echo.
echo 📦 Frontend wird vorbereitet...
cd frontend

if not exist ".env" (
    if exist ".env.example" (
        copy .env.example .env >nul
    ) else (
        echo VITE_API_URL=http://localhost:3001/api > .env
        echo VITE_SOCKET_URL=http://localhost:3001 >> .env
    )
    echo    ⚙️  .env Datei erstellt
)

if not exist "node_modules" (
    echo    📥 Frontend Dependencies werden installiert...
    call npm install
)

echo    🚀 Frontend wird gestartet...
start "Frontend" cmd /c "npm run dev"
cd ..

echo.
echo ╔════════════════════════════════════════════════════════╗
echo ║  ✅ Beide Server gestartet!                           ║
echo ║                                                        ║
echo ║  📡 Backend:  http://localhost:3001                   ║
echo ║  🌐 Frontend: http://localhost:5173                   ║
echo ║                                                        ║
echo ║  🔑 Login: admin / 9747597b                           ║
echo ║                                                        ║
echo ║  Schließe dieses Fenster NICHT!                       ║
echo ╚════════════════════════════════════════════════════════╝
echo.

:: Browser öffnen nach kurzer Verzögerung
timeout /t 5 /nobreak >nul
start http://localhost:5173

pause
