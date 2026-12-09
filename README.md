# Ausschreibungs-Agent

Sucht Montag bis Freitag morgens neue öffentliche Ausschreibungen und schickt **eine Mail** mit drei Abschnitten: BIM/CAD-Datenarbeit (bimundcut.de), Heizlast/TGA (heizlast-profi.de) und Entwässerungsgesuche. Er nutzt **keine KI**: Er vergibt Punkte für Stichwörter, Auftraggeber, Region (NRW) und CPV-Codes. Was schon gemeldet wurde, merkt er sich in `daten/gesehen.json`, damit nichts doppelt kommt.

Er läuft komplett auf **GitHub Actions**, kostenlos. Ein Server oder Cloudflare ist nicht nötig.

## Was wo steht

| Datei | Wozu |
|---|---|
| `src/regeln/gemeinsam.js` | **Gilt für alle Fachgebiete:** NRW-Städte, Wunsch-Auftraggeber, Abzüge für Bau-/Lieferleistungen, deine Signatur. |
| `src/regeln/bim.js` | **BIM/CAD:** Stichwörter, CPV-Codes, Schwellen, Mustertexte. |
| `src/regeln/heizlast.js` | **Heizlast/TGA**, gleicher Aufbau. |
| `src/regeln/entwaesserung.js` | **Entwässerung**, gleicher Aufbau. |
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
