@echo off
title Cost Report Assistant

cd /d "%~dp0"

where node >nul 2>&1
if %errorlevel% neq 0 (
    echo ERROR: Node.js not found. Please install Node.js 18+ from https://nodejs.org
    pause
    exit /b
)

if not exist "server\node_modules" (
    echo Installing server dependencies, please wait...
    cd server && npm install && cd ..
)
if not exist "client\node_modules" (
    echo Installing client dependencies, please wait...
    cd client && npm install && cd ..
)

echo Starting backend server...
start "Backend-3001" cmd /k "cd /d "%~dp0server" && npx tsx src/index.ts"
timeout /t 3 /nobreak >nul

echo Starting frontend...
start "Frontend-5173" cmd /k "cd /d "%~dp0client" && npx vite"
timeout /t 4 /nobreak >nul

echo Opening browser...
start http://localhost:5173

echo.
echo Done! Open http://localhost:5173 in your browser.
echo Keep the two black windows open (they run the servers).
echo.
pause
