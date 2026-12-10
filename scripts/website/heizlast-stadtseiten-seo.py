"""Verbessert die Stadtseiten von heizlast-profi.de für Google.
Aufruf: python3 heizlast-stadtseiten-seo.py <ordner_mit_html> <zielordner>

Liest alle heizlastberechnung-*.html, schreibt geänderte Fassungen in den Zielordner und erzeugt dazu
staedte.html (Übersicht aller Städte), sitemap.xml, robots.txt und .htaccess (Weiterleitung ohne www -> www).

Was geändert wird (Aufbau und Gestaltung bleiben):
- canonical und og:url zeigen auf die echte Adresse (vorher auf den nicht vorhandenen Ordner /stadtseiten/)
- Pfade ../index.html, ../logo.png -> index.html, logo.png
- Titel und Beschreibung mit "Heizlast <Stadt>", PLZ und Nutzen statt Einheitstext
- feste Temperaturen (ca. -16 °C für ganz MV usw.) ersetzt durch: Normaußentemperatur nach PLZ aus DIN/TS 12831-1
- "im Bayern" -> "in Bayern", Offenbach (63065) liegt in Hessen
- Hero "vor Ort" -> digital, "Anerkannt von:" -> "Grundlagen:", Jahr 2025 -> 2026
- neuer Block "In der Nähe": die 10 nächsten Städte mit Entfernung (aus den Kartenkoordinaten berechnet),
  dazu Links auf alle Städte des Bundeslands und auf die Übersicht. Damit hat jede Seite eingehende Links.
- Brotkrumen mit Übersichtsseite, BreadcrumbList im strukturierten Datenblock
Das Skript ist wiederholbar: auf bereits geänderte Seiten angewendet, ändert es nichts mehr.
"""
import glob, html, json, math, os, re, sys
from datetime import date

BASIS = 'https://www.heizlast-profi.de/'
quelle, ziel = sys.argv[1], sys.argv[2]
os.makedirs(ziel, exist_ok=True)

LAND_KORREKTUR = {'heizlastberechnung-offenbach.html': 'Hessen'}
LAND_LANG = {'NRW': 'Nordrhein-Westfalen'}


def km(a, b):
    r = 6371.0
    p1, p2 = math.radians(a[0]), math.radians(b[0])
    dp, dl = p2 - p1, math.radians(b[1] - a[1])
    h = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(h))


def slug(text):
    t = text.lower()
    for a, b in (('ä', 'ae'), ('ö', 'oe'), ('ü', 'ue'), ('ß', 'ss')):
        t = t.replace(a, b)
    return re.sub(r'[^a-z0-9]+', '-', t).strip('-')


# 1) Alle Seiten einlesen
seiten = {}
for pfad in sorted(glob.glob(os.path.join(quelle, 'heizlastberechnung-*.html'))):
    datei = os.path.basename(pfad)
    s = open(pfad, encoding='utf-8', newline='').read()
    name = html.unescape(re.search(r'<h1>Heizlastberechnung<br/><em>([^<]*)</em>', s).group(1))
    plz = re.search(r'"postalCode": "(\d{5})"', s).group(1)
    land = re.search(r'Weitere Städte in <em>([^<]*)</em>|Alle Städte in <em>([^<]*)</em>', s)
    land = land.group(1) or land.group(2)
    land = LAND_KORREKTUR.get(datei, land)
    lat, lng = map(float, re.search(r'const lat = ([\d.]+), lng = ([\d.]+)', s).groups())
    seiten[datei] = dict(s=s, name=name, plz=plz, land=land, pos=(lat, lng))

laender = {}
for d, x in seiten.items():
    laender.setdefault(x['land'], []).append(d)
for l in laender:
    laender[l].sort(key=lambda d: seiten[d]['name'])


def link(d, text=None):
    return f'<a href="{d}" class="region-link">{html.escape(text or seiten[d]["name"])}</a>'


# 2) Seiten umbauen
geaendert = 0
for d, x in seiten.items():
    s, name, plz, land = x['s'], x['name'], x['plz'], x['land']
    n = html.escape(name)
    land_txt = LAND_LANG.get(land, land)
    url = BASIS + d
    alt = s

    # Adresse
    s = s.replace(BASIS + 'stadtseiten/', BASIS)
    s = s.replace('href="../', 'href="').replace('src="../', 'src="')

    # Titel, Beschreibung, OG
    titel = f'Heizlastberechnung {n} – Heizlast für Wärmepumpe ab 199 € | Heizlast-Profi.de'
    beschr = (f'Heizlast in {n} ({plz}) raumweise nach DIN EN 12831 berechnen lassen: digital aus Ihren '
              f'Grundrissen, Ergebnis in 48 h, Festpreis ab 199 €. Für Wärmepumpe, Heizungstausch und Förderantrag.')
    s = re.sub(r'<title>[^<]*</title>', f'<title>{titel}</title>', s, count=1)
    s = re.sub(r'<meta name="description" content="[^"]*"/>', f'<meta name="description" content="{beschr}"/>', s, count=1)
    s = re.sub(r'<meta property="og:title" content="[^"]*"/>', f'<meta property="og:title" content="Heizlastberechnung {n} – Heizlast-Profi.de"/>', s, count=1)
    s = re.sub(r'<meta property="og:description" content="[^"]*"/>', f'<meta property="og:description" content="{beschr}"/>', s, count=1)

    # Bundesland (Offenbach) und Grammatik
    if d in LAND_KORREKTUR:
        s = s.replace('Bayern', land)
    s = s.replace(f') im {land}.', f') in {land_txt}.')

    # Temperaturen: keine pauschalen Werte je Bundesland mehr
    s = re.sub(r'Normaußentemperatur -?\d+ °C für ([^<]*) berücksichtigt',
               r'Normaußentemperatur für \1 nach Postleitzahl', s)
    s = re.sub(r'<p>Die Normaußentemperatur für [^<]* beträgt ca\. <strong>-?\d+ °C</strong>\. Diese fließt',
               f'<p>Die Normaußentemperatur für {n} ({plz}) übernehmen wir standortgenau nach Postleitzahl aus der '
               f'DIN/TS 12831-1, nicht als Pauschalwert für das ganze Bundesland. Sie fließt', s)
    s = re.sub(r'verwenden wir die Normaußentemperatur von ca\. -?\d+ °C gemäß DIN EN 12831-1 und den regionalen Klimadaten für [^<]*\.',
               f'verwenden wir die Normaußentemperatur und die Jahresmitteltemperatur, die die DIN/TS 12831-1 für die '
               f'Postleitzahl {plz} vorgibt. So wird die Heizlast für den tatsächlichen Standort berechnet.', s)

    # Hero, Vertrauensleiste, Jahr
    s = s.replace('<div class="hero-tag">Heizlastberechnung vor Ort</div>',
                  f'<div class="hero-tag">Digital für {n} &amp; Umgebung</div>')
    s = s.replace('<span class="trust-label">Anerkannt von:</span>', '<span class="trust-label">Grundlagen:</span>')
    s = s.replace('© 2025 Heizlast-Profi.de', '© 2026 Heizlast-Profi.de')

    # Brotkrumen
    if 'href="staedte.html">Städte</a>' not in s:
        s = s.replace('<a href="index.html#leistung">Heizlastberechnung</a> › ',
                      '<a href="index.html#leistung">Heizlastberechnung</a> › <a href="staedte.html">Städte</a> › ')

    # Nachbarstädte (aus Koordinaten)
    nah = sorted((km(x['pos'], y['pos']), e) for e, y in seiten.items() if e != d)
    naechste = nah[:10]
    im_umkreis = [e for k, e in nah if k <= 30]
    if im_umkreis:
        satz = (f' In unserer Übersicht liegen {len(im_umkreis)} weitere Orte im Umkreis von 30 km um {n}, '
                f'zum Beispiel {html.escape(seiten[naechste[0][1]]["name"])} ({naechste[0][0]:.0f} km).')
    else:
        satz = (f' Der nächste Ort aus unserer Übersicht ist {html.escape(seiten[naechste[0][1]]["name"])} '
                f'({naechste[0][0]:.0f} km entfernt).')
    s = re.sub(r'(Unser Service ist vollständig digital – kein Vor-Ort-Termin nötig\.)(</p>\s*<div class="map-wrap">)',
               lambda m: m.group(1) + satz + m.group(2), s, count=1)

    nah_links = '\n'.join(link(e, f'{seiten[e]["name"]} · {k:.0f} km') for k, e in naechste)
    land_links = '\n'.join(link(e) for e in laender[land] if e != d)
    block = f'''<!-- REGION LINKS -->
  <div class="section">
    <h2>Heizlastberechnung in der Nähe von <em>{n}</em></h2>
    <p>Die nächstgelegenen Orte, für die wir ebenfalls Heizlastberechnungen erstellen. Die Entfernung ist Luftlinie.</p>
    <div class="region-links">{nah_links}</div>
  </div>

  <div class="section">
    <h2>Alle Städte in <em>{html.escape(land_txt)}</em></h2>
    <p>Wir arbeiten digital und erstellen Heizlastberechnungen in ganz {html.escape(land_txt)} und deutschlandweit. <a href="staedte.html" style="color:var(--green)">Alle Städte im Überblick →</a></p>
    <div class="region-links">{land_links}</div>
  </div>

</main>'''
    s = re.sub(r'<!-- REGION LINKS -->.*?</main>', lambda m: block, s, count=1, flags=re.S)

    # Strukturierte Daten: BreadcrumbList ergänzen
    if 'BreadcrumbList' not in s:
        bc = {"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [
            {"@type": "ListItem", "position": 1, "name": "Startseite", "item": BASIS},
            {"@type": "ListItem", "position": 2, "name": "Städte", "item": BASIS + 'staedte.html'},
            {"@type": "ListItem", "position": 3, "name": f"Heizlastberechnung {name}", "item": url}]}
        s = s.replace('</body>', '<script type="application/ld+json">\n' + json.dumps(bc, ensure_ascii=False, indent=2) + '\n</script>\n</body>', 1)

    # Prüfen
    for m in re.finditer(r'<script type="application/ld\+json">(.*?)</script>', s, flags=re.S):
        json.loads(m.group(1))
    for fehler in ('stadtseiten/', '../', ' im ' + land + '.', 'vor Ort</div>'):
        if fehler in s:
            sys.exit(f'{d}: noch "{fehler}" enthalten')
    if re.search(r'Normaußentemperatur[^<]{0,40}-\d+ °C', s):
        sys.exit(f'{d}: noch pauschale Normaußentemperatur enthalten')
    if f'<link rel="canonical" href="{url}"/>' not in s:
        sys.exit(f'{d}: canonical fehlt')
    if s != alt:
        open(os.path.join(ziel, d), 'w', encoding='utf-8', newline='').write(s)
        geaendert += 1

# 3) Übersichtsseite staedte.html (Kopf und Stil von einer Stadtseite übernommen)
vorlage = open(os.path.join(ziel, 'heizlastberechnung-rostock.html'), encoding='utf-8').read() \
    if os.path.exists(os.path.join(ziel, 'heizlastberechnung-rostock.html')) else seiten['heizlastberechnung-rostock.html']['s']
stil = re.search(r'<style>.*?</style>', vorlage, flags=re.S).group(0)
nav = re.search(r'<!-- NAV -->.*?</nav>', vorlage, flags=re.S).group(0)
fuss = re.search(r'<!-- FOOTER -->.*?</footer>', vorlage, flags=re.S).group(0)
reihenfolge = sorted(laender, key=lambda l: LAND_LANG.get(l, l))
inhalt = []
sprung = ' · '.join(f'<a href="#{slug(LAND_LANG.get(l, l))}" style="color:var(--green)">{html.escape(LAND_LANG.get(l, l))}</a>' for l in reihenfolge)
for l in reihenfolge:
    lt = LAND_LANG.get(l, l)
    inhalt.append(f'''  <div class="section" id="{slug(lt)}">
    <h2>Heizlastberechnung in <em>{html.escape(lt)}</em></h2>
    <div class="region-links">{''.join(link(e) for e in laender[l])}</div>
  </div>''')
beschr = (f'Heizlastberechnung nach DIN EN 12831 in {len(seiten)} Städten in ganz Deutschland: digital aus Ihren '
          f'Grundrissen, Ergebnis in 48 h, ab 199 €. Wählen Sie Ihre Stadt.')
uebersicht = f'''<!DOCTYPE html>
<html lang="de">
<head>
  <meta charset="UTF-8"/>
  <meta name="viewport" content="width=device-width, initial-scale=1.0"/>
  <title>Heizlastberechnung in Ihrer Stadt – alle Städte | Heizlast-Profi.de</title>
  <meta name="description" content="{beschr}"/>
  <link rel="canonical" href="{BASIS}staedte.html"/>
  <link rel="icon" type="image/png" href="logo.png"/>
  <link href="fonts.css" rel="stylesheet"/>
  {stil}
</head>
<body>

{nav}

<div class="hero">
  <div class="hero-inner">
    <div class="hero-tag">Deutschlandweit, digital</div>
    <h1>Heizlastberechnung<br/><em>in Ihrer Stadt</em></h1>
    <p>Wir berechnen die Heizlast nach DIN EN 12831 raumweise aus Ihren Grundrissen. Ein Termin vor Ort ist nicht nötig, deshalb arbeiten wir für Objekte in ganz Deutschland. Hier finden Sie alle {len(seiten)} Städte mit eigener Seite.</p>
  </div>
</div>

<main>
  <div class="breadcrumb"><a href="index.html">Startseite</a> › Städte</div>
  <div class="section"><p>{sprung}</p></div>
{chr(10).join(inhalt)}
</main>

{fuss}
</body>
</html>
'''
open(os.path.join(ziel, 'staedte.html'), 'w', encoding='utf-8').write(uebersicht)

# 4) sitemap.xml mit Hauptseiten, Übersicht und allen Städten
heute = date.today().isoformat()
haupt = ['', 'staedte.html', 'heizlast-rechner.html', 'jaz-rechner.html', 'hydraulischer-abgleich.html',
         'heizflaechen-auslegung.html', 'waermepumpen.html', 'energieausweis.html', 'blog.html',
         'blog-geg-reform-2026.html', 'datenschutz.html',
         'ratgeber-heizlastberechnung-din-en-12831.html', 'ratgeber-waermepumpe-altbau-heizlast.html',
         'ratgeber-foerderung-waermepumpe-2026.html', 'ratgeber-gebaeudemodernisierungsgesetz-2026.html', 'ratgeber-heizlast-neubau.html']
haupt = [h for h in haupt if h == '' or h == 'staedte.html' or os.path.exists(os.path.join(quelle, h))]
zeilen = [f'  <url><loc>{BASIS}{h}</loc><lastmod>{heute}</lastmod></url>' for h in haupt]
zeilen += [f'  <url><loc>{BASIS}{d}</loc><lastmod>{heute}</lastmod></url>' for d in sorted(seiten)]
open(os.path.join(ziel, 'sitemap.xml'), 'w', encoding='utf-8').write(
    '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    + '\n'.join(zeilen) + '\n</urlset>\n')

# 5) robots.txt
open(os.path.join(ziel, 'robots.txt'), 'w', encoding='utf-8').write(
    'User-agent: *\nDisallow: /sicherung/\nDisallow: /landingpages/\n\nSitemap: ' + BASIS + 'sitemap.xml\n')

# 6) .htaccess: heizlast-profi.de (ohne www) -> https://www.heizlast-profi.de (http -> https macht Strato schon) (eine Adresse für Google)
open(os.path.join(ziel, '.htaccess'), 'w', encoding='utf-8').write(
    '# Eine einzige Adresse für Google: immer https://www.heizlast-profi.de\n'
    'RewriteEngine On\n'
    'RewriteCond %{HTTP_HOST} ^heizlast-profi\\.de$ [NC]\n'
    'RewriteRule ^(.*)$ https://www.heizlast-profi.de/$1 [R=301,L]\n')

print('Stadtseiten geändert:', geaendert, 'von', len(seiten))
print('Ohne eingehende Links vorher: siehe Analyse; jetzt hat jede Seite Links aus Nachbar- und Landesblock.')
