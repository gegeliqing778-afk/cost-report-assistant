@echo off
title Stop Servers

echo Stopping servers...
taskkill /fi "windowtitle eq Backend-3001" /t /f >nul 2>&1
taskkill /fi "windowtitle eq Frontend-5173" /t /f >nul 2>&1

for /f "tokens=5" %%a in ('netstat -aon ^| findstr ":3001 "') do taskkill /pid %%a /f >nul 2>&1
for /f "tokens=5" %%a in ('netstat -aon ^| findstr ":5173 "') do taskkill /pid %%a /f >nul 2>&1

echo Servers stopped.
timeout /t 2 /nobreak >nul
