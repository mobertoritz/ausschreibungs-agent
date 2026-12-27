@echo off
chcp 65001 >nul
setlocal
title TGA-CAD einrichten
set "QUELLE=%~dp0TGA"
set "ZIEL=%APPDATA%\FreeCAD\v26-3\Mod\TGA"

if not exist "%QUELLE%\InitGui.py" (
  echo.
  echo  Bitte die ZIP-Datei zuerst entpacken: Rechtsklick, "Alle extrahieren".
  echo  Danach "TGA einrichten.cmd" im entpackten Ordner doppelklicken.
  goto ende
)
tasklist /fi "imagename eq freecad.exe" 2>nul | find /i "freecad.exe" >nul
if not errorlevel 1 (
  echo.
  echo  FreeCAD ist noch offen. Bitte speichern, FreeCAD schließen und noch einmal starten.
  goto ende
)
if not exist "%APPDATA%\FreeCAD\v26-3" (
  echo.
  echo  FreeCAD 26.3 wurde auf diesem PC noch nicht gefunden.
  echo  Bitte FreeCAD 26.3 installieren, einmal starten, schließen und dann hier weitermachen.
  goto ende
)

rem Nur der eigene Ordner "TGA" wird ersetzt. Projekte und Einstellungen liegen woanders.
robocopy "%QUELLE%" "%ZIEL%" /MIR /NFL /NDL /NJH /NJS /NP >nul
if errorlevel 8 (
  echo.
  echo  Das Kopieren hat nicht geklappt. Bitte den Ordner "TGA" von Hand hierhin kopieren:
  echo  %APPDATA%\FreeCAD\v26-3\Mod
  goto ende
)
echo.
echo  Fertig. Jetzt FreeCAD starten, es öffnet gleich den Bereich "TGA".
echo  Für die KI dort auf "KI-Zugang" klicken und den Zugangscode einfügen.

:ende
echo.
pause
