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

## Schritt für Schritt (ohne Terminal)

Der Code liegt auf GitHub im Repository `ausschreibungs-agent`. Cloudflare holt ihn sich von dort und lädt jede Änderung automatisch hoch.

### 1. Resend einrichten (Mailversand)
1. Auf https://resend.com kostenlos registrieren, mit der Mailadresse, an die die Zusammenfassung gehen soll.
2. Links **API Keys → Create API Key**, Name z. B. „Ausschreibungen“, Berechtigung „Sending access“. Den Schlüssel (beginnt mit `re_`) kopieren und kurz in einer Notiz zwischenspeichern. Er wird nur einmal angezeigt.

### 2. Cloudflare mit GitHub verbinden
1. Im Cloudflare-Dashboard links **Workers & Pages** öffnen.
2. **Create application** klicken, dann **GitHub** wählen (beim ersten Mal bei GitHub anmelden und Cloudflare den Zugriff erlauben).
3. Das Repository `ausschreibungs-agent` auswählen.
4. Den Projektnamen auf `ausschreibungs-agent` lassen (muss genau so heißen), sonst nichts ändern, **Save and Deploy** klicken.
5. Warten, bis der Build grün ist (1–2 Minuten).

### 3. Geheime Werte eintragen
Im Worker `ausschreibungs-agent` auf **Settings → Variables and Secrets → Add** gehen und drei Einträge anlegen, jeweils Typ **Secret**:

| Name | Wert |
|---|---|
| `RESEND_API_KEY` | der Schlüssel aus Schritt 1 |
| `MAIL_AN` | deine Mailadresse (dieselbe wie bei Resend) |
| `RUN_KEY` | ein beliebiges langes Wort, dein Passwort für die Vorschau |

Mit **Deploy** bzw. **Save** bestätigen.

### 4. Testen
Oben im Worker steht seine Adresse, etwa `https://ausschreibungs-agent.DEINNAME.workers.dev`. Im Browser öffnen:

- **Vorschau** (keine Mail, nichts wird gespeichert):
  `https://ausschreibungs-agent.DEINNAME.workers.dev/vorschau?key=DEIN_RUN_KEY`
- **Echter Lauf mit Mail:**
  `https://ausschreibungs-agent.DEINNAME.workers.dev/senden?key=DEIN_RUN_KEY`

Unten in der Vorschau steht pro Quelle, wie viele Bekanntmachungen geprüft wurden oder welcher Fehler kam. Schick mir diese Zeilen, dann passe ich den Code an. Die Änderung geht über GitHub automatisch online.

Ab jetzt läuft der Agent automatisch Mo–Fr morgens. Logs: im Worker unter **Logs**.

**Falls der Build in Schritt 2 rot wird:** Klick auf den fehlgeschlagenen Build, kopier die letzten Zeilen und schick sie mir.

## Später anpassen

- **Stichwörter/Punkte ändern:** Sag mir einfach, was du ändern willst. Oder bearbeite die Regel-Dateien (`src/regeln-bim.js`, `src/regeln-heizlast.js`) direkt auf GitHub (Datei öffnen, Stift-Symbol, „Commit changes“). Cloudflare übernimmt die Änderung automatisch.
- **Zu viele / zu wenige Treffer:** `SCHWELLE_MAIL` in der jeweiligen Regel-Datei hoch- bzw. runtersetzen.
- **oeffentlichevergabe.de einschalten:** Im Dashboard Workers Paid buchen, in `wrangler.toml` `QUELLEN = "ted,bund,oev"`.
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

- Die Texte und deine Signatur stehen unten in die Regel-Dateien (`src/regeln-bim.js`, `src/regeln-heizlast.js`) (`ABSENDER`, `VORLAGEN`). Trag dort deinen Namen und deine Telefonnummer ein, sobald das Repository privat ist.
- Bei echten Ausschreibungen gibt es keinen Entwurf, weil Angebote und Fragen dort über die Vergabeplattform laufen müssen.
- Der Knopf öffnet das Mailprogramm, das auf deinem Gerät als Standard eingestellt ist (z. B. Outlook, Thunderbird oder Mail auf dem Handy).

## Kosten

- Kostenloser Tarif: TED + service.bund.de, Speicher, Mail über Resend. 0 €.
- Mit oeffentlichevergabe.de: Workers Paid, 5 US-Dollar/Monat.
- KI-Tokens: keine.
