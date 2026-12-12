@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js nao foi encontrado.
  echo Instale a versao LTS em https://nodejs.org e abra este arquivo novamente.
  pause
  exit /b 1
)
echo Iniciando a loja...
node server.js
pause
