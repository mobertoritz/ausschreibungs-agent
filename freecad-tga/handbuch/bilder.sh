#!/bin/bash
# Klickt die Anleitungen des Handbuchs in FreeCAD nach und macht dabei alle Bilder neu.
#   handbuch/bilder.sh                → alles
#   handbuch/bilder.sh zeichnen plan  → nur diese Szenen (Namen aus szenen/)
#   handbuch/bilder.sh --an           → nur FreeCAD starten und offen lassen, danach: node szenen.mjs <name> …
set -e
hier="$(cd "$(dirname "$0")" && pwd)"
rm -f /tmp/tga-handbuch/{bereit,auftrag.py,antwort.json}; mkdir -p /tmp/tga-handbuch
export TGA_GROESSE="${TGA_GROESSE:-1600x1120}" TGA_PROFIL=/tmp/tga-handbuch-profil
rm -rf "$TGA_PROFIL"
setsid "$hier/../test/freecad.sh" skript "$hier/steuern.py" >/tmp/tga-handbuch/freecad.txt 2>&1 &
pid=$!; echo $pid > /tmp/tga-handbuch/prozess
for _ in $(seq 180); do [ -e /tmp/tga-handbuch/bereit ] && break; sleep 1; done
[ -e /tmp/tga-handbuch/bereit ] || { echo "FreeCAD startet nicht, siehe /tmp/tga-handbuch/freecad.txt"; exit 1; }
[ "$1" = "--an" ] && { echo "FreeCAD läuft (Prozessgruppe $pid)"; exit 0; }
trap 'kill -- -$pid 2>/dev/null' EXIT
cd "$hier" && node szenen.mjs "$@"
