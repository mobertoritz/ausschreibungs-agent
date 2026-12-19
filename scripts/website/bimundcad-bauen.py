"""Erzeugt die HTML-Seiten von bimundcad.de.
Aufruf: rm website-bimundcad/*.html && python3 scripts/website/bimundcad-bauen.py website-bimundcad
Ton: von Fachmann zu Fachmann. Kunden sind Planungsbüros, Generalunternehmer und TGA-Firmen.
Nichts erklären, was die kennen (z. B. was Leistungsphasen sind). Keine Wiederholungen zwischen Abschnitten."""
import os, sys, json
ZIEL = sys.argv[1]
TEL_ANZ, TEL = "01525 2190276", "+4915252190276"
MAIL = "info@bimundcad.de"
STAND = "12/2026"
MENUE = [("tga-planung.html","TGA-Planung"),("bim-datenarbeit.html","BIM-Daten"),("bim-bauteile.html","Bauteile"),("revit-plugins.html","Revit-Plugins"),("entwaesserungsgesuche.html","Entwässerung"),("lueftungskonzept.html","Lüftung"),("planungsbueros.html","Zusammenarbeit")]

def logo(hell=False):
    return '''<svg viewBox="0 0 176 32" role="img" aria-label="BIM und CAD"><rect x=".75" y=".75" width="30.5" height="30.5" fill="none" stroke="currentColor" stroke-width="1.5"/>
<path d="M7 22h8a3 3 0 0 0 3-3v-7" stroke="#e5484d" stroke-width="2.6" fill="none" stroke-linecap="round"/><path d="M14 9h8a3 3 0 0 1 3 3v8" stroke="#3d7bf0" stroke-width="2.6" fill="none" stroke-linecap="round"/>
<text x="42" y="22.5" font-family="Inter Tight,Inter,Segoe UI,Arial,sans-serif" font-size="19" font-weight="700" fill="currentColor" letter-spacing="-.4">BIM <tspan font-weight="400" fill-opacity=".55">und</tspan> CAD</text></svg>'''

PFEIL = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M2 8h12M9 3l5 5-5 5"/></svg>'

# Strukturierte Daten (schema.org) für Google: Firma, Ort, Leistungen
FIRMA = {"@context": "https://schema.org", "@type": "ProfessionalService", "@id": "https://bimundcad.de/#firma",
 "name": "BIM und CAD", "url": "https://bimundcad.de/", "logo": "https://bimundcad.de/assets/icons/icon-512.png",
 "image": "https://bimundcad.de/assets/img/vorschau.jpg", "telephone": TEL, "email": MAIL,
 "description": "TGA-Planung (Heizung, Lüftung, Sanitär, Entwässerung), BIM-Datenarbeit, BIM-Bauteile (Revit-Familien), Revit-Plugins, Entwässerungsgesuche und Lüftungskonzepte für Planungsbüros, Generalunternehmer und TGA-Firmen.",
 "address": {"@type": "PostalAddress", "streetAddress": "Hasenpfad 63", "postalCode": "42929", "addressLocality": "Wermelskirchen", "addressRegion": "NRW", "addressCountry": "DE"},
 "geo": {"@type": "GeoCoordinates", "latitude": 51.14, "longitude": 7.22},
 "areaServed": {"@type": "Country", "name": "Deutschland"},
 "founder": {"@type": "Person", "name": "Moritz Eisbach", "jobTitle": "Technischer Systemplaner HKLS"},
 "knowsAbout": ["TGA-Planung", "Heizlastberechnung DIN EN 12831", "BIM", "IFC", "Revit", "Revit-Familien", "Revit API", "Grundstücksentwässerung DIN 1986-100", "Entwässerungsgesuch", "Lüftungskonzept DIN 1946-6"],
 "hasOfferCatalog": {"@type": "OfferCatalog", "name": "Leistungen", "itemListElement": [
   {"@type": "Offer", "itemOffered": {"@type": "Service", "name": "TGA-Planung LPH 1–9", "url": "https://bimundcad.de/tga-planung.html"}},
   {"@type": "Offer", "itemOffered": {"@type": "Service", "name": "BIM-Datenarbeit", "url": "https://bimundcad.de/bim-datenarbeit.html"}},
   {"@type": "Offer", "itemOffered": {"@type": "Service", "name": "BIM-Bauteile und Revit-Familien", "url": "https://bimundcad.de/bim-bauteile.html"}},
   {"@type": "Offer", "itemOffered": {"@type": "Service", "name": "Revit-Plugins und Automatisierung", "url": "https://bimundcad.de/revit-plugins.html"}},
   {"@type": "Offer", "itemOffered": {"@type": "Service", "name": "Entwässerungsgesuche", "url": "https://bimundcad.de/entwaesserungsgesuche.html"}},
   {"@type": "Offer", "itemOffered": {"@type": "Service", "name": "Lüftungskonzept nach DIN 1946-6", "url": "https://bimundcad.de/lueftungskonzept.html"}}]}}

# ---------- Strichzeichnungen für den Leistungs-Index ----------
def z(tag, attrs, extra=""):
    return f'<{tag} class="z {extra}" pathLength="1" {attrs}/>'

SKIZZE_TGA = f'''<svg class="zeich" viewBox="0 0 260 150" aria-hidden="true">
<path class="duenn" d="M0 62H260M0 112H260"/>
{z("rect",'x="8" y="112" width="46" height="34"')}{z("circle",'cx="31" cy="129" r="11"')}
{z("path",'d="M54 120H86V24" style="--f:#e5484d"',"farbe dick")}{z("path",'d="M54 136H98V30" style="--f:#3d7bf0"',"farbe dick")}
{z("path",'d="M86 40H150M86 90H150" style="--f:#e5484d"',"farbe dick")}{z("path",'d="M98 50H150M98 100H150" style="--f:#3d7bf0"',"farbe dick")}
{z("rect",'x="150" y="34" width="76" height="22"')}{z("rect",'x="150" y="84" width="76" height="22"')}
{z("path",'d="M160 34v22M170 34v22M180 34v22M190 34v22M200 34v22M210 34v22M160 84v22M170 84v22M180 84v22M190 84v22M200 84v22M210 84v22"',"duenn")}
<path class="fliess farbe dick" style="--f:#ffb3b5" d="M54 120H86V40H150"/><path class="fliess farbe dick" style="--f:#a8c6ff" d="M150 100H98V136H54"/>
<text x="104" y="20">VL 55 / RL 45</text><text x="12" y="106">WP</text><text x="232" y="48">OG</text><text x="232" y="98">EG</text>
</svg>'''

def _bim():
    # Grundriss mit 12 Leuchten; die Markierung springt von Leuchte zu Leuchte (CSS-Animation .hopp)
    q = ""
    pos = []
    for j in range(3):
        for i in range(4):
            x, y = 14 + i*36, 34 + j*38
            pos.append((x, y, i, j))
            q += z("rect", f'x="{x}" y="{y}" width="18" height="18"')
    raum = lambda i, j: "R220" if j == 2 else ("R215" if i == 3 else "R214")
    folge = [5, 6, 2, 7, 11, 9]   # Reihenfolge der markierten Leuchten
    hopp = ""
    for n, k in enumerate(folge):
        x, y, i, j = pos[k]
        r = raum(i, j)
        hopp += (f'<g class="hopp" style="--i:{n}"><rect class="farbe dick voll-f" x="{x}" y="{y}" width="18" height="18" style="--f:#0d9488"/>'
                 f'<path class="farbe" d="M{x+18} {y}L168 44" style="--f:#0d9488"/>'
                 f'<text x="176" y="37">L-02-{11+k:03d}</text><text x="170" y="70">OKS  G1.E02.{r}</text><text x="170" y="88">RAUM {r[1]}.{r[2:]}</text></g>')
    return f'''<svg class="zeich bim-hopp" viewBox="0 0 260 150" aria-hidden="true">
<path class="duenn gestr" d="M4 26H152V146H4Z"/><path class="duenn" d="M113 26V100M4 100H152"/>{q}
{z("rect",'x="168" y="22" width="86" height="22"')}
{z("path",'d="M168 58H254M168 76H254M168 94H254M168 112H254M168 130H254"',"duenn")}
{hopp}<text x="170" y="106">TYP  LED-Panel</text><text x="170" y="124">PRÜF ✓</text>
</svg>'''
SKIZZE_BIM = _bim()

SKIZZE_ENTW = f'''<svg class="zeich" viewBox="0 0 260 150" aria-hidden="true">
{z("path",'d="M0 48H260"')}<path class="duenn" d="M6 54l-6 6M26 54l-6 6M46 54l-6 6M66 54l-6 6M86 54l-6 6M106 54l-6 6M126 54l-6 6M146 54l-6 6M166 54l-6 6M186 54l-6 6M206 54l-6 6M226 54l-6 6M246 54l-6 6"/>
{z("path",'d="M10 48V18L36 4L62 18V48"')}
{z("path",'d="M62 20H72V70H92" style="--f:#3d7bf0"',"farbe dick")}{z("rect",'x="92" y="60" width="58" height="22" style="--f:#3d7bf0"',"farbe gestr")}
{z("path",'d="M36 48V96L204 118" style="--f:#a8713d"',"farbe dick")}
{z("rect",'x="204" y="48" width="14" height="82"')}{z("path",'d="M218 122H234"',"dick")}{z("circle",'cx="246" cy="122" r="12"')}
<path class="fliess farbe dick" style="--f:#e2c19e" d="M36 60V96L204 118"/>
<text x="96" y="96">Rigole</text><text x="108" y="124">≥ 1,5 %</text><text x="230" y="146">Kanal</text><text x="190" y="42">KS</text>
</svg>'''

SKIZZE_BAUTEIL = f'''<svg class="zeich" viewBox="0 0 260 150" aria-hidden="true">
{z("rect",'x="14" y="40" width="130" height="70"')}{z("path",'d="M24 46V104M34 46V104M44 46V104M54 46V104M64 46V104M74 46V104M84 46V104M94 46V104M104 46V104M114 46V104M124 46V104M134 46V104"',"duenn")}
{z("path",'d="M14 126H144M14 120V132M144 120V132M6 40V110M1 40H11M1 110H11" style="--f:#5fd3c4"',"farbe")}
{z("path",'d="M124 110V128M134 110V128" style="--f:#e5484d"',"farbe dick")}
{z("rect",'x="168" y="22" width="86" height="22"')}{z("path",'d="M168 58H254M168 76H254M168 94H254M168 112H254M168 130H254"',"duenn")}
<text x="172" y="37">TYP 22</text><text x="170" y="54">H  600</text><text x="170" y="72">L  1000</text><text x="170" y="90">T  100</text><text x="170" y="108">IFC SpaceHeater</text><text x="170" y="126">PRÜF ✓</text>
<text x="62" y="146">L</text>
</svg>'''
SKIZZE_LUEFT = f'''<svg class="zeich" viewBox="0 0 260 150" aria-hidden="true">
{z("path",'d="M14 146V52L96 10L178 52V146"')}{z("path",'d="M14 98H178M96 98V146M120 52V98"',"duenn")}
{z("path",'d="M2 74H30M24 68l6 6-6 6M2 122H30M24 116l6 6-6 6" style="--f:#6fa8ff"',"farbe dick")}
{z("path",'d="M88 140H104M112 92H128" style="--f:#6fa8ff"',"farbe gestr")}
{z("path",'d="M150 120V30H164" style="--f:#e5484d"',"farbe dick")}{z("circle",'cx="150" cy="122" r="7" style="--f:#e5484d"',"farbe")}
<path class="fliess farbe dick" style="--f:#a8c6ff" d="M2 74H60"/><path class="fliess farbe dick" style="--f:#ffb3b5" d="M150 120V30H164"/>
{z("rect",'x="196" y="22" width="58" height="22"')}{z("path",'d="M196 58H254M196 76H254M196 94H254M196 112H254"',"duenn")}
<text x="202" y="37">DIN 1946-6</text><text x="198" y="54">FL  ✓</text><text x="198" y="72">RL</text><text x="198" y="90">NL</text><text x="198" y="108">IL</text>
<text x="36" y="70">ZUL</text><text x="156" y="22">ABL</text><text x="140" y="140">Bad</text>
</svg>'''
SKIZZE_PLUGIN = f'''<svg class="zeich" viewBox="0 0 260 150" aria-hidden="true">
{z("rect",'x="8" y="10" width="244" height="30"')}{z("rect",'x="16" y="16" width="44" height="18" style="--f:#5fd3c4"',"farbe")}{z("rect",'x="66" y="16" width="44" height="18"')}{z("rect",'x="116" y="16" width="44" height="18"')}
<text x="21" y="28">NUMM.</text><text x="72" y="28">EXCEL</text><text x="121" y="28">PRÜFEN</text>
{z("path",'d="M38 40V62H200" style="--f:#5fd3c4"',"farbe")}<path class="fliess farbe dick" style="--f:#9fe7dc" d="M38 40V62H200"/>
{z("rect",'x="20" y="74" width="16" height="16"')}{z("rect",'x="56" y="74" width="16" height="16"')}{z("rect",'x="92" y="74" width="16" height="16"')}{z("rect",'x="128" y="74" width="16" height="16"')}
{z("rect",'x="20" y="112" width="16" height="16"')}{z("rect",'x="56" y="112" width="16" height="16"')}{z("rect",'x="92" y="112" width="16" height="16"')}{z("rect",'x="128" y="112" width="16" height="16"')}
<text x="18" y="102">001</text><text x="54" y="102">002</text><text x="90" y="102">003</text><text x="126" y="102">004</text><text x="18" y="140">005</text><text x="54" y="140">006</text><text x="90" y="140">007</text><text x="126" y="140">008</text>
{z("path",'d="M176 74H252M176 92H252M176 110H252M176 128H252"',"duenn")}<text x="178" y="86">412 / 412</text><text x="178" y="104">0 doppelt</text><text x="178" y="122">✓ fertig</text>
</svg>'''

# ---------- Interaktiver Leuchtenplan ----------
LEUCHTEN = [
 (70,70,"L-02-011","2.14","G1.E02.R214","LED-Panel","34 W"),(130,70,"L-02-012","2.14","G1.E02.R214","LED-Panel","34 W"),(190,70,"L-02-013","2.14","G1.E02.R214","LED-Panel","34 W"),
 (70,130,"L-02-014","2.14","G1.E02.R214","LED-Panel","34 W"),(130,130,"L-02-015","2.14","G1.E02.R214","LED-Panel","34 W"),(190,130,"L-02-016","2.14","G1.E02.R214","LED-Panel","34 W"),
 (270,70,"L-02-021","2.15","G1.E02.R215","Downlight","18 W"),(270,130,"L-02-022","2.15","G1.E02.R215","Downlight","18 W"),
 (70,200,"L-02-031","2.20","G1.E02.R220","Downlight","12 W"),(150,200,"L-02-032","2.20","G1.E02.R220","Downlight","12 W"),(230,200,"L-02-033","2.20","","Notleuchte","3 W"),(300,200,"L-02-034","2.20","G1.E02.R220","Downlight","12 W")]
START_LEUCHTE = 4

def modellfenster():
    lum = ""
    for i,(x,y,*_r) in enumerate(LEUCHTEN):
        kl = "lum" + (" an" if i == START_LEUCHTE else "") + (" fehlt" if not _r[2] else "")
        lum += f'<g class="{kl}" data-i="{i}" tabindex="-1"><rect x="{x-9}" y="{y-9}" width="18" height="18" rx="3"/><circle cx="{x}" cy="{y}" r="4"/></g>'
    x,y,nr,raum,oks,typ,p = LEUCHTEN[START_LEUCHTE]
    daten = json.dumps([[a[0],a[1],a[2],a[3],a[4],a[5],a[6]] for a in LEUCHTEN], ensure_ascii=False).replace('"','&quot;')
    return f'''<div class="fenster" data-leuchten="{daten}">
<div class="fenster-leiste"><i></i><i></i><i></i><span>Modell · Ebene 02 · Leuchten</span><span class="rechts" id="lp-zaehler">12 Bauteile</span></div>
<div class="fenster-inhalt">
<svg viewBox="0 0 360 260" aria-label="Grundriss mit Leuchten. Eine Leuchte anwählen, um ihre Eigenschaften zu sehen."><rect width="360" height="260" fill="#0b1626"/>
<g stroke="#17283f" stroke-width="1">{"".join(f'<path d="M{x} 0V260"/>' for x in range(0,361,20))}{"".join(f'<path d="M0 {y}H360"/>' for y in range(0,261,20))}</g>
<g fill="none" stroke="#9fb4cc" stroke-width="3"><rect x="30" y="30" width="300" height="205"/><path d="M230 30v130M30 165h150M210 165h120"/></g>
<g fill="#5a7593" font-family="ui-monospace,Consolas,monospace" font-size="9"><text x="38" y="46">R 2.14 Büro</text><text x="238" y="46">R 2.15</text><text x="38" y="181">R 2.20 Flur</text></g>
{lum}
<g class="marker" id="lp-marker" pointer-events="none"><path id="lp-linie" d="M{x+9} {y-9} L{x+46} {y-34}" stroke="#5fd3c4" stroke-width="1.2"/><rect id="lp-rahmen" x="{x+44}" y="{y-46}" width="76" height="20" rx="4" fill="#0f8f80"/><text id="lp-text" x="{x+51}" y="{y-32}" font-family="ui-monospace,Consolas,monospace" font-size="10" fill="#fff">{nr}</text></g>
</svg>
<div class="eigenschaften"><h4>Eigenschaften</h4><dl>
<dt>Pos.-Nr.</dt><dd id="lp-nr">{nr}</dd><dt>Geschoss</dt><dd>E02</dd><dt>Raum</dt><dd id="lp-raum">{raum}</dd><dt>OKS</dt><dd id="lp-oks">{oks}</dd><dt>Typ</dt><dd id="lp-typ">{typ}</dd><dt>Leistung</dt><dd id="lp-p">{p}</dd></dl>
<div class="pruef">Datenprüfung <span class="ok" id="lp-pruef">✓ vollständig</span><div class="balken" style="--w:92%"><b></b></div><div style="margin-top:6px;color:#5a7593">11 von 12 Bauteilen vollständig</div></div></div>
</div></div>
<div class="fenster-fuss"><span>Leuchte anwählen</span><span>Beispielhafte Darstellung</span></div>'''

def datentabelle():
    tr = ""
    for (_x,_y,nr,raum,oks,typ,p) in LEUCHTEN[3:11]:
        cls = ' class="an"' if nr == LEUCHTEN[START_LEUCHTE][2] else ''
        pr = '<td class="ok">✓</td>' if oks else '<td class="nok">OKS fehlt</td>'
        tr += f"<tr{cls}><td>{nr}</td><td>{raum}</td><td>{oks or '–'}</td><td>{typ}</td>{pr}</tr>"
    return f'''<figure class="grafik"><table class="datentab"><tr><th>Pos.-Nr.</th><th>Raum</th><th>OKS</th><th>Typ</th><th>Prüfung</th></tr>{tr}</table><figcaption>Auszug Bauteilliste mit Prüfspalte (Beispiel)</figcaption></figure>'''

def entwaesserung_grafik():
    return '''<figure class="grafik"><svg viewBox="0 0 640 310" role="img" aria-label="Schema einer Grundstücksentwässerung mit Regenwasserversickerung und Schmutzwasseranschluss an den Kanal">
<defs><pattern id="erde" width="10" height="10" patternUnits="userSpaceOnUse"><rect width="10" height="10" fill="#0d1a2c"/><circle cx="2" cy="3" r=".9" fill="#22344d"/><circle cx="7" cy="8" r=".9" fill="#22344d"/></pattern>
<pattern id="kies" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill="#0f2440"/><circle cx="4" cy="4" r="1.6" fill="#3d7bf0"/></pattern></defs>
<rect x="0" y="0" width="640" height="150" fill="#0b1626"/>
<rect x="0" y="150" width="640" height="160" fill="url(#erde)"/>
<path d="M0 150H640" stroke="#5a7593" stroke-width="2"/>
<path d="M0 138H640" stroke="#ff6b6f" stroke-width="1.2" stroke-dasharray="6 5"/><text x="470" y="132" font-size="11" fill="#ff6b6f" font-family="ui-monospace,Consolas,monospace">Rückstauebene</text>
<g fill="none" stroke="#9fb4cc" stroke-width="2.2"><path d="M40 150V70L120 25L200 70V150Z"/><rect x="40" y="150" width="160" height="40" fill="#132238"/></g>
<rect x="72" y="100" width="26" height="30" fill="#1d3350" stroke="#9fb4cc" stroke-width="1.5"/><rect x="142" y="100" width="26" height="30" fill="#1d3350" stroke="#9fb4cc" stroke-width="1.5"/>
<g fill="#6fa8ff" opacity=".55"><path d="M250 20l-4 9M270 30l-4 9M290 18l-4 9M230 40l-4 9"/></g>
<g stroke="#6fa8ff" stroke-width="2" stroke-linecap="round"><path d="M250 20l-4 9M270 30l-4 9M290 18l-4 9M230 40l-4 9M310 34l-4 9"/></g>
<path d="M200 72 H212 V168 H320" fill="none" stroke="#6fa8ff" stroke-width="5" stroke-linejoin="round"/>
<rect x="320" y="160" width="120" height="44" fill="url(#kies)" stroke="#6fa8ff" stroke-width="1.6" stroke-dasharray="4 3"/>
<text x="380" y="224" text-anchor="middle" font-size="12" fill="#6fa8ff" font-family="ui-monospace,Consolas,monospace" font-weight="600">Rigole: Versickerung</text>
<path d="M120 190 V258 H520" fill="none" stroke="#c8894a" stroke-width="5" stroke-linejoin="round"/>
<rect x="510" y="150" width="22" height="118" fill="none" stroke="#9fb4cc" stroke-width="2"/><text x="521" y="292" text-anchor="middle" font-size="11" fill="#9fb4cc" font-family="ui-monospace,Consolas,monospace">Kontrollschacht</text>
<path d="M532 258 H585" stroke="#c8894a" stroke-width="5"/><circle cx="604" cy="262" r="20" fill="none" stroke="#9fb4cc" stroke-width="2.2"/><text x="604" y="300" text-anchor="middle" font-size="11" fill="#9fb4cc" font-family="ui-monospace,Consolas,monospace">Kanal</text>
<text x="214" y="250" font-size="12" fill="#c8894a" font-family="ui-monospace,Consolas,monospace" font-weight="600">Schmutzwasser-Grundleitung</text>
<text x="222" y="100" font-size="12" fill="#6fa8ff" font-family="ui-monospace,Consolas,monospace" font-weight="600">Regenwasser</text>
</svg><figcaption>Schema: Regenwasser versickert auf dem Grundstück, Schmutzwasser geht über den Kontrollschacht in den Kanal.</figcaption></figure>'''

def lueftung_grafik():
    # Schnitt durch ein Einfamilienhaus: Zuluft in Wohn- und Schlafräume, Überströmen über den Flur, Abluft aus Bad und Küche.
    return """<figure class="grafik"><svg viewBox="0 0 640 310" role="img" aria-label="Schnitt durch ein Einfamilienhaus mit Lüftungsweg: Zuluft in Wohn- und Schlafräume, Überströmen über den Flur, Abluft aus Bad und Küche über Dach">
<defs><marker id="pf-zu" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L10 5L0 10Z" fill="#6fa8ff"/></marker>
<marker id="pf-ab" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L10 5L0 10Z" fill="#ff6b6f"/></marker></defs>
<rect width="640" height="310" fill="#0b1626"/>
<g stroke="#17283f" stroke-width="1">""" + "".join(f'<path d="M{x} 0V310"/>' for x in range(0,641,20)) + "".join(f'<path d="M0 {y}H640"/>' for y in range(0,311,20)) + """</g>
<path d="M0 282H640" stroke="#5a7593" stroke-width="2"/>
<g fill="none" stroke="#9fb4cc" stroke-width="2.4"><path d="M120 282V120L310 40L500 120V282Z"/><path d="M120 200H500M300 120V282M380 200V282M240 200V282" stroke-width="1.6"/><path d="M120 120H500" stroke-width="1.6"/></g>
<g fill="#13243a" stroke="#9fb4cc" stroke-width="1.2"><rect x="114" y="232" width="12" height="30"/><rect x="114" y="150" width="12" height="30"/><rect x="494" y="232" width="12" height="30"/></g>
<g font-family="ui-monospace,Consolas,monospace" font-size="11" fill="#5a7593"><text x="132" y="140">Schlafen</text><text x="312" y="140">Bad</text><text x="132" y="220">Wohnen</text><text x="252" y="220">Flur</text><text x="312" y="220">Küche</text><text x="392" y="220">Kind</text></g>
<g fill="none" stroke="#6fa8ff" stroke-width="2.6" stroke-linecap="round"><path d="M70 165H112" marker-end="url(#pf-zu)"/><path d="M70 247H112" marker-end="url(#pf-zu)"/><path d="M560 247H520" marker-end="url(#pf-zu)"/>
<path d="M140 268H226" stroke-dasharray="5 5" marker-end="url(#pf-zu)"/><path d="M470 268H392" stroke-dasharray="5 5" marker-end="url(#pf-zu)"/><path d="M226 186H290" stroke-dasharray="5 5" marker-end="url(#pf-zu)"/></g>
<g fill="none" stroke="#ff6b6f" stroke-width="2.6" stroke-linecap="round"><path d="M340 160V20" marker-end="url(#pf-ab)"/><path d="M340 250V200" stroke-dasharray="5 5"/></g>
<circle cx="340" cy="250" r="9" fill="#0b1626" stroke="#ff6b6f" stroke-width="2"/><circle cx="340" cy="160" r="9" fill="#0b1626" stroke="#ff6b6f" stroke-width="2"/>
<g font-family="ui-monospace,Consolas,monospace" font-size="12" font-weight="600"><text x="20" y="160" fill="#6fa8ff">Zuluft</text><text x="352" y="30" fill="#ff6b6f">Abluft</text><text x="150" y="300" fill="#6fa8ff" font-size="11" font-weight="400">Überströmen</text></g>
<g font-family="ui-monospace,Consolas,monospace" font-size="10" fill="#9fb4cc"><rect x="528" y="40" width="96" height="76" fill="#0f1d31" stroke="#2f4a6b"/><text x="536" y="56">FL   26 m³/h</text><text x="536" y="72">RL   62 m³/h</text><text x="536" y="88">NL   90 m³/h</text><text x="536" y="104">IL  117 m³/h</text></g>
</svg><figcaption>Schema: Zuluft in Wohn- und Schlafräume, Überströmen über den Flur, Abluft aus Bad und Küche. Volumenströme beispielhaft.</figcaption></figure>"""

# Animierte Fassung kommt aus scripts/website/bimundcad_anim.py, wenn vorhanden; sonst die statische Zeichnung.
try:
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import bimundcad_anim as _anim
except ImportError:
    _anim = None
def kopfbild(name, statisch):
    return getattr(_anim, name, None) or statisch
def anim_js(datei):
    return f'<script src="assets/js/{datei}" defer></script>' if os.path.exists(os.path.join(ZIEL, "assets", "js", datei)) else ""


STRAENGE = '<svg class="straenge" viewBox="0 0 1440 70" preserveAspectRatio="none" aria-hidden="true"><path pathLength="100" d="M0 22H520q14 0 14 14V58H1440" stroke="#e5484d"/><path pathLength="100" d="M0 32H560q14 0 14 14V64H1440" stroke="#3d7bf0"/><path pathLength="100" d="M0 42H860q12 0 12-12V12H1440" stroke="#1fae7a" opacity=".8"/><path pathLength="100" d="M0 52H300q10 0 10 10V70" stroke="#a8713d"/></svg>'

LADER = f'''<div id="lader" role="status" aria-label="Seite wird geladen"><div class="lader-inhalt">
<div class="lader-logo">{logo(True)}</div>
<svg class="lader-rohr" viewBox="0 0 420 46" preserveAspectRatio="none" aria-hidden="true">
<path class="bahn" d="M2 14H300q10 0 10 10v10q0 10 10 10H418"/><path class="bahn" d="M2 30H180q10 0 10-10V12q0-10 10-10H418"/>
<path id="lader-vl" d="M2 14H300q10 0 10 10v10q0 10 10 10H418" stroke="#e5484d" pathLength="100" stroke-dasharray="100" stroke-dashoffset="100"/>
<path id="lader-rl" d="M2 30H180q10 0 10-10V12q0-10 10-10H418" stroke="#3d7bf0" pathLength="100" stroke-dasharray="100" stroke-dashoffset="100"/></svg>
<div class="lader-zeile mono"><span id="lader-text">Modell wird geladen</span><b id="lader-zahl">0 %</b></div>
</div></div>
<script>(function(){{var e=document.getElementById('lader-zahl'),a=document.getElementById('lader-vl'),b=document.getElementById('lader-rl');window.__lader={{ziel:.08,ist:0}};function f(){{var L=window.__lader;L.ist+=(Math.max(L.ziel,L.ist)-L.ist)*.12;if(L.ziel<.55)L.ziel+=.004;var p=Math.min(1,L.ist);e.textContent=Math.round(p*100)+' %';a.style.strokeDashoffset=100-p*100;b.style.strokeDashoffset=100-Math.min(1,p*1.08)*100;if(!L.fertig)requestAnimationFrame(f)}}f()}})()</script>'''

def seite(datei, titel, beschr, inhalt, start=False, daten=None, og_typ="website", noindex=False, js=""):
    url = "https://bimundcad.de/" + ("" if datei == "index.html" else datei)
    robots = '\n<meta name="robots" content="noindex">' if noindex else ""
    if datei == "404.html": robots += '\n<base href="/">'  # auch in Unterordnern richtige Pfade
    jsonld = ("\n" + "".join(f'<script type="application/ld+json">{json.dumps(d, ensure_ascii=False)}</script>' for d in daten)) if daten else ""
    nav = "".join(f'<li><a href="{d}"{" aria-current=\"page\"" if d==datei else ""}>{n}</a></li>' for d,n in MENUE)
    nav += '<li><a class="knopf-klein" href="kontakt.html">Projekt anfragen</a></li>'
    kopf_extra = '<link rel="modulepreload" href="assets/js/three.module.min.js"><link rel="modulepreload" href="assets/js/klinik3d.js">' if start else ''
    skripte = '<script src="assets/js/site.js?v=9" defer></script>' + ('<script type="module" src="assets/js/start.js"></script>' if start else '') + js
    html = f'''<!DOCTYPE html>
<html lang="de" class="ohne-js">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>{titel}</title>
<meta name="description" content="{beschr}">
<link rel="canonical" href="{url}">{robots}
<meta name="theme-color" content="#0a1220">
<meta property="og:title" content="{titel}"><meta property="og:description" content="{beschr}"><meta property="og:type" content="{og_typ}"><meta property="og:url" content="{url}"><meta property="og:site_name" content="BIM und CAD"><meta property="og:locale" content="de_DE">
<meta property="og:image" content="https://bimundcad.de/assets/img/vorschau.jpg"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="BIM und CAD: TGA-Planung, BIM-Datenarbeit und Entwässerungsgesuche">
<meta name="twitter:card" content="summary_large_image">{jsonld}
<link rel="icon" href="/favicon.ico" sizes="48x48">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">
<link rel="preload" href="assets/fonts/inter-tight-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="assets/fonts/inter-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin>
{kopf_extra}
<link rel="stylesheet" href="style.css?v=12">
<link rel="alternate" type="application/rss+xml" title="BIM und CAD: Fachartikel" href="feed.xml">
<script>document.documentElement.className='js'</script>
</head>
<body{' class="start"' if start else ''}>
<a class="sprung" href="#inhalt">Zum Inhalt</a>
{LADER if start else ''}
<header class="kopf"><div class="wrap">
<a class="logo" href="index.html">{logo()}</a>
<a class="kopf-anfrage" href="kontakt.html">Anfragen</a>
<input type="checkbox" id="menue-schalter" class="vh" aria-label="Menü öffnen">
<label for="menue-schalter" class="menue-knopf" aria-hidden="true"><i></i></label>
<nav class="menue" aria-label="Hauptmenü"><ul>{nav}</ul></nav>
</div></header>
<main id="inhalt">
{inhalt}
</main>
<footer class="fuss"><div class="fuss-linie"></div><div class="wrap">
<div class="schriftfeld">
<div><a class="logo" href="index.html">{logo(True)}</a><p>TGA-Planung, BIM-Datenarbeit, Revit-Familien, Entwässerungsgesuche und Lüftungskonzepte. Moritz Eisbach, Wermelskirchen.</p></div>
<div><p class="fk">Leistungen</p><a href="tga-planung.html">TGA-Planung</a><a href="bim-datenarbeit.html">BIM-Datenarbeit</a><a href="bim-bauteile.html">BIM-Bauteile</a><a href="revit-plugins.html">Revit-Plugins</a><a href="entwaesserungsgesuche.html">Entwässerungsgesuche</a><a href="lueftungskonzept.html">Lüftungskonzept</a><a href="planungsbueros.html">Zusammenarbeit</a><a href="fachartikel.html">Fachartikel</a></div>
<div><p class="fk">Kontakt</p><a href="tel:{TEL}">{TEL_ANZ}</a><a href="mailto:{MAIL}">{MAIL}</a><a href="kontakt.html">Projekt anfragen</a></div>
<div><p class="fk">Büro</p><p>Hasenpfad 63<br>42929 Wermelskirchen</p></div>
</div>
<div class="fuss-unten"><span>© BIM und CAD · Moritz Eisbach</span><nav><a href="impressum.html" class="rechtlink">Impressum</a><a href="datenschutz.html" class="rechtlink">Datenschutz</a><a href="seitenuebersicht.html" class="rechtlink">Seitenübersicht</a><a href="datenschutz.html#cookies" class="rechtlink">Keine Cookies, kein Tracking</a></nav></div>
</div></footer>
{skripte}
</body>
</html>
'''
    open(os.path.join(ZIEL, datei), "w", encoding="utf-8").write(html)

def blattkopf(nr, label, h2, lead="", rechts=""):
    return f'''<div class="blattkopf{'' if lead else ' ohne-lead'}"><div class="bk-zeile mono"><span class="bk-nr">{nr}</span><span>{label}</span>{f'<span class="bk-rechts">{rechts}</span>' if rechts else ''}<i class="bk-tick l"></i><i class="bk-tick r"></i></div>
<div class="bk-titel"><h2>{h2.rstrip(".")}</h2>{f'<p class="lead">{lead}</p>' if lead else ''}</div></div>'''

def schriftkopf(felder):
    return '<div class="schriftkopf"><div class="wrap">' + "".join(f'<div>{a}<b>{b}</b></div>' for a,b in felder) + '</div></div>'

def held(eyebrow, h1, text, rechts="", knoepfe="", felder=None, klein=False):
    return f'''<section class="held{' klein' if klein else ''}"><div class="wrap held-raster"><div><span class="eyebrow">{eyebrow}</span><h1>{h1.rstrip(".")}</h1><p>{text}</p>{f'<div class="knopfreihe">{knoepfe}</div>' if knoepfe else ''}</div>{f'<div>{rechts}</div>' if rechts else ''}</div>
{STRAENGE}{schriftkopf(felder) if felder else ''}</section>'''

def cta(h, t, betreff="Projektanfrage", label="Projekt anfragen", bogen=""):
    ziel = f"kontakt.html?l={bogen}#anfragebogen" if bogen else "kontakt.html"
    return f'''<section class="cta"><div class="wrap"><span class="mono">Kontakt</span><h2>{h}</h2><p>{t}</p>
<a class="grossmail" href="mailto:{MAIL}?subject={betreff.replace(' ','%20')}">{MAIL}</a>
<div class="kontaktzeile"><span>Telefon <a href="tel:{TEL}">{TEL_ANZ}</a></span><span><a href="{ziel}">{label} →</a></span></div></div></section>'''

def punkte(items): return '<ul class="punkte">' + "".join(f"<li>{i}</li>" for i in items) + "</ul>"
def spez(zeilen, gross=False): return f'<dl class="spez{" gross" if gross else ""}">' + "".join(f"<div><dt>{a}</dt><dd>{b}</dd></div>" for a,b in zeilen) + "</dl>"
def ablauf(items): return '<ol class="ablauf">' + "".join(f"<li><b>{a}</b><span>{b}</span></li>" for a,b in items) + "</ol>"

def festpreis_pakete(pakete):
    # Tabelle statt Karten: Paket, was drin ist, Festpreis. Auf dem Handy untereinander.
    zeilen = "".join(f'<tr style="--f:{f}"><td><span class="pk-nr">{k}</span><b>{n}</b><small>{t}</small></td><td>{", ".join(pp)}</td><td>{f"{pr:,}".replace(",", ".")} €</td></tr>' for f,k,n,pr,t,pp in pakete)
    return f'<table class="preise pakettab"><tr><th>Paket</th><th>Enthalten</th><th>Festpreis</th></tr>{zeilen}</table>'

KONDITIONEN = [
 ("Standards","Ihre Vorlagen, Layer, Familien und Benennungen."),
 ("Formate","RVT, IFC, DWG, PDF, XLSX."),
 ("Software","Revit, AutoCAD, Linear."),
 ("Abrechnung","Pauschal je Paket oder nach Aufwand, vorher schriftlich.<small>Kleinunternehmer nach § 19 UStG, ohne Umsatzsteuer.</small>"),
 ("Termine","Der Liefertermin steht im Angebot. Für wiederkehrende Aufgaben ist eine Rahmenvereinbarung möglich."),
 ("Vertraulichkeit","Pläne und Kundendaten gehen nicht an Dritte. NDA auf Wunsch."),
]

# ================= START =================
LEG = [("heizung","Heizung","#e5484d"),("sanitaer","Trinkwasser","#2ee59d"),("abwasser","Abwasser","#c8894a"),("lueftung","Lüftung","#6fa8ff"),("sprinkler","Sprinkler","#ff2e7e"),("medgas","Med. Gase","#ffd23d")]
leg_html = "".join(f'<button type="button" data-gruppe="{g}" style="--f:{c}" aria-pressed="true"><i></i>{n}</button>' for g,n,c in LEG)

def ix(nr, href, titel, text, tags, bild):
    return f'''<li><a href="{href}"><span class="ix-nr">{nr}</span><div class="ix-text"><h3>{titel}</h3><div class="tags">{"".join(f"<span>{t}</span>" for t in tags)}</div></div><p>{text}</p><div class="ix-bild">{bild}</div><span class="ix-pfeil">{PFEIL}</span></a></li>'''

seite("index.html", "TGA-Planung, BIM-Daten, Entwässerung | BIM und CAD",
 "TGA-Planung HLS und Entwässerung (LPH 1–9), BIM-Datenarbeit und Entwässerungsgesuche in 5 Werktagen. Für Planungsbüros, GU und TGA-Firmen.",
 f'''<section class="buehne" id="buehne" aria-label="Interaktives Gebäudemodell" style="padding:0">
<div id="modell"><div class="poster" role="img" aria-label="Krankenhaus-Modell mit sichtbaren Rohrleitungen"></div></div>
<div id="labels" aria-hidden="true"></div>
<div class="regler" id="regler"><div class="linie"></div><span class="marke l">Röntgen</span><span class="marke r">Volumen</span>
<div class="griff ruhig-nicht" id="griff" role="slider" tabindex="0" aria-label="Zwischen Röntgenansicht und Volumenmodell wechseln" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6 3 12l6 6M15 6l6 6-6 6"/></svg></div></div>
<div class="buehne-text"><div class="wrap"><div class="block">
<p class="buehne-ort mono einblenden">Moritz Eisbach · Wermelskirchen</p>
<h1 class="einblenden v1">TGA-Fachplanung und Dienstleistungen</h1>
<p class="lead einblenden v2">HKLS, BIM-Daten, Revit-Familien, Entwässerungsgesuche und Lüftungskonzepte für Planungsbüros, Generalunternehmer und TGA-Firmen.</p>
<div class="knopfreihe einblenden v3"><a class="knopf" href="kontakt.html">Projekt anfragen</a><a class="textlink" href="#leistungen">Zu den Leistungen</a></div>
</div></div></div>
<div class="modellinfo mono einblenden v4"><b>Beispielmodell Klinikum</b><br>3 Baukörper · 7 Geschosse · 6 Gewerke<span class="koord" id="koord">X 0.000 · Y 0.000 · M 1:200</span></div>
<div class="legende einblenden v4" id="legende"><span class="titel mono">Gewerke ein/aus</span>{leg_html}</div>
</section>
<section id="leistungen"><div class="wrap">{blattkopf("01","Leistungen","Sechs Leistungen, einzeln oder zusammen beauftragt","","6 Positionen")}
<ul class="index">
{ix("01","tga-planung.html","TGA-Planung","Heizung, Lüftung, Sanitär und Entwässerung. Als Fachplaner für Ihr Projekt oder als Subplaner Ihres Büros.",["LPH 1–9","Heizlast","Rohrnetz","Strangschemata","LV"],SKIZZE_TGA)}
{ix("02","bim-datenarbeit.html","BIM-Datenarbeit","Attribute, Positionsnummern, Ortskennzeichnung und Modellprüfung nach den Vorgaben Ihres Auftraggebers.",["RVT","IFC","Merkmallisten","OKS","Prüfprotokoll"],SKIZZE_BIM)}
{ix("03","bim-bauteile.html","BIM-Bauteile","Revit-Familien und BIM-Objekte, parametrisch und mit allen Merkmalen. Für Bürobibliothek, Projekt oder Hersteller.",["RFA","Typenkatalog","Parameter","Anschlüsse","IFC"],SKIZZE_BAUTEIL)}
{ix("04","revit-plugins.html","Revit-Plugins","Werkzeuge für Revit, die wiederkehrende Arbeit übernehmen. Nach Ihrem Ablauf gebaut.",["Revit API","C#","Dynamo","Excel","Prüfroutinen"],SKIZZE_PLUGIN)}
{ix("05","entwaesserungsgesuche.html","Entwässerungsgesuche","Bemessung, Pläne und Überflutungsnachweis. Festpreis ab 750 €, prüffähig in 5 Werktagen.",["DIN 1986-100","Versickerung","Rückhaltung","Formulare der Kommune"],SKIZZE_ENTW)}
{ix("06","lueftungskonzept.html","Lüftungskonzept","Nachweis Feuchteschutz und lüftungstechnische Maßnahme für Neubau und Sanierung. Festpreis ab 390 €.",["DIN 1946-6","Feuchteschutz","Volumenströme","Neubau und Sanierung"],SKIZZE_LUEFT)}
</ul></div></section>
<section class="dunkel"><div class="wrap">{blattkopf("02","Arbeitsweise","Gearbeitet wird in Ihrem Standard","Sie behalten Projektleitung und Bauherrenkontakt. Ich liefere zu, so dass es ohne Nacharbeit in Ihr Projekt passt.")}
{spez(KONDITIONEN)}
</div></section>
<section><div class="wrap">{blattkopf("03","Person","Moritz Eisbach","","51,14° N · 7,22° O")}
<div class="person"><div><div class="signatur"><div><b>Technischer Systemplaner HKLS</b><span>BIM und CAD · Hasenpfad 63 · 42929 Wermelskirchen</span></div></div></div>
<div><p class="person-text">Ich plane und zeichne in Revit, AutoCAD und Linear. Aufträge kommen von Planungsbüros, Generalunternehmern und TGA-Firmen, die eine Leistung abgeben wollen und sie fertig zurückbekommen möchten. Sie sprechen mit mir direkt, vom Angebot bis zur Übergabe.</p>
<p class="klein-grau">Außerdem: Heizlast nach DIN EN 12831 und Rohrnetzberechnungen als Einzelleistung, TGA-Zeichnungen in AutoCAD oder Revit, Energieberatung mit Partnern.</p></div></div>
</div></section>''' +
 cta("Anfrage per Mail oder Telefon", "Pläne, Modell oder Leistungsbeschreibung schicken. Sie bekommen Preis und Liefertermin."), start=True, daten=[FIRMA])

def service_ld(name, typ, url):
    return {"@context":"https://schema.org","@type":"Service","name":name,"serviceType":typ,"provider":{"@id":"https://bimundcad.de/#firma"},
            "areaServed":{"@type":"Country","name":"Deutschland"},"url":"https://bimundcad.de/"+url}

# ================= TGA =================
PH=[("1","Grundlagen"),("2","Vorplanung"),("3","Entwurf"),("4","Genehmigung"),("5","Ausführung"),("6","Vergabe vorb."),("7","Vergabe"),("8","Objektüberw."),("9","Betreuung")]
phasen_held = '<div><div class="phasen" id="phasen" role="group" aria-label="Leistungsphasen auswählen">' + "".join(f'<button type="button" class="phase" data-lph="{n}" aria-pressed="false"><b>LPH {n}</b><span>{t}</span></button>' for n,t in PH) + '</div><div class="fenster-fuss"><span id="phasen-text">Phasen anklicken, die Sie brauchen</span><span>HOAI § 55</span></div></div>'
GEW = [("#e5484d","Heizung","Heizlast nach DIN EN 12831, Wärmepumpen und Hybridanlagen, Flächenheizung, Rohrnetz, hydraulischer Abgleich"),
       ("#6fa8ff","Lüftung","Luftmengen, Kanalnetz, Geräteauslegung, Wohnungslüftung nach DIN 1946-6. Das <a href=\"lueftungskonzept.html\">Lüftungskonzept</a> gibt es auch einzeln zum Festpreis."),
       ("#1fae7a","Sanitär","Trinkwasser nach DIN 1988-300, Schmutz- und Regenwasser nach DIN EN 12056 und DIN 1986-100"),
       ("#a8713d","Entwässerung","Grundleitungen, Versickerung, Rückhaltung, Überflutungsnachweis, Entwässerungsantrag")]
gew_spez = '<dl class="spez">' + "".join(f'<div><dt><span style="display:inline-block;width:22px;height:3px;background:{f};vertical-align:middle;margin-right:12px"></span>{n}</dt><dd>{t}</dd></div>' for f,n,t in GEW) + '</dl>'
LIEFER = [("#e5484d","LPH 1–3","Konzept",["Variantenvergleich","Heizlast, Rohrnetz, Luftmengen","Kostenberechnung nach DIN 276"]),
          ("#3d7bf0","LPH 4–5","Genehmigung und Ausführung",["Entwässerungsantrag","Grundrisse, Strangschemata","Schlitz- und Durchbruchsplanung"]),
          ("#1fae7a","LPH 6–7","Vergabe",["LV mit Mengen","Preisspiegel","Vergabevorschlag"]),
          ("#a8713d","LPH 8–9","Bau und Gewährleistung",["Objektüberwachung","Abnahme","Mängelverfolgung"])]
TGA_ABLAUF = [("Unterlagen","Pläne, gewünschte Leistungsphasen und Terminrahmen per Mail oder Download-Link."),
 ("Angebot","Honorar je Phase, pauschal oder nach HOAI, mit Lieferterminen. Schriftlich, bevor es losgeht."),
 ("Bearbeitung","In Ihren Vorlagen und Ihrer Software. Zwischenstände zu den vereinbarten Terminen."),
 ("Übergabe","Pläne als PDF und DWG oder RVT/IFC, Berechnungen und Listen. Änderungen aus Ihrer Prüfung arbeite ich ein.")]
liefer = '<div class="vier">' + "".join(f'<div class="spalte" style="--f:{f}"><div class="sp-kopf"><i></i>{a}</div><h3>{b}</h3>{punkte(c)}</div>' for f,a,b,c in LIEFER) + '</div>'
seite("tga-planung.html", "TGA-Planung Heizung, Lüftung, Sanitär | BIM und CAD",
 "Fachplanung HLS und Entwässerung, LPH 1–9 oder einzelne Phasen. Als Fachplaner oder Subplaner für Planungsbüros, GU und TGA-Firmen.",
 held("TGA-Planung", "Heizung, Lüftung und Sanitär nach HOAI",
      "Als Fachplaner für Ihr Projekt oder als Subplaner Ihres Büros. Ganz oder in den Phasen, die bei Ihnen fehlen.",
      rechts=phasen_held, knoepfe='<a class="knopf" id="phasen-knopf" href="kontakt.html?l=tga#anfragebogen">Planung anfragen</a>',
      felder=[("Blatt","TGA-Planung"),("Gewerke","H · L · S · E"),("Leistungsphasen","1–9"),("Stand",STAND)]) +
 f'''<section><div class="wrap">{blattkopf("01","Gewerke","Was ich plane.")}{gew_spez}</div></section>
<section class="grau"><div class="wrap">{blattkopf("02","Ergebnisse","Was Sie bekommen.","Auszug. Den genauen Umfang legen wir im Angebot je Phase fest.")}{liefer}</div></section>
<section><div class="wrap">{blattkopf("03","Ablauf","So läuft ein Auftrag.","Ein Ansprechpartner von der Anfrage bis zur Übergabe. Rückfragen sammle ich und stelle sie gebündelt.")}
{ablauf(TGA_ABLAUF)}
<div class="knopfreihe"><a class="knopf" href="kontakt.html?l=tga#anfragebogen">Anfragebogen öffnen</a><a class="knopf zweit" href="assets/muster-strangschema.pdf" target="_blank" rel="noopener">Muster Strangschema (PDF)</a></div></div></section>
<section class="dunkel eng"><div class="wrap">{blattkopf("04","Konditionen","Was vorher feststeht")}{spez([KONDITIONEN[0],KONDITIONEN[1],KONDITIONEN[2],("Honorar","Nach HOAI oder pauschal je Leistungsphase.<small>Kleinunternehmer nach § 19 UStG, ohne Umsatzsteuer.</small>")])}</div></section>''' +
 cta("Leistungsphasen anfragen", "Pläne und gewünschte Leistungsphasen schicken. Sie bekommen Honorar und Termine.", "Anfrage TGA-Planung", "Planung anfragen", "tga"),
 daten=[service_ld("TGA-Planung Heizung, Lüftung, Sanitär", "Technische Gebäudeausrüstung, Leistungsphasen 1–9 nach HOAI", "tga-planung.html")])

# ================= BIM =================
BIM_UMFANG = [("Attribute befüllen","Merkmale nach Merkmalliste oder AIA: Hersteller, Typ, Leistung, Wartung, Brandschutz."),
 ("Attribute auslesen","Bauteillisten als XLSX für Mengen, LV und Betrieb."),
 ("Positionsnummern","Lückenlos und eindeutig, nach Ihrem Nummernkreis."),
 ("Ortskennzeichnung","Gebäude, Geschoss, Raum. Nach dem Schlüssel des Bauherrn."),
 ("Modellprüfung","Vollständigkeit und Schreibweise je Merkmal, mit Fehlerliste."),
 ("Abgleich","Excel-Listen und Modell, in beide Richtungen.")]
BIM_ABLAUF = [("Vorgaben","Modell oder Ausschnitt, AIA oder Merkmalliste, ungefähre Bauteilanzahl."),
 ("Angebot","Aufwand und Termin, pauschal oder nach Aufwand. Schriftlich, bevor es losgeht."),
 ("Ausschnitt","Ein Geschoss oder ein Gewerk zuerst. Sie prüfen Schreibweise und Struktur."),
 ("Ganzes Modell","Bearbeitung nach dem abgestimmten Muster, Übergabe mit Liste und Protokoll.")]
seite("bim-datenarbeit.html", "BIM-Datenarbeit: Attribute, Positionsnummern | BIM und CAD",
 "Attribute, Positionsnummern, Ortskennzeichnung und Modellprüfung in Revit- und IFC-Modellen. Zuarbeit nach AIA und Merkmalliste Ihres Auftraggebers.",
 held("BIM-Datenarbeit", "Daten im Modell nachtragen und prüfen",
      "Attribute, Positionsnummern, OKS und Modellprüfung als Zuarbeit für Ihr Team. Nach AIA und Merkmalliste Ihres Auftraggebers, auch bei vierstelligen Bauteilzahlen.",
      rechts=modellfenster(), knoepfe='<a class="knopf" href="mailto:info@bimundcad.de?subject=Anfrage%20BIM-Datenarbeit">Modellausschnitt schicken</a><a class="knopf zweit" href="kontakt.html?l=bim#anfragebogen">Anfragebogen</a>',
      felder=[("Blatt","BIM-Datenarbeit"),("Formate","RVT · IFC · XLSX"),("Grundlage","AIA, Merkmalliste"),("Stand",STAND)]) +
 f'''<section><div class="wrap">{blattkopf("01","Umfang","Was ich im Modell erledige.")}{spez(BIM_UMFANG)}</div></section>
<section class="grau"><div class="wrap">{blattkopf("02","Übergabe","Jede Änderung nachvollziehbar","Bearbeitetes Modell, Bauteilliste und Änderungsprotokoll. Fehlende Angaben stehen in der Prüfspalte, nicht in einer Mail.")}
<div class="zwei"><div>{datentabelle()}</div><div>{spez([("Modell","RVT oder IFC, in Ihrer Struktur"),("Liste","XLSX mit allen geprüften Merkmalen"),("Protokoll","Was geändert wurde und was offen ist")])}<ul class="chips"><li>Revit</li><li>IFC</li><li>Excel</li></ul></div></div>
</div></section>
<section><div class="wrap">{blattkopf("03","Ablauf","So läuft ein Auftrag.","Erst ein Ausschnitt, dann das ganze Modell. So sehen Sie das Ergebnis, bevor die Menge kommt.")}
{ablauf(BIM_ABLAUF)}
<div class="knopfreihe"><a class="knopf" href="kontakt.html?l=bim#anfragebogen">Anfragebogen öffnen</a><a class="knopf zweit" href="assets/muster-bauteilliste.xlsx" download>Muster-Bauteilliste (XLSX)</a></div></div></section>''' +
 cta("Modellausschnitt schicken", "Schicken Sie einen Modellausschnitt und die Vorgaben. Sie bekommen Aufwand und Termin.", "Anfrage BIM-Datenarbeit", bogen="bim"),
 daten=[service_ld("BIM-Datenarbeit", "Attribute, Positionsnummern, Ortskennzeichnung und Modellprüfung in Revit- und IFC-Modellen", "bim-datenarbeit.html")])

# ================= BIM-BAUTEILE (Revit-Familien) =================
# Typenwahl im Kopf: alle Typen werden fertig gezeichnet, site.js blendet nur um (ohne JavaScript bleibt Typ 1 stehen).
RK_TYPEN = [("22","600","1000","100"),("22","900","600","100"),("33","300","1600","155")]
def _rk_typ(i, typ, h, l, t):
    s = 0.17; H, L, T = int(h)*s, int(l)*s, int(t)*s
    x0, yb = 34, 204; y0 = yb - H
    lam = "".join(f"M{x0+k:.1f} {y0+4:.1f}V{yb-4:.1f}" for k in range(6, int(L)-3, 7))
    platten = 3 if typ == "33" else 2
    sx = 322; seite = "".join(f'<path d="M{sx + p*(T-3)/(platten-1):.1f} {y0:.1f}V{yb:.1f}" stroke="#9fb4cc" stroke-width="2"/>' for p in range(platten))
    return f'''<g class="rk-typ{' an' if i == 0 else ''}" data-i="{i}">
<rect x="{x0}" y="{y0:.1f}" width="{L:.1f}" height="{H:.1f}" fill="#13243a" stroke="#9fb4cc" stroke-width="1.6"/><path d="{lam}" stroke="#2f4a6b" stroke-width="1"/>
<path d="M{x0+L-14:.1f} {yb:.1f}v12M{x0+L-6:.1f} {yb:.1f}v12" stroke="#e5484d" stroke-width="2.2"/><path d="M{x0+L-6:.1f} {yb:.1f}v12" stroke="#3d7bf0" stroke-width="2.2"/>
<g stroke="#5fd3c4" stroke-width="1"><path d="M{x0} {yb+26}H{x0+L:.1f}M{x0} {yb+21}v10M{x0+L:.1f} {yb+21}v10"/><path d="M{x0-14} {y0:.1f}V{yb}M{x0-19} {y0:.1f}h10M{x0-19} {yb}h10"/></g>
<text x="{x0+L/2:.1f}" y="{yb+40}" text-anchor="middle" class="rk-mass">L = {l}</text><text x="{x0-20}" y="{y0+H/2:.1f}" text-anchor="middle" class="rk-mass" transform="rotate(-90 {x0-20} {y0+H/2:.1f})">H = {h}</text>
{seite}<g stroke="#5fd3c4" stroke-width="1"><path d="M{sx} {y0-12:.1f}H{sx+T-3:.1f}"/></g><text x="{sx+T/2:.1f}" y="{y0-18:.1f}" text-anchor="middle" class="rk-mass">{t}</text>
</g>'''
def bauteilfenster():
    knoepfe = "".join(f'<button type="button" class="rk-knopf{" an" if i == 0 else ""}" data-i="{i}" aria-pressed="{"true" if i == 0 else "false"}">Typ {a} · {b} × {c}</button>' for i,(a,b,c,_t) in enumerate(RK_TYPEN))
    daten = json.dumps([[a,b,c,t] for a,b,c,t in RK_TYPEN]).replace('"','&quot;')
    a,b,c,t = RK_TYPEN[0]
    return f'''<div class="fenster bauteil" data-typen="{daten}">
<div class="fenster-leiste"><i></i><i></i><i></i><span>Familie · Plattenheizkörper.rfa</span><span class="rechts">3 Typen</span></div>
<div class="rk-wahl" role="group" aria-label="Typ wählen">{knoepfe}</div>
<div class="fenster-inhalt">
<svg viewBox="0 0 360 280" aria-label="Ansicht und Seitenansicht eines Plattenheizkörpers mit Bemaßung. Typ wählen, um die Maße zu ändern."><rect width="360" height="280" fill="#0b1626"/>
<g stroke="#17283f" stroke-width="1">{"".join(f'<path d="M{x} 0V280"/>' for x in range(0,361,20))}{"".join(f'<path d="M0 {y}H360"/>' for y in range(0,281,20))}</g>
<path d="M10 216H350" stroke="#5a7593" stroke-width="1" stroke-dasharray="6 3"/>
<g fill="#5a7593" font-family="ui-monospace,Consolas,monospace" font-size="9"><text x="14" y="270">ANSICHT</text><text x="314" y="270">SEITE</text></g>
{"".join(_rk_typ(i,*r) for i,r in enumerate(RK_TYPEN))}
</svg>
<div class="eigenschaften"><h4>Typeigenschaften</h4><dl>
<dt>Typ</dt><dd id="rk-typ">{a}</dd><dt>Bauhöhe</dt><dd id="rk-h">{b} mm</dd><dt>Baulänge</dt><dd id="rk-l">{c} mm</dd><dt>Bautiefe</dt><dd id="rk-t">{t} mm</dd>
<dt>Anschluss</dt><dd>unten rechts</dd><dt>Systeme</dt><dd>VL · RL</dd><dt>IFC</dt><dd>IfcSpaceHeater</dd></dl>
<div class="pruef">Merkmalliste <span class="ok">✓ 14 von 14</span><div class="balken" style="--w:100%"><b></b></div><div style="margin-top:6px;color:#5a7593">alle Typen geprüft</div></div></div>
</div></div>
<div class="fenster-fuss"><span>Typ wählen</span><span>Beispielhafte Darstellung</span></div>'''


BT_UMFANG = [("Familien neu","Ladbare Familien für Geräte, Armaturen, Heizkörper, Luftdurchlässe, Halterungen. Aus Datenblatt und Maßzeichnung."),
 ("Parametrik","Typen über Maße und Formeln, Typenkatalog für große Baureihen. Kein Typ wird von Hand nachgezeichnet."),
 ("Informationen","Gemeinsam genutzte Parameter nach Ihrer Merkmalliste oder AIA: Hersteller, Artikelnummer, Leistung, Wartung, Brandschutz."),
 ("Anschlüsse","Rohr- und Kanalanschlüsse mit Systemklasse, Nennweite und Fließrichtung. Das Bauteil rechnet im Netz mit."),
 ("Darstellung","Grob, mittel, fein. Symbol im Grundriss nach Ihrem Bürostandard, Detailtiefe nach LOIN (DIN EN 17412-1)."),
 ("IFC","IFC-Klasse, Vordefinierter Typ und Property Sets so gesetzt, dass der Export ohne Nacharbeit stimmt."),
 ("Bestand aufräumen","Vorhandene Familien auf Ihren Standard bringen: Parameter vereinheitlichen, doppelte Typen raus, Dateigröße runter.")]
BT_FUER = [("#5fd3c4","Planungsbüros","Bürobibliothek",["Familien nach Bürostandard","fehlende Bauteile für ein Projekt","Bestand vereinheitlichen"]),
           ("#e5484d","Hersteller","Produkte als BIM-Objekt",["Baureihe aus Datenblatt","Typenkatalog statt Einzeldateien","IFC zum Download für Planer"]),
           ("#3d7bf0","GU und TGA-Firmen","Montage und Betrieb",["Artikelnummern und Wartungsdaten","Bauteile, die es wirklich gibt","Listen für Bestellung und Betrieb"])]
BT_ABLAUF = [("Unterlagen","Datenblatt, Maßzeichnung oder STEP/DWG, Merkmalliste und Ihre Revit-Version."),
 ("Angebot","Pauschal je Familie oder je Baureihe. Schriftlich, bevor es losgeht."),
 ("Erste Familie","Ein Bauteil komplett. Sie prüfen Parameter, Darstellung und IFC-Export im eigenen Projekt."),
 ("Serie","Alle weiteren nach dem abgestimmten Muster, mit Testprojekt und Parameterliste.")]
bt_fuer = '<div class="vier drei-sp">' + "".join(f'<div class="spalte" style="--f:{f}"><div class="sp-kopf"><i></i>{a}</div><h3>{b}</h3>{punkte(c)}</div>' for f,a,b,c in BT_FUER) + '</div>'

# 3D-Brandschutzklappe mit Detailstufen (assets/js/bauteil3d.js, geladen von site.js erst kurz vor dem Sichtbarwerden)
LOD = [("100","Platzhalter","Ein Volumen mit ungefährer Größe und Lage. Reicht für Raumreserve und Kollisionsprüfung im Vorentwurf.",["Kategorie","Abmessung ca."]),
 ("200","Generisch","Nennmaß und Anschlüsse stimmen, das Bauteil hängt im Kanalnetz und rechnet mit. Noch kein bestimmtes Produkt.",["Nennmaß 400 × 200","Systemklasse","Anschlüsse 2"]),
 ("300","Genau","Gehäuse, Flansche mit Bohrbild, Klappenblatt, Antrieb, Auslöseeinrichtung und Revisionsöffnung in echten Maßen.",["Feuerwiderstand","Antrieb","Auslösung 72 °C","Länge 500"]),
 ("350","Schnittstellen","Was andere Gewerke wissen müssen: Abhängung mit Gewindestangen und Traversen, Bedienfreiraum am Antrieb.",["Befestigung M10","Freiraum 300 mm","Gewicht"]),
 ("400","Montage","Schrauben, Muttern, Dichtung, Endschalter und Kabelweg. So genau, dass danach eingebaut werden kann.",["Schrauben","Dichtung","Endschalter","Kabel"]),
 ("500","Wie gebaut","Material und Typschild wie auf der Baustelle, mit Seriennummer, Einbau- und Prüfdatum für den Betrieb.",["Serien-Nr.","Einbaudatum","Prüfdatum","Wartung"])]
def lod_bereich():
    knoepfe = "".join(f'<button type="button" class="lod-knopf{" an" if n == "300" else ""}" data-lod="{n}" aria-pressed="{"true" if n == "300" else "false"}"><b>{n}</b><span>{t}</span></button>' for n,t,_b,_m in LOD)
    daten = json.dumps({n:[t,b,m] for n,t,b,m in LOD}, ensure_ascii=False).replace('"','&quot;')
    n,t,b,_m = LOD[2]
    merkmale = "".join(f"<li>{x}</li>" for _n,_t,_b,mm in LOD[:3] for x in mm)
    return f'''<div class="lod" data-lod-texte="{daten}">
<div class="lod-buehne" id="lod-buehne"><div class="lod-lade mono" id="lod-lade">3D-Modell wird geladen</div>
<div class="lod-hinweis mono" aria-hidden="true">Ziehen zum Drehen</div>
<div class="lod-kopf mono"><span>Brandschutzklappe · 400 × 200 · EI 90</span><span id="lod-dreiecke"></span></div></div>
<div class="lod-seite">
<div class="lod-wahl" role="group" aria-label="Detailstufe wählen">{knoepfe}</div>
<div class="lod-text" aria-live="polite"><p class="mono lod-nr">LOD <span id="lod-nr">{n}</span> · <span id="lod-name">{t}</span></p><p id="lod-beschr">{b}</p>
<p class="mono lod-m-kopf">Merkmale im Bauteil <span id="lod-anzahl">{len(LOD[0][3])+len(LOD[1][3])+len(LOD[2][3])}</span></p><ul class="lod-merkmale" id="lod-merkmale">{merkmale}</ul></div>
<button type="button" class="knopf zweit lod-klappe" id="lod-klappe" aria-pressed="false">Klappe auslösen</button>
</div></div>
<div class="fenster-fuss"><span>Detailstufe wählen, Modell drehen</span><span>Beispielhafte Darstellung, kein Herstellerprodukt</span></div>'''

seite("bim-bauteile.html", "BIM-Bauteile: Revit-Familien mit Daten | BIM und CAD",
 "Revit-Familien und BIM-Objekte: parametrisch, mit Merkmalen nach AIA, Anschlüssen und sauberem IFC-Export. Für Planungsbüros, Hersteller und TGA-Firmen.",
 held("BIM-Bauteile", "Revit-Familien mit allen Merkmalen",
      "Ladbare Familien für Geräte, Armaturen, Heizkörper und Luftdurchlässe, mit den Merkmalen für Planung, Ausschreibung und Betrieb. Parametrisch und nach Ihrem Bürostandard, der IFC-Export wird mitgeprüft.",
      rechts=bauteilfenster(), knoepfe='<a class="knopf" href="kontakt.html?l=bauteile#anfragebogen">Bauteile anfragen</a><a class="knopf zweit" href="mailto:info@bimundcad.de?subject=Anfrage%20BIM-Bauteile">Datenblatt schicken</a>',
      felder=[("Blatt","BIM-Bauteile"),("Formate","RFA · IFC · TXT"),("Grundlage","Datenblatt, Merkmalliste"),("Stand",STAND)]) +
 f'''<section class="dunkel nur-js" id="detailtiefe"><div class="wrap">{blattkopf("01","Detailtiefe","LOD 100 bis 500 an einem Bauteil","Ein Bauteil, sechs Detailstufen nach LOD 100 bis 500. Sie legen fest, wie genau es in welcher Phase sein muss.")}
{lod_bereich()}</div></section>
<section><div class="wrap">{blattkopf("02","Umfang","Was in einem Bauteil steckt.")}{spez(BT_UMFANG)}</div></section>
<section class="grau"><div class="wrap">{blattkopf("03","Für wen","Wofür die Familien gebraucht werden")}{bt_fuer}</div></section>
<section><div class="wrap">{blattkopf("04","Ablauf","So läuft ein Auftrag.","Erst eine Familie, dann die Serie. So passt das Muster, bevor die Menge kommt.")}
{ablauf(BT_ABLAUF)}
<div class="knopfreihe"><a class="knopf" href="kontakt.html?l=bauteile#anfragebogen">Anfragebogen öffnen</a><a class="knopf zweit" href="revit-plugins.html">Werkzeuge für Revit</a></div></div></section>
<section class="dunkel eng"><div class="wrap">{blattkopf("05","Übergabe","Was Sie bekommen.")}{spez([("Familien","RFA in der ältesten Revit-Version, die Sie brauchen. Familien lassen sich nur nach oben speichern."),("Typenkatalog","TXT neben der Familie, wenn die Baureihe groß ist"),("Testprojekt","Alle Typen platziert, mit Bauteilliste und IFC-Testexport"),("Parameterliste","XLSX mit Name, GUID, Gruppe und Einheit je Parameter")])}</div></section>''' +
 cta("Bauteil anfragen", "Datenblatt oder Maßzeichnung und Merkmalliste schicken. Sie bekommen Preis und Liefertermin.", "Anfrage BIM-Bauteile", "Bauteile anfragen", "bauteile"),
 daten=[service_ld("BIM-Bauteile und Revit-Familien", "Erstellung parametrischer Revit-Familien und BIM-Objekte mit Merkmalen und IFC-Export", "bim-bauteile.html")])

# ================= REVIT-PLUGINS =================
# Menüband-Beispiel: Knopf anklicken, Protokoll zeigt, was das Werkzeug tun würde (reine Darstellung, Zahlen sind Beispiele).
def revit_oberflaeche():
    # Nachgebaute Revit-Oberfläche zum Ausprobieren. Logik in assets/js/site.js (Abschnitt "Revit-Oberfläche"), alles nur im Browser.
    raster = "".join(f'<path d="M{x} 0V260"/>' for x in range(0,421,20)) + "".join(f'<path d="M0 {y}H420"/>' for y in range(0,261,20))
    return f'''<div class="revit" id="rv">
<div class="rv-titel mono"><i></i><i></i><i></i><span>Revit · TGA_Musterprojekt.rvt · Grundriss Ebene 02</span><span class="rechts">Beispiel</span></div>
<div class="rv-reiter" role="tablist" aria-label="Menüband"><span>Architektur</span><span>Gebäudetechnik</span><span>Ändern</span><span>Ansicht</span><b>BIM und CAD</b></div>
<div class="rv-band">
<div class="rv-panel"><div class="rv-knoepfe"><button type="button" class="rv-werkzeug" data-dialog="gen"><svg viewBox="0 0 28 28" aria-hidden="true"><rect x="5" y="9" width="18" height="12"/><path d="M5 9l4-4h18l-4 4M23 21l4-4V5"/></svg><span>Bauteil-<br>Generator</span></button></div><p>Bauteile</p></div>
<div class="rv-panel"><div class="rv-knoepfe"><button type="button" class="rv-werkzeug" data-dialog="par"><svg viewBox="0 0 28 28" aria-hidden="true"><path d="M4 7h20M4 14h20M4 21h20"/><circle cx="10" cy="7" r="2.4"/><circle cx="18" cy="14" r="2.4"/><circle cx="8" cy="21" r="2.4"/></svg><span>Parameter<br>übertragen</span></button>
<button type="button" class="rv-werkzeug" data-aktion="nr"><svg viewBox="0 0 28 28" aria-hidden="true"><path d="M5 6h7v7H5zM16 6h7v7h-7zM5 16h7v7H5zM16 16h7v7h-7z"/></svg><span>Num-<br>merieren</span></button></div><p>Daten</p></div>
</div>
<div class="rv-koerper">
<div class="rv-ansicht"><svg viewBox="0 0 420 260" id="rv-plan" aria-label="Grundriss mit Bauteilen. Bauteil anklicken, um es zu wählen.">
<rect width="420" height="260" fill="#0b1626"/><g stroke="#13233a" stroke-width="1">{raster}</g>
<g fill="none" stroke="#9fb4cc" stroke-width="4"><path d="M20 24H400V236H20Z"/><path d="M240 24V110M240 150V236"/></g>
<g stroke="#5fd3c4" stroke-width="6" opacity=".8"><path d="M60 236h80M180 236h40M280 236h80"/></g>
<path d="M20 48H400" stroke="#3d7bf0" stroke-width="10" opacity=".35"/><text x="28" y="44" class="rv-t">Zuluft 400 × 200</text>
<text x="30" y="96" class="rv-t">R 2.14 Büro</text><text x="250" y="96" class="rv-t">R 2.15 Besprechung</text>
<g id="rv-teile"></g></svg>
<div class="rv-status mono" id="rv-status" aria-live="polite">Bereit. Werkzeug im Reiter „BIM und CAD“ wählen.</div></div>
<div class="rv-eig"><h4 class="mono">Eigenschaften</h4><div id="rv-eig"><p class="rv-leer">Kein Bauteil gewählt</p></div></div>
<div class="rv-dialog" id="rv-dialog" hidden><div class="rv-fenster" role="dialog" aria-modal="true" aria-labelledby="rv-d-titel"><div class="rv-d-kopf"><span id="rv-d-titel">Bauteil-Generator</span><button type="button" class="rv-zu" aria-label="Schließen">×</button></div><div class="rv-d-inhalt" id="rv-d-inhalt"></div></div></div>
</div></div>
<div class="fenster-fuss"><span>Werkzeug öffnen, Werte ändern, übernehmen</span><span>Läuft nur im Browser, nichts wird gespeichert</span></div>'''

PL_BEISPIELE = [("Nummerieren","Positionsnummern nach Ihrem Schlüssel, sortiert nach Raum, Ebene oder Laufrichtung."),
 ("Excel-Abgleich","Parameter aus Listen ins Modell schreiben und zurück. Mit Fehlerliste für alles, was nicht passt."),
 ("Räume und OKS","Raumnummer, Geschoss und Ortskennzeichnung automatisch an jedes Bauteil."),
 ("Prüfroutinen","Merkmalliste gegen das Modell prüfen, vor jeder Abgabe gleich und in Sekunden."),
 ("Pläne und Ansichten","Ansichten, Planköpfe und Pläne in Serie anlegen, benennen und befüllen."),
 ("Ihr Ablauf","Was in Ihrem Büro jede Woche von Hand gemacht wird. Sie zeigen es einmal, ich baue den Knopf dafür.")]
PL_TECHNIK = [("Revit-Versionen","Revit 2025 und neuer auf .NET 8, ältere Versionen auf .NET Framework 4.8. Eine Version je Büro oder mehrere."),
 ("Form","Add-in mit eigenem Reiter im Menüband. Für kleine Aufgaben auch als Dynamo-Skript, ganz ohne Installation."),
 ("Sicherheit","Läuft nur in Ihrem Revit, ohne Internet und ohne Cloud. Änderungen lassen sich mit Strg+Z zurücknehmen."),
 ("Rechte","Nutzungsrechte und Quellcode regeln wir im Angebot. Auf Wunsch gehört der Code Ihnen.")]
PL_ABLAUF = [("Zeigen","Bildschirmvideo oder kurzer Termin: welcher Schritt, wie oft, wie lange heute."),
 ("Angebot","Festpreis für das Werkzeug. Schriftlich, bevor es losgeht."),
 ("Testversion","Erste Version an Ihrem Testmodell. Sie probieren, ich passe an."),
 ("Einsatz","Installation für Ihr Team, kurze Anleitung, Anpassung bei neuer Revit-Version nach Absprache.")]
seite("revit-plugins.html", "Revit-Plugins und Automatisierung | BIM und CAD",
 "Revit-Add-ins nach Ihrem Ablauf: Nummerieren, Excel-Abgleich, Räume und OKS, Prüfroutinen, Pläne in Serie. Für Planungsbüros, GU und TGA-Firmen.",
 held("Revit-Plugins", "Ein Knopf. <em>Kein Nachmittag.</em>",
      "Werkzeuge für Revit, die wiederkehrende Arbeit übernehmen. Gebaut für Ihren Ablauf, Ihren Standard und Ihre Revit-Version.",
      knoepfe='<a class="knopf" href="#ausprobieren">Ausprobieren</a><a class="knopf zweit" href="kontakt.html?l=plugin#anfragebogen">Werkzeug anfragen</a>',
      felder=[("Blatt","Revit-Plugins"),("Technik","Revit API · C#"),("Form","Add-in, Dynamo"),("Stand",STAND)], klein=True) +
 f'''<section class="dunkel" id="ausprobieren"><div class="wrap">{blattkopf("01","Ausprobieren","Werkzeuge zum Ausprobieren","Bauteil-Generator öffnen, Maße und Merkmale wählen, einfügen. Dann Parameter an die Bauteile übertragen und nummerieren.")}
{revit_oberflaeche()}</div></section>
<section><div class="wrap">{blattkopf("02","Beispiele","Was sich automatisieren lässt.","Was ich bei der BIM-Datenarbeit sonst Bauteil für Bauteil erledige, geht als Werkzeug in einem Durchlauf.")}{spez(PL_BEISPIELE)}</div></section>
<section class="grau"><div class="wrap">{blattkopf("03","Technik","Läuft in Ihrem Revit.")}{spez(PL_TECHNIK)}</div></section>
<section><div class="wrap">{blattkopf("04","Ablauf","So läuft ein Auftrag.","Sie zeigen den Schritt, ich baue das Werkzeug. Erst eine Testversion, dann der Einsatz im Team.")}
{ablauf(PL_ABLAUF)}
<div class="knopfreihe"><a class="knopf" href="kontakt.html?l=plugin#anfragebogen">Anfragebogen öffnen</a><a class="knopf zweit" href="bim-bauteile.html">BIM-Bauteile</a></div></div></section>''' +
 cta("Was machen Sie jede Woche von Hand?", "Den Ablauf kurz beschreiben oder als Video schicken. Sie bekommen eine Einschätzung und einen Festpreis.", "Anfrage Revit-Plugin", "Werkzeug anfragen", "plugin"),
 daten=[service_ld("Revit-Plugins und Automatisierung", "Entwicklung von Revit-Add-ins und Dynamo-Skripten zur Automatisierung wiederkehrender Modellarbeit", "revit-plugins.html")])

ENTW_UNTERLAGEN = [
 ("Lageplan","Grundstücksgrenzen, Gebäude, befestigte Flächen, Höhen. Amtlicher Lageplan oder Lageplan zum Bauantrag."),
 ("Grundrisse","Alle Geschosse mit Sanitärgegenständen, Bodenabläufen und Fallleitungen, soweit geplant."),
 ("Schnitt","Mit Geländehöhe und Kellerfußboden, für Rückstauebene und Hebeanlage."),
 ("Kanalauskunft","Lage und Tiefe des öffentlichen Kanals, Misch- oder Trennsystem. Gibt es beim Tiefbauamt oder Abwasserbetrieb."),
 ("Bodengutachten","Für Versickerung: Durchlässigkeit (kf-Wert) und Grundwasserstand."),
 ("Vorgaben","Entwässerungssatzung oder Formulare der Kommune, Drosselabfluss, falls schon bekannt.")]
ENTW_FAQ_LABEL = ["Überflutung","Unterschrift","Ohne Kanal","Einzugsgebiet"]
ENTW_FAQ = [
 ("Wann ist ein Überflutungsnachweis nötig?","Nach DIN 1986-100 bei mehr als 800 m² abflusswirksamer Fläche. Viele Kommunen verlangen ihn auch darunter, das prüfe ich vorab."),
 ("Wer unterschreibt den Antrag?","Bauherr und, je nach Kommune, der Entwurfsverfasser. Sie bekommen alles unterschriftsreif mit den Formularen der Kommune."),
 ("Geht das auch ohne Kanalanschluss?","Ja. Dann mit Versickerung, Rückhaltung oder Kleinkläranlage und den Nachweisen dazu."),
 ("Arbeiten Sie nur in NRW?","Nein. Bearbeitung digital, für jede Kommune mit deren Satzung und Formularen. Büro in Wermelskirchen.")]
# Festpreis-Pakete (Preise = Vorschlag, von Mo freizugeben). Farbe, Kopf, Name, Preis, Bedingung, Leistungen
ENTW_PAKETE = [("#a8713d","Paket 1","Einfamilienhaus",750,"Ein- oder Zweifamilienhaus, Anschluss an den Kanal",["Bemessung Schmutz- und Regenwasser","Lageplan, Grundriss, Schnitt der Entwässerung","Rückstauebene, Hebeanlage falls nötig","Formulare der Kommune"]),
 ("#3d7bf0","Paket 2","Einfamilienhaus mit Versickerung",950,"wie Paket 1, Regenwasser bleibt auf dem Grundstück",["Mulde, Rigole oder Schacht nach DWA-A 138-1","Rückhaltung und Drosselabfluss","Nachweis mit Bodenkennwert aus dem Gutachten","Formulare der Kommune"]),
 ("#e5484d","Paket 3","Mehrfamilienhaus",1250,"bis 6 Wohneinheiten, Kanal oder Versickerung",["alles aus Paket 1 und 2, soweit nötig","Strangschema Schmutzwasser","Bemessung Fall- und Grundleitungen","Formulare der Kommune"])]
ENTW_ZUSATZ = [("Überflutungsnachweis nach DIN 1986-100","+ 250 €"),("Express in 2 Werktagen","+ 50 %"),("Gewerbe, mehr als 6 Wohneinheiten","nach Angebot")]
ENTW_SERVICE_LD = {"@context":"https://schema.org","@type":"Service","name":"Entwässerungsgesuch erstellen",
 "serviceType":"Entwässerungsantrag mit Bemessung und Überflutungsnachweis nach DIN 1986-100","provider":{"@id":"https://bimundcad.de/#firma"},
 "areaServed":{"@type":"Country","name":"Deutschland"},"url":"https://bimundcad.de/entwaesserungsgesuche.html",
 "offers":[{"@type":"Offer","name":n,"price":pr,"priceCurrency":"EUR"} for _f,_k,n,pr,_t,_p in ENTW_PAKETE]}
ENTW_FAQ_LD = {"@context":"https://schema.org","@type":"FAQPage","mainEntity":[{"@type":"Question","name":q,"acceptedAnswer":{"@type":"Answer","text":a}} for q,a in ENTW_FAQ]}

# ================= ENTWAESSERUNG =================
seite("entwaesserungsgesuche.html", "Entwässerungsgesuch erstellen lassen | BIM und CAD",
 "Entwässerungsantrag zum Festpreis: Einfamilienhaus 750 €, mit Versickerung 950 €, Mehrfamilienhaus 1.250 €. Prüffähig in 5 Werktagen, nach DIN 1986-100.",
 held("Entwässerungsgesuche", "Entwässerungsgesuche in 5 Werktagen",
      "Bemessung, Pläne und Nachweise für die Grundstücksentwässerung. Für Architekturbüros, Bauträger und Bauherren.",
      rechts=kopfbild("ANIM_ENTWAESSERUNG", entwaesserung_grafik()), knoepfe='<a class="knopf" href="kontakt.html?l=entw#anfragebogen">Paket anfragen</a><a class="knopf zweit" href="mailto:info@bimundcad.de?subject=Anfrage%20Entw%C3%A4sserungsgesuch">Pläne schicken</a>',
      felder=[("Blatt","Entwässerung"),("Norm","DIN 1986-100"),("Bearbeitung","5 Werktage"),("Festpreis","ab 750 €")]) +
 f'''<section><div class="wrap">{blattkopf("01","Preise","Festpreis nach Paket","Sie wählen das Paket, der Preis gilt. Zusätze stehen darunter.")}
{festpreis_pakete(ENTW_PAKETE)}
<div class="zwei pakete-unten"><div><table class="preise"><tr><th>Zusatz</th><th>Preis</th></tr>{"".join(f"<tr><td>{a}</td><td>{b}</td></tr>" for a,b in ENTW_ZUSATZ)}</table></div>
<div><p class="klein-grau">Festpreis bei vollständigen Unterlagen, inklusive einer Runde Änderungen aus der Prüfung der Kommune. Kleinunternehmer nach § 19 UStG, ohne Umsatzsteuer.</p>
<div class="hinweis"><b>Ohne Kanalanschluss:</b> Kleinkläranlage oder Grauwassernutzung nach Angebot. Anrufen: <a href="tel:{TEL}">{TEL_ANZ}</a></div></div></div>
</div></section>
<section class="grau"><div class="wrap">{blattkopf("02","Ablauf","Vom Plan bis zum eingereichten Antrag")}
{ablauf([("Pläne","Grundrisse, Schnitte, Lageplan als PDF, DWG oder IFC."),("Bestätigung","Paket und Liefertermin schriftlich. Fehlt etwas, kommt eine Liste."),("5 Werktage","Unterlagen liegen prüffähig vor."),("Einreichen","Sie unterschreiben, auf Wunsch reiche ich ein.")])}
</div></section>
<section><div class="wrap">{blattkopf("03","Unterlagen","Diese Unterlagen brauche ich","Je vollständiger, desto schneller. Fehlt etwas, frage ich einmal gesammelt nach.")}
{spez(ENTW_UNTERLAGEN)}
<div class="knopfreihe"><a class="knopf" href="kontakt.html?l=entw#anfragebogen">Anfragebogen öffnen</a><a class="knopf zweit" href="assets/muster-entwaesserungsantrag.pdf" target="_blank" rel="noopener">Muster ansehen (PDF)</a></div></div></section>
<section class="grau"><div class="wrap">{blattkopf("04","Fragen","Häufige Fragen")}
{spez([(l, f"<b>{q}</b><small>{a}</small>") for l, (q, a) in zip(ENTW_FAQ_LABEL, ENTW_FAQ)])}</div></section>''' +
 cta("Entwässerungsgesuch anfragen", "Schicken Sie Grundrisse, Schnitte und Lageplan. Sie bekommen einen Festpreis.", "Anfrage Entwässerungsgesuch", "Entwässerungsgesuch anfragen", "entw"), daten=[ENTW_SERVICE_LD, ENTW_FAQ_LD], js=anim_js("entwaesserung-anim.js"))

# ================= ZUSAMMENARBEIT =================
PAKETE = [("#e5484d","Paket A","TGA-Fachplanung",["HLS und Entwässerung","LPH 1–9 oder einzelne Phasen","als Subplaner Ihres Büros"]),
          ("#5fd3c4","Paket B","BIM-Daten und Bauteile",["Attribute, Positionsnummern, OKS","Revit-Familien nach Ihrem Standard","Plugins für wiederkehrende Schritte"]),
          ("#a8713d","Paket C","Entwässerung und Lüftung",["Entwässerungsgesuch zur Unterschrift durch Ihr Büro","Lüftungskonzept nach DIN 1946-6","Festpreis, 5 Werktage"]),
          ("#3d7bf0","Einzeln","Berechnungen und Pläne",["Heizlast nach DIN EN 12831","Rohrnetz, Luftmengen","TGA-Zeichnungen nach Ihren Vorlagen"])]
pakete = '<div class="vier">' + "".join(f'<div class="spalte" style="--f:{f}"><div class="sp-kopf"><i></i>{a}</div><h3>{b}</h3>{punkte(c)}</div>' for f,a,b,c in PAKETE) + '</div>'
seite("planungsbueros.html", "Zusammenarbeit mit Planungsbüros und GU | BIM und CAD",
 "TGA-Fachplanung als Subplaner, BIM-Datenarbeit und Entwässerungsgesuche als Zuarbeit. In Ihren Standards, pauschal oder nach Aufwand.",
 held("Zusammenarbeit", "Zuarbeit für Planungsbüros und TGA-Firmen",
      "Sie geben eine abgegrenzte Leistung ab und bekommen sie fertig zurück, auch als Generalunternehmer. Projektleitung und Bauherrenkontakt bleiben bei Ihnen.",
      felder=[("Blatt","Zusammenarbeit"),("Rolle","Subplaner, Zuarbeit"),("Abrechnung","Pauschal oder Aufwand"),("Stand",STAND)], klein=True) +
 f'''<section><div class="wrap">{blattkopf("01","Pakete","Was Sie abgeben können.")}{pakete}</div></section>
<section class="dunkel"><div class="wrap">{blattkopf("02","Konditionen","Gearbeitet wird in Ihrem Standard")}{spez(KONDITIONEN)}</div></section>''' +
 cta("Zusammenarbeit anfragen", "Kurz schreiben, was ansteht. Sie hören von mir, ob und ab wann es zeitlich passt.", "Anfrage Zusammenarbeit", "Kontakt aufnehmen"))


# Anfragebogen auf kontakt.html: baut nur eine E-Mail im eigenen Mailprogramm (mailto), nichts wird gespeichert/gesendet.
# Logik in assets/js/site.js (Abschnitt "Anfragebogen"), ohne JavaScript bleibt der Abschnitt verborgen.
ANFRAGEBOGEN = '''<form class="bogen" id="bogen" novalidate>
<fieldset class="b-zeile"><legend>Leistung</legend><div class="b-wahl">
<label><input type="radio" name="leistung" value="tga" checked><span>TGA-Planung</span></label>
<label><input type="radio" name="leistung" value="bim"><span>BIM-Datenarbeit</span></label>
<label><input type="radio" name="leistung" value="bauteile"><span>BIM-Bauteile</span></label>
<label><input type="radio" name="leistung" value="plugin"><span>Revit-Plugin</span></label>
<label><input type="radio" name="leistung" value="entw"><span>Entwässerungsgesuch</span></label>
<label><input type="radio" name="leistung" value="lueft"><span>Lüftungskonzept</span></label>
<label><input type="radio" name="leistung" value="sonst"><span>Berechnung / Zeichnung</span></label>
</div></fieldset>
<div class="b-zeile b-felder">
<label><span>Projekt / Objekt</span><input name="objekt" placeholder="z. B. MFH, 12 WE, Neubau"></label>
<label><span>Ort</span><input name="ort" placeholder="Stadt oder PLZ"></label>
<label><span>Termin</span><input name="termin" placeholder="z. B. KW 6 oder Ende Februar"></label>
</div>
<fieldset class="b-zeile"><legend>Umfang</legend><div class="b-haken" data-feld="umfang"></div></fieldset>
<fieldset class="b-zeile"><legend>Unterlagen vorhanden</legend><div class="b-haken" data-feld="unterlagen"></div></fieldset>
<div class="b-zeile b-felder">
<label class="b-breit"><span>Hinweise</span><textarea name="text" rows="3" placeholder="Was sonst wichtig ist: Standards, Software, Ansprechpartner"></textarea></label>
</div>
<div class="b-zeile b-felder">
<label><span>Name / Büro</span><input name="name" autocomplete="organization"></label>
<label><span>Telefon für Rückfragen</span><input name="tel" type="tel" autocomplete="tel"></label>
</div>
<div class="b-aus"><p class="b-label">Vorschau der E-Mail an info@bimundcad.de</p><pre id="bogen-vorschau" aria-live="polite"></pre>
<div class="b-knoepfe"><a class="knopf" id="bogen-mail" href="mailto:info@bimundcad.de">E-Mail öffnen</a><button type="button" class="knopf zweit" id="bogen-kopie">Text kopieren</button></div>
<p class="b-klein">Pläne und Modelle hängen Sie in Ihrem Mailprogramm an oder schicken einen Download-Link.</p></div>
</form>'''

# ================= KONTAKT =================
seite("kontakt.html", "Kontakt | BIM und CAD",
 "Projekt anfragen: Unterlagen schicken, Preis und Liefertermin bekommen. Telefon 01525 2190276.",
 held("Kontakt", "Projekt anfragen", "Unterlagen schicken oder kurz anrufen. Sie bekommen Preis und Liefertermin.",
      felder=[("Telefon",TEL_ANZ),("E-Mail",MAIL),("Büro","Wermelskirchen"),("Stand",STAND)], klein=True) +
 f'''<section><div class="wrap">{blattkopf("01","Kontaktwege","Telefon und E-Mail")}
{spez([("E-Mail",f'<a href="mailto:{MAIL}?subject=Projektanfrage">{MAIL}</a><small>Pläne und Modelle als Anhang oder Download-Link.</small>'),("Telefon",f'<a href="tel:{TEL}">{TEL_ANZ}</a><small>Wenn ich nicht rangehe, rufe ich zurück.</small>'),("Post","Hasenpfad 63, 42929 Wermelskirchen")], gross=True)}</div></section>
<section class="grau"><div class="wrap">{blattkopf("02","Für ein schnelles Angebot","Was ich von Ihnen brauche.")}
{spez([("TGA-Planung","Pläne, gewünschte Leistungsphasen, Terminrahmen."),("BIM-Datenarbeit","Modell oder Ausschnitt, AIA oder Merkmalliste, ungefähre Bauteilanzahl."),("BIM-Bauteile","Datenblatt oder Maßzeichnung, Merkmalliste, Revit-Version."),("Revit-Plugins","Welcher Schritt, wie oft, wie lange heute. Gern als Bildschirmvideo."),("Entwässerung","Grundrisse, Schnitte, Lageplan, Ort des Grundstücks, Wunschtermin."),("Lüftungskonzept","Grundrisse mit Raumnutzung, Schnitt, Ort, Neubau oder Sanierung (was wird getauscht).")])}
</div></section>
<section class="nur-js" id="anfragebogen"><div class="wrap">{blattkopf("03","Anfragebogen","Anfrage zusammenstellen","Ausfüllen, was Sie wissen. Daraus entsteht eine fertige E-Mail in Ihrem Mailprogramm. Diese Seite speichert und sendet nichts.")}
{ANFRAGEBOGEN}
</div></section>''')

# ================= LEISTUNGEN (alte Adresse, leitet weiter) =================
open(os.path.join(ZIEL,"leistungen.html"),"w",encoding="utf-8").write('''<!DOCTYPE html>
<html lang="de"><head><meta charset="utf-8"><title>Leistungen | BIM und CAD</title>
<meta name="robots" content="noindex"><link rel="canonical" href="https://bimundcad.de/#leistungen">
<meta http-equiv="refresh" content="0; url=index.html#leistungen"></head>
<body><p><a href="index.html#leistungen">Weiter zu den Leistungen</a></p></body></html>
''')

# IMPRESSUM
seite("impressum.html", "Impressum | BIM und CAD", "Impressum von BIM und CAD, Moritz Eisbach, Wermelskirchen.",
 f'''<section class="recht"><div class="wrap"><h1>Impressum</h1>
<h2>Angaben gemäß § 5 DDG</h2><p>Moritz Eisbach<br>BIM und CAD<br>Hasenpfad 63<br>42929 Wermelskirchen</p>
<h2>Kontakt</h2><p>Telefon: <a href="tel:{TEL}">{TEL_ANZ}</a><br>E-Mail: <a href="mailto:{MAIL}">{MAIL}</a></p>
<h2>Umsatzsteuer</h2><p>Kleinunternehmer gemäß § 19 UStG. Es wird keine Umsatzsteuer berechnet.</p>
<h2>Verantwortlich für den Inhalt</h2><p>Moritz Eisbach, Anschrift wie oben</p>
<h2>Verbraucherstreitbeilegung</h2><p>Ich bin nicht bereit oder verpflichtet, an Streitbeilegungsverfahren vor einer Verbraucherschlichtungsstelle teilzunehmen.</p>
</div></section>''')

# DATENSCHUTZ
seite("datenschutz.html", "Datenschutz | BIM und CAD", "Datenschutzerklärung von BIM und CAD: keine Cookies, kein Tracking, Schriften und Skripte nur vom eigenen Server.",
 f'''<section class="recht"><div class="wrap"><h1>Datenschutzerklärung</h1>
<h2>1. Verantwortlicher</h2><p>Moritz Eisbach, BIM und CAD, Hasenpfad 63, 42929 Wermelskirchen, E-Mail: {MAIL}, Telefon: {TEL_ANZ}</p>
<h2>2. Aufruf der Website</h2><p>Die Website liegt bei der STRATO GmbH, Otto-Ostrowski-Straße 7, 10249 Berlin. Beim Aufruf speichert der Server automatisch technische Daten wie IP-Adresse, Datum und Uhrzeit, aufgerufene Seite und Browser (Server-Logfiles). Das ist nötig, um die Seite sicher auszuliefern (Art. 6 Abs. 1 lit. f DSGVO). Mit STRATO besteht ein Vertrag zur Auftragsverarbeitung.</p>
<h2 id="cookies">3. Cookies: keine Cookies, kein Tracking</h2><p>Diese Website setzt keine Cookies und nutzt keine Analyse- oder Werbedienste. Schriften, Skripte und das 3D-Modell liegen auf diesem Server und werden nicht von fremden Servern geladen. Das 3D-Modell wird nur in Ihrem Browser berechnet, dabei werden keine Daten übertragen. Deshalb ist auch kein Cookie-Banner nötig: Es wird nichts auf Ihrem Gerät gespeichert, wofür eine Einwilligung erforderlich wäre (§ 25 TDDDG).</p>
<h2>4. Kontakt per E-Mail oder Telefon</h2><p>Wenn Sie mich kontaktieren, verarbeite ich Ihre Angaben und mitgeschickte Unterlagen, um Ihre Anfrage zu beantworten und ein Angebot zu erstellen (Art. 6 Abs. 1 lit. b DSGVO). Der Anfragebogen auf der Kontaktseite speichert nichts auf dieser Website: Er setzt nur eine E-Mail in Ihrem eigenen E-Mail-Programm zusammen, die Sie selbst absenden.</p>
<h2>5. Bearbeitung von Anfragen und Aufträgen</h2><p>E-Mails an {MAIL} liegen in meinem Postfach bei STRATO. Für Anfragen, Angebote, Projektunterlagen und Rechnungen nutze ich eine eigene Auftragsverwaltung, die bei Cloudflare, Inc. (101 Townsend St, San Francisco, CA 94107, USA) betrieben wird. Cloudflare arbeitet für mich als Auftragsverarbeiter (Art. 28 DSGVO); die Übermittlung in die USA ist durch das EU-US Data Privacy Framework und die EU-Standardvertragsklauseln abgesichert.</p>
<p>Eingehende Anfragen sortiert ein KI-Sprachmodell vor, das bei Cloudflare läuft (Cloudflare Workers AI): Es prüft, ob nötige Unterlagen fehlen, und schlägt eine Antwort vor. Zum Auslesen von Plänen kann ich das KI-Modell Claude von Anthropic (USA) nutzen, ebenfalls als Auftragsverarbeiter. Die KI entscheidet nichts: Jede Antwort und jedes Ergebnis prüfe ich selbst, bevor etwas an Sie geht.</p>
<p>Für ein Projekt kann ich Ihnen einen persönlichen Link schicken, über den Sie Unterlagen hochladen oder ein Angebot annehmen. Der Link enthält einen geheimen Schlüssel und läuft nach 90 Tagen ab. Projektunterlagen lege ich zusätzlich in meinem Google-Drive-Speicher ab (Google Ireland Limited, Gordon House, Barrow Street, Dublin 4, Irland).</p>
<p>Anfragen, aus denen kein Auftrag wird, lösche ich spätestens nach 3 Jahren. Auftragsunterlagen, Angebote und Rechnungen bewahre ich so lange auf, wie es das Steuer- und Handelsrecht verlangt (bis zu 10 Jahre). Rechtsgrundlagen: Art. 6 Abs. 1 lit. b, c und f DSGVO.</p>
<h2>6. Werbung per Post an Geschäftskunden</h2><p>Ich nutze öffentlich zugängliche Geschäftsadressen von Planungsbüros, um ihnen per Post meine Leistungen vorzustellen (Art. 6 Abs. 1 lit. f DSGVO). Sie können dem jederzeit formlos widersprechen, z. B. per E-Mail. Ich sende Ihnen dann keine weiteren Schreiben.</p>
<h2>7. Ihre Rechte</h2><p>Sie haben das Recht auf Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung, Datenübertragbarkeit und Widerspruch. Eine kurze E-Mail an {MAIL} genügt. Außerdem können Sie sich bei einer Datenschutz-Aufsichtsbehörde beschweren, in NRW bei der Landesbeauftragten für Datenschutz und Informationsfreiheit Nordrhein-Westfalen.</p>
</div></section>''')
# FACHARTIKEL (Quelle: inhalte/fachartikel/*.md, siehe scripts/website/fachartikel.py)
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import fachartikel
artikel_seiten = fachartikel.bauen(ZIEL, seite, held, cta)
seite("404.html", "Seite nicht gefunden | BIM und CAD", "Diese Seite gibt es nicht (mehr).",
 held("404", "Diese Seite gibt es nicht", "Vielleicht wurde sie umbenannt. Hier geht es weiter:", knoepfe='<a class="knopf" href="/">Zur Startseite</a><a class="knopf zweit" href="/kontakt.html">Projekt anfragen</a>', klein=True), noindex=True)
open(os.path.join(ZIEL,"site.webmanifest"),"w",encoding="utf-8").write(json.dumps({"name":"BIM und CAD","short_name":"BIM und CAD","start_url":"/","display":"browser","background_color":"#0a1220","theme_color":"#0a1220",
 "icons":[{"src":"/assets/icons/icon-192.png","sizes":"192x192","type":"image/png"},{"src":"/assets/icons/icon-512.png","sizes":"512x512","type":"image/png"},{"src":"/assets/icons/icon-maskable-512.png","sizes":"512x512","type":"image/png","purpose":"maskable"}]}, ensure_ascii=False, indent=1))
# ================= LÜFTUNGSKONZEPT =================
# Festpreise = Vorschlag, von Mo freizugeben.
LU_PAKETE = [("#6fa8ff","Paket 1","Konzept",390,"Wohnung oder Einfamilienhaus, bis 10 Räume",["Nachweis Lüftung zum Feuchteschutz","Entscheidung: lüftungstechnische Maßnahme ja oder nein","Lüftungsstufen FL, RL, NL, IL","Bericht als PDF zum Bauantrag oder Förderantrag"]),
 ("#5fd3c4","Paket 2","Konzept und Auslegung",590,"wie Paket 1, dazu die passende Maßnahme",["Volumenströme je Raum, Überströmöffnungen","Außenluftdurchlässe, Abluftventilatoren oder zentrales Gerät","Eintrag in Ihre Grundrisse","Geräte- und Stückliste"]),
 ("#e5484d","Paket 3","Mehrfamilienhaus",990,"bis 6 Wohneinheiten, Konzept und Auslegung",["alles aus Paket 2 je Wohnung","gleiche Wohnungstypen zusammengefasst","Schacht- und Leitungsführung im Schema","Zusammenstellung für die Ausschreibung"])]
LU_ZUSATZ = [("jeder weitere Raum über 10","+ 25 €"),("Heizlast nach DIN EN 12831 dazu, gleiche Pläne","auf Anfrage"),("Express in 2 Werktagen","+ 50 %"),("mehr als 6 Wohneinheiten","nach Angebot")]
LU_UNTERLAGEN = [("Grundrisse","Alle Geschosse mit Raumnutzung und Flächen, PDF oder DWG."),
 ("Schnitt","Mit Geschosshöhen, für Raumvolumen und Schachtführung."),
 ("Ort","Postleitzahl reicht, für Windgebiet und Lage."),
 ("Gebäude","Neubau oder Sanierung: Baujahr, was getauscht wird (Fenster, Dach), Messwert Luftdichtheit, falls vorhanden."),
 ("Wünsche","Gerät oder Hersteller schon gewählt, Leitungen in Decke oder Schacht, Küche mit Umluft oder Abluft.")]
LU_FAQ = [("Wann ist ein Lüftungskonzept nötig?","Bei jedem Neubau. In der Sanierung, wenn mehr als ein Drittel der Fenster getauscht oder beim Einfamilienhaus mehr als ein Drittel der Dachfläche neu abgedichtet wird."),
 ("Heißt das immer Lüftungsanlage?","Nein. Reicht die Infiltration für den Feuchteschutz, genügt der Nachweis. Sonst kommt die passende Maßnahme dazu, von Außenluftdurchlässen bis zur zentralen Anlage mit Wärmerückgewinnung."),
 ("Reichen Pläne ohne Termin vor Ort?","Ja. Alles läuft über Grundrisse und Angaben zum Gebäude."),
 ("Zusammen mit der Heizlast?","Ja. Gleiche Räume, gleiche Pläne. Raumdaten aus der Heizlast übernehme ich direkt.")]
LU_FAQ_LABEL = ["Pflicht","Maßnahme","Vor Ort","Heizlast"]
LU_SERVICE_LD = {"@context":"https://schema.org","@type":"Service","name":"Lüftungskonzept nach DIN 1946-6",
 "serviceType":"Lüftungskonzept mit Nachweis Feuchteschutz und Auslegung lüftungstechnischer Maßnahmen nach DIN 1946-6","provider":{"@id":"https://bimundcad.de/#firma"},
 "areaServed":{"@type":"Country","name":"Deutschland"},"url":"https://bimundcad.de/lueftungskonzept.html",
 "offers":[{"@type":"Offer","name":n,"price":pr,"priceCurrency":"EUR"} for _f,_k,n,pr,_t,_p in LU_PAKETE]}
LU_FAQ_LD = {"@context":"https://schema.org","@type":"FAQPage","mainEntity":[{"@type":"Question","name":q,"acceptedAnswer":{"@type":"Answer","text":a}} for q,a in LU_FAQ]}
seite("lueftungskonzept.html", "Lüftungskonzept nach DIN 1946-6 zum Festpreis | BIM und CAD",
 "Lüftungskonzept nach DIN 1946-6 zum Festpreis: Konzept 390 €, mit Auslegung 590 €, Mehrfamilienhaus 990 €. Nach Plänen, in 5 Werktagen.",
 held("Lüftungskonzept", "Lüftungskonzept nach DIN 1946-6",
      "Für Neubau und Sanierung, nach Ihren Plänen. Nachweis Feuchteschutz, Entscheidung über die lüftungstechnische Maßnahme und auf Wunsch die Auslegung bis in den Grundriss. Festpreis, Lieferung in 5 Werktagen.",
      rechts=kopfbild("ANIM_LUEFTUNG", lueftung_grafik()), knoepfe='<a class="knopf" href="kontakt.html?l=lueft#anfragebogen">Paket anfragen</a><a class="knopf zweit" href="mailto:info@bimundcad.de?subject=Anfrage%20L%C3%BCftungskonzept">Pläne schicken</a>',
      felder=[("Blatt","Lüftungskonzept"),("Norm","DIN 1946-6"),("Bearbeitung","5 Werktage"),("Festpreis","ab 390 €")]) +
 f"""<section><div class="wrap">{blattkopf("01","Preise","Festpreis nach Paket","Nachweis allein oder gleich mit Auslegung. Zusätze stehen darunter.")}
{festpreis_pakete(LU_PAKETE)}
<div class="zwei pakete-unten"><div><table class="preise"><tr><th>Zusatz</th><th>Preis</th></tr>{"".join(f"<tr><td>{a}</td><td>{b}</td></tr>" for a,b in LU_ZUSATZ)}</table></div>
<div><p class="klein-grau">Festpreis bei vollständigen Unterlagen, inklusive einer Runde Änderungen. Kleinunternehmer nach § 19 UStG, ohne Umsatzsteuer.</p>
<div class="hinweis">Heizlast nach DIN EN 12831 gleich mit anfragen. Die Raumdaten werden dann nur einmal aufgenommen.</div></div></div>
</div></section>
<section class="grau"><div class="wrap">{blattkopf("02","Ablauf","Ablauf")}
{ablauf([("Pläne","Grundrisse, Schnitt und Angaben zum Gebäude per Mail oder Anfragebogen."),("Bestätigung","Paket und Liefertermin schriftlich. Fehlt etwas, kommt eine Liste."),("5 Werktage","Konzept und Auslegung liegen als PDF vor."),("Abstimmung","Rückfragen aus Planung oder Förderung arbeite ich ein.")])}
</div></section>
<section><div class="wrap">{blattkopf("03","Unterlagen","Benötigte Unterlagen","Fehlt etwas, kommt eine Liste mit allen offenen Punkten auf einmal.")}
{spez(LU_UNTERLAGEN)}
<div class="knopfreihe"><a class="knopf" href="kontakt.html?l=lueft#anfragebogen">Anfragebogen öffnen</a><a class="knopf zweit" href="tga-planung.html">Ganze Lüftungsplanung</a></div></div></section>
<section class="grau"><div class="wrap">{blattkopf("04","Fragen","Häufige Fragen")}
{spez([(l, f"<b>{q}</b><small>{a}</small>") for l, (q, a) in zip(LU_FAQ_LABEL, LU_FAQ)])}</div></section>""" +
 cta("Lüftungskonzept anfragen", "Grundrisse und Schnitt schicken. Paket und Liefertermin bekommen Sie schriftlich.", "Anfrage Lüftungskonzept", "Lüftungskonzept anfragen", "lueft"),
 daten=[LU_SERVICE_LD, LU_FAQ_LD], js=anim_js("lueftung-anim.js"))

seiten=["","tga-planung.html","bim-datenarbeit.html","bim-bauteile.html","revit-plugins.html","entwaesserungsgesuche.html","lueftungskonzept.html","planungsbueros.html","kontakt.html","impressum.html","datenschutz.html"]+artikel_seiten

# ================= SEITENÜBERSICHT (für Menschen; sitemap.xml bleibt für Google) =================
def _kopfdaten(datei):
    import re, html as _h
    t = open(os.path.join(ZIEL, datei or "index.html"), encoding="utf-8").read()
    ti = _h.unescape(re.search(r"<title>(.*?)</title>", t, re.S).group(1)).replace(" | BIM und CAD", "")
    de = _h.unescape(re.search(r'<meta name="description" content="(.*?)">', t, re.S).group(1))
    return ti, de
_GRUPPEN = [("Leistungen", [d for d,_n in MENUE if d != "planungsbueros.html"]),
            ("Büro", ["", "planungsbueros.html", "kontakt.html"]),
            ("Fachartikel", artikel_seiten),
            ("Rechtliches", ["impressum.html", "datenschutz.html"])]
_su = ""
for _i, (_g, _ds) in enumerate(_GRUPPEN, 1):
    _zeilen = []
    for _d in _ds:
        _t, _b = _kopfdaten(_d)
        _zeilen.append((f'<span class="mono">{(_d or "index.html")}</span>', f'<a href="{_d or "index.html"}"><b>{_t}</b></a><small>{_b}</small>'))
    _su += f'<section{" class=\"grau\"" if _i % 2 == 0 else ""}><div class="wrap">{blattkopf(f"{_i:02d}", _g, _g, rechts=f"{len(_ds)} Seiten")}{spez(_zeilen)}</div></section>'
seite("seitenuebersicht.html", "Seitenübersicht | BIM und CAD", "Alle Seiten von bimundcad.de: Leistungen, Büro, Fachartikel und Rechtliches.",
 held("Seitenübersicht", "Alle Seiten von bimundcad.de", f"{sum(len(d) for _g, d in _GRUPPEN)} Seiten, nach Bereich geordnet.",
      felder=[("Blatt","Seitenübersicht"),("Bereiche",str(len(_GRUPPEN))),("Seiten",str(sum(len(d) for _g, d in _GRUPPEN))),("Stand",STAND)], klein=True) + _su)
seiten.append("seitenuebersicht.html")
open(os.path.join(ZIEL,"sitemap.xml"),"w",encoding="utf-8").write('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+"".join(f"<url><loc>https://bimundcad.de/{p}</loc></url>\n" for p in seiten)+"</urlset>\n")
open(os.path.join(ZIEL,"robots.txt"),"w",encoding="utf-8").write("User-agent: *\nAllow: /\nSitemap: https://bimundcad.de/sitemap.xml\n")
open(os.path.join(ZIEL,"google966658cb8f6c18d9.html"),"w",encoding="utf-8").write("google-site-verification: google966658cb8f6c18d9.html")
print("fertig", sorted(os.listdir(ZIEL)))
