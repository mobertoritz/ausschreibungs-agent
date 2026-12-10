"""Verlinkt die Ratgeber-Seiten auf heizlast-profi.de (läuft beim Hochladen in website-heizlast.yml).
Aufruf: python3 heizlast-ratgeber-links.py <ordner_vom_server> <zielordner> <repo_ordner_website-heizlast>

- Jede Stadtseite heizlastberechnung-*.html bekommt vor dem Block "In der Nähe" eine Zeile mit Links auf die Ratgeber.
  Liegt im Zielordner schon eine geänderte Fassung (z. B. Schriften ersetzt), wird diese weiterbearbeitet.
- Seiten ohne canonical (Rechner, Wärmepumpen, Energieausweis ...) bekommen einen canonical auf ihre eigene Adresse.
- sitemap.xml bekommt die Ratgeber-Seiten dazu.
Wiederholbar: Seiten, die den Block schon haben, bleiben unverändert. Dateien aus dem Repo-Ordner werden nicht angefasst.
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
]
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


n_stadt = n_can = 0
for pfad in sorted(glob.glob(os.path.join(quelle, 'heizlastberechnung-*.html'))):
    d = os.path.basename(pfad)
    if d in im_repo:
        continue
    s = lesen(d)
    if MARKE in s:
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
                  for d, _ in RATGEBER if f'{BASIS}{d}<' not in s)
    if neu:
        s = s.replace('</urlset>', neu + '</urlset>')
        open(os.path.join(ziel, 'sitemap.xml'), 'w', encoding='utf-8').write(s)
print(f'Stadtseiten mit Ratgeber-Links: {n_stadt}, canonical ergänzt: {n_can}, sitemap ergänzt: {bool(os.path.exists(sm))}')
