# Auftragsmanager (Desktop-Programm)

Ein kleines Programm für deinen Computer, in dem du alle Treffer des Ausschreibungs-Agenten übersichtlich durchgehst und bearbeitest: Status, Notizen, Wiedervorlage, Fristen, Anfrage-Entwürfe.

**Wichtig:** Deine Notizen und Status bleiben **nur auf deinem Computer** (Ordner `Dokumente\Auftragsmanager`, Datei `auftraege.db`). Ins Internet bzw. ins Repository geht davon nichts. Das Programm **liest** nur die Treffer von GitHub.

## Starten (Windows, ohne Installation)

1. Diese Seite öffnen: **https://github.com/mobertoritz/ausschreibungs-agent/releases/tag/app**
2. Unten bei „Assets“ auf **Auftragsmanager.exe** klicken. Die Datei wird heruntergeladen.
3. Die Datei z. B. auf den Desktop ziehen und **doppelklicken**.
4. Beim ersten Start zeigt Windows evtl. „Der Computer wurde durch Windows geschützt“. Dann auf **Weitere Informationen → Trotzdem ausführen** klicken. (Das kommt, weil die Datei nicht von einer bekannten Firma signiert ist.)

Neue Version: einfach die neue `Auftragsmanager.exe` herunterladen und die alte ersetzen. Deine Daten bleiben erhalten.

## So arbeitest du damit

- Beim Start holt das Programm automatisch die neuen Treffer (Knopf **Neue Treffer holen** oder Taste **F5**).
- **Fett** = noch nicht angesehen. **Rot** = Frist oder Wiedervorlage in den nächsten 7 Tagen. **Grau** = erledigt.
- Oben die Kacheln (Ungelesen, Offen, Frist ≤ 7 Tage, …) anklicken, um nur diese zu sehen.
- Eintrag anklicken: rechts **Status**, **Wiedervorlage** (Knöpfe +3 Tage / +1 Woche / +2 Wochen) und **Notizen**. Wird automatisch gespeichert.
- **Doppelklick** öffnet die Bekanntmachung im Browser.
- **Anfrage-Entwurf öffnen** (bei Zuschlägen und Vorinformationen) öffnet dein Mailprogramm mit fertigem Text. Du prüfst und sendest selbst.
- **+ Eigener Auftrag**: Anfragen, die nicht vom Agenten kommen (z. B. per Telefon), kannst du hier selbst eintragen.

### Feedback für bessere Treffer

Passt ein Treffer nicht: Status **Passt nicht** und kurz den Grund eintragen (z. B. „nur Möbellieferung“). Dann **Datei → Feedback für Claude kopieren** und in den Chat mit Claude einfügen. Daraus werden die Regeln des Agenten nachgeschärft.

### Einstellungen (Datei → Einstellungen)

- **Dein Name / Telefonnummer**: werden in die Anfrage-Entwürfe eingesetzt. Bleiben nur auf deinem Computer.
- **GitHub-Zugriffsschlüssel**: erst nötig, wenn das Repository privat ist (Anleitung unten).

### Sichern

**Datei → Datenordner öffnen** und `auftraege.db` ab und zu kopieren (z. B. auf einen USB-Stick oder in die Cloud). **Datei → Liste als Excel-Datei speichern** exportiert die aktuelle Ansicht.

## Wenn das Repository privat wird

Dann braucht das Programm einen Schlüssel zum Lesen:
1. Auf GitHub: Profilbild → **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**.
2. Name „Auftragsmanager“, Ablauf z. B. 1 Jahr, **Repository access: Only select repositories →** `ausschreibungs-agent`, **Permissions → Contents: Read-only**. Erstellen und kopieren.
3. Im Programm **Datei → Einstellungen → GitHub-Zugriffsschlüssel** einfügen, speichern, F5.

## Für Mac oder ohne .exe

Python 3.10 oder neuer von python.org installieren, dann im Ordner `desktop-app` `python3 auftragsmanager.py` starten. Es braucht keine Zusatzpakete.

## Woher kommen die Daten?

Der Agent schreibt bei jedem Lauf zusätzlich `daten/treffer.json` (nur öffentliche Angaben aus den Bekanntmachungen, die letzten 45 Tage). Das Programm übernimmt daraus alle neuen Einträge in seine eigene Datenbank und behält sie dort dauerhaft.
