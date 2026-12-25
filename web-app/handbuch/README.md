# Handbuch zum Auftragsmanager

Aus diesen Dateien entsteht das Handbuch als PDF.

| Was | Wo |
|---|---|
| Texte | `kapitel/*.md` |
| Stichwörter | `stichwoerter.txt` |
| Aussehen | `handbuch.css`, `schrift/` |
| Bilder | `bilder/` (werden automatisch gemacht, nicht von Hand ändern) |
| Schritte zum Nachklicken | `szenen/*.mjs` |
| Ergebnis des letzten Durchlaufs | `pruefung.txt` |
| App mit erfundenen Beispieldaten | `demo/` |

## Text ändern
1. Datei in `kapitel/` ändern. Die besonderen Zeichen (Bilder, Tasten, Kästen) sind oben in `bauen.py` erklärt.
2. PDF bauen: `python3 bauen.py`
   Einmalig vorher: `pip install markdown weasyprint pillow`

Fehlt ein Bild oder ein Kapitel, auf das verwiesen wird, bricht der Bau ab und nennt die Stelle.

## Bilder erneuern
Hat sich die App geändert, macht das Skript alle Bilder neu. Dabei klickt es die Anleitungen nach und meldet, wenn ein Schritt nicht mehr stimmt. Aufruf im Ordner `web-app`, einmal vorher `npm ci` und `node bauen.mjs`:

- alles: `node handbuch/bilder.mjs` (rund 5 Minuten)
- nur einen Teil: `node handbuch/bilder.mjs geld ki` (Teile der Namen aus `szenen/`)

Gebraucht werden Playwright mit Chromium, `pdftoppm` und Python mit Pillow. Ist `cdn.jsdelivr.net` gesperrt, `npm pack pdfjs-dist@4.10.38` entpacken und den Ordner angeben: `PDFJS=/pfad/zu/package node handbuch/bilder.mjs`.

## Gut zu wissen
- Alles läuft auf dem eigenen Rechner: Datenbank, Postfächer und KI sind nachgestellt. Es geht keine Mail raus und es entstehen keine Kosten.
- Alle Personen, Adressen und Beträge sind erfunden. Bitte keine echten Kundendaten eintragen, das Repo ist öffentlich.
- Die KI-Antworten in den Bildern sind nachgestellt.
