@echo off
rem Instalador de Nico Deck. Ejecuta el asistente con el Node.js oficial (firmado) incluido.
rem No modifica directivas de ejecucion ni protecciones de Windows.
chcp 65001 >nul
setlocal
title Instalador de Nico Deck
cd /d "%~dp0"

if not exist "payload\runtime\node.exe" goto incompleto
if not exist "payload\app\setup.js" goto incompleto

echo.
echo   Nico Deck - Asistente de instalacion
echo   ------------------------------------
echo   Abriendo el asistente...
echo.
"payload\runtime\node.exe" "payload\app\setup.js" --install %*
if errorlevel 1 (
  echo.
  echo   La instalacion no se completo. Consulta el registro en %TEMP%\nicodeck-setup.log
  pause
)
exit /b

:incompleto
echo.
echo   Faltan archivos del paquete.
echo   Haz clic derecho en el ZIP descargado, elige "Extraer todo..." y
echo   ejecuta "Instalar Nico Deck" desde la carpeta extraida.
echo.
pause
exit /b 1
