# Auftragsmanager für Windows (Version 2)

Ein eigenes Windows-Programm für deine Arbeit: Treffer des Ausschreibungs-Agenten, Pipeline, Büros und Akquise-Briefe, To-dos, **Kalender**, **Zeiterfassung** und **Geld**. Es zeigt **dieselben Daten wie die App auf dem Handy** (Server: auftragsmanager.eisbach-moritz.workers.dev). Was du am Rechner änderst, siehst du sofort auf dem Handy und umgekehrt.

## Starten (Windows, ohne Installation)

1. **https://github.com/mobertoritz/ausschreibungs-agent/releases/tag/app** öffnen und unter „Assets“ **Auftragsmanager.exe** herunterladen.
2. Doppelklicken. Kommt „Der Computer wurde durch Windows geschützt“: **Weitere Informationen → Trotzdem ausführen** (die Datei ist nicht von einer Firma signiert).
3. Einmal mit deinem App-Passwort anmelden. Das Programm bleibt angemeldet.
4. Beim ersten Start legt es ein Symbol im **Startmenü** und auf dem **Desktop** an. Hattest du die alte Version 1.x, fragt es, ob deine alten Notizen, Status und Büros auf den Server übernommen werden sollen.

Neue Funktionen der Oberfläche kommen automatisch (sie liegen auf dem Server). Die .exe selbst musst du nur selten ersetzen.

**Bedienung:** `Strg+K` sucht über alles (Aufträge, Büros, To-dos, Rechnungen) und führt Befehle aus. `Q` neue Aufgabe, `T` Zeiterfassung starten/stoppen, `?` zeigt alle Tastenkürzel. Unten links Hell/Dunkel. Die Glocke oben zeigt fällige To-dos, Wiedervorlagen, Fristen und offene Rechnungen; das Programm meldet sie auch als Windows-Hinweis (einmal am Tag).

Braucht Internet und Microsoft Edge WebView2 (ist bei Windows 10/11 dabei). Andere Serveradresse: in `Dokumente\Auftragsmanager\server.txt` eintragen.

---

# Alte Version 1.x (nur lokal, Reserve)

Unter Releases liegt weiterhin **Auftragsmanager-1.x.exe**: das alte Programm ohne Server, Daten nur auf diesem Computer (`Dokumente\Auftragsmanager\auftraege.db`). Die Beschreibung unten gilt für diese alte Version.

## Starten (Windows, ohne Installation)

1. Diese Seite öffnen: **https://github.com/mobertoritz/ausschreibungs-agent/releases/tag/app**
2. Unten bei „Assets“ auf **Auftragsmanager.exe** klicken. Die Datei wird heruntergeladen.
3. Die Datei z. B. auf den Desktop ziehen und **doppelklicken**.
4. Beim ersten Start zeigt Windows evtl. „Der Computer wurde durch Windows geschützt“. Dann auf **Weitere Informationen → Trotzdem ausführen** klicken. (Das kommt, weil die Datei nicht von einer bekannten Firma signiert ist.)

Neue Version: einfach die neue `Auftragsmanager.exe` herunterladen und die alte ersetzen. Deine Daten bleiben erhalten.

## Was das Programm kann

Oben vier Reiter:

| Reiter | Wozu |
|---|---|
| **Heute** | Deine Startseite: fällige Wiedervorlagen, Fristen der nächsten 7 Tage, laufende Projekte, Anfragen zum Nachfassen, neue Treffer und ein paar Zahlen (Erfolgsquote, Wert in der Pipeline). Klick auf eine Zeile öffnet den Eintrag. |
| **Aufträge** | Alle Treffer als Liste. **Fett** = neu, **rot** = Frist/Wiedervorlage in 7 Tagen, **grau** = erledigt, **grün** = gewonnen/in Arbeit. Rechts Status, Wiedervorlage, Auftragswert, Notizen. Wird automatisch gespeichert, jede Änderung steht im Verlauf. |
| **Pipeline** | Alles, was du verfolgst, als Spalten: Interessant → Angefragt → Angebot abgegeben → Gewonnen → In Arbeit → Abgeschlossen. Mit ◀ ▶ weiterschieben, oben je Spalte die Summe der Auftragswerte. |
| **Büros & Akquise** | Büros, die Zuschläge gewonnen haben, kommen automatisch hierher (mögliche Auftraggeber für Sub-Aufträge). Büro-Listen per CSV importieren (z. B. `planungsbueros_nrw.csv`). **Brief erstellen** macht aus deiner Vorlage (Entwässerung, Heizlast oder BIM) einen fertigen Brief für Word, **Briefe für die Liste** einen Serienbrief für alle gefilterten Büros, je Brief eine Seite. Danach Status „Brief geschickt“ und Wiedervorlage in 4 Wochen. |

**Wichtig zur Akquise:** Erstkontakt nur per **Brief**. E-Mail-Werbung an Firmen ohne vorherige Einwilligung ist unzulässig. Per Mail erst, wenn das Büro geantwortet hat (Knopf „Antwort-Mail“). Wer keine Post mehr möchte, bekommt den Status „Kein Interesse / Sperre“ und wird nicht mehr angeschrieben. Deine Absenderdaten trägst du unter **Datei → Einstellungen** ein, die Brieftexte unter **Briefvorlagen**.

**Filter** (gelten in allen Reitern): Fachgebiet, Suche, Bundesland und **Umkreis** um deinen Standort (50 bis 500 km). Deine Postleitzahl trägst du unter **Datei → Einstellungen** ein. Spalten wie **PLZ**, **Ort** oder **km** anklicken sortiert danach, so kannst du Region für Region abarbeiten.

**Schnell sichten** (in der Liste): **I** = interessant, **N** = passt nicht (Grund tippen oder aus „Grund ▾“ wählen, Enter), **A** = angefragt, **Enter** = Bekanntmachung öffnen, **Rechtsklick** = Status wählen. Danach springt die Auswahl zum nächsten Eintrag.

Weitere Kniffe:
- **Anfrage-Entwurf öffnen** (bei Zuschlägen und Vorinformationen) öffnet dein Mailprogramm mit fertigem Text. Danach fragt das Programm, ob es den Status auf „Angefragt“ setzen soll.
- **+ Eigener Auftrag**: Anfragen, die nicht vom Agenten kommen (z. B. per Telefon), selbst eintragen. So hast du alle Projekte an einem Ort.
- **Datei → Fristen und Wiedervorlagen in den Kalender**: erzeugt eine .ics-Datei für Outlook oder Google Kalender (mit Erinnerung am Vortag).
- **Datei → Liste als Excel-Datei speichern**: aktuelle Ansicht als CSV.
- Das Programm sagt Bescheid, wenn es eine neue Version gibt (Knopf „Neue Version“ oben rechts).

### Feedback für bessere Treffer

Passt ein Treffer nicht: Status **Passt nicht** und kurz den Grund eintragen (z. B. „nur Möbellieferung“). Dann **Datei → Feedback für Claude kopieren** und in den Chat mit Claude einfügen. Daraus werden die Regeln des Agenten nachgeschärft.

### Einstellungen (Datei → Einstellungen)

- **Dein Standort (PLZ)**: für den Umkreis-Filter und die Entfernung in km.
- **Dein Name / Telefonnummer**: werden in die Anfrage-Entwürfe eingesetzt. Bleiben nur auf deinem Computer.
- **GitHub-Zugriffsschlüssel**: erst nötig, wenn das Repository privat ist (Anleitung unten).

### Sichern

Das Programm legt jeden Tag automatisch eine Kopie im Unterordner `Sicherungen` an (die letzten 14 Tage). Für mehr Sicherheit: **Datei → Datenordner öffnen** und `auftraege.db` ab und zu woanders hin kopieren (USB-Stick, Cloud). **Datei → Liste als Excel-Datei speichern** exportiert die aktuelle Ansicht.

## Wenn das Repository privat wird

Dann braucht das Programm einen Schlüssel zum Lesen:
1. Auf GitHub: Profilbild → **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**.
2. Name „Auftragsmanager“, Ablauf z. B. 1 Jahr, **Repository access: Only select repositories →** `ausschreibungs-agent`, **Permissions → Contents: Read-only**. Erstellen und kopieren.
3. Im Programm **Datei → Einstellungen → GitHub-Zugriffsschlüssel** einfügen, speichern, F5.

## Für Mac oder ohne .exe

Python 3.10 oder neuer von python.org installieren, dann im Ordner `desktop-app` `python3 auftragsmanager.py` starten. Es braucht keine Zusatzpakete.

## Woher kommen die Daten?

Der Agent schreibt bei jedem Lauf zusätzlich `daten/treffer.json` (nur öffentliche Angaben aus den Bekanntmachungen, die letzten 45 Tage). Das Programm übernimmt daraus alle neuen Einträge in seine eigene Datenbank und behält sie dort dauerhaft.

## Ortsdaten

Für PLZ, Bundesland und Entfernungen lädt das Programm beim ersten Start einmalig die Postleitzahlen-Liste von [GeoNames](https://www.geonames.org) (Lizenz CC BY 4.0) und speichert sie im Datenordner (`plz-orte.json`).
