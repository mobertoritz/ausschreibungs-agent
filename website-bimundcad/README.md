# Website bimundcad.de

Reine HTML-Seite ohne Baukasten. Alle Dateien in diesem Ordner gehören auf den Webspace (Startseite = index.html).

- Die HTML-Seiten werden erzeugt: `rm website-bimundcad/*.html && python3 scripts/website/bimundcad-bauen.py website-bimundcad`
- Startseite: interaktives 3D-Klinikmodell (assets/js/klinik3d.js, three.js lokal in assets/js), Ladebildschirm (assets/js/start.js).
- Keine Cookies, kein Tracking, keine fremden Schriften oder Skripte (alles in assets/).
- Ton: von Fachmann zu Fachmann (Kunden: Planungsbüros, GU, TGA-Firmen). Nichts erklären, was die kennen. Keine Wiederholungen.
- leistungen.html ist nur noch eine Weiterleitung auf die Startseite.
- Hochladen: automatisch per GitHub Action `website-bimundcad.yml` nach jedem Merge in main.
- Icons und Vorschaubild für geteilte Links: `scripts/website/bimundcad-bilder.js` + `bimundcad-ico.py` (nur bei Logo-Änderung neu erzeugen).
- `.htaccess`: www → ohne www, eigene 404-Seite, Komprimierung, Browser-Cache.
