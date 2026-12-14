"""Verlinkt die Ratgeber-Seiten auf heizlast-profi.de (läuft beim Hochladen in website-heizlast.yml).
Aufruf: python3 heizlast-ratgeber-links.py <ordner_vom_server> <zielordner> <repo_ordner_website-heizlast>

- Jede Stadtseite heizlastberechnung-*.html bekommt vor dem Block "In der Nähe" eine Zeile mit Links auf die Ratgeber.
  Liegt im Zielordner schon eine geänderte Fassung (z. B. Schriften ersetzt), wird diese weiterbearbeitet.
- Seiten ohne canonical (Rechner, Wärmepumpen, Energieausweis ...) bekommen einen canonical auf ihre eigene Adresse.
- sitemap.xml bekommt die Ratgeber-Seiten dazu.
- Veralteter GEG-2024-Hinweis (Absatz + FAQ) wird durch den Stand nach Gebäudemodernisierungsgesetz ersetzt.
Wiederholbar: Seiten mit Block bekommen nur neu dazugekommene Ratgeber ergänzt. Dateien aus dem Repo-Ordner werden nicht angefasst.
"""
import glob, os, re, sys
from datetime import date

quelle, ziel, repo = sys.argv[1:4]
BASIS = 'https://www.heizlast-profi.de/'
RATGEBER = [
    ('ratgeber-heizlastberechnung-din-en-12831.html', 'Heizlastberechnung nach DIN EN 12831'),
    ('ratgeber-waermepumpe-altbau-heizlast.html', 'Wärmepumpe im Altbau'),
    ('ratgeber-foerderung-waermepumpe-2026.html', 'Förderung 2026'),
    ('ratgeber-gebaeudemodernisierungsgesetz-2026.html', 'Gebäudemodernisierungsgesetz'),
    ('ratgeber-heizlast-neubau.html', 'Heizlast im Neubau'),
    ('ratgeber-hydraulischer-abgleich-mehrfamilienhaus.html', 'Abgleich im Mehrfamilienhaus'),
]
# weitere eigene Seiten aus dem Repo, die nur in die sitemap kommen
WEITERE_SEITEN = [('fuer-shk-betriebe.html', 'Für SHK-Betriebe')]
MARKE = '<!-- ratgeber-links -->'
BLOCK = (MARKE + '\n  <div class="section">\n    <h2>Ratgeber zur <em>Heizlast</em></h2>\n'
         '    <p>Hintergründe zu Berechnung, Wärmepumpe, Förderung und Gesetz, unabhängig vom Standort.</p>\n'
         '    <div class="region-links">' +
         ''.join(f'<a href="{d}" class="region-link">{t}</a>' for d, t in RATGEBER) + '</div>\n  </div>\n\n  ')
OHNE_CANONICAL_PRUEFEN = ['heizlast-rechner.html', 'jaz-rechner.html', 'hydraulischer-abgleich.html', 'heizflaechen-auslegung.html',
                          'waermepumpen.html', 'energieausweis.html', 'datenschutz.html', 'staedte.html']

im_repo = {os.path.basename(p) for p in glob.glob(os.path.join(repo, '*'))}


def lesen(d):
    p = os.path.join(ziel, d)
    if not os.path.exists(p):
        p = os.path.join(quelle, d)
    return open(p, encoding='utf-8', newline='').read()


GEG_ALT = ('Seit dem <strong>GEG 2024 (Gebäudeenergiegesetz)</strong> ist die normgerechte Heizlastberechnung beim Einbau '
           'neuer Wärmepumpen und Heizungsanlagen oft gesetzlich vorgeschrieben.')
GEG_NEU = ('Seit dem 29. Juli 2026 gilt statt des GEG das <strong>Gebäudemodernisierungsgesetz (GModG)</strong>. Die normgerechte '
           'Heizlastberechnung nach DIN EN 12831-1 bleibt die Grundlage, um Wärmepumpe und Heizflächen richtig auszulegen, und sie wird '
           'für den hydraulischen Abgleich nach Verfahren B gebraucht, den die KfW für die Heizungsförderung verlangt.')
FAQ_ALT = re.compile(r'Ja – seit dem GEG 2024 ist die Heizlastberechnung beim Einbau von Wärmepumpen in (.+?) und ganz Deutschland '
                     r'häufig gesetzlich vorgeschrieben\. Für BAFA- und KfW-Förderung ist sie zwingend erforderlich\.')


def faq_neu(m):
    return ('Für die KfW-Heizungsförderung ist ein hydraulischer Abgleich Voraussetzung, und beim Abgleich nach Verfahren B wird die '
            f'Heizlast raumweise berechnet. Auch ohne Förderung ist sie die Grundlage, damit die Wärmepumpe in {m.group(1)} richtig '
            'dimensioniert ist. Die frühere Vorgabe aus dem GEG 2024 ist seit 29. Juli 2026 durch das '
            '<a href="ratgeber-gebaeudemodernisierungsgesetz-2026.html">Gebäudemodernisierungsgesetz</a> ersetzt '
            '(Quelle: <a href="https://www.kfw.de/inlandsfoerderung/Privatpersonen/Bestehende-Immobilie/F%C3%B6rderprodukte/'
            'Heizungsf%C3%B6rderung-f%C3%BCr-Privatpersonen-Wohngeb%C3%A4ude-(458)/" rel="noopener" target="_blank">KfW 458</a>).')


n_stadt = n_geg = n_can = 0
for pfad in sorted(glob.glob(os.path.join(quelle, 'heizlastberechnung-*.html'))):
    d = os.path.basename(pfad)
    if d in im_repo:
        continue
    s = lesen(d)
    vorher = s
    s = s.replace(GEG_ALT, GEG_NEU)
    s = FAQ_ALT.sub(faq_neu, s)
    if s != vorher:
        n_geg += 1
    s = s.replace('<img src="logo.png"', '<img src="logo-klein.png"')  # 1,1 MB Logo durch 45 KB Fassung ersetzen (Original bleibt auf dem Server)
    if MARKE in s:
        # Block schon da: später dazugekommene Ratgeber in die vorhandene Linkzeile ergänzen
        i = s.find('<div class="region-links">', s.find(MARKE))
        j = s.find('</div>', i) if i >= 0 else -1
        fehlt = [(d, t) for d, t in RATGEBER if f'href="{d}"' not in s[i:j]] if j > 0 else []
        if fehlt:
            s = s[:j] + ''.join(f'<a href="{d}" class="region-link">{t}</a>' for d, t in fehlt) + s[j:]
            n_stadt += 1
        if s != vorher:
            open(os.path.join(ziel, d), 'w', encoding='utf-8', newline='').write(s)
        continue
    # als eigener Abschnitt vor dem Block "In der Nähe" (<!-- REGION LINKS -->), sonst vor </main>
    pos = s.find('<!-- REGION LINKS -->')
    if pos < 0:
        pos = s.find('</main>')
    if pos < 0:
        print('kein Platz gefunden:', d)
        continue
    s = s[:pos] + BLOCK + s[pos:]
    open(os.path.join(ziel, d), 'w', encoding='utf-8', newline='').write(s)
    n_stadt += 1

for d in OHNE_CANONICAL_PRUEFEN:
    if d in im_repo or not os.path.exists(os.path.join(quelle, d)):
        continue
    s = lesen(d)
    if 'rel="canonical"' in s or 'noindex' in s:
        continue
    s = s.replace('</title>', f'</title>\n  <link rel="canonical" href="{BASIS}{d}"/>', 1)
    open(os.path.join(ziel, d), 'w', encoding='utf-8', newline='').write(s)
    n_can += 1

sm = os.path.join(quelle, 'sitemap.xml')
if os.path.exists(sm):
    s = open(sm, encoding='utf-8').read()
    neu = ''.join(f'<url><loc>{BASIS}{d}</loc><lastmod>{date.today().isoformat()}</lastmod></url>\n'
                  for d, _ in RATGEBER + WEITERE_SEITEN if f'{BASIS}{d}<' not in s)
    if neu:
        s = s.replace('</urlset>', neu + '</urlset>')
        open(os.path.join(ziel, 'sitemap.xml'), 'w', encoding='utf-8').write(s)
print(f'Stadtseiten mit Ratgeber-Links: {n_stadt}, GEG-Text aktualisiert: {n_geg}, canonical ergänzt: {n_can}, sitemap ergänzt: {bool(os.path.exists(sm))}')
