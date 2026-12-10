"""Macht ausgewählte Stadtseiten von heizlast-profi.de individueller (echte Daten je Stadt).
Aufruf: python3 heizlast-stadtdaten.py <ordner_alt> <ordner_neu>

Liest die Stadtseite aus <ordner_neu> (falls dort schon eine umgebaute Fassung liegt) sonst aus <ordner_alt>
und schreibt das Ergebnis nach <ordner_neu>. Nur Städte, für die in stadtdaten/ Daten liegen.

Daten:
- stadtdaten/baujahr.json: Zensus 2022, Tabelle 3000G-1004 "Gebäude: Baujahr (Mikrozensus-Klassen)",
  Gebäude mit Wohnraum je Gemeinde. Quelle: Statistische Ämter des Bundes und der Länder,
  Zensusdatenbank, Datenlizenz Deutschland – Namensnennung – Version 2.0.
- stadtdaten/texte.json: eigener Absatz je Stadt, der nur auf diesen Daten und allgemeinem Wissen beruht.
Wiederholbar: ein vorhandener Block <!-- STADTDATEN --> wird ersetzt.
"""
import html, json, os, re, sys

hier = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'stadtdaten')
alt, neu = sys.argv[1], sys.argv[2]
os.makedirs(neu, exist_ok=True)
baujahr = json.load(open(os.path.join(hier, 'baujahr.json'), encoding='utf-8'))
texte = json.load(open(os.path.join(hier, 'texte.json'), encoding='utf-8'))
_rg = os.path.join(hier, 'ratgeber.json')
# Ausführliche Abschnitte nur, wenn ratgeber.json freigegeben ist (Entwurf liegt in ratgeber-entwurf.json)
ratgeber = json.load(open(_rg, encoding='utf-8')) if os.path.exists(_rg) else None

# Deutschland gesamt, gleiche Tabelle
DE = {'gesamt': 19957268, 'vor1919': 2606832, '1919-1948': 2276338, '1949-1978': 7085773, '1979-1990': 2460525,
      '1991-2000': 2543904, '2001-2010': 1572606, '2011-2019': 1163362, '2020+': 247929}
GRUPPEN = [('vor 1949', ['vor1919', '1919-1948']), ('1949–1978', ['1949-1978']), ('1979–2000', ['1979-1990', '1991-2000']),
           ('2001–2010', ['2001-2010']), ('ab 2011', ['2011-2019', '2020+'])]
QUELLE = 'https://ergebnisse.zensus2022.de/datenbank/online/statistic/3000G/table/3000G-1004'

STIL = '''<style>
    .bj{margin-top:1.2rem;display:grid;gap:.55rem}
    .bj-row{display:grid;grid-template-columns:5.5rem 1fr 3.2rem;align-items:center;gap:.7rem;font-size:.82rem}
    .bj-lab{color:var(--navy)}
    .bj-bars{display:grid;gap:3px}
    .bj-bar{height:12px;border-radius:3px;background:var(--green)}
    .bj-bar.de{height:6px;background:#c9c3ba}
    .bj-val{text-align:right;color:var(--navy);font-weight:500}
    .bj-leg{display:flex;gap:1.2rem;font-size:.75rem;color:var(--muted);margin-top:.6rem}
    .bj-leg span::before{content:'';display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:.35rem;vertical-align:-1px;background:var(--green)}
    .bj-leg span.de::before{background:#c9c3ba}
    .section p.bj-src{font-size:.72rem;color:var(--muted);margin-top:.8rem;line-height:1.5}
    .section p.bj-src a{color:var(--green)}
    .kz{display:grid;grid-template-columns:repeat(3,1fr);gap:.8rem;margin-top:1.2rem}
    .kz div{background:white;border:1px solid var(--border);border-radius:8px;padding:.8rem 1rem}
    .kz b{display:block;font-family:'Cormorant Garamond',serif;font-size:1.7rem;font-weight:600;color:var(--navy)}
    .kz span{font-size:.75rem;color:var(--muted)}
    @media(max-width:600px){.kz{grid-template-columns:1fr}}
    .rg-tab{width:100%;border-collapse:collapse;margin-top:1rem;font-size:.85rem;background:white;border:1px solid var(--border);border-radius:8px;overflow:hidden}
    .rg-tab th,.rg-tab td{padding:.6rem .8rem;text-align:left;border-bottom:1px solid var(--border)}
    .rg-tab th{background:var(--warm);font-weight:500;color:var(--navy)}
    .rg-tab td{color:var(--navy)}
    .section p.rg-klein{font-size:.75rem;line-height:1.55;margin-top:.7rem}
    .section p a,.rg-liste a{color:var(--green)}
    .rg-liste{margin:.8rem 0 1rem 1.2rem;color:var(--muted);font-size:.92rem;line-height:1.8;font-weight:300}
    .rg-liste b{color:var(--navy);font-weight:500}
  </style>'''


def pz(e, keys):
    return 100 * sum(e[k] for k in keys) / e['gesamt']


def zahl(n):
    return f'{n:,}'.replace(',', '.')


def komma(x):
    return f'{x:.0f}'


fertig = 0
for slug, e in baujahr.items():
    datei = f'heizlastberechnung-{slug}.html'
    pfad = os.path.join(neu, datei) if os.path.exists(os.path.join(neu, datei)) else os.path.join(alt, datei)
    s = open(pfad, encoding='utf-8', newline='').read()
    name = html.unescape(re.search(r'<h1>Heizlastberechnung<br/><em>([^<]*)</em>', s).group(1))
    n = html.escape(name)
    vor79 = pz(e, ['vor1919', '1919-1948', '1949-1978'])
    vor49 = pz(e, ['vor1919', '1919-1948'])
    neu11 = pz(e, ['2011-2019', '2020+'])

    zeilen = []
    for lab, keys in GRUPPEN:
        a, b = pz(e, keys), pz(DE, keys)
        zeilen.append(f'''      <div class="bj-row"><div class="bj-lab">{lab}</div><div class="bj-bars"><div class="bj-bar" style="width:{a:.1f}%"></div><div class="bj-bar de" style="width:{b:.1f}%"></div></div><div class="bj-val">{a:.0f} %</div></div>''')
    a, b, c, d = (round(pz(e, k)) for k in (['vor1919', '1919-1948'], ['1949-1978'], ['1979-1990', '1991-2000'], ['2001-2010', '2011-2019', '2020+']))
    teile = []
    for h2, inhalt in (ratgeber['sektionen'].get(slug, []) if ratgeber else []):
        teile.append(f'  <div class="section">\n    <h2>{h2}</h2>\n    {inhalt}\n  </div>')
    if ratgeber: teile.append(f'  <div class="section">\n    <h2>Welche Heizlast haben Häuser in <em>{n}</em> ungefähr?</h2>\n    <p>Als erste Orientierung: So verteilt sich der Wohngebäudebestand in {n} auf die Baualter, und diese Größenordnung an Heizlast pro Quadratmeter Wohnfläche ist dafür typisch.</p>\n    ' + ratgeber['richt'].format(stadt=n, a=a, b=b, c=c, d=d) + '\n  </div>')
    if ratgeber: teile.append(f'  <div class="section">\n    <h2>Diese Unterlagen brauchen wir für Ihr Haus in <em>{n}</em></h2>\n    ' + ratgeber['unterlagen'] + '\n  </div>')
    if ratgeber and slug in ratgeber['faq']:
        teile.append(f'  <div class="section">\n    <h2>Fragen aus <em>{n}</em></h2>\n    ' + ''.join(f'<div class="faq-item"><div class="faq-q">{q}</div><div class="faq-a">{x}</div></div>' for q, x in ratgeber['faq'][slug]) + '\n  </div>')
    extra = '\n'.join(teile)
    block = f'''<!-- STADTDATEN -->
  <div class="section">
    <h2>Gebäudebestand in <em>{n}</em>: was das für die Heizlast heißt</h2>
    <p>{html.escape(texte[slug])}</p>
    <div class="kz">
      <div><b>{zahl(e["gesamt"])}</b><span>Wohngebäude in {n}</span></div>
      <div><b>{komma(vor79)} %</b><span>vor 1979 gebaut (Deutschland: 60 %)</span></div>
      <div><b>{komma(vor49)} %</b><span>vor 1949 gebaut (Deutschland: 25 %)</span></div>
    </div>
    <div class="bj">
{chr(10).join(zeilen)}
    </div>
    <div class="bj-leg"><span>{n}</span><span class="de">Deutschland</span></div>
    <p class="bj-src">Gebäude mit Wohnraum nach Baujahr, Stand 15.05.2022. Quelle: Statistische Ämter des Bundes und der Länder, <a href="{QUELLE}" rel="noopener" target="_blank">Zensus 2022, Tabelle 3000G-1004</a>, Datenlizenz Deutschland – Namensnennung – Version 2.0. Eigene Berechnung der Anteile.</p>
  </div>
{extra}
  <!-- /STADTDATEN -->

  '''
    if '<!-- STADTDATEN -->' in s:
        s = re.sub(r'<!-- STADTDATEN -->.*?<!-- /STADTDATEN -->\s*', lambda m: block, s, count=1, flags=re.S)
    else:
        s = s.replace('<!-- USP -->', block + '<!-- USP -->', 1)
    if '.bj{' not in s:
        s = s.replace('</head>', '  ' + STIL + '\n</head>', 1)

    # Beschreibung mit einer Zahl, die nur für diese Stadt gilt
    beschr = (f'Heizlastberechnung in {n}: {komma(vor79)} % der Wohngebäude sind vor 1979 gebaut (Zensus 2022). '
              f'Raumweise nach DIN EN 12831 aus Ihren Grundrissen, Ergebnis in 48 h, ab 199 €.')
    s = re.sub(r'<meta name="description" content="[^"]*"/>', f'<meta name="description" content="{beschr}"/>', s, count=1)
    s = re.sub(r'<meta property="og:description" content="[^"]*"/>', f'<meta property="og:description" content="{beschr}"/>', s, count=1)

    if s.count('<!-- STADTDATEN -->') != 1:
        sys.exit(f'{datei}: Block nicht eingefügt')
    open(os.path.join(neu, datei), 'w', encoding='utf-8', newline='').write(s)
    fertig += 1
print('Stadtseiten mit Stadtdaten:', fertig)
