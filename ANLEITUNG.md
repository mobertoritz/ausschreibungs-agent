# Ausschreibungs-Agent auf Cloudflare – Anleitung

Der Agent läuft Montag bis Freitag um 6 Uhr (Sommer 7 Uhr), sucht neue öffentliche Ausschreibungen und schickt dir **zwei Mails**: eine für BIM/CAD-Datenarbeit (bimundcut.de) und eine für Heizlast/TGA (heizlast-profi.de). Er nutzt **keine KI**: Er vergibt Punkte für Stichwörter, Auftraggeber, Region (NRW) und CPV-Codes. Was er schon gemeldet hat, merkt er sich, damit nichts doppelt kommt.

## Was in den Dateien steckt

| Datei | Wozu |
|---|---|
| `src/regeln-bim.js` | **Stellschrauben BIM/CAD:** Stichwörter, Punkte, Wunsch-Auftraggeber, CPV-Codes, Schwellen, Mustertexte. |
| `src/regeln-heizlast.js` | **Stellschrauben Heizlast/TGA**, gleicher Aufbau. |
| `src/worker.js` | Das Programm (Daten holen, bewerten, Mail bauen). |
| `wrangler.toml` | Einstellungen: Uhrzeit, Mailadressen, Quellen. |

## Quellen

- **TED** (EU-Amtsblatt, alle EU-weiten Ausschreibungen aus Deutschland), offizielle Such-API ohne Schlüssel.
- **service.bund.de** (Ausschreibungen von Bundesbehörden, auch BImA), RSS-Feed.
- **oeffentlichevergabe.de** (zentraler Bekanntmachungsservice, auch nationale Vergaben von Ländern und Kommunen), täglicher Open-Data-Export. Diese Datei ist groß, deshalb braucht diese Quelle den Tarif **Workers Paid (5 US-Dollar/Monat)**. Im kostenlosen Tarif hat ein Lauf nur 10 ms Rechenzeit, das reicht dafür nicht. Darum ist sie am Anfang ausgeschaltet.

Wichtig: Ich konnte die drei Schnittstellen aus meiner Umgebung nicht live aufrufen (Netz gesperrt). Der Code ist nach der offiziellen Doku gebaut und mit Beispieldaten getestet. Der erste echte Test passiert bei dir mit der Vorschau in Schritt 8.

## Mailversand: warum Resend

Deine Domain liegt bei Strato, nicht bei Cloudflare. Den Mailversand von Cloudflare kannst du deshalb nicht nutzen. Resend (resend.com) ist ein Mail-Dienst mit kostenlosem Tarif (3.000 Mails im Monat). An deine eigene Adresse kann er sofort senden, du musst bei Strato nichts umstellen.

---

## Schritt für Schritt

### 1. Node.js installieren (einmalig)
Lade auf https://nodejs.org die **LTS-Version** herunter und installiere sie mit den Standardeinstellungen.

### 2. Ordner vorbereiten
Lade den Ordner `ausschreibungs-worker` herunter (oder die ZIP-Datei und entpacke sie), z. B. nach `C:\ausschreibungs-worker`.
Öffne darin ein Terminal: Im Windows-Explorer in den Ordner gehen, oben in die Adresszeile `cmd` tippen, Enter.

### 3. Bei Cloudflare anmelden
```
npx wrangler login
```
Beim ersten Mal fragt es, ob `wrangler` installiert werden soll: mit `y` bestätigen. Es öffnet sich der Browser, dort „Allow“ klicken.

### 4. Speicher anlegen
```
npx wrangler kv namespace create SEEN
```
Die Ausgabe enthält eine Zeile mit `id = "..."` (lange Zeichenkette). Diese id in `wrangler.toml` bei `HIER_DIE_KV_ID_EINTRAGEN` einsetzen (Datei mit dem Editor öffnen).

### 5. Resend einrichten
1. Auf https://resend.com kostenlos registrieren, mit der Mailadresse, an die die Zusammenfassung gehen soll.
2. Links **API Keys → Create API Key**, Name z. B. „Ausschreibungen“, Berechtigung „Sending access“. Den Schlüssel (beginnt mit `re_`) kopieren. Er wird nur einmal angezeigt.

### 6. Adresse eintragen
In `wrangler.toml` bei `MAIL_AN` die Adresse deines Resend-Kontos eintragen. `MAIL_VON` bleibt, wie es ist.

### 7. Hochladen
```
npx wrangler deploy
```
Danach hinterlegst du zwei geheime Werte (sie stehen dann nur verschlüsselt bei Cloudflare, nicht in den Dateien):
```
npx wrangler secret put RESEND_API_KEY
```
Den Resend-Schlüssel aus Schritt 5 einfügen, Enter.
```
npx wrangler secret put RUN_KEY
```
Ein beliebiges langes Wort als Passwort für die Vorschau eintippen, Enter.

### 8. Testen
`wrangler deploy` hat eine Adresse ausgegeben, etwa `https://ausschreibungs-agent.DEINNAME.workers.dev`. Im Browser öffnen:

- **Vorschau** (keine Mail, nichts wird gespeichert):
  `https://ausschreibungs-agent.DEINNAME.workers.dev/vorschau?key=DEIN_RUN_KEY`
- **Echter Lauf mit Mail:**
  `https://ausschreibungs-agent.DEINNAME.workers.dev/senden?key=DEIN_RUN_KEY`

Unten in der Vorschau steht pro Quelle, wie viele Bekanntmachungen geprüft wurden oder welcher Fehler kam. Wenn dort „FEHLER“ steht, schick mir die Zeile, dann passe ich den Code an.

Ab jetzt läuft der Agent automatisch. Logs siehst du im Dashboard unter **Workers & Pages → ausschreibungs-agent → Logs**.

---

## Später anpassen

- **Stichwörter/Punkte ändern:** die Regel-Dateien (`src/regeln-bim.js`, `src/regeln-heizlast.js`) bearbeiten, dann wieder `npx wrangler deploy`.
- **Zu viele / zu wenige Treffer:** `SCHWELLE_MAIL` in der jeweiligen Regel-Datei hoch- bzw. runtersetzen.
- **oeffentlichevergabe.de einschalten:** Im Dashboard Workers Paid buchen, in `wrangler.toml` `QUELLEN = "ted,bund,oev"`, dann `npx wrangler deploy`.
- **Nur ein Profil:** in `wrangler.toml` z. B. `PROFILE = "heizlast"`.
- **Heizlast-Treffer:** Große Projekte schreiben die Heizlast selten einzeln aus, sie steckt in der „TGA-Planung“ oder „Fachplanung Heizung/HLS“. Deshalb sucht das Profil auch danach. Am wertvollsten sind die **Zuschläge**: Das Büro, das die TGA-Planung gewonnen hat, ist dein möglicher Auftraggeber für die Heizlastberechnungen.
- **Keine Mail an leeren Tagen:** `LEERE_MAIL = "nein"`.
- **Uhrzeit:** `crons` in `wrangler.toml` (Zeit in UTC, also eine Stunde früher als Winterzeit).

## Wie die Mail aufgebaut ist

1. **Top-Treffer** (ab 8 Punkten)
2. **Zum Prüfen** (4 bis 7 Punkte)
3. **Zuschläge**: bereits vergebene BIM-Aufträge mit Gewinner, falls angegeben. Gut, um diese Büros für Unteraufträge anzusprechen.

Jeder Eintrag zeigt Link, Auftraggeber, Kategorie, Punkte, Frist, Quelle und welche Stichwörter gefunden wurden. So siehst du schnell, ob eine Regel zu grob ist.

## Anfrage-Entwürfe

Bei **Zuschlägen** (Mail an das Gewinner-Büro, Angebot als Subunternehmer) und **Vorinformationen** (Interesse beim Auftraggeber anmelden) steht in der Mail ein Knopf **„Anfrage-Entwurf öffnen“**. Ein Klick öffnet dein Mailprogramm mit Empfänger, Betreff und Text. Du prüfst und sendest selbst, der Agent verschickt nichts.

- Die Texte und deine Signatur stehen unten in die Regel-Dateien (`src/regeln-bim.js`, `src/regeln-heizlast.js`) (`ABSENDER`, `VORLAGEN`). Trag dort deinen Namen und deine Telefonnummer ein.
- Bei echten Ausschreibungen gibt es keinen Entwurf, weil Angebote und Fragen dort über die Vergabeplattform laufen müssen.
- Der Knopf öffnet das Mailprogramm, das auf deinem Gerät als Standard eingestellt ist (z. B. Outlook, Thunderbird oder Mail auf dem Handy).

## Kosten

- Kostenloser Tarif: TED + service.bund.de, Speicher, Mail über Resend. 0 €.
- Mit oeffentlichevergabe.de: Workers Paid, 5 US-Dollar/Monat.
- KI-Tokens: keine.
