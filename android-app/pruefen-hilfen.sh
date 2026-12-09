# Gemeinsame Hilfsfunktionen für pruefen.sh und pruefen-server.sh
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


feld() {
  # N-tes Eingabefeld (ab 1) auf dem Bildschirm antippen
  adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1
  adb pull /sdcard/ui.xml ui.xml >/dev/null 2>&1
  pos=$(python3 - "$1" <<'EOF'
import sys, re, xml.etree.ElementTree as ET
felder = [n for n in ET.parse("ui.xml").iter("node") if n.get("class") == "android.widget.EditText"]
n = int(sys.argv[1]) - 1
if n < len(felder):
    x1, y1, x2, y2 = map(int, re.findall(r"\d+", felder[n].get("bounds")))
    print((x1 + x2) // 2, (y1 + y2) // 2)
EOF
)
  [ -n "$pos" ] || { echo "Feld $1 nicht gefunden"; return 1; }
  adb shell input tap $pos
}

wischen_links() {
  read -r B H < <(adb shell wm size | grep -oE "[0-9]+x[0-9]+" | tail -1 | tr x ' ')
  adb shell input swipe $((B * 85 / 100)) $((H / 2)) $((B * 10 / 100)) $((H / 2)) 400
}
