"""Erzeugt website-heizlast/fuer-shk-betriebe.html: Seite für SHK-Fachbetriebe (Heizlast als Zuarbeit).
Aufruf: python3 scripts/website/heizlast-shk-seite.py

Ton: Fachmann zu Fachmann, Leistung + Nutzen, keine Belehrung über Gesetze oder Fristen, keine Bewertungen,
keine Referenzen mit Namen, keine Partnerpreise (Mo hat sie noch nicht festgelegt).
Gestaltung = Stil der Ratgeber-Seiten (ratgeber/stil.css) plus ein paar eigene Bausteine.
"""
import html, json, os

HIER = os.path.dirname(os.path.abspath(__file__))
ZIEL = os.path.join(HIER, '..', '..', 'website-heizlast')
BASIS = 'https://www.heizlast-profi.de/'
DATEI = 'fuer-shk-betriebe.html'
URL = BASIS + DATEI
MAIL = 'info@heizlast-profi.de'
MAPS = 'https://maps.app.goo.gl/HTxGbx2cBHegQALB9'  # Google-Unternehmensprofil
BETREFF = 'SHK-Partner%3A%20Projekt%20anfragen'

TITEL = 'Heizlastberechnung für SHK-Betriebe in 48 h'
BESCHR = ('Raumweise Heizlast nach DIN EN 12831-1, Heizkörper-Check und Abgleich nach Verfahren B als Zuarbeit für '
          'SHK-Betriebe. Festpreis, 48 Stunden.')

STIL = open(os.path.join(HIER, 'ratgeber', 'stil.css'), encoding='utf-8').read() + """
    .wrap{max-width:1000px;margin:0 auto;padding:0 5%}
    .shk-sek{padding:2.6rem 0;border-bottom:1px solid var(--border)}
    .shk-sek h2{font-family:'Cormorant Garamond',serif;font-weight:400;font-size:2rem;color:var(--navy);margin:0 0 .4rem}
    .shk-sek h2 em{color:var(--orange);font-style:italic}
    .shk-sek > .wrap > p.lead{color:var(--muted);max-width:640px;margin:0 0 1.6rem}
    .raster{display:grid;grid-template-columns:repeat(4,1fr);gap:1rem}
    @media(max-width:900px){.raster{grid-template-columns:repeat(2,1fr)}}
    @media(max-width:520px){.raster{grid-template-columns:1fr}}
    .karte{background:white;border:1px solid var(--border);border-radius:10px;padding:1.2rem 1.3rem}
    .karte h3{font-size:1rem;color:var(--navy);margin:0 0 .5rem;font-weight:500}
    .karte p,.karte li{font-size:.88rem;color:var(--muted);line-height:1.6;margin:0}
    .karte ul{padding-left:1.1rem;margin:.3rem 0 0}
    .nr{font-family:'Cormorant Garamond',serif;color:var(--orange);font-size:1.8rem;line-height:1;display:block;margin-bottom:.4rem}
    .vergleich{width:100%;border-collapse:collapse;font-size:.88rem;background:white;border:1px solid var(--border);border-radius:10px;overflow:hidden}
    .vergleich th,.vergleich td{text-align:left;padding:.7rem .9rem;border-bottom:1px solid var(--border);vertical-align:top}
    .vergleich th{background:var(--navy);color:white;font-weight:500}
    .vergleich td:first-child{color:var(--navy);font-weight:500;width:34%}
    .vergleich tr:last-child td{border-bottom:none}
    .faq-q{color:var(--navy);font-weight:500;margin:1.2rem 0 .3rem;font-size:.95rem}
    .faq p{color:var(--muted);font-size:.92rem;line-height:1.7;margin:0}
    .knoepfe{display:flex;flex-wrap:wrap;gap:.7rem;margin-top:1.4rem}
    .btn-zweit{display:inline-block;border:1px solid rgba(255,255,255,.5);color:white;padding:.75rem 1.4rem;border-radius:6px;font-size:.9rem}
    .cta-box .knoepfe{justify-content:center}
    @media(max-width:640px){.vergleich td:first-child{width:auto}.shk-sek h2{font-size:1.6rem}}
"""

LEISTUNG = [
    ('Raumweise Heizlast', ['DIN EN 12831-1 mit DIN/TS 12831-1', 'Normaußentemperatur nach Standort', 'Bauteile und Annahmen offen ausgewiesen', 'Bericht im Aufbau der Formblätter']),
    ('Heizkörper-Check', ['vorhandene Heizkörper gegen die Raumheizlast', 'bei der geplanten Vorlauftemperatur', 'zeigt, welche Räume tauschen müssen']),
    ('Hydraulischer Abgleich', ['Verfahren B auf Basis der Raumheizlast', 'Volumenströme und Ventilvoreinstellung', 'Monteur-Blatt für die Baustelle']),
    ('Übergabe', ['PDF für Akte und Förderantrag', 'Werte auf Wunsch im Grundriss eingezeichnet', 'DXF, IFC oder CSV für Ihre Software']),
]

ABLAUF = [
    ('Unterlagen schicken', 'Grundrisse, Baujahr, Sanierungsstand, Heizkörperliste oder Fotos. Ein Handyfoto vom Plan reicht oft.'),
    ('Festpreis', 'Sie bekommen vorab den Preis. Fehlt etwas, frage ich gezielt nach, einmal und gesammelt.'),
    ('48 Stunden', 'Ergebnis in der Regel innerhalb von 48 Stunden nach Auftrag, bei Bedarf schneller.'),
    ('Sie übernehmen', 'Gerät auswählen, Heizflächen planen, Abgleich einstellen. Die Bestätigung für die Förderung geben Sie als Fachbetrieb ab.'),
]

VERGLEICH = [
    ('Selbst rechnen', 'Bindet Büro oder Meister, Software und Pflege der Bauteilkataloge kosten laufend.'),
    ('Hersteller-Service', 'Oft mehrere Wochen Wartezeit, ausgelegt auf das eigene Gerät.'),
    ('Heizlast-Profi.de', 'Herstellerneutral, Festpreis je Projekt, Ergebnis in 48 Stunden, kein Abo und keine Software.'),
]

FAQ = [
    ('Tritt der Planer bei meinem Kunden auf?',
     'Nein. Ich arbeite Ihnen zu. Den Kontakt zum Kunden halten Sie, auf Wunsch geht das Ergebnis nur an Sie.'),
    ('Wer bestätigt den hydraulischen Abgleich für die Förderung?',
     'Das machen Sie als ausführender Fachbetrieb. Sie bekommen von mir die Berechnung und die Einstellwerte, die Sie dafür brauchen.'),
    ('Welche Unterlagen brauchen Sie mindestens?',
     'Grundrisse aller beheizten Geschosse mit Maßen, das Baujahr und was saniert wurde. Für den Heizkörper-Check zusätzlich Typ und Maße der Heizkörper, gerne als Fotos.'),
    ('Wie wird abgerechnet?',
     'Pro Projekt zum Festpreis, den Sie vor Beginn kennen. Für Betriebe mit regelmäßigen Aufträgen gibt es Partnerkonditionen. Keine Mindestmenge, kein Vertrag.'),
    ('Arbeiten Sie auch für Energieberater?',
     'Ja, genauso: Sie schicken Ihre Aufnahme, ich rechne. Prüfung, Beratung und Unterschrift bleiben bei Ihnen.'),
    ('Rechnen Sie auch Mehrfamilienhäuser und Neubauten?',
     'Ja. Für größere Objekte gibt es ein eigenes Angebot nach Unterlagen.'),
]


def mailto(betreff=BETREFF):
    return f'mailto:{MAIL}?subject={betreff}'


def seite():
    ld = [
        {'@context': 'https://schema.org', '@type': 'Service', 'name': 'Heizlastberechnung für SHK-Fachbetriebe',
         'serviceType': 'Heizlastberechnung nach DIN EN 12831-1, hydraulischer Abgleich Verfahren B',
         'description': BESCHR, 'areaServed': {'@type': 'Country', 'name': 'Deutschland'},
         'audience': {'@type': 'BusinessAudience', 'audienceType': 'SHK-Fachbetriebe'},
         'provider': {'@type': 'Organization', 'name': 'Heizlast-Profi.de', 'url': BASIS, 'email': MAIL, 'sameAs': [MAPS]}, 'url': URL},
        {'@context': 'https://schema.org', '@type': 'BreadcrumbList', 'itemListElement': [
            {'@type': 'ListItem', 'position': 1, 'name': 'Startseite', 'item': BASIS},
            {'@type': 'ListItem', 'position': 2, 'name': 'Für SHK-Betriebe', 'item': URL}]},
        {'@context': 'https://schema.org', '@type': 'FAQPage', 'mainEntity': [
            {'@type': 'Question', 'name': q, 'acceptedAnswer': {'@type': 'Answer', 'text': a}} for q, a in FAQ]},
    ]
    t = html.escape(TITEL)
    leistung = ''.join(f'<div class="karte"><h3>{html.escape(h)}</h3><ul>' + ''.join(f'<li>{html.escape(x)}</li>' for x in l) + '</ul></div>' for h, l in LEISTUNG)
    ablauf = ''.join(f'<div class="karte"><span class="nr">{i:02d}</span><h3>{html.escape(h)}</h3><p>{html.escape(x)}</p></div>' for i, (h, x) in enumerate(ABLAUF, 1))
    vergleich = '<table class="vergleich"><tr><th>Weg</th><th>Was das für Ihren Betrieb heißt</th></tr>' + ''.join(
        f'<tr><td>{html.escape(a)}</td><td>{html.escape(b)}</td></tr>' for a, b in VERGLEICH) + '</table>'
    faq = ''.join(f'<p class="faq-q">{html.escape(q)}</p><p>{html.escape(a)}</p>' for q, a in FAQ)
    return f'''<!DOCTYPE html>
<html lang="de">
<head>
  <meta charset="UTF-8"/>
  <meta name="viewport" content="width=device-width, initial-scale=1.0"/>
  <title>{t} | Heizlast-Profi.de</title>
  <meta name="description" content="{html.escape(BESCHR)}"/>
  <link rel="canonical" href="{URL}"/>
  <meta property="og:type" content="website"/>
  <meta property="og:title" content="{t}"/>
  <meta property="og:description" content="{html.escape(BESCHR)}"/>
  <meta property="og:url" content="{URL}"/>
  <meta property="og:image" content="{BASIS}logo.png"/>
  <link rel="icon" type="image/png" href="logo.png"/>
  <link href="fonts.css" rel="stylesheet"/>
  <script type="application/ld+json">{json.dumps(ld, ensure_ascii=False)}</script>
  <style>{STIL}</style>
</head>
<body>

<nav>
  <a href="index.html" class="nav-logo">
    <img src="logo-klein.png" alt="Heizlast-Profi Logo" width="42" height="42"/>
    <div class="nav-logo-text"><span class="nblue">heizlast-</span><span class="ngreen">profi</span><span class="nblue">.de</span></div>
  </a>
  <div class="nav-links">
    <a href="blog.html">Ratgeber</a>
    <a href="staedte.html">Städte</a>
    <a href="{mailto()}" class="nav-cta">Projekt schicken →</a>
  </div>
</nav>

<div class="post-hero">
  <div class="post-hero-inner">
    <div class="breadcrumb"><a href="index.html">Startseite</a> › Für SHK-Betriebe</div>
    <div class="post-cat">Für SHK-Fachbetriebe</div>
    <h1>Die Heizlast rechne ich.<br/><em>Sie bauen die Wärmepumpe ein.</em></h1>
    <div class="post-lead">Raumweise Heizlast, Heizkörper-Check und hydraulischer Abgleich als Zuarbeit für Ihren Betrieb. Herstellerneutral, zum Festpreis, in der Regel in 48 Stunden. Ihr Kunde bleibt Ihr Kunde.</div>
    <div class="knoepfe"><a class="btn-orange" href="{mailto()}">Erstes Projekt schicken →</a><a class="btn-zweit" href="beispiel-heizlastbericht.pdf" target="_blank" rel="noopener">Beispielbericht (PDF)</a></div>
  </div>
</div>

<section class="shk-sek"><div class="wrap">
  <h2>Was Sie <em>bekommen</em></h2>
  <p class="lead">Alles, was zwischen Aufmaß und Geräteauswahl gerechnet werden muss, fertig zum Weiterarbeiten.</p>
  <div class="raster">{leistung}</div>
  <p style="margin-top:1.2rem;font-size:.9rem;color:var(--muted)">So sieht das Ergebnis aus: <a href="beispiel-heizlastbericht.pdf" target="_blank" rel="noopener" style="color:var(--blue);text-decoration:underline">Beispielbericht für ein Musterhaus (PDF, 12 Seiten)</a>.</p>
</div></section>

<section class="shk-sek" id="ablauf"><div class="wrap">
  <h2>So läuft <em>ein Projekt</em></h2>
  <p class="lead">Kein Portal, kein Konto. Unterlagen per E-Mail, Ergebnis per E-Mail.</p>
  <div class="raster">{ablauf}</div>
</div></section>

<section class="shk-sek"><div class="wrap">
  <h2>Warum <em>abgeben</em></h2>
  <p class="lead">Wenn die Auftragsbücher voll sind, ist die Heizlast die Arbeit, die liegen bleibt. Abgegeben wird sie zur Position auf Ihrer Rechnung.</p>
  {vergleich}
</div></section>

<section class="shk-sek faq"><div class="wrap">
  <h2>Häufige <em>Fragen</em></h2>
  {faq}
</div></section>

<div class="wrap" style="padding-top:2rem;padding-bottom:2.5rem">
  <div class="cta-box">
    <h3>Ein Projekt zum Testen</h3>
    <p>Schicken Sie das nächste Haus, das auf dem Tisch liegt. Sie bekommen den Festpreis vorab und sehen am Ergebnis, ob es passt.</p>
    <div class="knoepfe"><a href="{mailto()}" class="btn-orange">Unterlagen per E-Mail →</a><a href="index.html?als=shk#kontakt" class="btn-zweit">Über das Formular</a></div>
  </div>
</div>

<footer>
  <p>© 2026 Heizlast-Profi.de · Moritz Eisbach · <a href="index.html#impressum">Impressum</a> · <a href="datenschutz.html">Datenschutz</a></p>
  <p><a href="blog.html">Ratgeber</a> · <a href="staedte.html">Städte</a> · <a href="mailto:{MAIL}">{MAIL}</a> · <a href="{MAPS}" target="_blank" rel="noopener">Auf Google&nbsp;Maps</a></p>
</footer>

</body>
</html>
'''


if __name__ == '__main__':
    open(os.path.join(ZIEL, DATEI), 'w', encoding='utf-8').write(seite())
    print('geschrieben', DATEI)
