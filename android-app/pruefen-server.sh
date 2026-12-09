#!/usr/bin/env bash
# Zweiter Teil des Emulator-Tests: App mit dem Web-App-Server verbinden (läuft lokal per "wrangler dev"),
# prüfen, dass die auf dem Handy gemachten Änderungen beim Server ankommen und Änderungen in beide Richtungen klappen.
set -u
P=de.bimundcad.auftragsmanager
S=http://127.0.0.1:8787
source ./pruefen-hilfen.sh

TOKEN=$(curl -s -X POST $S/api/login -H 'content-type: application/json' -d '{"passwort":"test123"}' | python3 -c 'import sys,json;print(json.load(sys.stdin)["token"])')
[ -n "$TOKEN" ] || fehler "Server-Login per curl"

adb shell am start -n $P/.MainActivity >/dev/null
sleep 3
tippe "Einstellungen" || fehler "Einstellungen nicht gefunden"
sleep 2
feld 1 || fehler "Feld Server-Adresse"
adb shell input text "http://10.0.2.2:8787"
feld 2 || fehler "Feld Passwort"
adb shell input text "test123"
adb shell input keyevent KEYCODE_BACK   # Tastatur zu
tippe "Anmelden" || fehler "Knopf Anmelden"
foto 9-angemeldet 8
adb shell input keyevent KEYCODE_BACK
foto 10-heute-mit-server 6

# Die im ersten Teil auf dem Handy gemachte Änderung ("Passt nicht" bzw. gelesen) muss jetzt auf dem Server sein
curl -s $S/api/alles -H "Authorization: Bearer $TOKEN" > alles.json
python3 - <<'EOF' || fehler "Änderungen vom Handy nicht auf dem Server"
import json
d = json.load(open("alles.json"))
t = d["treffer"]
gelesen = [x for x in t if x.get("gelesen")]
print("Server: Treffer", len(t), "gelesen", len(gelesen), "Status:", sorted({x["status"] for x in t}))
assert len(t) > 0, "keine Treffer auf dem Server"
assert len(gelesen) >= 1, "gelesen-Markierung vom Handy fehlt"
EOF

# Umgekehrt: am "PC" (curl) einen Status setzen, in der App neu laden, Pipeline muss ihn zeigen
ID=$(python3 -c 'import json;print(json.load(open("alles.json"))["treffer"][0]["id"])')
ENC=$(python3 -c 'import sys,urllib.parse;print(urllib.parse.quote(sys.argv[1], safe=""))' "$ID")
curl -s -X PUT "$S/api/bearbeitung/$ENC" -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"status":"Angebot abgegeben","auftragswert":"4.800","verlauf_eintrag":"Status: Neu → Angebot abgegeben (vom PC)"}' ; echo
tippe "Aktualisieren" || fehler "Aktualisieren"
sleep 6
tippe "Pipeline" && sleep 2
wischen_links; sleep 1; wischen_links
foto 11-pipeline-vom-pc 3
tippe "Weiter schieben" erstes || fehler "Karte in der Pipeline fehlt (Änderung vom PC nicht angekommen?)"
sleep 4
curl -s $S/api/alles -H "Authorization: Bearer $TOKEN" > alles2.json
python3 - "$ID" <<'EOF' || fehler "Pipeline-Schritt vom Handy nicht auf dem Server"
import json, sys
t = {x["id"]: x for x in json.load(open("alles2.json"))["treffer"]}[sys.argv[1]]
print("Server-Status:", t["status"], "| Verlauf:", t["verlauf"][-2:])
assert t["status"] == "Gewonnen", t["status"]
EOF
foto 12-pipeline-gewonnen 2
laeuft "Server-Test"
echo "SERVER OK"
