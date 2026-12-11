@echo off
chcp 65001 >nul
title Lendas de Eldoria - teste local
cd /d "%~dp0"

echo.
echo === Lendas de Eldoria - teste local ===
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js nao encontrado. Instale o Node.js 18 ou superior.
  pause
  exit /b 1
)

if not exist "server\node_modules\ws" (
  echo Instalando dependencias do servidor...
  pushd server
  call npm.cmd install --no-audit --no-fund
  popd
)

echo Iniciando o servidor multiplayer na porta 8000...
start "Servidor Lendas de Eldoria" cmd /k "cd /d %~dp0server && node js\main.js"

timeout /t 3 /nobreak >nul

echo Status do servidor:
powershell -NoProfile -Command "try {(Invoke-WebRequest -Uri 'http://localhost:8000/status' -UseBasicParsing -TimeoutSec 3).Content} catch { $_.Exception.Message }"
echo.

set "EXTID=befkcimelekghfdefifaihpolgnebefc"
echo Abrindo o jogo na extensao ja instalada no Chrome...
start "" "chrome-extension://%EXTID%/index.html"

echo.
echo Se a extensao ainda nao estiver instalada:
echo   1) Chrome -^> chrome://extensions
echo   2) Ative "Modo do desenvolvedor"
echo   3) "Carregar sem compactacao" -^> selecione a pasta:
echo      %~dp0extension
echo   4) Recarregue a aba do jogo apos alterar arquivos da extensao.
echo.
echo Servidor local: ws://localhost:8000
echo Para encerrar o servidor, feche a janela "Servidor Lendas de Eldoria".
echo.
pause
