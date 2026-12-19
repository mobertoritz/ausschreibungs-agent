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
KARTE_ALT = re.compile(r'<div id="map">\s*</div>')
KARTE_NEU = ('<div id="map" style="display:flex;flex-direction:column;align-items:center;justify-content:center;gap:.6rem;'
             'background:#eef2f0;text-align:center;padding:1rem">'
             '<button type="button" onclick="karteLaden()" style="background:#0f1e33;color:#fff;border:0;border-radius:8px;'
             'padding:.7rem 1.2rem;font:inherit;cursor:pointer">Karte anzeigen</button>'
             '<small style="color:#5b6372;max-width:30rem">Erst nach dem Klick werden Kartenbilder von OpenStreetMap geladen. '
             'Dabei wird Ihre IP-Adresse an OpenStreetMap übertragen. <a href="datenschutz.html#openstreetmap">Mehr dazu</a></small></div>')
# Auf dem Server haben die Seiten teils Windows-Zeilenenden (\r\n), darum Muster mit \s statt festem Text
START_ALT = re.compile(r"window\.addEventListener\(\s*'load'\s*,\s*function\s*\(\s*\)\s*\{")
START_NEU = ("window.karteLaden = function() { document.getElementById('map').removeAttribute('style'); "
             "document.getElementById('map').innerHTML = '';")
ENDE_ALT = re.compile(r"\}\s*\)\s*;?(\s*)//\s*end window\.load")
ENDE_NEU = "};"
LINKS = '<a href="index.html#impressum">Impressum</a> · <a href="datenschutz.html">Datenschutz</a>'
FUSS_OHNE = ('<p style="text-align:center;font-size:.8rem;padding:1.2rem;margin:0;color:#5b6372">'
             '© Heizlast-Profi.de · Moritz Eisbach · ' + LINKS + '</p>\n')


def umbauen(s):
    """Gibt die geänderte Seite und eine Liste der Änderungen zurück."""
    was = []
    if UNPKG_CSS in s or UNPKG_JS in s:
        s = s.replace(UNPKG_CSS, 'leaflet/leaflet.css').replace(UNPKG_JS, 'leaflet/leaflet.js')
        was.append('leaflet')
    if not re.search(r'href=["\'][^"\']*datenschutz', s, re.I):
        imp = '<a href="index.html#impressum">Impressum</a>'
        if imp in s:
            s = s.replace(imp, LINKS, 1)
        elif '</body>' in s:
            s = s.replace('</body>', FUSS_OHNE + '</body>', 1)
        was.append('fusszeile')
    alt_agb = 'href="index.html#impressum" style="color:var(--green)">AGB und Datenschutzerklärung'
    if alt_agb in s:
        s = s.replace(alt_agb, 'href="datenschutz.html" style="color:var(--green)">AGB und Datenschutzerklärung')
        was.append('haekchen')
    if 'karteLaden' not in s and "L.map('map'" in s and KARTE_ALT.search(s) and START_ALT.search(s) and ENDE_ALT.search(s):
        s = KARTE_ALT.sub(lambda m: KARTE_NEU, s, count=1)
        s = START_ALT.sub(lambda m: START_NEU, s, count=1)
        s = ENDE_ALT.sub(lambda m: ENDE_NEU + m.group(1) + '// Karte erst nach Klick (Datenschutz)', s, count=1)
        was.append('karte')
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
    # Warnung (bricht nicht ab): Stadtseiten, deren Karte noch ohne Klick lädt
    ohne = []
    for pfad in glob.glob(os.path.join(quelle, '*.html')):
        d = os.path.basename(pfad)
        p = os.path.join(ziel, d) if os.path.exists(os.path.join(ziel, d)) else pfad
        t = open(p, encoding='utf-8').read()
        if "L.map('map'" in t and 'karteLaden' not in t:
            ohne.append(d)
    if ohne:
        print(f'WARNUNG: Karte lädt noch ohne Klick auf {len(ohne)} Seiten, z. B. ' + ', '.join(sorted(ohne)[:5]))


if __name__ == '__main__':
    main(*sys.argv[1:4])
