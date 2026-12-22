# Ausschreibungs-Agent

Sucht Montag bis Freitag morgens neue öffentliche Ausschreibungen und schickt **eine Mail** mit drei Abschnitten: BIM/CAD-Datenarbeit (bimundcad.de), Heizlast/TGA (heizlast-profi.de) und Entwässerungsgesuche. Er vergibt Punkte für Stichwörter, Auftraggeber, Region (NRW) und CPV-Codes. Zusätzlich liest eine **KI** (Cloudflare Workers AI) jeden Treffer und gibt ihm eine Note von 1 bis 5, das passende Fachgebiet und einen Satz Begründung (siehe „KI-Vorsortierung“ unten). Was schon gemeldet wurde, merkt er sich in `daten/gesehen.json`, damit nichts doppelt kommt.

Er läuft komplett auf **GitHub Actions**, kostenlos. Ein Server oder Cloudflare ist nicht nötig.

## Was wo steht

| Datei | Wozu |
|---|---|
| `src/regeln/gemeinsam.js` | **Gilt für alle Fachgebiete:** NRW-Städte, Wunsch-Auftraggeber, Abzüge für Bau-/Lieferleistungen, deine Signatur. |
| `src/regeln/bim.js` | **BIM/CAD:** Stichwörter, CPV-Codes, Schwellen, Mustertexte. |
| `src/regeln/heizlast.js` | **Heizlast/TGA**, gleicher Aufbau. |
| `src/regeln/entwaesserung.js` | **Entwässerung**, gleicher Aufbau. |
| `src/regeln/ki.js` | **KI-Vorsortierung:** was die KI über dich weiß, was passt und was nicht. |
| `src/ki.js` | Das KI-Programm (für Agent und Web-App gemeinsam). |
| `.github/workflows/agent.yml` | Wann er läuft, welche Quellen und Profile aktiv sind. |
| `src/worker.js` | Das Programm (Daten holen, bewerten, Mail bauen). |
| `daten/gesehen.json` | Liste der schon gemeldeten Bekanntmachungen (pflegt der Agent selbst). |
| `daten/treffer.json` | Die Treffer der letzten 45 Tage für die Desktop-App (pflegt der Agent selbst). |
| `web-app/` | **Auftragsmanager als Web-App** für Handy und alle Rechner (Cloudflare). Anleitung: [web-app/README.md](web-app/README.md) |
| `desktop-app/` | **Auftragsmanager**: Programm für deinen Computer zum Bearbeiten der Treffer. Anleitung: [desktop-app/README.md](desktop-app/README.md) |

## Quellen

**Stand 09.12.2026:** Offene Ausschreibungen sind ausgeblendet (`arten` in `src/regeln/gemeinsam.js`). Die Mail zeigt nur **Zuschläge** (Gewinner-Büros/GUs) und **Stellenanzeigen** von Büros und Firmen, die Planer/Zeichner suchen.

- **Jobbörse der Bundesagentur für Arbeit** (öffentliche Such-API): Stellenanzeigen im Umkreis von 100 km um Köln, Personalvermittler und Behörden werden aussortiert. Suchbegriffe je Fachgebiet in `jobSuche`.

- **TED** (EU-Amtsblatt, EU-weite Ausschreibungen aus Deutschland), offizielle Such-API.
- **service.bund.de** (Bundesbehörden, auch BImA), RSS-Feed.
- **oeffentlichevergabe.de** (zentraler Bekanntmachungsservice, auch Länder und Kommunen), täglicher Open-Data-Export.

Hinweis: Der Code ist nach der offiziellen Doku gebaut und mit Beispieldaten getestet. Gegen die echten Schnittstellen läuft er zum ersten Mal bei dir (Schritt 3).

---

## Einrichten (ca. 10 Minuten, ohne Terminal)

### 1. Resend einrichten (Mailversand)
1. Auf https://resend.com kostenlos registrieren, mit der Mailadresse, an die die Zusammenfassungen gehen sollen.
2. Links **API Keys → Create API Key**, Name z. B. „Ausschreibungen“, Berechtigung „Sending access“. Den Schlüssel (beginnt mit `re_`) kopieren. Er wird nur einmal angezeigt.

### 2. Zwei Geheimnisse auf GitHub eintragen
In diesem Repository oben auf **Settings**, links **Secrets and variables → Actions**, dann **New repository secret**:

| Name | Wert |
|---|---|
| `RESEND_API_KEY` | der Schlüssel aus Schritt 1 |
| `MAIL_AN` | deine Mailadresse (dieselbe wie bei Resend) |

Geheimnisse sind auch bei einem öffentlichen Repository für niemanden sichtbar.

### 3. Testen
1. Oben auf **Actions** klicken. Falls GitHub fragt, ob Workflows aktiviert werden sollen: bestätigen.
2. Links **Ausschreibungs-Agent** wählen, rechts **Run workflow**, Modus **vorschau**, grünen Knopf drücken.
3. Nach 1–3 Minuten den Lauf anklicken:
   - Unter **Agent starten** steht pro Quelle, wie viele Bekanntmachungen geprüft wurden oder welcher Fehler kam. Diese Zeilen bitte an Claude schicken.
   - Unten bei **Artifacts** kannst du `vorschau` herunterladen (ZIP mit der Mail als HTML-Datei).
4. Wenn alles passt: nochmal **Run workflow** mit Modus **senden**. Dann kommen die Mails.
5. Modus **nachladen** (optional): holt alle aktuell passenden Bekanntmachungen, auch schon gemeldete, nur in `daten/treffer.json` für die Desktop-App. Keine Mail.

Ab jetzt läuft er automatisch Mo–Fr gegen 6 Uhr (Sommer 7 Uhr; GitHub startet manchmal etwas später).

---

## Woher die Treffer kommen

| Quelle | Was | Bereich |
|---|---|---|
| TED und oeffentlichevergabe.de | Wer hat gerade einen Planungsauftrag gewonnen? | Heizlast, BIM und CAD, Entwässerung |
| TED und oeffentlichevergabe.de, zweiter Weg | Heizungsbauer mit neuem Auftrag (Heizlast), Generalunternehmer mit neuem Auftrag (BIM und CAD) | Heizlast, BIM und CAD |
| Vergabeplattform Berlin | Vergebene Aufträge des Landes, auch kleine, mit Firmenname | alle |
| Jobbörse der Arbeitsagentur | Abgeschaltet: Die Nutzungsbedingungen verbieten automatisches Auslesen | – |

Jeder Treffer trägt `quelle` und `bereich` (`heizlast` = heizlast-profi.de, `bim` = bimundcad.de).
Welche Quellen laufen, steht in `.github/workflows/agent.yml` bei `QUELLEN`.
**Einmal weiter zurück suchen:** Run workflow → Modus **nachladen**, Feld **tage** z. B. `30`. Dann stehen auch ältere Treffer in der App, ohne Mail.

---

## KI-Vorsortierung einrichten (einmalig, ca. 5 Minuten)

Die KI liest jeden Treffer und schreibt dazu: **Note 1–5** (5 = passt genau), **Fachgebiet** (BIM, Heizlast/TGA, Entwässerung oder keins) und **einen Satz, warum**. Bei guten Treffern schlägt sie außerdem einen persönlichen **ersten Satz für dein Anschreiben** vor. Sie verschickt nie etwas: Du prüfst und sendest selbst.

Sichtbar ist das an drei Stellen:
- **Morgen-Mail:** Sterne und Begründung unter jedem Treffer, beste Note zuerst, in der Übersicht die Spalte „KI 4–5 ★“.
- **Web-App** (Reiter Aufträge): Sterne an jedem Treffer, Ansicht „KI: passt gut (4–5 ★)“, Sortierung „KI-Note“ und im Detail ein grüner Kasten mit Begründung und Einstiegssatz zum Kopieren. Im Menü ⋮ gibt es „KI-Noten nachholen“.
- **daten/treffer.json:** Feld `ki` je Treffer (für Desktop- und Android-App).

Kosten: Cloudflare schenkt jeden Tag 10.000 „Neuronen“. Ein Treffer braucht etwa 60, also reichen rund 150 Treffer am Tag. Ist das Kontingent alle, bleiben die restlichen Treffer einfach ohne Note und kommen am nächsten Tag dran.

**Web-App:** braucht nichts, die KI ist dort schon eingebaut (Bindung `AI` in `web-app/wrangler.jsonc`). Die Web-App bewertet nach dem Abholen der Treffer alles, was noch keine Note hat.

**Morgen-Mail:** Damit die Noten schon in der Mail stehen, braucht der Agent auf GitHub einen Schlüssel für Cloudflare:
1. Im Cloudflare-Dashboard links **AI → Workers AI** öffnen, dort **Use REST API** wählen.
2. **Create a Workers AI API Token** → Angaben so lassen → **Create API Token** → **Copy API Token**.
3. Auf derselben Seite die **Account ID** kopieren.
4. Auf GitHub in diesem Repository: **Settings → Secrets and variables → Actions → New repository secret**, zwei Geheimnisse anlegen:

| Name | Wert |
|---|---|
| `CF_AI_TOKEN` | der Token aus Schritt 2 |
| `CF_ACCOUNT_ID` | die Account ID aus Schritt 3 |

Ohne die Geheimnisse läuft der Agent wie bisher, nur ohne Noten in der Mail (unten im Protokoll steht dann „KI-Vorsortierung: nicht eingerichtet“).

### Kontakt-Mails nicht öffentlich
Das Repository ist öffentlich. Deshalb stehen die Mail-Adressen aus den Bekanntmachungen nicht offen in `daten/treffer.json`.
Damit die App sie trotzdem bekommt, ein Passwort deiner Wahl (lang, z. B. aus Bitwarden) an **zwei** Stellen eintragen:
1. GitHub: **Settings → Secrets and variables → Actions → New repository secret**, Name `TREFFER_SCHLUESSEL`.
2. Cloudflare: Worker **auftragsmanager → Settings → Variables and Secrets → Add**, Typ **Secret**, Name `TREFFER_SCHLUESSEL`, derselbe Wert.

Dann legt der Agent die Adressen nur verschlüsselt ab, und die App entschlüsselt sie beim Übernehmen. Ohne das Geheimnis lässt der Agent die Adressen ganz weg; schon in der App gespeicherte Adressen bleiben erhalten.

**KI schätzt etwas falsch ein?** Claude sagen, z. B. „Kläranlagen sind nie was für mich“. Das kommt dann in `src/regeln/ki.js` unter `passtNicht`. Die Noten aus der Web-App („👎 Passt nicht, weil …“) helfen dabei.

---

## Später anpassen

- **Stichwörter/Punkte:** Claude sagen, was geändert werden soll. Oder selbst die Datei in `src/regeln/` auf GitHub öffnen, Stift-Symbol, ändern, **Commit changes**. Gilt ab dem nächsten Lauf.
- **Zu viele / zu wenige Treffer:** `schwelleMail` in der Datei des Fachgebiets hoch- bzw. runtersetzen.
- **Quelle oder Fachgebiet abschalten:** in `.github/workflows/agent.yml` bei `QUELLEN` bzw. `PROFILE`.
- **Wieder eine Mail pro Fachgebiet:** dort `MAIL_EINZELN: "ja"` ergänzen.
- **Keine Mail an leeren Tagen:** dort `LEERE_MAIL: "nein"`.
- **Uhrzeit:** `cron` in `agent.yml` (Zeit in UTC, eine Stunde früher als deutsche Winterzeit).

## Wie die Mail aufgebaut ist

1. **Top-Treffer** (viele Punkte)
2. **Zum Prüfen**
3. **Zuschläge**: bereits vergebene Aufträge mit Gewinner. Diese Büros kannst du für Unteraufträge ansprechen.

Jeder Eintrag zeigt Link, Auftraggeber, Kategorie, Punkte, Frist, Quelle und die gefundenen Stichwörter.

## Anfrage-Entwürfe

Der Knopf „Anfrage-Entwurf öffnen“ ist **ausgeschaltet** (`mailEntwuerfe: false` in `src/regeln/gemeinsam.js`). Werbe-Mails an Firmen ohne deren vorherige Einwilligung sind nach UWG § 7 unzulässig, auch zwischen Firmen. Gewinner von Zuschlägen sprichst du besser per Brief oder Anruf an, Vorlagen dafür gibt es in der Desktop-App. Bei echten Ausschreibungen laufen Angebote und Fragen ohnehin über die Vergabeplattform.

## Heizlast: gut zu wissen

Große Projekte schreiben die Heizlast selten einzeln aus. Sie steckt in der „TGA-Planung“ oder „Fachplanung Heizung/HLS“. Deshalb sucht das Profil auch danach. Am wertvollsten sind die **Zuschläge**: Das Büro, das die TGA-Planung gewonnen hat, ist dein möglicher Auftraggeber für die Heizlastberechnungen.

## Kosten

0 €. GitHub Actions ist für öffentliche Repositories unbegrenzt kostenlos, für private sind 2.000 Minuten im Monat frei (der Agent braucht etwa 2 Minuten pro Tag). Resend ist bis 3.000 Mails im Monat kostenlos. KI-Tokens: keine.
