#!/bin/bash
# Startet FreeCAD im Container (ohne Bildschirm) mit der TGA-Erweiterung.
#   test/freecad.sh pruefen            → Prüfungen ohne Oberfläche (test/dokument.py)
#   test/freecad.sh zeichnen           → Werkzeuge mit Maus und Tasten bedienen (Bilder in /tmp/tga-bilder/)
#   test/freecad.sh heizlast           → Gebäude an den Auftragsmanager senden, Heizlast holen, Heizkörper auslegen, Räume einfärben, Heizkreisliste
#   test/freecad.sh direkt [grundriss|dreid] → Teile im Beispielhaus direkt anklicken und ziehen, beides oder nur eine Hälfte
#   test/freecad.sh hilfen             → Paket, Teilen, Kreuzen, Durchbruch, Schnitt, Einfärben, IFC, Raumbuch
#   test/freecad.sh ifc                → Haus als IFC ausgeben und wieder laden, Rückgängig, neue Fassung, Speichern, Öffnen
#   test/freecad.sh rohreladen [datei] → Rohre aus einer IFC- oder Revit-Datei laden, anklicken, ziehen, ändern, speichern, neue Fassung (ohne Datei: Beispielhaus)
#   test/freecad.sh durchlauf          → Beispielhaus von Anlegen bis Ausgabe, leere Zustände und Fehler
#   test/freecad.sh oeffnen            → gespeichertes Projekt mehrmals öffnen, Plan ist jedes Mal gezeichnet
#   test/freecad.sh gegenstaende       → jeden Entwässerungsgegenstand setzen, anschließen, in 3D, speichern
#   test/freecad.sh bauteile           → Teile anklicken, Fenster „Eigenschaften“, eigene Typen und Bauteile, Speichern
#   test/freecad.sh rohre              → Reiter „Rohre“, Darstellungsstile, Rohrarten, Fehlerfälle
#   test/freecad.sh verbinden [datei]  → „Automatisch verbinden“ mit Maus und Browser (Beispielhaus oder eigenes Projekt als JSON)
#   test/freecad.sh ganzeshaus [datei] → „Ganzes Haus“: Ablauf, Abbrechen, neu ab Schritt, Rückgängig, Speichern (TGA_KURZ=1: nur ein Durchlauf)
#   test/freecad.sh neues              → enge Stellen, Dämmung, Schlitze, Wärmepumpe, Ausdehnungsgefäße, Rohrschellen, Technik im Keller
#   test/freecad.sh skizze             → Handskizze: Foto laden, Lage, Vorschau, Übernehmen, Rückgängig, Speichern, Fehler (Claude nachgestellt)
#   test/freecad.sh gesamt [datei.rvt] → alles nacheinander im selben Projekt: Heizlast, Fußbodenheizung, Skizze, Eigenschaften, Speichern, Revit-Datei
#   test/freecad.sh ki                 → KI-Zugang als fremdes Büro eintragen und benutzen (Claude nachgestellt)
#   test/freecad.sh werkzeuge          → Werkzeugfenster, Umschalten auf Leisten, Tastenkürzel ohne Überschneidung
#   test/freecad.sh chat               → Chat, Gedächtnis und Spracheingabe bedienen (Claude nachgestellt, Ton aus Dateien)
#   test/freecad.sh fussboden [datei]  → Fußbodenheizung statt Heizkörpern per Chat, hin und zurück (Beispielhaus oder eigenes Projekt)
#   test/freecad.sh fenster <id> …     → Beispielhaus öffnen, Fenster <id> im Browser bedienbar machen.
#                                        Die Adresse steht danach in /tmp/tga-adressen.txt, z. B. für Playwright:
#                                        page.goto(adresse). Läuft, bis der Prozess beendet wird.
#   test/freecad.sh skript <datei.py>  → eigenes Python-Skript in FreeCAD mit Oberfläche
set -e
hier="$(cd "$(dirname "$0")/.." && pwd)"
fc="${FREECAD_ORDNER:-$HOME/.cache/tga-freecad}"
if [ ! -x "$fc/squashfs-root/AppRun" ]; then
  echo "FreeCAD 26.3 wird geladen (rund 1 GB) …"
  mkdir -p "$fc"; cd "$fc"
  curl -fsSL -o fc.AppImage https://github.com/FreeCAD/FreeCAD/releases/download/26.3/FreeCAD_26.3-Linux-x86_64.AppImage
  chmod +x fc.AppImage; ./fc.AppImage --appimage-extract >/dev/null; rm fc.AppImage
fi
[ -d "$hier/node_modules" ] || (cd "$hier" && npm ci --silent)
(cd "$hier" && node bauen.mjs)
export LC_ALL=C.UTF-8 TGA_KEIN_BROWSER=1 TGA_ORDNER="$hier"
# eigenes Benutzerprofil, darin ist die Erweiterung verlinkt
export FREECAD_USER_HOME="${TGA_PROFIL:-/tmp/tga-profil}"; mkdir -p "$FREECAD_USER_HOME/Mod"; ln -sfn "$hier" "$FREECAD_USER_HOME/Mod/TGA"
lauf() { xvfb-run -a -s "-screen 0 ${TGA_GROESSE:-1600x950}x24" "$fc/squashfs-root/AppRun" freecad "$@"; }
case "$1" in
  pruefen) "$fc/squashfs-root/AppRun" freecadcmd "$hier/test/dokument.py" 2>&1 | grep -v "locale\|^for more\|UTF-8" ;;
  zeichnen) rm -f /tmp/tga-zeichnen.txt; lauf "$hier/test/zeichnen.py" >/tmp/tga-freecad.txt 2>&1 || true; cat /tmp/tga-zeichnen.txt ;;
  heizlast) rm -f /tmp/tga-heizlast.txt; [ -d "$hier/../web-app/node_modules" ] || (cd "$hier/../web-app" && npm ci --silent)
    export TGA_KI_PORT="${TGA_KI_PORT:-8796}" TGA_BROWSER="${TGA_BROWSER:-/opt/pw-browsers/chromium}"; node "$hier/../web-app/test/hilfe/ki-server.mjs" "$TGA_KI_PORT" >/dev/null 2>&1 & server=$!; trap 'kill $server' EXIT; sleep 2
    lauf "$hier/test/heizlast.py" >/tmp/tga-freecad-heizlast.txt 2>&1 || true; cat /tmp/tga-heizlast.txt ;;
  direkt) export TGA_TEIL="$2"; rm -f "/tmp/tga-direkt$2.txt"; lauf "$hier/test/direkt.py" >"/tmp/tga-freecad-direkt$2.txt" 2>&1 || true; cat "/tmp/tga-direkt$2.txt" ;;
  hilfen) rm -f /tmp/tga-hilfen.txt; lauf "$hier/test/hilfen.py" >/tmp/tga-freecad.txt 2>&1 || true; cat /tmp/tga-hilfen.txt ;;
  ifc) rm -f /tmp/tga-ifc.txt; lauf "$hier/test/ifc.py" >/tmp/tga-freecad-ifc.txt 2>&1 || true; cat /tmp/tga-ifc.txt ;;
  rohreladen) rm -f /tmp/tga-rohre-laden.txt; [ -z "$2" ] || export TGA_DATEI="$(realpath "$2")"; export TGA_BROWSER="${TGA_BROWSER:-/opt/pw-browsers/chromium}"
    lauf "$hier/test/rohre-laden.py" >/tmp/tga-freecad-rohre-laden.txt 2>&1 || true; cat /tmp/tga-rohre-laden.txt ;;
  durchlauf) rm -f /tmp/tga-durchlauf.txt; lauf "$hier/test/durchlauf.py" >/tmp/tga-freecad.txt 2>&1 || true; cat /tmp/tga-durchlauf.txt ;;
  oeffnen) rm -f /tmp/tga-oeffnen.txt; lauf "$hier/test/oeffnen.py" >/tmp/tga-freecad-oeffnen.txt 2>&1 || true; cat /tmp/tga-oeffnen.txt ;;
  gegenstaende) rm -f /tmp/tga-gegenstaende.txt; lauf "$hier/test/gegenstaende.py" >/tmp/tga-freecad.txt 2>&1 || true; cat /tmp/tga-gegenstaende.txt ;;
  bauteile) rm -f /tmp/tga-bauteile.txt; lauf "$hier/test/bauteile.py" >/tmp/tga-freecad-bauteile.txt 2>&1 || true; cat /tmp/tga-bauteile.txt ;;
  werkzeuge) rm -f /tmp/tga-werkzeuge.txt; lauf "$hier/test/werkzeuge.py" >/tmp/tga-freecad-werkzeuge.txt 2>&1 || true; cat /tmp/tga-werkzeuge.txt ;;
  rohre) rm -f /tmp/tga-rohre.txt; lauf "$hier/test/rohre.py" >/tmp/tga-freecad-rohre.txt 2>&1 || true; cat /tmp/tga-rohre.txt ;;
  verbinden) rm -f /tmp/tga-verbinden.txt; [ -z "$2" ] || export TGA_PROJEKT="$(realpath "$2")" TGA_NAME="-$(basename "$2" .json)"
    lauf "$hier/test/verbinden.py" >/tmp/tga-freecad-verbinden.txt 2>&1 || true; cat /tmp/tga-verbinden.txt ;;
  neues) rm -f /tmp/tga-neues.txt; lauf "$hier/test/neues.py" >/tmp/tga-freecad-neues.txt 2>&1 || true; cat /tmp/tga-neues.txt ;;
  ganzeshaus) rm -f /tmp/tga-ganzeshaus.txt; [ -z "$2" ] || export TGA_PROJEKT="$(realpath "$2")" TGA_NAME="-$(basename "$2" .json)"
    lauf "$hier/test/ganzeshaus.py" >/tmp/tga-freecad-ganzeshaus.txt 2>&1 || true; cat /tmp/tga-ganzeshaus.txt ;;
  ki) rm -f /tmp/tga-ki-zugang.txt; [ -d "$hier/../web-app/node_modules" ] || (cd "$hier/../web-app" && npm ci --silent)
    export TGA_KI_PORT="${TGA_KI_PORT:-8798}" TGA_BUERO=1; node "$hier/../web-app/test/hilfe/ki-server.mjs" "$TGA_KI_PORT" >/dev/null 2>&1 & server=$!; trap 'kill $server' EXIT; sleep 2
    lauf "$hier/test/ki-zugang.py" >/tmp/tga-freecad.txt 2>&1 || true; cat /tmp/tga-ki-zugang.txt ;;
  skizze) rm -f /tmp/tga-skizze.txt; [ -d "$hier/../web-app/node_modules" ] || (cd "$hier/../web-app" && npm ci --silent)
    export TGA_KI_PORT="${TGA_KI_PORT:-8796}" TGA_BUERO=1; node "$hier/../web-app/test/hilfe/ki-server.mjs" "$TGA_KI_PORT" >/dev/null 2>&1 & server=$!; trap 'kill $server' EXIT; sleep 2
    lauf "$hier/test/skizze.py" >/tmp/tga-freecad-skizze.txt 2>&1 || true; cat /tmp/tga-skizze.txt ;;
  gesamt) rm -f /tmp/tga-gesamt.txt; [ -z "$2" ] || export TGA_RVT="$(realpath "$2")"; [ -d "$hier/../web-app/node_modules" ] || (cd "$hier/../web-app" && npm ci --silent)
    export TGA_KI_PORT="${TGA_KI_PORT:-8795}" TGA_BROWSER="${TGA_BROWSER:-/opt/pw-browsers/chromium}"; node "$hier/../web-app/test/hilfe/ki-server.mjs" "$TGA_KI_PORT" >/dev/null 2>&1 & server=$!; trap 'kill $server' EXIT; sleep 2
    lauf "$hier/test/gesamt.py" >/tmp/tga-freecad-gesamt.txt 2>&1 || true; cat /tmp/tga-gesamt.txt ;;
  chat) rm -f /tmp/tga-chat.txt; [ -d "$hier/../web-app/node_modules" ] || (cd "$hier/../web-app" && npm ci --silent)
    rm -f "$FREECAD_USER_HOME/TGA-Gedaechtnis.json"
    export TGA_KI_PORT="${TGA_KI_PORT:-8797}" TGA_BUERO=1 TGA_BROWSER="${TGA_BROWSER:-/opt/pw-browsers/chromium}"; node "$hier/../web-app/test/hilfe/ki-server.mjs" "$TGA_KI_PORT" >/dev/null 2>&1 & server=$!; trap 'kill $server' EXIT; sleep 2
    lauf "$hier/test/chat.py" >/tmp/tga-freecad.txt 2>&1 || true; cat /tmp/tga-chat.txt ;;
  fussboden) export TGA_BROWSER="${TGA_BROWSER:-/opt/pw-browsers/chromium}"; [ -z "$2" ] || export TGA_PROJEKT="$(realpath "$2")" TGA_NAME="-$(basename "$2" .json)"
    rm -f "/tmp/tga-fussboden$TGA_NAME.txt"; lauf "$hier/test/fussboden.py" >"/tmp/tga-freecad-fussboden$TGA_NAME.txt" 2>&1 || true; cat "/tmp/tga-fussboden$TGA_NAME.txt" ;;
  fenster) shift; export TGA_FENSTER="$*"; rm -f /tmp/tga-adressen.txt; lauf "$hier/test/fenster.py" ;;
  skript) shift; lauf "$@" ;;
  *) sed -n 2,27p "$0" ;;
esac
