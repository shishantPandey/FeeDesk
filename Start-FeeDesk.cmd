@echo off
setlocal
cd /d "%~dp0"
where node.exe >nul 2>&1
if errorlevel 1 goto missing
node --env-file-if-exists=.env -e "process.exit(Number(process.versions.node.split('.')[0])>=22 ? 0 : 1)"
if errorlevel 1 goto missing
if not exist .env copy /-Y .env.example .env >nul
node -e "require('mongodb');require('sharp')" >nul 2>&1
if errorlevel 1 (
  call npm.cmd ci
  if errorlevel 1 goto failed
)
call npm.cmd start
if errorlevel 1 goto failed
exit /b 0
:missing
echo Install a current Node.js 22 or newer release, then reopen this launcher.
:failed
pause
exit /b 1
