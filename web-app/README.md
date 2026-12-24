# Auftragsmanager als Web-App (Handy + alle Rechner)

Dieselben Funktionen wie das Windows-Programm, aber im Browser und mit **einer gemeinsamen Datenbank**: Was du am Handy änderst, siehst du sofort am PC. Auf Android lässt sie sich wie eine normale App auf den Startbildschirm legen.

Sie läuft kostenlos auf **Cloudflare** (Workers + D1-Datenbank). Geschützt ist sie mit deinem eigenen Passwort.

## Einrichten (einmalig, ca. 10 Minuten, ohne Terminal)

### 1. Projekt bei Cloudflare anlegen
1. Im Cloudflare-Dashboard links **Workers & Pages** öffnen, dann **Create** (bzw. „Erstellen“).
2. **Import a repository** (Git-Repository importieren) wählen, bei GitHub anmelden, falls gefragt, und das Repository **ausschreibungs-agent** auswählen.
3. Einstellungen:
   - **Project name:** `auftragsmanager` (genau so)
   - **Build command:** `node bauen.mjs`
   - **Deploy command:** `npx wrangler deploy` (steht meist schon da)
   - Unter **Advanced settings → Root directory / Path:** `web-app`
4. **Deploy** klicken und 1–2 Minuten warten, bis der Build grün ist. Die Datenbank wird dabei automatisch angelegt.

### 2. Dein Passwort festlegen
1. Im neuen Worker **auftragsmanager** auf **Settings → Variables and Secrets → Add**.
2. Typ **Secret**, Name `APP_PASSWORT`, Wert: ein Passwort deiner Wahl (lang, z. B. drei Wörter mit Zahlen). **Deploy/Save**.

### 3. Öffnen
Oben im Worker steht die Adresse, etwa `https://auftragsmanager.DEINNAME.workers.dev`. Öffnen, Passwort eingeben, dann oben auf **⟳** tippen: Die Treffer werden geladen.

Danach im Menü **⋮ → Einstellungen** deine PLZ und Absenderdaten eintragen.

### 4. Aufs Handy
Die Adresse am Handy in **Chrome** öffnen, anmelden, dann Menü **⋮ → App installieren** (oder „Zum Startbildschirm hinzufügen“). Fertig, das Symbol liegt auf dem Startbildschirm.

Am PC geht das genauso: In Chrome oder Edge rechts in der Adresszeile auf **App installieren**.

## Was sie kann

- **Aufbau:** Seitenleiste mit 11 Einträgen (Täglich → Arbeit → Neue Aufträge → Büro). Verwandte Ansichten teilen sich einen Eintrag und stehen dort oben als Umschalter: Freigaben | Nachfassen, Projekte | Heizlast, Akquise heute | Büros | SHK-Partner | Karte, Ausschreibungen | Pipeline, Geld | Kennzahlen. Am Handy feste Leiste unten (Übersicht, To-dos, Projekte, Heizlast) und „Mehr“ für alle anderen Bereiche.
- **Übersicht mit „Dein Tag“:** eine einzige Liste mit allem, was heute dran ist, das Wichtigste oben: Zusagen, dringende Aufgaben, wartende Kunden, Rechnungen und Angebote, Anrufe, Wiedervorlagen. Jede Sache steht nur einmal da. Aufgaben und Wiedervorlagen lassen sich mit „morgen“ verschieben (mit Rückgängig), neue Aufgaben direkt darunter eintippen. Rechts die vier wichtigsten Zahlen, die heutigen Termine und die nächsten 7 Tage. „▶ Der Reihe nach“ öffnet eine Sache nach der anderen, unten bleibt eine Leiste mit Weiter, Erledigt und morgen. Alle bisherigen Kacheln und Listen stehen unter „Alle Zahlen und Listen“.
- **Speichern bei Funkloch:** Änderungen werden bis zu dreimal automatisch wiederholt, sobald die Verbindung wieder da ist. Neues Anlegen und Senden wird nie von selbst wiederholt, damit nichts doppelt entsteht. Nach 5 Minuten Pause holt die App beim Zurückkommen von selbst den neuen Stand.
- **Kontakte (Kundenakte):** eine Kartei für Kunden, Planungsbüros und SHK-Betriebe, automatisch zusammengesetzt aus Anfragen, Projekten, Heizlast, Büros, SHK-Liste und Rechnungen (gleiche E-Mail oder gleicher Name = ein Kontakt). Je Kontakt: Anschrift, Projekte, Umsatz, offene Rechnungen, Arbeitszeit, Kennzeichen „wiederkehrend“ und die Akte mit allem, was dazugehört. Von dort direkt Mail, neues Angebot oder To-do.
- **Soll/Ist im Projekt:** Honorar gegen erfasste Stunden, Stundenbudget beim Ziel-Stundensatz (Menü → Einstellungen) und tatsächlicher Stundensatz mit Ampel.
- **Akquise heute:** Oben umschalten zwischen Alles, Heizlast (heizlast-profi.de) und BIM und CAD (mit Entwässerung). „Als Nächstes“ zeigt genau einen Kontakt mit Grund und Telefonnummer; nach dem Ergebnis kommt von selbst der nächste, SHK-Betriebe und Büros gemischt, Wartende zuerst. „Neue Chancen“ zeigt die Treffer je Firma einmal, filterbar nach Quelle. „Chance eintragen“ ist für eigene Funde (Empfehlung, Kleinanzeige, Anruf). „Zahlen und Gebiet“ ist zugeklappt, dort steht auch, welche Quelle etwas bringt. Wiedervorlagen nach Anrufen fallen nicht auf Wochenenden, Feiertage in NRW, Heiligabend oder Silvester.
- **Firmen, die gerade Leute suchen:** Stellenanzeigen der letzten 60 Tage stehen gleich auf der Anrufliste, je Firma einmal. Fehlt die Nummer, hilft „Nummer suchen“: im Web suchen, eintragen, anrufen. Der Gesprächsleitfaden bietet dort Zuarbeit an, bis die Stelle besetzt ist.
- **Planungsbüros in der Nähe laden:** unter Akquise → Büros. Holt Ingenieur- und Architekturbüros im Umkreis aus OpenStreetMap, Büros für Haustechnik zuerst. Wer eine Telefonnummer hat, steht danach auf der Anrufliste.
- **Wer ruft da an?** Strg+K (am Handy die Lupe) und Telefonnummer eintippen, egal in welcher Schreibweise.
- **To-dos (wie Todoist):** Aufgaben mit Fälligkeit, Priorität P1–P4, Projekten und Wiederholung; Ansichten Heute, Eingang, Demnächst, Erledigt. Schnelleingabe versteht z. B. „Angebot Müller morgen p1 #Akquise“ oder „Belege sortieren jeden montag“. Abhaken mit Rückgängig. Gehört die Aufgabe zu einem Kunden oder Projekt und ist dort sonst nichts geplant, bietet die App gleich „Nächster Schritt …“ an. Taste Q = neue Aufgabe.
- **Kalender:** Monatsansicht mit Fristen, Wiedervorlagen, Büro-Nachfassen, To-dos, erwarteten Zahlungen und erfassten Stunden. To-dos und Wiedervorlagen per Ziehen verschieben, Doppelklick = neues To-do. „Alle auf heute holen“ verschiebt Überfälliges mit einem Klick (mit Rückgängig).
- **Zeiterfassung:** Uhr starten/stoppen (auch direkt aus einem Auftrag, Taste T), Zeiten nachtragen, Wochenübersicht, Stunden je Projekt und daraus eine offene Rechnung im Reiter Geld anlegen.
- **Bedienung:** Seitenleiste am PC, Suche über alles mit Strg+K (legt auf Wunsch gleich ein To-do an: „Müller anrufen morgen“), Hell/Dunkel, Tastenkürzel (?), Glocke mit Erinnerungen. Läuft auch als Windows-Programm (desktop-app/auftragsmanager2.py → Auftragsmanager.exe).
- **Ausschreibungen (früher „Aufträge“):** alle Treffer mit Status, Wiedervorlage, Auftragswert, Notizen, Gründen für „passt nicht“. Antippen öffnet die Details; nach 👍/👎 springt sie zum nächsten Treffer.
- **Pipeline:** Interessant → Angefragt → Angebot → Gewonnen → In Arbeit → Abgeschlossen, mit ◀ ▶ weiterschieben.
- **Büros:** Gewinner aus Zuschlägen und importierte Listen (CSV). Erstkontakt per Anruf: „📞 Anrufliste“ (oder „Anruf erfassen“ im Büro) geht die Büros der Reihe nach durch, mit Gesprächsleitfaden „Haben Sie gerade etwas?“. Das gewonnene Los steht nur als Info für dich da und kommt in keinen Text. Ergebnis mit einem Klick: „Erreicht – Interesse“ (Status Gespräch, danach ein Mail-Entwurf mit Bezug auf das Telefonat, den du prüfst und selbst sendest), „Nicht erreicht“ (kommt am nächsten Werktag wieder auf die Liste, ab dem 3. Versuch nach einer Woche; Filter „Nochmal anrufen“) oder „Kein Bedarf“ (keine Mail, das Büro ruht). Büros ohne Telefonnummer: Briefe einzeln oder als Serienbrief (Drucken oder als PDF speichern).
- **Karte:** Deutschland in die 95 zweistelligen PLZ-Gebiete geteilt. Je Gebiet Status (Offen, Geplant, In Arbeit, Erledigt, Später), Woche und Notiz; „Nächste Woche planen“ verteilt die nächsten offenen Gebiete vom eigenen Standort nach außen. Büros, SHK-Betriebe und Aufträge erscheinen als Punkte mit ihrem Stand. Grenzen werden aus den Postleitzahlen berechnet (Näherung), Landesumriss aus Natural Earth (gemeinfrei). Gespeichert in den Einstellungen (`karte_gebiete`).
- **Geld:** einfache Buchhaltung, getrennt nach **Planung & Zeichnen** (freiberuflich) und **Boulder-Training** (Kleingewerbe). Rechnungen und Ausgaben erfassen, offene Rechnungen mit einem Tipp als bezahlt markieren, Diagramme (Einnahmen pro Monat, aufgelaufen übers Jahr mit Vorjahr, Kunden, Ausgaben nach Art), Anzeige der Kleinunternehmer-Grenze, **Fahrtkosten- und Homeoffice-Rechner** aus Arbeitstagen, **EÜR-Übersicht je Bereich** zum Drucken, CSV-Import und -Export für Excel. Keine Steuerberatung.
- **E-Rechnung empfangen (Geld → 🧾 E-Rechnung einlesen):** XRechnung (.xml) oder ZUGFeRD-PDF eines Lieferanten einlesen, lesbar anzeigen und als Ausgabe buchen. Die Originaldatei bleibt in der App gespeichert (Pflicht seit 2025, auch für Kleinunternehmer). Doppelt gebuchte Rechnungen werden erkannt.
- **E-Rechnung schreiben (Projekte → Rechnung → 🧾 E-Rechnung (XML)):** XRechnung 3.0 zur festgeschriebenen Rechnung, z. B. für Behörden über deren Rechnungsportal. Leitweg-ID im Block „Kunde“. Die App sagt vorher, welche Angabe noch fehlt.
- **Stand auf einen Blick (Projekte):** Oben im Projekt stehen fünf Schritte (Angebot, Zusage, Lieferung, Rechnung, Bezahlt), der nächste Schritt mit Knopf und alles, was der Kunde schon bekommen hat, mit PDF. In der Liste steht zuerst, was du tun musst, dann, was beim Kunden liegt.
- **Speichert von selbst:** Angebot und Rechnungsentwurf werden beim Tippen gespeichert.
- **Angebot nach dem Senden ändern:** Es entsteht eine neue Fassung (`AN-2026-001-V2`). Der Kunde sieht über seinen Link weiter die alte, bis du die neue sendest.
- **Zahlung eintragen:** ganz oder als Teilzahlung, mit Datum vom Kontoauszug. Die letzte Zahlung lässt sich zurücknehmen.
- **Alles läuft per E-Mail:** Angebot, Zusage und Unterlagen brauchen keinen Link. Ein Auftrag gilt erst, wenn du ihn bestätigst.
- **Zusatzleistungen:** Im Angebot unter „Zusatzleistungen“ eintragen. Sie stehen mit Preis im PDF, zählen aber nicht zum Gesamtbetrag. Bei der Zusage hakst du an, was der Kunde möchte.
- **Kunden-Link (ab Werk aus):** Einschalten im Reiter Heizlast in den Einstellungen „Projekt-Agent“. Der Kunde kann dort nur einen Wunsch schicken, den du prüfst und bestätigst.
- **Widerruf und AGB:** Projekte → Einstellungen. Der Text ist ein Entwurf und nicht rechtlich geprüft. Kunden sehen ihn erst, wenn du ihn freigibst.
- **Kunde hat geöffnet:** Öffnet der Kunde den Kunden-Link, steht das am Projekt (nur die Zeit, keine IP).
- **Stornieren:** Festgeschriebene Rechnungen werden nie geändert. „Stornieren …“ schreibt eine Stornorechnung (neue Nummer, minus), markiert die Buchung als storniert und legt einen neuen Entwurf an. Beide PDFs bleiben im Projekt.
- **HOAI-Honorar TGA (im Angebot, bimundcad.de):** Honorar nach HOAI 2021 § 55/56 je Anlagengruppe, Honorarzone, Satz in der Spanne, Leistungsphasen, Umbauzuschlag und Nebenkosten. „Ins Angebot übernehmen“ legt die Positionen an; die Eingaben bleiben gespeichert.
- **Hinweise aus Kundenmails (Freigaben):** Die App erkennt, wenn ein Kunde absagt, stornieren oder über den Preis reden will, etwas bemängelt, schon bezahlt hat, es eilig hat, um Rückruf bittet oder von mehreren Häusern schreibt. Der Hinweis steht gelb an der Karte, bei Storno und Reklamation auch an Bestätigung, Ergebnis und Rechnung. Der Antwort-Entwurf passt dazu und sagt nichts zu, was du entscheiden musst: Dort steht „[hier antworten]“, und so lange geht die Mail nicht raus. Eine Zusage zählt auch, wenn danach noch Pläne kommen oder der Partner von einer anderen Adresse schreibt.
- **Unterlagen nachfordern (Freigaben):** Hat ein Kunde nach der Rückfrage 4 Tage lang nichts geschickt, liegt eine Erinnerung mit den fehlenden Punkten bereit (höchstens zweimal, 5 Tage Abstand). Gesendet wird nur auf Klick. Checklisten für Lüftungskonzept (DIN 1946-6) und Entwässerung stehen unter Anfragen → Regeln (bimundcad.de).
- **Abschlagsrechnungen (Projekte → Abschlagsrechnungen):** nach der Zusage den erreichten Leistungsstand vorab abrechnen, bei HOAI-Angeboten in Prozent je Leistungsphase. Jeder Abschlag bekommt eine eigene Rechnungsnummer und wird gebucht. Die Schlussrechnung zieht alle Abschläge beim Festschreiben ab. Ein falscher Abschlag wird storniert.
- **Preisrechner (im Angebot, 🧮):** Festpreis aus Paket, Zuschlag je Wohneinheit (Mehrfamilienhaus), Eilauftrag (z. B. 24 h, +50 %) und Partnerrabatt. Die Regeln stellst du im Rechner ein. „Preisliste für die Website“ gibt Pakete und Regeln als Datei für ein Bestellformular aus.
- **Infoliste zum Angebot (📋 im Angebot):** Mit jedem Angebot geht eine Liste mit, was du vom Kunden für die Bearbeitung brauchst, in der Mail und als letzter Abschnitt im PDF (zum Abhaken). Was der Kunde schon geschickt hat (Anfrage, Antworten auf die Grundinfo-Abfrage, Anhänge, Uploads), ist grün markiert und geht nicht mit. Im Angebot Punkte abwählen, eigene dazuschreiben oder die Liste für diesen Kunden abschalten. Die Listen je Website, die Texte und „nur Mail / nur PDF / beides / aus“ stellst du unter Projekte → Einstellungen → Infoliste ein.
- **Belegfotos (Geld → Ausgabe → 📷):** Kassenbon oder Rechnung mit der Handy-Kamera fotografieren oder ein PDF anhängen. Fotos werden verkleinert, ein angehängter Beleg wird nie überschrieben, weitere kommen dazu.
- **Verfahrensdokumentation (Geld → ⋮):** Vorlage nach GoBD aus den Daten der App (Firma, Nummernkreis, Abläufe), Lücken gelb markiert, zum Ergänzen und Drucken. Keine Steuerberatung.
- **Datenschutz (Menü ⋮ → Datenschutz):** nach Mail oder Name suchen, Auskunft als Datei (Art. 15 DSGVO), Einträge löschen. Rechnungen und Buchungen werden nur gesperrt (10 Jahre Aufbewahrung). Anfragen ohne Auftrag, die älter als 3 Jahre sind, erscheinen unter Freigaben als Löschvorschlag. Ein Protokoll ohne Personendaten hält fest, was gelöscht wurde.
- **Mit Claude verbinden (Menü ⋮):** Claude im Chat fragen „Kunde Muster ist da, was ist der Stand?“. Claude liest dafür direkt aus der App, nur lesen. Ab Werk aus, jederzeit trennbar. Siehe unten.
- Filter nach Fachgebiet, Bundesland, Umkreis um deine PLZ, Sortierung nach PLZ, Entfernung, Frist usw.
- **KI-Zugänge für Büros (Menü ⋮):** Andere Büros nutzen die KI im TGA-CAD über deinen Claude-Schlüssel, ohne ihn zu sehen. Je Büro ein Code mit Monatsgrenze in US-Dollar und Ablaufdatum, jederzeit sperrbar. Sie kommen damit nicht an Daten aus dem Auftragsmanager. Der Code wird nur einmal angezeigt. Zugänge stehen nicht in der Datensicherung.
- Kalender-Export (.ics), Excel-Export (CSV), „Feedback für Claude kopieren“.
- Neue Treffer holt sie Mo–Fr morgens automatisch (nach dem Agenten), sonst Knopf **⟳**.

## Anfragen aus dem Postfach (KI-Vorprüfung)

Der Reiter **Anfragen** holt alle 10 Minuten neue Mails aus info@heizlast-profi.de, egal ob sie über das Kontaktformular oder direkt kommen. Werbung und Newsletter werden aussortiert. Für jede Anfrage prüft die KI (Llama bei Cloudflare): Passt sie? Welche Unterlagen fehlen? Dazu schreibt sie einen Antwortentwurf. Den bekommst du **per Mail zur Freigabe** (Adresse unter Regeln → „Entwürfe zur Freigabe mailen an“). Antwortest du mit **SENDEN**, geht er raus. Schreibst du unter SENDEN einen neuen Text, geht dein Text raus. **NEIN** verwirft ihn. In der App geht es auch mit „Freigeben und senden“. **Ohne deine Freigabe wird nie etwas gesendet.** Die Mail geht dann von info@heizlast-profi.de raus und liegt danach auch in Thunderbird unter „Gesendet“.

Einrichten: im Worker **auftragsmanager → Settings → Variables and Secrets** zwei Secrets anlegen: `POST_BENUTZER` = info@heizlast-profi.de und `POST_PASSWORT` = Passwort des Postfachs. Die App liest nur, Mails bleiben ungelesen im Postfach.

Zweites Postfach **info@bimundcad.de** (TGA-Planung, BIM-Datenarbeit, Entwässerung): genauso `BIM_POST_BENUTZER` = info@bimundcad.de und `BIM_POST_PASSWORT` anlegen. Die Anfragen tragen dann die Kennzeichnung „BIM und CAD“, haben eigene Regeln und eine eigene Signatur (Anfragen → Regeln für Antworten → bimundcad.de) und werden von info@bimundcad.de beantwortet. Sind beide Postfächer verbunden, prüft der 10-Minuten-Lauf sie abwechselnd. Das KI-Tageslimit gilt für beide zusammen.

Regeln (welche Unterlagen Pflicht sind, wann eine Anfrage nicht passt, Preise und Ton der Antwort) änderst du direkt in der App unter **Anfragen → Regeln für Antworten**. Pro Zeile ein Punkt. Die KI ist auf 15 Prüfungen pro Tag begrenzt, damit der kostenlose Rahmen reicht.

### Was die App mit einer Kundenmail macht

1. **Projekt finden:** über den Mailverlauf, die Angebotsnummer im Betreff, die Mail-Adresse oder die Anschrift. Schreibt jemand von einer anderen Adresse, schlägt die App das Projekt vor (**Ja, zuordnen** oder **Ändern**) und merkt sich die Adresse. Anhänge ziehen mit um.
2. **Prüfen, was da ist und was fehlt:** eine einzige Liste für Karte, Antwort-Entwurf, Erinnerung und Kunden-Seite. Mit Angebot gilt die Infoliste aus dem Angebot, sonst deine Regeln. „Kommt noch“ gilt als fehlend, „weiß ich nicht“ als Annahme. 👀 heißt: Datei ist da, bitte kurz ansehen. Punkt antippen, um ihn selbst zu setzen.
3. **Antwort-Entwurf:** nennt, was angekommen ist, und fragt nur nach dem Rest. Hat der Kunde etwas gefragt, steht im Text „[hier antworten]“. Solange das drinsteht, wird nichts gesendet. Über **Textbaustein einfügen** kommen die Fakten aus deinen Regeln (Preis, Lieferzeit, Ablauf) in den Text. Änderungen speichert die App von selbst.
4. **Wartet auf Kunde:** dieser Filter zeigt, wer seit wie vielen Tagen nicht geantwortet hat. Kam deine Mail nicht an, geht die Anfrage mit einem roten Hinweis wieder auf.

### Anhänge direkt aus der Mail öffnen

Unter der Nachricht stehen die Anhänge zum Antippen: PDF und Bilder öffnen sich, andere Dateien (DWG, Word …) werden heruntergeladen. Liegt eine Datei noch im Postfach, holt die App sie dabei. Das gilt auch für das zweite Postfach (bimundcad.de), sobald es verbunden ist. Dort lädt die App Anhänge auch von selbst im Hintergrund, außer bei Werbung. Dateien über 15 MB bleiben im Postfach.

### Neuer Heizlast-Kunde: Grundinfos per Mail abfragen

Im Reiter **Kontakte** mit **＋ Kontakt** den Kunden mit E-Mail anlegen und das Häkchen „Neuer Heizlast-Kunde“ setzen (oder später in der Akte **🔥 Heizlast-Anfrage: Grundinfos abfragen** drücken). Dann entstehen ein Heizlast-Projekt und eine fertige Mail mit 14 nummerierten Fragen (Adresse, Hausart, Baujahr, Wohnfläche, Geschosse, Grundrisse, Fenster, Wände, Dach, Keller, Heizung, Heizkörper/Fußbodenheizung, freiwillig Energieausweis und Fotos) plus persönlichem Upload-Link. Die Mail liegt als Entwurf im Reiter **Anfragen**: lesen, bei Bedarf ändern und **selbst senden**. Antwortet der Kunde, erkennt der Auftragsmanager die Mail am Mailverlauf oder an der Absenderadresse und zeigt in der Kontakt-Akte und bei der Anfrage eine Liste: ✅ da, ❌ fehlt, ❔ bitte ansehen, 🤷 weiß der Kunde nicht. Mit **Fehlendes nachfragen** entsteht ein zweiter Entwurf nur mit den offenen Punkten. Antworten per Telefon oder WhatsApp trägst du mit **Antwort von Hand eintragen** ein. Code: `src/grundinfos.js`, `public/grundinfos.js`.

## Gut zu wissen

- **Passwort ändern:** im Dashboard den Wert von `APP_PASSWORT` ändern. Danach sind alle Geräte abgemeldet.
- **Kosten:** 0 €. Der kostenlose Cloudflare-Tarif reicht für eine Person bei Weitem.
- **Repository privat machen:** Dann im Worker zusätzlich ein Secret `GITHUB_TOKEN` anlegen (Lese-Schlüssel, Anleitung in `desktop-app/README.md`), damit die Treffer weiter geladen werden.
- **Windows-Programm:** läuft weiter, hat aber eine eigene Datenbank auf dem PC. Für gemeinsame Daten die Web-App nutzen.
- **Für die Android-App** (eigener Thread) gibt es dieselbe Schnittstelle: siehe `API.md`.
- Ortsdaten: GeoNames (geonames.org), CC BY 4.0.

## Heizlast (Grundriss → Prüfung → Norm-Rechnung)

Der Reiter **Heizlast** macht aus Grundrissen eine raumweise Heizlastberechnung:

1. **Plan hochladen** (PDF direkt aus dem CAD ist am besten, Fotos/Scans gehen auch).
2. **Mit KI auslesen:** Claude liest Räume, Raumstempel, Maße, Fenster und Nachbarräume ab. Was es nicht sicher lesen kann, wird **orange** markiert.
3. **Prüfen:** Plan links, Raumliste rechts. Werte korrigieren, Raum als „von mir geprüft“ abhaken. Die Heizlast rechnet bei jeder Änderung sofort neu.
   - **Kurz ergänzen:** Was fürs ganze Haus fehlt (Außentemperatur, Raumhöhe, U-Werte), steht einmal oben in der Prüfliste statt bei jedem Bauteil.
   - **Prüfliste:** sortiert nach „Fehlt noch“, „Passt nicht zusammen“ und „Von der KI unsicher gelesen“. Ein Klick springt zum Raum. Stimmt ein oranger Wert, auf **✓ stimmt** drücken.
   - **Noch einmal ausgelesen und schlechter?** Unter **⋯** lässt sich die Raumliste von vorher zurückholen.
4. **Bericht / PDF** und **Excel** erzeugen.

Gerechnet wird **nicht von der KI**, sondern von festem Code (`src/heizlast/rechnen.js`). Gleiche Eingaben ergeben immer dasselbe Ergebnis.

### Claude-Schlüssel hinterlegen (einmalig)
1. Unter [platform.claude.com](https://platform.claude.com) ein Konto anlegen, Zahlungsmittel hinterlegen und einen API-Schlüssel erstellen.
2. Im Cloudflare-Dashboard: Worker **auftragsmanager → Settings → Variables and Secrets → Add**, Typ **Secret**, Name `ANTHROPIC_API_KEY`, Wert = der Schlüssel. Speichern.
3. Danach ist der Knopf „Mit KI auslesen“ aktiv. Kosten je Plan etwa 10 bis 40 Cent (Modell Claude Opus 5.6).

Ohne Schlüssel geht alles andere trotzdem: Räume von Hand anlegen oder mit „Beispiel laden“ ein erfundenes Haus ausprobieren.

### Innenmaße oder Außenmaße
Standard sind Innenmaße. Unter **Gebäude und Bauteile → Wandmaße** lässt sich ein Projekt auf Außenmaße umstellen, wie es das Beiblatt 1 der Norm vorsieht. In der Raumliste stehen weiter Innenmaße, die App rechnet Wanddicken und Decke dazu und zeigt beide Ergebnisse im Vergleich. Ohne eingetragene Dicken nimmt sie 36,5 cm Außenwand, 11,5 cm Innenwand und 25 cm Decke an und weist darauf hin.

### Rechenwerte
Unter **⋯ → Rechenwerte** stehen alle Zahlen, mit denen gerechnet wird (Innentemperaturen, Wärmebrückenzuschlag, Mindestluftwechsel, Faktoren fürs Erdreich usw.). Die Startwerte stammen aus öffentlichen Quellen. Bitte einmal gegen die eigene Norm prüfen, abweichende Werte eintragen und unten „geprüft“ ausfüllen. Diese Werte liegen nur in der App-Datenbank, nicht im (öffentlichen) Repository. Solange das Feld leer ist, steht im Bericht ein Hinweis.

Tests: `cd web-app && npm test`

## Kostenlose Bilderkennung (`src/heizlast/erfassen-frei.js`)

Statt Claude kann ein kostenloses Bildmodell aus Cloudflare Workers AI die Grundrisse lesen
(Standard: Llama 4 Scout, wählbar Mistral Small 3.1 und Qwen 3.8). Einstellung im Reiter Heizlast unter
„Bilderkennung“: Automatisch (Claude, sobald ein Schlüssel da ist, sonst kostenlos), Claude oder Kostenlos.

- Workers AI liest nur Bilder. In der Web-App wandelt der Browser PDFs (pdf.js) und große Fotos in JPG um (max. 2000 px).
  Der Agent ohne Browser nimmt Fotos direkt und zieht eingescannte Bilder aus PDFs; CAD-PDFs startet Mo in der App.
- Ein Aufruf je Bild, Antwort wird in dieselbe Form wie bei Claude gebracht (Prüfansicht und Rechenkern unverändert).
- Kosten: nur Neuronen aus dem Tageskontingent (10.000/Tag frei, geteilt mit Anfragen-Prüfung und KI-Noten).
- „Probelauf mit Musterplan“: liest den erfundenen Plan `public/heizlast-test/testplan-eg.png` und vergleicht mit
  `wahrheit.json` (Räume, Flächen, Maße, Außenwände, Fenster). Neu bauen: `node test/vision/plan-bauen.mjs`.
  Geht auch mit Claude und zeigt dann die Kosten. Weitere erfundene Pläne samt Lösung: `node test/vision/muster-bauen.mjs <Ordner> <Zahl> sauber|luecken|blatt`.
  Dasselbe per GitHub Actions: Workflow „Heizlast – kostenlose Bilderkennung testen“ (braucht CF_ACCOUNT_ID + CF_AI_TOKEN).

## Projekt-Agent für Heizlast-Anfragen (`src/agent.js`)

Verbindet die Reiter Anfragen und Heizlast zu einem Ablauf für info@heizlast-profi.de:

1. Passende Anfrage → Heizlast-Projekt wird angelegt, Mail-Anhänge (PDF, JPG, PNG) werden vorgemerkt.
2. Der Cron lädt die Anhänge stückweise aus dem Postfach (nur lesen, nichts markieren) und speichert sie im Projekt.
3. Fehlt etwas, liegt die Rückfrage als Entwurf unter Anfragen. Gesendet wird erst nach Klick
   (außer „Rückfragen automatisch senden“ ist eingeschaltet, Standard: aus).
4. Antworten des Kunden (gleicher Mailverlauf oder gleiche Adresse) werden dem Projekt zugeordnet und der ganze Verlauf neu geprüft.
5. Sind alle Unterlagen da, liest Claude die Pläne aus (nur mit `ANTHROPIC_API_KEY`, Tageslimit einstellbar) und das Programm rechnet.
6. Das Ergebnis geht nie automatisch raus: Mo prüft und sendet mit „Ergebnis an Kunden …“ (Excel automatisch, PDF-Bericht anhängen).

Einstellungen: Heizlast → Agent. Tests: `npm test` (Ablauf mit nachgebautem Postfach in `test/agent.test.mjs`).

## Google-Drive-Ablage der Heizlast-Projekte (`src/drive.js`, `google/projektablage.gs`)

Jedes Heizlast-Projekt bekommt einen Ordner in **BIM und CAD / 01 Planung und Zeichnen / Projekte**
(„2026-12-11 Heizlast Name – Ort“, nach der Zusage „2026-004 …“). Die Arbeit macht das Apps Script in Mos Google-Konto,
alle 10 Minuten (Zeitauslöser) oder sofort mit „Jetzt abgleichen“ im Projekt:

1. Neue Projekte → Ordner anlegen (Projekte ab 14 Tage vor dem ersten Abgleich, ältere mit „Ordner anlegen“).
2. Mail-Anhänge und hochgeladene Pläne → in den Ordner (Stück für Stück aus der App geholt).
3. Was Mo in den Ordner legt (auch eine Ebene Unterordner) → PDF/Bilder bis 15 MB als Plan ins Projekt, alles andere als Link.
   Fehlte dem Agenten nur der Grundriss, ist das Projekt danach „bereit“ (ohne neue KI-Prüfung, ohne Mail an den Kunden).
4. Zu jedem PDF holt das Script ein Seitenbild (Drive-Vorschau, Seite 1, 2000 px). Damit liest die kostenlose
   Bilderkennung CAD-PDFs auch im Agenten ohne Browser.

Gelöscht wird nie etwas, in keiner Richtung. Das Script meldet sich mit dem Schlüssel aus Projekte → Einstellungen → Google
(Kopfzeile `X-Ablage-Token`) nur an `/api/drive/…` an. „Verbindung testen“ übergibt die App-Adresse und schaltet den Zeitauslöser ein.
Test mit echtem Script und nachgebautem Google Drive: `test/drive.test.mjs`.

## Mit Claude verbinden (`src/claude-zugang.js`, `src/auftragslage.js`)

Einmalig einrichten:

1. In der App Menü **⋮ → Mit Claude verbinden → Zugang einschalten**, dann die Adresse kopieren.
2. In Claude die [Connectors](https://claude.ai/customize/connectors) öffnen, „+ Add“ → „Add custom connector“, Adresse einfügen.
3. „Connect“ drücken und auf der Seite des Auftragsmanagers das App-Passwort eingeben. Claude selbst sieht das Passwort nicht.
4. Einen neuen Chat öffnen und fragen.

Claude kann drei Dinge abfragen: den Stand zu einem Kunden (auch bei ähnlich geschriebenem Namen; bei mehreren Treffern kommt eine Auswahl),
die Auftragslage im Überblick und was in den letzten Tagen an wen verschickt wurde. Ändern, löschen oder senden geht darüber nicht.
Nach DSGVO gesperrte Einträge werden nicht ausgegeben. „Zugang ausschalten“ oder ein neues App-Passwort beendet jede Verbindung sofort.
Was direkt im Mailprogramm geschrieben wurde, kennt die App nicht.

## Kundendaten (`src/kundendaten.js`)

Fester Code ergänzt die Llama-Prüfung: Formularfelder (Formspree), Name, Anschrift, Telefon, Gebäudetyp. Füllt nur leere
Felder im Projekt. Download-Links in der Mail (direkte PDF-/Bild-Links, Dropbox, Formspree-Dateien) lädt der Agent in Stücken
selbst; WeTransfer-, Google-Drive- oder OneDrive-Links zeigt das Projekt als Hinweis (selbst laden, in den Drive-Ordner legen).
Andere Mail-Anhänge (Word, Excel, HEIC-Fotos, DWG) werden für die Ablage im Drive gespeichert, aber nicht ausgelesen.

## Gebäudemodell (IFC) im Projekt (`public/ifc/`, `src/ifc.js`)
- Im Reiter Projekte beim Projekt unter „Gebäudemodell (IFC)“ eine IFC-Datei (IFC 2x3, IFC 4, auch *.ifczip) wählen oder hineinziehen.
- Danach: Raumliste mit Fläche, Höhe, Volumen (als CSV für Excel), Bauteile mit Aufbau, U-Wert und Eigenschaften, 3D-Ansicht mit Geschoss-Filter. Tippen auf ein Bauteil zeigt seine Daten.
- Gelesen wird auf dem Gerät. Gespeichert werden nur die gelesenen Daten und die 3D-Form, nicht die Datei. Dieselbe Datei nochmal einlesen ersetzt die alte Fassung.
- Der Leser (`public/ifc/ifc-lesen.js`) und die 3D-Ansicht (`ifc-ansicht.js`) hängen nicht an der App und lassen sich in andere Programme übernehmen. Keine fremde Bibliothek.

## Grundriss einlesen (CAD)
Das Fenster öffnet sich über den Knopf „Grundriss einlesen“ im TGA-CAD (Erweiterung für FreeCAD), nicht im Menü des Auftragsmanagers.

1. Plan als DWG, DXF, PDF oder Scan öffnen. Daraus entsteht das Gebäude mit Wänden, Fenstern, Türen und Räumen.
2. Maßstab und die Liste „Bitte prüfen“ ansehen. Falsches anklicken, ändern, löschen oder neu zeichnen.
3. In den Plan übernehmen, als DWG speichern oder als Heizlast-Projekt anlegen (U-Werte dort noch prüfen).

Bei Scans fehlen Raumnamen und Maßstab. Entweder zwei Punkte mit bekanntem Abstand anklicken oder „Mit KI ablesen“ (braucht den Claude-Schlüssel, der Plan geht dafür an Anthropic).
