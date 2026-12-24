@echo off
setlocal EnableExtensions
cd /d "%~dp0"
title Windows Tweaker - EXE Builder

 echo.
 echo  ==========================================
 echo        WINDOWS TWEAKER - EXE BUILDER
 echo  ==========================================
 echo.

where node >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Node.js was not found.
    echo Install the current Node.js LTS version from:
    echo https://nodejs.org/
    echo Then double-click this file again.
    echo.
    pause
    exit /b 1
)

where npm >nul 2>nul
if errorlevel 1 (
    echo [ERROR] npm was not found. Reinstall Node.js LTS and try again.
    echo.
    pause
    exit /b 1
)

echo [1/2] Installing the app build dependencies...
call npm ci --no-audit --no-fund
if errorlevel 1 goto :failed

echo.
echo [2/2] Building the Windows installer and portable EXE...
call npm run dist
if errorlevel 1 goto :failed

echo.
echo  ==========================================
echo       BUILD COMPLETED SUCCESSFULLY
 echo  ==========================================
echo.
echo Your Windows Tweaker EXE files are in:
echo %CD%\release
 echo.
if exist "%CD%\release" start "" explorer "%CD%\release"
pause
exit /b 0

:failed
echo.
echo [BUILD FAILED] The build did not complete.
echo Check the error messages above. No Windows system settings were changed.
echo.
pause
exit /b 1
