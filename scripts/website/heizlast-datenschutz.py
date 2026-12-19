"""Datenschutz-Korrekturen für alle Seiten auf heizlast-profi.de (läuft beim Hochladen in website-heizlast.yml).
Aufruf: python3 heizlast-datenschutz.py <ordner_vom_server> <zielordner> <repo_ordner_website-heizlast>

1. Karten-Baustein Leaflet kommt vom eigenen Webspace (Ordner leaflet/) statt von unpkg.com.
   Vorher ging bei jedem Aufruf einer Stadtseite die IP-Adresse des Besuchers an einen fremden Server in den USA.
2. Die Karte (Kartenbilder von OpenStreetMap) lädt erst, wenn der Besucher auf „Karte anzeigen“ klickt.
3. Jede Seite bekommt einen Link zur Datenschutzerklärung (und zum Impressum, wenn er fehlt).
4. Energieausweis-Formular: Häkchen „Datenschutzerklärung gelesen“ zeigt auf die Datenschutzerklärung statt aufs Impressum.

Liegt im Zielordner schon eine geänderte Fassung (z. B. Schriften ersetzt, Ratgeber-Links), wird diese weiterbearbeitet.
Wiederholbar: bereits umgestellte Seiten bleiben, wie sie sind. Dateien aus dem Repo-Ordner werden nicht angefasst.
"""
import glob, os, re, sys

UNPKG_CSS = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css'
UNPKG_JS = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js'
KARTE_ALT = "<div id=\"map\"></div>"
KARTE_NEU = ('<div id="map" style="display:flex;flex-direction:column;align-items:center;justify-content:center;gap:.6rem;'
             'background:#eef2f0;text-align:center;padding:1rem">'
             '<button type="button" onclick="karteLaden()" style="background:#0f1e33;color:#fff;border:0;border-radius:8px;'
             'padding:.7rem 1.2rem;font:inherit;cursor:pointer">Karte anzeigen</button>'
             '<small style="color:#5b6372;max-width:30rem">Erst nach dem Klick werden Kartenbilder von OpenStreetMap geladen. '
             'Dabei wird Ihre IP-Adresse an OpenStreetMap übertragen. <a href="datenschutz.html#openstreetmap">Mehr dazu</a></small></div>')
START_ALT = "window.addEventListener('load', function() {\n  const map = L.map('map'"
START_NEU = ("window.karteLaden = function() {\n  document.getElementById('map').removeAttribute('style');\n"
             "  document.getElementById('map').innerHTML = '';\n  const map = L.map('map'")
ENDE_ALT = "}); // end window.load"
ENDE_NEU = "}; // Karte erst nach Klick (Datenschutz)"
LINKS = '<a href="index.html#impressum">Impressum</a> · <a href="datenschutz.html">Datenschutz</a>'
FUSS_OHNE = ('<p style="text-align:center;font-size:.8rem;padding:1.2rem;margin:0;color:#5b6372">'
             '© Heizlast-Profi.de · Moritz Eisbach · ' + LINKS + '</p>\n')


def umbauen(s):
    """Gibt die geänderte Seite und eine Liste der Änderungen zurück."""
    was = []
    if UNPKG_CSS in s or UNPKG_JS in s:
        s = s.replace(UNPKG_CSS, 'leaflet/leaflet.css').replace(UNPKG_JS, 'leaflet/leaflet.js')
        was.append('leaflet')
    if KARTE_ALT in s and START_ALT in s and ENDE_ALT in s:
        s = s.replace(KARTE_ALT, KARTE_NEU, 1).replace(START_ALT, START_NEU, 1).replace(ENDE_ALT, ENDE_NEU, 1)
        was.append('karte')
    alt_agb = 'href="index.html#impressum" style="color:var(--green)">AGB und Datenschutzerklärung'
    if alt_agb in s:
        s = s.replace(alt_agb, 'href="datenschutz.html" style="color:var(--green)">AGB und Datenschutzerklärung')
        was.append('haekchen')
    if not re.search(r'href=["\'][^"\']*datenschutz', s, re.I):
        imp = '<a href="index.html#impressum">Impressum</a>'
        if imp in s:
            s = s.replace(imp, LINKS, 1)
        elif '</body>' in s:
            s = s.replace('</body>', FUSS_OHNE + '</body>', 1)
        was.append('fusszeile')
    return s, was


def main(quelle, ziel, repo):
    im_repo = {os.path.basename(p) for p in glob.glob(os.path.join(repo, '*'))}
    zahl = {}
    for pfad in sorted(glob.glob(os.path.join(quelle, '*.html'))):
        d = os.path.basename(pfad)
        if d in im_repo:
            continue
        p = os.path.join(ziel, d) if os.path.exists(os.path.join(ziel, d)) else pfad
        s = open(p, encoding='utf-8', newline='').read()
        neu, was = umbauen(s)
        if was:
            open(os.path.join(ziel, d), 'w', encoding='utf-8', newline='').write(neu)
            for w in was:
                zahl[w] = zahl.get(w, 0) + 1
    print('Datenschutz-Korrekturen:', ', '.join(f'{k}: {v}' for k, v in sorted(zahl.items())) or 'keine nötig')
    # Prüfen: Nach dem Umbau darf keine Seite mehr unpkg.com laden
    rest = [os.path.basename(p) for p in glob.glob(os.path.join(ziel, '*.html'))
            if 'unpkg.com' in open(p, encoding='utf-8').read()]
    if rest:
        sys.exit('unpkg.com noch in: ' + ', '.join(rest[:10]))


if __name__ == '__main__':
    main(*sys.argv[1:4])
