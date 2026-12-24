# API des Auftragsmanagers (Cloudflare Worker + D1)

Basis-URL: `https://auftragsmanager.<subdomain>.workers.dev` (steht nach dem Einrichten im Cloudflare-Dashboard).

## Login
- `POST /api/login` mit `{"passwort":"..."}` (ein Passwort = Secret `APP_PASSWORT`; ein Feld `benutzer` wird ignoriert)
  - 200 `{"ok":true,"token":"<ablauf>.<sig>","gueltig_bis":"ISO"}` (120 Tage), setzt zusätzlich Cookie `sitzung`
  - 401 `{"fehler":"Passwort falsch."}`, 429 nach 8 Fehlversuchen in 15 min, 503 wenn kein Passwort eingerichtet
- Danach jede Anfrage mit `Authorization: Bearer <token>` (oder Cookie). 401 = neu einloggen.
- `POST /api/logout` löscht das Cookie.

## Lesen
`GET /api/alles` → `{"treffer":[...],"bueros":[...],"einstellungen":{...}}`. Kein Delta-Abruf: Datenmenge klein, immer alles holen. Konflikte: letzte Änderung gewinnt (pro Feld).

**Treffer**: `id`, `fachgebiet` (bim|heizlast|entwaesserung|eigen), `fachgebietName`, `gefunden` (YYYY-MM-DD), `titel`, `auftraggeber`, `ort`, `art` (Ausschreibung|Vorinformation|Zuschlag|Eigener Auftrag), `kategorie`, `punkte`, `top`, `frist` (YYYY-MM-DD, DD.MM.YYYY oder ""), `gewinner`, `mailGewinner`, `mailAuftraggeber`, `quelle`, `link`, `gruende[]`, `cpv[]`, `beschreibung`, `entwurf` ({an,betreff,text} oder null), `eigen` (bool), und die Bearbeitung: `status`, `notiz`, `grund`, `wiedervorlage` (YYYY-MM-DD|""), `gelesen` (bool), `auftragswert` (Text, z. B. "12.500"), `verlauf` ([[zeit, text], …]).

Status: Neu, Interessant, Angefragt, Angebot abgegeben, Gewonnen, In Arbeit, Abgeschlossen, Verloren, Passt nicht. Pipeline-Spalten = Interessant … Abgeschlossen (nur über `status`).

**Büros**: `id` (normalisierter Name), `name`, `ansprechpartner`, `mail`, `telefon`, `web`, `strasse`, `ort` ("PLZ Ort"), `leistung`, `bezug`, `quelle`, `quelle_url`, `status` (Neu, Brief geplant, Brief geschickt, 2. Brief geschickt, Antwort erhalten, Kunde, Kein Interesse / Sperre), `angeschrieben`, `wiedervorlage`, `notiz`, `herkunft` ([{id,titel,fachgebiet,auftraggeber}]), `verlauf`, `angelegt`.

**Einstellungen** (Text): `standort_plz`, `sig_name`, `sig_firma`, `sig_strasse`, `sig_ort`, `sig_tel`, `sig_mail`, `sig_web`, `brief_vorlagen` (JSON-Text), `stand` (letzter Abruf).

## Schreiben
- `PUT /api/bearbeitung/{id urlencoded}` `{status?, notiz?, grund?, wiedervorlage?, gelesen? (0/1), auftragswert?, verlauf_eintrag?}` → `{ok, verlauf?}`
- `POST /api/eigen` `{titel, auftraggeber, ort, frist, link, beschreibung, fachgebiet}` → `{ok, id}`; `DELETE /api/eigen/{id}`
- `POST /api/treffer/holen` → `{ok, neu, gesamt}` (holt daten/treffer.json, legt Gewinner als Büros an; läuft auch automatisch Mo–Fr 6:30 UTC)
- `POST /api/bueros/osm` `{"lat","lon","km","max"}` → `{ok, gefunden, neu, schon_da, tga, mit_telefon, bis_km}` (Ingenieur- und Architekturbüros aus OpenStreetMap, TGA-Büros zuerst; `ok:false` + `fehler`, wenn der Server nicht antwortet)
- Feld `bereich` an Treffern und Büros: `heizlast` (heizlast-profi.de) oder `bim` (bimundcad.de, auch Entwässerung)
- `POST /api/bueros` `{"bueros":[{name, …}]}` → `{ok, neu, gesamt}` (anlegen/ergänzen; leere Felder überschreiben nichts)
- `PUT /api/buero/{id}` `{felder…, verlauf_eintrag?}`; `DELETE /api/buero/{id}`
- `PUT /api/einstellungen` `{schluessel: wert}`

## To-dos
- `GET /api/aufgaben` → `{aufgaben:[{id, titel, notiz, projekt, faellig (JJJJ-MM-TT oder ""), prioritaet (1 hoch … 4 normal), wiederholung ("", taeglich, werktags, woechentlich, monatlich, jaehrlich), erledigt (0/1), erledigt_am, bezug, reihenfolge, angelegt, geaendert}]}`
- `POST /api/aufgaben` `{titel, …}` → `{ok, aufgabe}` (neu); `PUT /api/aufgabe/{id}` `{felder…}` → `{ok, aufgabe}`; `DELETE /api/aufgabe/{id}`
- Wiederkehrende Aufgabe abhaken = `faellig` auf den nächsten Termin setzen (nicht `erledigt`).
## Buchhaltung (Reiter „Geld“)
- `GET /api/buchungen` → `{"buchungen":[...]}`
- `POST /api/buchungen` `{"buchungen":[{…}]}` → `{ok, neu, geaendert, ids}` (anlegen oder ändern; ohne `id` wird eine Buchung mit gleicher Rechnungsnummer in Art+Bereich bzw. ohne Nummer mit gleichem Datum+Partner+Betrag wiedererkannt, Import doppelt ausführen schadet also nicht)
- `PUT /api/buchung/{id}` `{felder…}`; `DELETE /api/buchung/{id}`

**Buchung**: `id`, `art` (einnahme|ausgabe), `bereich` (planung = Planung & Zeichnen, freiberuflich | training = Boulder-Training, Kleingewerbe), `datum` (Rechnungs-/Belegdatum YYYY-MM-DD), `bezahlt_am`, `nummer`, `partner` (Kunde/Lieferant), `beschreibung`, `kategorie` (bei Ausgaben), `betrag` (Zahl, Rechnungsbetrag), `ust` (darin enthaltene USt, bei Kleinunternehmer 0), `status` (offen|bezahlt|storniert), `notiz`, `beleg`, `aufteilung` (JSON-Text {"YYYY-MM": Betrag}, verteilt eine Rechnung auf Leistungsmonate; Ansicht „nach Leistungsmonat“), `angelegt`, `geaendert`.
Einstellung `fahrten` (JSON-Text): Strecken für den Fahrtkosten-Rechner. Daraus erzeugte Ausgaben haben die Nummer `FAHRT-Jahr-Monat-n`.

## Zeiterfassung
- `GET /api/zeiten` → `{zeiten:[{id, beginn (ISO-Zeit UTC), ende ("" = Uhr läuft noch), minuten, projekt, beschreibung, bezug ("t:<Treffer-ID>" | "b:<Büro-ID>" | ""), bereich (planung|training), stundensatz, abgerechnet ("" oder Buchungs-ID), angelegt, geaendert}]}` (neueste zuerst)
- `POST /api/zeiten` `{beginn?, …}` → `{ok, zeit}` (Uhr starten = ohne `ende`); `PUT /api/zeit/{id}` `{ende, minuten, …}` → `{ok, zeit}` (stoppen); `DELETE /api/zeit/{id}`
- Höchstens ein Eintrag sollte ohne `ende` sein (laufende Uhr). Einstellung `stundensatz` = Standard-Stundensatz.
- To-dos können über `bezug` ("t:…"/"b:…") an einen Treffer oder ein Büro gehängt werden.

## Google Kalender (nur lesen)
- `GET /api/gkalender[?neu=1]` → `{eingerichtet, termine:[{titel, ort, ganztag, beginn, ende}], fehler, stand}`. Ganztägig: `beginn`/`ende` als JJJJ-MM-TT (ende inklusive), sonst ISO-Zeit UTC. Zeitraum: 60 Tage zurück bis 400 Tage voraus, Wiederholungen aufgelöst, Server speichert 15 Minuten zwischen.
- Quelle: Secret `GKAL_URL` oder Einstellung `gkal_url` (private iCal-Adresse(n), je Zeile eine). `/api/alles` gibt `gkal_url` nur als "(hinterlegt)" zurück; dieser Wert wird beim Speichern ignoriert.

## Sonstiges
- `GET /plz.json` (öffentlich): `{plz: [lat, lon, ort, bundesland]}` aus GeoNames (CC BY 4.0).
- Akquise: Erstkontakt zu Büros nur per Brief, E-Mail erst nach Antwort (UWG § 7).

## Anfragen (Postfach mit KI-Vorprüfung, src/anfragen.js)
- Secrets im Worker: `POST_BENUTZER` (z. B. info@heizlast-profi.de), `POST_PASSWORT`; optional `POST_IMAP_HOST` (Standard imap.strato.de:993), `POST_SMTP_HOST` (Standard smtp.strato.de:465). KI-Bindung `AI` (Workers AI, Modell @cf/meta/llama-3.3-70b-instruct-fp8-fast).
- Cron `*/10 * * * *` holt neue Mails aus INBOX (nur lesen per EXAMINE/BODY.PEEK, höchstens 3 pro Lauf, erster Lauf: letzte 7 Tage). Stand in Einstellung `post_stand` = "UIDVALIDITY:letzte UID".
- `GET /api/anfragen` → `{anfragen:[…], regeln, standard, postfach:{eingerichtet, adresse, ki, letzter_abruf, fehler, absender_name}, postfaecher:{heizlast|bim:{name, eingerichtet, adresse, letzter_abruf, fehler, absender_name, regeln, standard}}}`. Zwei Postfächer: `heizlast` (Secrets POST_*) und `bim` (Secrets BIM_POST_*, info@bimundcad.de).
- **Anfrage**: `id`, `postfach` (heizlast|bim), `quelle` (mail|manuell), `eingang`, `von_mail` (Antwortadresse, bei Formspree das Reply-To), `von_name`, `betreff`, `text`, `anhaenge` [Dateinamen], `status` (Neu, Entwurf bereit, Passt nicht, Gesendet, Erledigt, Aussortiert), `pruefung` ({art: anfrage|nachtrag|werbung|sonstiges, passt: ja|unklar|nein, grund, zusammenfassung, angaben{gebaeudetyp, baujahr, flaeche_m2, plz, ort, geschosse, daemmung, anlass}, unterlagen[{name, status: vorhanden|fehlt|unklar}], fehlt[], rueckfragen[]}), `entwurf_betreff`, `entwurf_text`, `gesendet_am`, `notiz`, `fehler`, `verlauf`.
- `POST /api/anfragen/abholen` `{postfach?}` → `{ok, neu, fehler?}` (ohne `postfach`: alle verbundenen Postfächer sofort prüfen)
- `POST /api/anfragen` `{postfach?, von_name, von_mail, betreff, text, anhaenge[]}` → `{ok, id}` (von Hand einfügen, wird sofort geprüft)
- `PUT /api/anfrage/{id}` `{status?, entwurf_betreff?, entwurf_text?, notiz?, von_mail?, von_name?, verlauf_eintrag?}`; `DELETE /api/anfrage/{id}`
- `POST /api/anfrage/{id}/freigabe` mailt den Entwurf an Einstellung `freigabe_an` (Betreff `Freigabe [CODE]: …`, Code in Spalte `freigabe_code`). Antwortet diese Adresse mit erster Zeile SENDEN (optional darunter neuer Text, optional `Betreff:`-Zeile) oder NEIN, verarbeitet der 10-Minuten-Abruf das: senden bzw. Status Erledigt, plus Bestätigungsmail.
- `POST /api/anfrage/{id}/pruefen` (KI neu, zählt nicht gegen das Tageslimit)
- `POST /api/anfrage/{id}/senden` `{an, betreff, text, nochmal?}` → `{ok, kopie}` sendet per SMTP vom Postfach und legt eine Kopie im Ordner „Gesendet“ ab. **Nur auf ausdrücklichen Knopfdruck.**
- `GET /api/anfrage/{id}/dateien` → `{dateien:[{name, typ, groesse, status, fehler, datei_id, teile, ladbar}]}`; `POST` lädt dabei ein Stück aus dem Postfach (so lange aufrufen, bis nichts mehr `offen` ist). Inhalt: `GET /api/heizlast/datei/{datei_id}/{nr}`
- `PUT /api/anfragen/regeln` `{postfach?, regeln:{pflicht[], wuensch[], ausschluss[], rueckfrage[], hinweise[], leistung, ton, signatur, ki_max_tag}, absender_name?, freigabe_an?}` (Einstellung `anfrage_regeln` bzw. `anfrage_regeln_bim`; `{}` = Standard)

## Heizlast-Grundinfos beim neuen Kunden (src/grundinfos.js)
- `POST /api/grundinfos` `{name, mail, ort?, strasse?}` → `{ok, projekt_id, anfrage_id}` legt Heizlast-Projekt und Mail-Entwurf (Anfrage mit `quelle='agent'`, Status „Entwurf bereit“) an. Läuft schon eine Abfrage: `{schon:true, projekt_id, anfrage_id}`. **Sendet nichts.**
- `GET /api/grundinfos?mail=` → `{abfragen:[Stand]}`; `GET /api/grundinfos/{projekt_id}` → Stand `{schritt: entwurf|warten|antwort|vollstaendig, punkte:[{id,name,pflicht,status: da|fehlt|unklar|unbekannt,wert}], fehlt[], pflicht_da, pflicht_gesamt, vollstaendig, antworten[], dateien[], entwurf_id, abfrage_id, gesendet_am}`
- `POST /api/grundinfos/{projekt_id}/nachfragen` → `{anfrage_id}` Entwurf nur mit den fehlenden Punkten (hängt an der letzten Kundenmail, wenn sie per Mail kam)
- `POST /api/grundinfos/{projekt_id}/antwort` `{text, anhaenge}` → `{id, stand}` Antwort von Hand eintragen
- `POST /api/grundinfos/{projekt_id}/punkt` `{punkt, wert: da|egal|fehlt|""}` → `{stand, entwurf_neu}` Punkt selbst setzen (`""` = wieder automatisch)
- `GET /api/grundinfos/zuordnung/{anfrage_id}` → `{projekt_id, projekte[], vorschlag}`; `POST` mit `{projekt_id}` legt die Mail samt Anhängen in dieses Projekt (`""` = zu keinem)

## Projekte: Angebot → Zusage → Rechnung (src/vorgaenge.js)

| Methode | Pfad | Zweck |
|---|---|---|
| GET | /api/vorgaenge | Liste, Einstellungen (Absender, Pakete, nächste Nummern), Postfach-Status |
| POST | /api/vorgaenge | Neues Projekt mit Angebot `{anfrage_id?, marke?, titel?, kunde?}` → Nummer AN-JJJJ-NNN |
| PUT | /api/vorgaenge/einstellungen | Absender/Bank/Steuernummer, Pakete, Texte, nächste Nummern, Google-Anbindung, `recht: {widerruf, agb, frei}` (src/rechtliches.js) |
| POST | /api/vorgaenge/google-test | Verbindung zum Apps Script prüfen |
| PUT | /api/vorgang/{id} | Titel, Kunde, Angebot, Rechnungsentwurf, Frist, Status, Notiz |
| DELETE | /api/vorgang/{id} | nur ohne festgeschriebene Rechnung |
| GET | /api/vorgang/{id}/pdf?art=angebot\|rechnung[&download=1] | PDF |
| GET | /api/vorgang/{id}/mail?art=… | Vorschlag für die Begleitmail |
| GET | /api/vorgang/{id}/infoliste | Infoliste zum Angebot: Punkte, was schon da ist, was mitgeht |
| POST | /api/vorgang/{id}/senden | `{art, an, betreff, text, zweck?, stufe?}` Mail mit PDF über das Postfach der Website (nur auf Knopfdruck). `zweck`: nachfassen, erinnerung (Stufe 1–3), bewertung (ohne Anhang) |
| PUT | /api/vorgang/{id} `{als_gesendet: "angebot"\|"rechnung"}` | im Mailprogramm gesendet markieren |
| POST | /api/vorgang/{id}/zusage | `{frist, todo, drive, heizlast?, fassung?, zusatz?}` (`zusatz` = gewählte Zusatzleistungen als Positionen) (`fassung:"aktuell"` = geänderte, nicht gesendete Fassung gilt) Projektnummer JJJJ-NNN, To-do, Pipeline, Drive + Projektliste; bei heizlast-profi.de Heizlast-Projekt anlegen/verknüpfen → `heizlast_id` |
| POST | /api/vorgang/{id}/absage | `{grund}` Angebot abgelehnt oder Auftrag abgebrochen; nicht nach der Rechnung |
| POST | /api/vorgang/{id}/wieder-oeffnen | Absage zurücknehmen |
| POST | /api/vorgang/{id}/zahlung | `{betrag, datum, nr?}` Zahlung oder Teilzahlung; `nr` = Abschlagsrechnung |
| POST | /api/vorgang/{id}/zahlung-zurueck | letzte Zahlung zurücknehmen |
| POST | /api/vorgang/{id}/ablegen | Ordner und fehlende PDFs in Drive nachholen |
| PUT | /api/vorgang/{id} | auch `angebot_zurueck: true` (Änderungen verwerfen), `rechnung_verwerfen: true` (Entwurf weg) |
| POST | /api/vorgang/{id}/heizlast-projekt | Heizlast-Projekt anlegen oder vorhandenes (gleiche Anfrage) verknüpfen |
| GET | /api/vorgang/{id}/bewertung | Entwurf „Bitte um Bewertung“ (Link aus Einstellung `bewertung_link`) |
| POST | /api/vorgang/{id}/festschreiben | `{rechnung}` Nummer RE-JJJJ-NNN, Buchung im Reiter Geld, Zeiten abgerechnet |

Google: `web-app/google/projektablage.gs` als Web-App im Konto von Mo (an die Projektliste gebunden), Einstellungen `google_hook_url` und `google_hook_token`.

## E-Rechnung, Storno, HOAI (src/e-rechnung.js, src/vorgaenge.js, public/hoai.js)

- `POST /api/e-rechnung/lesen` {name, base64} → `{rechnung, doppelt}`: XRechnung (UBL oder CII) oder ZUGFeRD-PDF lesen, nichts speichern.
- `POST /api/e-rechnung/buchen` {name, base64, bereich, kategorie, bezahlt_am, beschreibung} → Ausgabe im Reiter Geld + Original in Tabelle `e_rechnungen`.
- `GET /api/e-rechnung/{id}/ansicht` (lesbare Seite), `/original` (Datei wie eingelesen), `/xml`.
- `GET /api/vorgang/{id}/xrechnung` → XRechnung 3.0 (CII) der festgeschriebenen Rechnung; `?pruefen=1` → `{fehlt:[…]}`.
- `POST /api/vorgang/{id}/storno` {grund} → Stornorechnung mit neuer Nummer, Buchung „storniert“, neuer Rechnungsentwurf. Alte Rechnung + Storno in `rechnung.frueher`.
- `POST /api/vorgang/{id}/senden` und `GET …/mail` mit `nr` → Abschlags- oder Stornorechnung als Mail.
- `GET /api/vorgang/{id}/pdf?nr=AN-…` → frühere Angebots-Fassung.
- `GET /api/vorgang/{id}/pdf?nr=RE-…` → PDF einer stornierten Rechnung oder ihrer Stornorechnung.
- Freigaben: Schritt `unterlagen:{anfrage_id}:{n}` (src/unterlagen.js) erinnert an fehlende Unterlagen, Aktion `nie` = nicht mehr erinnern.
- Freigaben: `warnung` (Liste von Texten) an jedem Schritt, erkannt in src/anliegen.js. Kennung der Zusage jetzt `zusage:{vorgang_id}:{anfrage_id}`, Aktion `nie` = weder Zu- noch Absage. Absage vor dem Angebot: `zusage:{anfrage_id}` mit `heizlast_id`, Aktionen `senden` (kurz antworten und abschließen) und `absage`. Aktion `erledigt` an Anfragen = ohne Antwort abhaken.

## Abschläge, Belege, Datenschutz, GoBD, Preisregeln

- `POST /api/vorgang/{id}/abschlag` {positionen, leistung_bis, betreff, stand} → Abschlagsrechnung (eigene Nummer, Buchung offen), in `rechnung.abschlaege`. PDF über `pdf?nr=`.
- `POST /api/vorgang/{id}/abschlag/{nr}/storno` {grund} → Stornorechnung zum Abschlag. Festschreiben der Schlussrechnung hängt Abzugszeilen (`abzug`) an.
- `POST /api/belege` {buchung_id?, name, base64} → Foto/PDF (JPEG, PNG, WebP, PDF, max. 1,4 MB) in Tabelle `belege`; `GET /api/beleg/{id}`, `GET /api/belege/buchung/{id}`, `POST /api/beleg/{id}/zuordnen` {buchung_id}.
- `GET /api/dsgvo/suche?q=` → Treffer mit `aktion` loeschen|sperren; `GET /api/dsgvo/auskunft?q=` (JSON-Datei); `POST /api/dsgvo/loeschen` {auswahl:[{tabelle,id}], bestaetigt:true}; `GET /api/dsgvo/fristen`, `GET /api/dsgvo/protokoll`. Freigabe-Schritt `loeschfrist:…`.
- `GET /api/gobd/verfahrensdoku` → druckbare HTML-Vorlage.
- `PUT /api/vorgaenge/einstellungen` {preisregeln:{eil_prozent, eil_stunden, we_ab, we_aufpreis, partner_rabatt}}.

## Büro (src/ablauf.js)

| Methode | Pfad | Zweck |
|---|---|---|
| GET | /api/sitzung | `{angemeldet}` immer 200 (App-Start) |
| POST | /api/anfragen/{id}/heizlast-projekt | Heizlast-Projekt aus einer Anfrage (auch manuell eingefügt) |
| GET/PUT | /api/firma | Firmen- und Absenderdaten, eine Stelle (Einstellung `firma`, gespiegelt nach `sig_*`, `beleg_absender`) |
| GET | /api/kennzahlen | Umsatz je Leistung/Monat, Anfragen → Angebote → Zusagen, Durchlaufzeit, Auftragswert, KU-Grenze |
| GET | /api/nachfassen | Angebote ohne Antwort > 5 Tage, überfällige Rechnungen mit Mahnstufe, Bewertungen |
| POST | /api/nachfassen/entwurf | `{art, id, stufe?}` nur Entwurf, nichts wird gesendet |
| GET | /api/sicherung | alle Tabellen als JSON (ohne `heizlast_teile`) |
| POST | /api/sicherung | `{sicherung, bestaetigt: true}` einspielen (überschreibt gleiche IDs, löscht nichts) |

Verknüpfung Projekt ↔ Heizlast: Spalte `heizlast_projekte.vorgang_id` (wird von PUT /api/heizlast/{id} nicht überschrieben)
und zur Anzeige `heizlast_projekte.daten.vorgang = {id, angebot_nr, projekt_nr, titel}`.

Fehler: Eingabe- und Prüffehler antworten mit 400 (404 nicht gefunden, 409 Zustand), Programmfehler mit 500 (src/fehler.js).

## Kunden-Link und Wochenbericht (src/kundenlink.js, src/wochenbericht.js)

Öffentlich, ohne Login, nur mit geheimem Schlüssel (24 Zeichen, 90 Tage gültig, Tabelle `kunden_links`):

| Methode | Pfad | Zweck |
|---|---|---|
| GET | /k/{schluessel} | Kundenseite (HTML, noindex) im Stil der Marke |
| GET | /api/kunde/{schluessel} | Angebot (Positionen, Summe), Stand, was fehlt |
| GET | /api/kunde/{schluessel}/angebot.pdf | Angebots-PDF |
| POST | /api/kunde/{schluessel}/wunsch | `{name, nummer, zusatz: [Index], nachricht, sofort}` → nur ein Wunsch (`angebot.wunsch`), kein Auftrag. Mo prüft und bestätigt in der App |
| POST | /api/kunde/{schluessel}/datei | `{name, typ, groesse, teile}` PDF/JPG/PNG ≤ 15 MB, max. 30 Dateien je Link |
| PUT | /api/kunde/{schluessel}/datei/{id}/{nr} | Dateistück (Base64 ≤ 1,5 Mio. Zeichen), nur eigene Dateien |
| POST | /api/kunde/{schluessel}/fertig | `{notiz}` → Projekt-Log, `planEingegangen`, To-do für Mo |

Nach Login:

| Methode | Pfad | Zweck |
|---|---|---|
| GET | /api/kundenlink/{heizlast\|vorgang}/{id} | Link holen/anlegen `{url, ablauf, aktiv}` |
| GET/PUT | /api/kundenlink | `{aktiv, hinweis}`: Link automatisch in Rückfrage- und Angebotsentwürfe, ab Werk aus; Hinweis über dem Knopf „Wunsch unverbindlich senden“ |
| GET/PUT | /api/wochenbericht | Vorschau `{aktiv, betreff, text}` / `{aktiv}` ein- und ausschalten |
| POST | /api/wochenbericht | sofort an Mo senden (`{vorschau: true}` nur Text) |

Montags im Morgen-Cron geht der Wochenüberblick an die Freigabe-Adresse (einmal je Tag). Die App-Adresse für Links merkt sich der Worker beim ersten Aufruf (Einstellung `app_url`).

## Heizkörper-Check und hydraulischer Abgleich

| Methode | Pfad | Beschreibung |
|---|---|---|
| GET | /api/heizlast/stammdaten | enthält jetzt `heizflaechen: {standard, arten, bezug, platten, auslegung, ventile}` |
| PUT | /api/heizlast/ventile | `{ventile:[{name, art: stufen|dynamisch, raster?, stufen:[[stufe, kv], …]}]}` |
| GET | /api/heizlast/{id}/abgleich | PDF „Heizkörper-Check“ (H 1) + „Abgleich-Einstellwerte“ (H 2) für den Monteur |

## Claude-Zugang (src/claude-zugang.js, nur lesen)

MCP-Server (Streamable HTTP, Fassungen 2026-07-28 und 2025-03-26 bis 2025-11-25) mit OAuth 2.1 (PKCE S256, fester Rückweg zu claude.ai). Antwortet nur, wenn der Zugang eingeschaltet ist, sonst 404.

| Methode | Pfad | Zweck |
|---|---|---|
| POST | /mcp | Werkzeuge `kunden_stand` {suche, kennung}, `auftragslage`, `verschickt` {tage}; ohne gültigen Schlüssel 401 |
| GET | /.well-known/oauth-protected-resource[/mcp], /.well-known/oauth-authorization-server | Wegweiser für Claude |
| POST | /claude/registrieren | feste Kennung `claude`, nur mit Rückadresse von claude.ai |
| GET/POST | /claude/anmelden | Seite mit Passwortfeld (gleiche Sperre wie der Login) |
| POST | /claude/schluessel | Zugriff 1 Stunde, Erneuern 90 Tage mit Wechsel bei jedem Mal |

Nach Login in der App: `GET /api/claude-zugang` → `{an, adresse, verbindungen}`, `PUT` `{an}` (aus = alle Verbindungen löschen), `POST /api/claude-zugang/trennen`.
Neue Abfragen für Claude gehören nach `src/auftragslage.js` und dürfen nur lesen (Test prüft das; höchstens 30 Datenbank-Abfragen je Frage).

## Grundriss einlesen (src/cad-ki.js, src/heizlast/api.js)
- `GET /api/cad-ki` → `{bereit, modell}`. `bereit` ist falsch, solange der Claude-Schlüssel fehlt.
- `POST /api/cad-ki/lesen` `{bild (Base64), typ, breite, hoehe}` → Raumnamen, Maße, Öffnungen und fehlende Wände in Bildpunkten, dazu die Kosten.
- `POST /api/heizlast/:id/cad` `{erfassung}` → übernimmt ein eingelesenes Gebäude in das Heizlast-Projekt.

## KI-Zugänge für Büros (src/cad-zugang.js)
Mit App-Anmeldung:
- `GET /api/cad-zugang` → `{ki, monat, zugaenge: [{id, name, grenze, kosten, prozent, aufrufe, gesperrt, bis, abgelaufen, zuletzt}]}`
- `POST /api/cad-zugang` `{name, grenze, bis?}` und `POST /api/cad-zugang/:id/code` → Liste und einmalig `neu: {id, name, code}`
- `PUT /api/cad-zugang/:id` `{name?, grenze?, bis?, gesperrt?}`, `DELETE /api/cad-zugang/:id`

Mit Büro-Code (`Authorization: Bearer <letzter Teil des Codes>`), sonst nichts:
- `GET /api/cad-buero/stand`, `GET /api/cad-buero/cad-ki`, `POST /api/cad-buero/cad-ki/lesen`, `POST /api/cad-buero/cad/routing-ki`
- 401 Code falsch, 403 gesperrt oder abgelaufen, 429 Monatsgrenze erreicht, 503 noch kein Claude-Schlüssel
