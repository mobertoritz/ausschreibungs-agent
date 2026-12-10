# Website bimundcad.de

Reine HTML-Seite ohne Baukasten. Alle Dateien in diesem Ordner gehören auf den Webspace (Startseite = index.html).

- Die HTML-Seiten werden erzeugt: `find website-bimundcad -maxdepth 1 -name "*.html" ! -name "google*.html" -delete && python3 scripts/website/bimundcad-bauen.py website-bimundcad` (die Google-Bestätigungsdatei google…html bleibt stehen)
- Startseite: interaktives 3D-Klinikmodell (assets/js/klinik3d.js, three.js lokal in assets/js), Ladebildschirm (assets/js/start.js).
- Keine Cookies, kein Tracking, keine fremden Schriften oder Skripte (alles in assets/).
- Ton: von Fachmann zu Fachmann (Kunden: Planungsbüros, GU, TGA-Firmen). Nichts erklären, was die kennen. Keine Wiederholungen.
- leistungen.html ist nur noch eine Weiterleitung auf die Startseite.
- Hochladen: automatisch per GitHub Action `website-bimundcad.yml` nach jedem Merge in main.
- Die Datei `<schlüssel>.txt` (32 Zeichen) ist die IndexNow-Schlüsseldatei für Bing/Yandex, nicht löschen. Gleicher Schlüssel in `scripts/website/indexnow/schluessel.txt`, Workflow `indexnow.yml` meldet nach jedem Upload alle Seiten.
- `.htaccess`: Weiterleitung auf https://bimundcad.de (ohne www), 404-Seite, Zwischenspeichern. Der Upload-Workflow prüft danach die Seite und entfernt die .htaccess sofort, falls etwas nicht antwortet.
