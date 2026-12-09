#!/usr/bin/env bash
# Startet die App im Emulator, klickt durch alle Reiter und macht Bildschirmfotos.
# Bricht ab, wenn die App abstürzt. Läuft in .github/workflows/android-bauen.yml (Job "pruefen").
set -u
source ./pruefen-hilfen.sh

adb install -r Auftragsmanager.apk || fehler "Installation"
adb logcat -c
adb shell am start -n $P/.MainActivity
sleep 25   # erster Start lädt die Treffer von GitHub
foto 1-heute 1
tippe "Aufträge" && foto 2-auftraege
# ersten Eintrag öffnen (erste Karte unter "… Einträge")
adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; adb pull /sdcard/ui.xml ui.xml >/dev/null 2>&1
pos=$(python3 - <<'EOF'
import re, xml.etree.ElementTree as ET
nodes = list(ET.parse("ui.xml").iter("node"))
gesehen = False
for n in nodes:
    t = n.get("text", "")
    if re.match(r"^\d+ Einträge$", t):
        gesehen = True; continue
    if gesehen and len(t) > 25:
        x1, y1, x2, y2 = map(int, re.findall(r"\d+", n.get("bounds"))); print((x1 + x2) // 2, (y1 + y2) // 2); break
EOF
)
[ -n "$pos" ] && adb shell input tap $pos && foto 3-auftrag
read -r B H < <(adb shell wm size | grep -oE "[0-9]+x[0-9]+" | tail -1 | tr x " ")
adb shell input swipe $((B / 2)) $((H * 8 / 10)) $((B / 2)) $((H * 2 / 10)) 300 && foto 3b-auftrag-unten 2
tippe "Passt nicht …" && foto 3c-grund 2 && adb shell input keyevent KEYCODE_BACK
adb shell input keyevent KEYCODE_BACK
tippe "Pipeline" && foto 4-pipeline
tippe "Büros" && foto 5-bueros
# erstes Büro öffnen
adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; adb pull /sdcard/ui.xml ui.xml >/dev/null 2>&1
pos=$(python3 - <<'EOF'
import re, xml.etree.ElementTree as ET
gesehen = False
for n in ET.parse("ui.xml").iter("node"):
    t = n.get("text", "")
    if "Büros ·" in t:
        gesehen = True; continue
    if gesehen and t:
        x1, y1, x2, y2 = map(int, re.findall(r"\d+", n.get("bounds"))); print((x1 + x2) // 2, (y1 + y2) // 2); break
EOF
)
[ -n "$pos" ] && adb shell input tap $pos && foto 6-buero
adb shell input keyevent KEYCODE_BACK
tippe "Einstellungen" && foto 7-einstellungen
adb shell input keyevent KEYCODE_BACK
tippe "Heute" && foto 8-heute-danach
laeuft "Ende"
echo "ALLES OK"
