#!/usr/bin/env bash
# Startet die App im Emulator, klickt durch alle Reiter und macht Bildschirmfotos.
# Bricht ab, wenn die App abstürzt. Läuft in .github/workflows/android-bauen.yml (Job "pruefen").
set -u
P=de.bimundcad.auftragsmanager
mkdir -p screens

fehler() {
  echo "FEHLER: $1"
  adb logcat -d | grep -E -A40 "FATAL EXCEPTION|AndroidRuntime" | head -120
  exit 1
}

laeuft() { adb shell pidof $P >/dev/null || fehler "App läuft nicht mehr (Absturz?) nach: $1"; }

foto() {
  sleep "${2:-3}"
  laeuft "$1"
  adb exec-out screencap -p > "screens/$1.png"
  # Bild verkleinert ins Protokoll schreiben (zum Ansehen ohne Artifact-Download)
  python3 - "screens/$1.png" "$1" <<'EOF'
import sys, base64, io
from PIL import Image
im = Image.open(sys.argv[1]).convert("RGB")
im.thumbnail((540, 1200))
b = io.BytesIO(); im.save(b, "JPEG", quality=70)
s = base64.b64encode(b.getvalue()).decode()
for i in range(0, len(s), 20000):
    print(f"BILD:{sys.argv[2]}:{i // 20000}:{s[i:i + 20000]}")
EOF
}

tippe() {
  # Element mit diesem Text (oder dieser Beschreibung) suchen und antippen; $2 = "letztes" oder "erstes"
  adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1
  adb pull /sdcard/ui.xml ui.xml >/dev/null 2>&1
  pos=$(python3 - "$1" "${2:-letztes}" <<'EOF'
import sys, re, xml.etree.ElementTree as ET
ziel, welches = sys.argv[1], sys.argv[2]
treffer = []
for n in ET.parse("ui.xml").iter("node"):
    t, d = n.get("text", ""), n.get("content-desc", "")
    if t == ziel or d == ziel or (ziel.endswith("*") and t.startswith(ziel[:-1])):
        x1, y1, x2, y2 = map(int, re.findall(r"\d+", n.get("bounds")))
        treffer.append(((x1 + x2) // 2, (y1 + y2) // 2))
if treffer:
    x, y = treffer[-1] if welches == "letztes" else treffer[0]
    print(x, y)
EOF
)
  [ -n "$pos" ] || { echo "Nicht gefunden: $1"; return 1; }
  adb shell input tap $pos
}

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
adb shell input swipe 500 1600 500 500 300 && foto 3b-auftrag-unten 2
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
