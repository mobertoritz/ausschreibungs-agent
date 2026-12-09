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

# Buchhaltung (nur wenn der Server sie kennt): Rechnung am "PC" anlegen, am Handy als bezahlt markieren
if curl -s -o /dev/null -w "%{http_code}" $S/api/buchungen -H "Authorization: Bearer $TOKEN" | grep -q 200; then
  curl -s -X POST $S/api/buchungen -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' \
    -d '{"buchungen":[{"art":"einnahme","bereich":"planung","datum":"'"$(date +%Y)"'-01-15","nummer":"T-001","partner":"Testkunde vom PC","betrag":1250,"status":"offen"},
                       {"art":"einnahme","bereich":"training","datum":"'"$(date +%Y)"'-02-03","nummer":"#99","partner":"Boulderhalle Test","betrag":320,"status":"bezahlt","bezahlt_am":"'"$(date +%Y)"'-02-10"},
                       {"art":"ausgabe","bereich":"planung","datum":"'"$(date +%Y)"'-02-20","partner":"Softwarehaus","kategorie":"Software & Lizenzen","betrag":89,"status":"bezahlt"}]}'; echo
  tippe "Geld" || fehler "Reiter Geld"
  tippe "Aktualisieren" || true
  sleep 6
  foto 13-geld 2
  read -r B H < <(adb shell wm size | grep -oE "[0-9]+x[0-9]+" | tail -1 | tr x " ")
  for i in 1 2 3; do adb shell input swipe $((B / 2)) $((H * 8 / 10)) $((B / 2)) $((H * 2 / 10)) 300; sleep 1; done
  foto 14-geld-liste 2
  tippe "offen · bezahlt?" || tippe "überfällig · bezahlt?" || fehler "Offene Rechnung in der App nicht gefunden"
  sleep 4
  curl -s $S/api/buchungen -H "Authorization: Bearer $TOKEN" > buch.json
  python3 - <<'EOF2' || fehler "Bezahlt-Markierung vom Handy nicht auf dem Server"
import json
b = {x["nummer"]: x for x in json.load(open("buch.json"))["buchungen"]}["T-001"]
print("Server-Buchung:", b["status"], b["bezahlt_am"])
assert b["status"] == "bezahlt" and b["bezahlt_am"], b
EOF2
  # neue Ausgabe am Handy anlegen
  tippe "+ Ausgabe" || { for i in 1 2 3 4; do adb shell input swipe $((B / 2)) $((H * 3 / 10)) $((B / 2)) $((H * 8 / 10)) 300; done; tippe "+ Ausgabe"; } || fehler "Knopf + Ausgabe"
  sleep 2
  feld 1 && adb shell input text "Handytest"
  adb shell input keyevent KEYCODE_BACK; sleep 1
  feld 4 && adb shell input text "12,50"
  adb shell input keyevent KEYCODE_BACK; sleep 1
  foto 15-ausgabe 1
  adb shell input swipe $((B / 2)) $((H * 8 / 10)) $((B / 2)) $((H * 2 / 10)) 300; sleep 1
  tippe "Speichern" || fehler "Speichern der Ausgabe"
  sleep 4
  curl -s $S/api/buchungen -H "Authorization: Bearer $TOKEN" > buch2.json
  python3 - <<'EOF2' || fehler "Ausgabe vom Handy nicht auf dem Server"
import json
l = [x for x in json.load(open("buch2.json"))["buchungen"] if x["partner"] == "Handytest"]
print("Server-Ausgabe:", l)
assert l and abs(float(l[0]["betrag"]) - 12.5) < 0.01 and l[0]["art"] == "ausgabe"
EOF2
  foto 16-geld-danach 2
  echo "GELD OK"
fi

# To-dos (nur wenn der Server sie kennt): am Handy anlegen und abhaken, am "PC" eine anlegen
if curl -s -o /dev/null -w "%{http_code}" $S/api/aufgaben -H "Authorization: Bearer $TOKEN" | grep -q 200; then
  curl -s -X POST $S/api/aufgaben -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' \
    -d '{"titel":"Vom PC: Steuerberater anrufen","faellig":"'"$(date +%F)"'","prioritaet":1,"projekt":"Buchhaltung"}'; echo
  tippe "To-dos" || fehler "Reiter To-dos"
  tippe "Aktualisieren" || true
  sleep 6
  feld 1 || fehler "Schnelleingabe"
  adb shell input text "Angebot%sMueller%sschicken%sheute%s!2%s#Akquise"
  sleep 1
  foto 17-todo-eingabe 1
  adb shell input keyevent KEYCODE_ENTER
  sleep 2
  adb shell input keyevent KEYCODE_BACK
  foto 18-todos 3
  curl -s $S/api/aufgaben -H "Authorization: Bearer $TOKEN" > auf.json
  python3 - <<'EOF2' || fehler "To-do vom Handy nicht auf dem Server"
import json, datetime
l = {x["titel"]: x for x in json.load(open("auf.json"))["aufgaben"]}
print("Server-To-dos:", list(l))
a = l["Angebot Mueller schicken"]
assert a["prioritaet"] == 2 and a["projekt"] == "Akquise" and a["faellig"] == datetime.date.today().isoformat(), a
assert "Vom PC: Steuerberater anrufen" in l
EOF2
  tippe "Abhaken" erstes || fehler "Haken"
  sleep 4
  curl -s $S/api/aufgaben -H "Authorization: Bearer $TOKEN" > auf2.json
  python3 - <<'EOF2' || fehler "Abhaken vom Handy nicht auf dem Server"
import json
l = json.load(open("auf2.json"))["aufgaben"]
e = [x["titel"] for x in l if x["erledigt"]]
print("Erledigt am Server:", e)
assert e
EOF2
  foto 19-todos-erledigt 2
  echo "TODOS OK"
fi
laeuft "Server-Test"
echo "SERVER OK"
