import os, sys
ZIEL = sys.argv[1]
TEL_ANZ, TEL = "01525 2190276", "+4915252190276"
MAIL = "info@bimundcad.de"
MENUE = [("tga-planung.html","TGA-Planung"),("bim-datenarbeit.html","BIM-Datenarbeit"),("entwaesserungsgesuche.html","Entwässerungsgesuche"),("planungsbueros.html","Für Planungsbüros"),("leistungen.html","Leistungen")]

def logo(hell=False):
    return '''<svg viewBox="0 0 176 32" role="img" aria-label="BIM und CAD"><rect x=".75" y=".75" width="30.5" height="30.5" fill="none" stroke="currentColor" stroke-width="1.5"/>
<path d="M7 22h8a3 3 0 0 0 3-3v-7" stroke="#e5484d" stroke-width="2.6" fill="none" stroke-linecap="round"/><path d="M14 9h8a3 3 0 0 1 3 3v8" stroke="#3d7bf0" stroke-width="2.6" fill="none" stroke-linecap="round"/>
<text x="42" y="22.5" font-family="Inter Tight,Inter,Segoe UI,Arial,sans-serif" font-size="19" font-weight="700" fill="currentColor" letter-spacing="-.4">BIM <tspan font-weight="400" fill-opacity=".55">und</tspan> CAD</text></svg>'''

ICON = {
 "daten": '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2 3 7l9 5 9-5-9-5Z"/><path d="m3 12 9 5 9-5"/><path d="m3 17 9 5 9-5"/></svg>',
 "wasser": '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11Z"/><path d="M9 15a3 3 0 0 0 3 3"/></svg>',
 "plan": '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20V10l8-6 8 6v10"/><path d="M9 20v-5h6v5"/><path d="M12 4v4M16 13h4M4 13h4"/></svg>',
 "hand": '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="14" rx="2"/><path d="M7 9h6M7 13h10"/><path d="M8 21h8"/></svg>',
 "rechnen": '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="2" width="16" height="20" rx="2"/><path d="M8 6h8M8 11h2M14 11h2M8 15h2M14 15h2M8 19h2M14 19h2"/></svg>',
 "zeichnen": '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21h18"/><path d="M5 21V8l7-5 7 5v13"/><path d="M9 21v-6h6v6"/></svg>',
 "energie": '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z"/></svg>',
 "info": '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg>',
}

def modellfenster():
    # Grundriss mit Leuchten, eine markiert
    lum = ""
    pts = [(70,70),(130,70),(190,70),(70,130),(130,130),(190,130),(270,70),(270,130),(70,200),(150,200),(230,200),(300,200)]
    for i,(x,y) in enumerate(pts):
        sel = (i==4)
        lum += f'<g><rect x="{x-9}" y="{y-9}" width="18" height="18" rx="3" fill="{"#0f8f80" if sel else "#1d3350"}" stroke="{"#5fd3c4" if sel else "#4d6a8c"}" stroke-width="1.5"/><circle cx="{x}" cy="{y}" r="4" fill="{"#fff" if sel else "#8fb3d9"}"/></g>'
    return f'''<div class="fenster" aria-hidden="true">
<div class="fenster-leiste"><i></i><i></i><i></i><span>Modell · Ebene 02 · Leuchten</span></div>
<div class="fenster-inhalt">
<svg viewBox="0 0 360 260"><rect width="360" height="260" fill="#0b1626"/>
<g stroke="#20344f" stroke-width="1">{"".join(f'<path d="M{x} 0V260"/>' for x in range(0,361,20))}{"".join(f'<path d="M0 {y}H360"/>' for y in range(0,261,20))}</g>
<g fill="none" stroke="#9fb4cc" stroke-width="3"><rect x="30" y="30" width="300" height="205"/><path d="M230 30v130M30 165h150M210 165h120M230 165v0"/></g>
<g fill="#5a7593" font-family="ui-monospace,Consolas,monospace" font-size="9"><text x="38" y="46">R 2.14 Büro</text><text x="238" y="46">R 2.15</text><text x="38" y="181">R 2.20 Flur</text></g>
{lum}
<g><path d="M139 121 L176 96" stroke="#5fd3c4" stroke-width="1.2"/><rect x="174" y="84" width="76" height="20" rx="4" fill="#0f8f80"/><text x="181" y="98" font-family="ui-monospace,Consolas,monospace" font-size="10" fill="#fff">L-02-014</text></g>
</svg>
<div class="eigenschaften"><h4>Eigenschaften</h4><dl>
<dt>Pos.-Nr.</dt><dd>L-02-014</dd><dt>Gebäude</dt><dd>G1</dd><dt>Geschoss</dt><dd>E02</dd><dt>Raum</dt><dd>2.14</dd><dt>OKS</dt><dd>G1.E02.R214</dd><dt>Typ</dt><dd>LED-Panel</dd><dt>Leistung</dt><dd>34 W</dd></dl>
<div class="pruef">Datenprüfung <span class="ok">✓ vollständig</span><div class="balken"><b></b></div></div></div>
</div></div>'''

def entwaesserung_grafik():
    return '''<figure class="grafik"><svg viewBox="0 0 640 310" role="img" aria-label="Schema einer Grundstücksentwässerung mit Regenwasserversickerung und Schmutzwasseranschluss an den Kanal">
<defs><pattern id="erde" width="10" height="10" patternUnits="userSpaceOnUse"><rect width="10" height="10" fill="#f3eee6"/><circle cx="2" cy="3" r=".9" fill="#d9cdb8"/><circle cx="7" cy="8" r=".9" fill="#d9cdb8"/></pattern>
<pattern id="kies" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill="#e5eef8"/><circle cx="4" cy="4" r="1.6" fill="#9fbbe0"/></pattern></defs>
<rect x="0" y="0" width="640" height="150" fill="#ffffff"/>
<rect x="0" y="150" width="640" height="160" fill="url(#erde)"/>
<path d="M0 150H640" stroke="#7a6a52" stroke-width="2"/>
<path d="M0 138H640" stroke="#d64545" stroke-width="1.2" stroke-dasharray="6 5"/><text x="470" y="132" font-size="11" fill="#d64545" font-family="Segoe UI,Arial">Rückstauebene</text>
<g fill="#fff" stroke="#13233a" stroke-width="2.2"><path d="M40 150V70L120 25L200 70V150Z"/><rect x="40" y="150" width="160" height="40" fill="#e9edf2"/></g>
<rect x="72" y="100" width="26" height="30" fill="#dbe6f2" stroke="#13233a" stroke-width="1.5"/><rect x="142" y="100" width="26" height="30" fill="#dbe6f2" stroke="#13233a" stroke-width="1.5"/>
<g fill="#2b6cb0" opacity=".55"><path d="M250 20l-4 9M270 30l-4 9M290 18l-4 9M230 40l-4 9"/></g>
<g stroke="#2b6cb0" stroke-width="2" stroke-linecap="round"><path d="M250 20l-4 9M270 30l-4 9M290 18l-4 9M230 40l-4 9M310 34l-4 9"/></g>
<path d="M200 72 H212 V168 H320" fill="none" stroke="#2b6cb0" stroke-width="5" stroke-linejoin="round"/>
<rect x="320" y="160" width="120" height="44" fill="url(#kies)" stroke="#2b6cb0" stroke-width="1.6" stroke-dasharray="4 3"/>
<text x="380" y="224" text-anchor="middle" font-size="12" fill="#2b6cb0" font-family="Segoe UI,Arial" font-weight="600">Rigole: Versickerung</text>
<path d="M120 190 V258 H520" fill="none" stroke="#8a5a2b" stroke-width="5" stroke-linejoin="round"/>
<rect x="510" y="150" width="22" height="118" fill="#fff" stroke="#13233a" stroke-width="2"/><text x="521" y="292" text-anchor="middle" font-size="11" fill="#13233a" font-family="Segoe UI,Arial">Kontrollschacht</text>
<path d="M532 258 H585" stroke="#8a5a2b" stroke-width="5"/><circle cx="604" cy="262" r="20" fill="#fff" stroke="#13233a" stroke-width="2.2"/><text x="604" y="300" text-anchor="middle" font-size="11" fill="#13233a" font-family="Segoe UI,Arial">Kanal</text>
<text x="214" y="250" font-size="12" fill="#8a5a2b" font-family="Segoe UI,Arial" font-weight="600">Schmutzwasser-Grundleitung</text>
<text x="222" y="100" font-size="12" fill="#2b6cb0" font-family="Segoe UI,Arial" font-weight="600">Regenwasser</text>
</svg><figcaption>Schema: Regenwasser versickert auf dem Grundstück, Schmutzwasser geht über den Kontrollschacht in den Kanal.</figcaption></figure>'''


def liste_grafik():
    zeilen=[("L-02-012","2.12","G1.E02.R212","LED-Panel"),("L-02-013","2.13","G1.E02.R213","LED-Panel"),("L-02-014","2.14","G1.E02.R214","LED-Panel"),("L-02-015","2.15","G1.E02.R215","Downlight"),("L-02-016","2.20","G1.E02.R220","Downlight"),("L-02-017","2.20","G1.E02.R220","Notleuchte")]
    tr="".join(f"<tr><td>{a}</td><td>{b}</td><td>{c}</td><td>{d}</td><td class=ok>✓</td></tr>" for a,b,c,d in zeilen)
    return f'''<figure class="grafik"><table class="datentab"><tr><th>Pos.-Nr.</th><th>Raum</th><th>OKS</th><th>Typ</th><th>Prüfung</th></tr>{tr}</table><figcaption>Beispielhafte Auswertung aus dem Modell: jede Leuchte mit Positionsnummer, Raum und Ortskennzeichnung.</figcaption></figure>'''

STRAENGE = '<svg class="straenge" viewBox="0 0 1440 70" preserveAspectRatio="none" aria-hidden="true"><path pathLength="100" d="M0 22H520q14 0 14 14V58H1440" stroke="#e5484d"/><path pathLength="100" d="M0 32H560q14 0 14 14V64H1440" stroke="#3d7bf0"/><path pathLength="100" d="M0 42H860q12 0 12-12V12H1440" stroke="#1fae7a" opacity=".8"/><path pathLength="100" d="M0 52H300q10 0 10 10V70" stroke="#a8713d"/></svg>'

def seite(datei, titel, beschr, inhalt, start=False):
    import re as _re
    nav = "".join(f'<li><a href="{d}"{" aria-current=\"page\"" if d==datei else ""}>{n}</a></li>' for d,n in MENUE)
    nav += '<li><a class="knopf-klein" href="kontakt.html">Projekt anfragen</a></li>'
    inhalt = _re.sub(r'(<section class="held[^"]*">)', lambda m: m.group(1)+STRAENGE, inhalt, count=1)
    kopf_extra = ''
    if start:
        kopf_extra = '<link rel="modulepreload" href="assets/js/three.module.min.js"><link rel="modulepreload" href="assets/js/klinik3d.js">'
    lader = LADER if start else ''
    skripte = '<script src="assets/js/site.js" defer></script>' + ('<script type="module" src="assets/js/start.js"></script>' if start else '')
    html = f'''<!DOCTYPE html>
<html lang="de" class="ohne-js">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>{titel}</title>
<meta name="description" content="{beschr}">
<link rel="canonical" href="https://bimundcad.de/{'' if datei=='index.html' else datei}">
<meta name="theme-color" content="#0a1220">
<meta property="og:title" content="{titel}"><meta property="og:description" content="{beschr}"><meta property="og:type" content="website"><meta property="og:image" content="https://bimundcad.de/assets/img/klinik-poster.webp">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' fill='%230a1220'/%3E%3Cpath d='M7 22h8a3 3 0 0 0 3-3v-7' stroke='%23e5484d' stroke-width='3' fill='none' stroke-linecap='round'/%3E%3Cpath d='M14 9h8a3 3 0 0 1 3 3v8' stroke='%233d7bf0' stroke-width='3' fill='none' stroke-linecap='round'/%3E%3C/svg%3E">
<link rel="preload" href="assets/fonts/inter-tight-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="assets/fonts/inter-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin>
{kopf_extra}
<link rel="stylesheet" href="style.css?v=3">
<script>document.documentElement.className='js'</script>
</head>
<body{' class="start"' if start else ''}>
{lader}
<header class="kopf"><div class="wrap">
<a class="logo" href="index.html">{logo()}</a>
<input type="checkbox" id="menue-schalter" hidden>
<label for="menue-schalter" class="menue-knopf" aria-label="Menü"><i></i></label>
<nav class="menue" aria-label="Hauptmenü"><ul>{nav}</ul></nav>
</div></header>
<main>
{inhalt}
</main>
<footer class="fuss"><div class="fuss-linie"></div><div class="wrap">
<div class="schriftfeld">
<div><a class="logo" href="index.html">{logo(True)}</a><p>TGA-Planung nach HOAI, BIM-Datenarbeit und Entwässerungsgesuche. Moritz Eisbach, Wermelskirchen.</p></div>
<div><h4>Leistungen</h4><a href="tga-planung.html">TGA-Planung</a><a href="bim-datenarbeit.html">BIM-Datenarbeit</a><a href="entwaesserungsgesuche.html">Entwässerungsgesuche</a><a href="planungsbueros.html">Für Planungsbüros</a><a href="leistungen.html">Alle Leistungen</a></div>
<div><h4>Kontakt</h4><a href="tel:{TEL}">{TEL_ANZ}</a><a href="mailto:{MAIL}">{MAIL}</a><a href="kontakt.html">Projekt anfragen</a></div>
<div><h4>Büro</h4><p>Hasenpfad 63<br>42929 Wermelskirchen</p></div>
</div>
<div class="fuss-unten"><span>© BIM und CAD · Moritz Eisbach</span><nav><a href="impressum.html" class="rechtlink">Impressum</a><a href="datenschutz.html" class="rechtlink">Datenschutz</a><a href="datenschutz.html#cookies" class="rechtlink">Cookies: Diese Seite setzt keine Cookies</a></nav></div>
</div></footer>
{skripte}
</body>
</html>
'''
    open(os.path.join(ZIEL, datei), "w", encoding="utf-8").write(html)

def held(eyebrow, h1, text, knopf=True, zweit=None):
    k = '<a class="knopf" href="kontakt.html">Projekt anfragen</a>' if knopf else ''
    if zweit: k += f'<a class="knopf zweit" href="{zweit[0]}">{zweit[1]}</a>'
    return f'<section class="held klein"><div class="wrap"><span class="eyebrow">{eyebrow}</span><h1>{h1}</h1><p>{text}</p><div class="knopfreihe">{k}</div></div></section>'

def cta(h, t, knopf="Projekt anfragen"):
    return f'''<section class="cta"><div class="wrap"><h2>{h}</h2><p>{t}</p><a class="knopf" href="kontakt.html">{knopf}</a>
<div class="kontaktzeile">Telefon <a href="tel:{TEL}">{TEL_ANZ}</a> &nbsp;·&nbsp; E-Mail <a href="mailto:{MAIL}">{MAIL}</a></div></div></section>'''

def liste(items): return '<ul class="liste">' + "".join(f"<li>{i}</li>" for i in items) + "</ul>"
def ablauf(items): return '<ol class="ablauf">' + "".join(f"<li><b>{a}</b><span>{b}</span></li>" for a,b in items) + "</ol>"
def kopf(eyebrow, h2, lead=""): return f'<div class="kopfzeile"><span class="eyebrow">{eyebrow}</span><h2>{h2}</h2>{f"<p class=lead>{lead}</p>" if lead else ""}</div>'
_L = "".join(f"<span><b>{x}</b></span>" for x in ["Revit","AutoCAD","Linear","IFC","DWG","Excel","DIN 1986-100","DIN EN 12831","HOAI LPH 1–9"]) 
LEISTE = f'<div class="leiste" aria-label="Werkzeuge und Normen"><div class="band">{_L}{_L}</div></div>'

# START
LADER = f'''<div id="lader" role="status" aria-label="Seite wird geladen"><div class="lader-inhalt">
<div class="lader-logo">{logo(True)}</div>
<svg class="lader-rohr" viewBox="0 0 420 46" preserveAspectRatio="none" aria-hidden="true">
<path class="bahn" d="M2 14H300q10 0 10 10v10q0 10 10 10H418"/><path class="bahn" d="M2 30H180q10 0 10-10V12q0-10 10-10H418"/>
<path id="lader-vl" d="M2 14H300q10 0 10 10v10q0 10 10 10H418" stroke="#e5484d" pathLength="100" stroke-dasharray="100" stroke-dashoffset="100"/>
<path id="lader-rl" d="M2 30H180q10 0 10-10V12q0-10 10-10H418" stroke="#3d7bf0" pathLength="100" stroke-dasharray="100" stroke-dashoffset="100"/></svg>
<div class="lader-zeile mono"><span id="lader-text">Modell wird geladen</span><b id="lader-zahl">0 %</b></div>
</div></div>
<script>(function(){{var z=0,e=document.getElementById('lader-zahl'),a=document.getElementById('lader-vl'),b=document.getElementById('lader-rl');window.__lader={{ziel:.08,ist:0}};function f(){{var L=window.__lader;L.ist+=(Math.max(L.ziel,L.ist)-L.ist)*.12;if(L.ziel<.55)L.ziel+=.004;var p=Math.min(1,L.ist);e.textContent=Math.round(p*100)+' %';a.style.strokeDashoffset=100-p*100;b.style.strokeDashoffset=100-Math.min(1,p*1.08)*100;if(!L.fertig)requestAnimationFrame(f)}}f()}})()</script>'''

GEWERKE_START = [("#e5484d","Heizung","Wärmepumpen, Verteiler, Heizkreise, Heizlast nach DIN EN 12831"),("#1fae7a","Trinkwasser","Warm, kalt und Zirkulation, hygienisch und hydraulisch bemessen"),("#a8713d","Abwasser","Fall- und Grundleitungen bis zum Kanal, Regenwasser, Entwässerungsgesuch"),("#6fa8ff","Lüftung","Zentralen, Kanalnetz und Luftmengen für jeden Raum"),("#e2b51b","Abgestimmt","Sprinkler, medizinische Gase, Elektro: Kollisionen fallen im Modell auf, nicht auf der Baustelle")]
gew_html = "".join(f'<div><i style="--f:{f}"></i><b>{n}</b><span>{t}</span></div>' for f,n,t in GEWERKE_START)
LEG = [("heizung","Heizung","#e5484d"),("sanitaer","Trinkwasser","#2ee59d"),("abwasser","Abwasser","#c8894a"),("lueftung","Lüftung","#6fa8ff"),("sprinkler","Sprinkler","#ff2e7e"),("medgas","Med. Gase","#ffd23d")]
leg_html = "".join(f'<button type="button" data-gruppe="{g}" style="--f:{c}" aria-pressed="true"><i></i>{n}</button>' for g,n,c in LEG)
PH_KURZ = [("1","Grundlagen"),("2","Vorplanung"),("3","Entwurf"),("4","Genehmigung"),("5","Ausführung"),("6","Vergabe vorbereiten"),("7","Vergabe"),("8","Bauüberwachung"),("9","Betreuung")]
band = '<div class="phasen-band">'+"".join(f'<div><b>LPH {n}</b>{t}</div>' for n,t in PH_KURZ)+'</div>'

seite("index.html", "TGA-Planung, BIM-Daten und Entwässerung | BIM und CAD",
 "Haustechnik-Planung nach HOAI (Leistungsphasen 1 bis 9), BIM-Datenarbeit und Entwässerungsgesuche in 5 Werktagen. Aus Wermelskirchen.",
 f'''<section class="buehne" id="buehne" aria-label="Interaktives Gebäudemodell" style="padding:0">
<div id="modell"><div class="poster" role="img" aria-label="Krankenhaus-Modell mit sichtbaren Rohrleitungen"></div></div>
<div id="labels" aria-hidden="true"></div>
<div class="regler" id="regler"><div class="linie"></div><span class="marke l">Röntgen</span><span class="marke r">Volumen</span>
<div class="griff ruhig-nicht" id="griff" role="slider" tabindex="0" aria-label="Zwischen Röntgenansicht und Volumenmodell wechseln" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6 3 12l6 6M15 6l6 6-6 6"/></svg></div></div>
<div class="buehne-text"><div class="wrap"><div class="block">
<span class="eyebrow einblenden">TGA-Planung · BIM-Datenarbeit · Entwässerung</span>
<h1 class="einblenden v1">Haustechnik, geplant bis in <em>jede Leitung.</em></h1>
<p class="lead einblenden v2">Heizung, Lüftung, Sanitär und Entwässerung nach HOAI, Leistungsphasen 1 bis 9. Dazu Datenarbeit in BIM-Modellen und Entwässerungsgesuche in 5 Werktagen.</p>
<div class="knopfreihe einblenden v3"><a class="knopf" href="kontakt.html">Projekt anfragen</a><a class="knopf zweit" href="#leistungen">Leistungen ansehen</a></div>
</div></div></div>
<div class="modellinfo mono einblenden v4"><b>Beispielmodell Klinikum</b><br>3 Baukörper · 7 Geschosse · 6 Gewerke<br>Regler ziehen · Modell drehen</div>
<div class="legende einblenden v4" id="legende"><span class="titel mono">Gewerke ein/aus</span>{leg_html}</div>
</section>
{LEISTE}
<section class="dunkel"><div class="wrap">{kopf("Im Modell","Was in der Wand verschwindet, muss vorher stimmen.","Im fertigen Gebäude sieht man von der Haustechnik fast nichts. Im Modell sieht man alles: jede Leitung, jeden Kanal, jeden Konflikt. Genau dort plane ich.")}
<div class="zahlen"><div><b data-zahl="9">9</b><span>Leistungsphasen nach HOAI, komplett oder einzeln</span></div><div><b data-zahl="5">5</b><span>Werktage für ein Entwässerungsgesuch</span></div><div><b data-zahl="7">7<small>Jahre</small></b><span>Planung, vorher selbst auf der Baustelle</span></div><div><b>3</b><span>Formate: Revit, IFC und DWG</span></div></div>
<div class="gewerke" style="grid-template-columns:repeat(5,1fr)">{gew_html}</div>
</div></section>
<section id="leistungen"><div class="wrap">{kopf("Leistungen","Was ich für Sie übernehme","Komplette Planung oder klar abgegrenzte Pakete, für Bauherren, Architekten und Planungsbüros.")}
<div class="raster zwei-sp">
<a class="karte" href="tga-planung.html"><span class="nummer">A</span><div class="icon">{ICON["plan"]}</div><h3>TGA-Planung nach HOAI</h3><p>Heizung, Lüftung, Sanitär und Entwässerung, Leistungsphasen 1 bis 9: von der Grundlagenermittlung über Rohrnetzberechnung und Ausführungsplanung bis zur Ausschreibung und Bauüberwachung.</p><span class="mehr">Zur TGA-Planung →</span></a>
<a class="karte" href="bim-datenarbeit.html"><span class="nummer">B</span><div class="icon">{ICON["daten"]}</div><h3>BIM-Datenarbeit</h3><p>Attribute befüllen und auslesen, Positionsnummern vergeben, Ortskennzeichnung nach Ihrem Schlüssel, Modelle auf vollständige Daten prüfen. Für Hunderte oder Tausende Bauteile.</p><span class="mehr">Zur Datenarbeit →</span></a>
<a class="karte" href="entwaesserungsgesuche.html"><span class="nummer">C</span><div class="icon">{ICON["wasser"]}</div><h3>Entwässerungsgesuche</h3><p>Komplette Antragsunterlagen für die Grundstücksentwässerung: Bemessung, Pläne, Überflutungsnachweis nach DIN 1986-100, Versickerung und Rückhaltung. Ab 750 €.</p><span class="mehr">Zum Entwässerungsgesuch →</span></a>
<a class="karte" href="planungsbueros.html"><span class="nummer">D</span><div class="icon">{ICON["hand"]}</div><h3>Zuarbeit für Planungsbüros</h3><p>Die komplette TGA-Fachplanung als Subplaner oder einzelne Pakete: in Ihren Vorlagen und Formaten, zum festen Preis oder nach Stunden.</p><span class="mehr">So arbeiten wir zusammen →</span></a>
</div></div></section>
<section class="grau"><div class="wrap">{kopf("TGA-Planung","Von der ersten Skizze bis zur Abnahme.","Alle neun Leistungsphasen nach HOAI aus einer Hand. Oder nur die Phasen, die Sie wirklich brauchen.")}
{band}
<div class="knopfreihe"><a class="knopf" href="tga-planung.html">Leistungsphasen im Detail</a></div>
</div></section>
<section><div class="wrap zwei">
<div>{kopf("Aus der Praxis","Leuchten mit Positionsnummer und Ortskennzeichnung")}
<p>Für einen öffentlichen Auftraggeber in NRW habe ich die Leuchten eines Gebäudes im Modell mit Positionsnummern und Ortskennzeichnung nach dessen Schlüssel versehen. So konnten Planung, Ausschreibung und Betrieb mit denselben Daten arbeiten.</p>
<p>Genau solche Aufgaben liegen mir: viele gleichartige Bauteile, klare Vorgaben, und am Ende muss jede Angabe stimmen.</p>
<div class="knopfreihe"><a class="knopf zweit" href="bim-datenarbeit.html">Zur BIM-Datenarbeit</a></div></div>
<div>{modellfenster()}</div>
</div></section>
<section class="grau"><div class="wrap">{kopf("Ablauf","So einfach geht es")}
{ablauf([("Unterlagen schicken","Pläne, Modell oder Vorgaben per Mail oder Download-Link."),("Festes Angebot","Sie bekommen schnell Preis und Liefertermin."),("Bearbeitung","Ich arbeite in Ihren Vorlagen und Formaten."),("Prüfen und freigeben","Sie bekommen alles mit Änderungsliste zurück.")])}
</div></section>
<section><div class="wrap zwei oben">
<div>{kopf("Über mich","Technischer Systemplaner für Haustechnik")}
<p>Ich bin Moritz Eisbach, technischer Systemplaner für Heizung, Klima, Lüftung und Sanitär aus Wermelskirchen. Ich habe sieben Jahre Erfahrung in der Planung und die Anlagen, die ich plane, auch selbst auf der Baustelle gebaut. Deshalb funktionieren meine Pläne auch für die Monteure.</p>
<div class="portrait"><div class="monogramm">ME</div><div><b>Moritz Eisbach</b><span>BIM und CAD · Wermelskirchen</span></div></div></div>
<div class="karte" style="border:1px solid var(--strich);background:var(--weiss)"><h3>Außerdem im Angebot</h3>{liste(["Einzelne HKLS-Berechnungen ohne Gesamtplanung: Heizlast nach DIN EN 12831, Rohrnetz, Luftmengen","TGA-Zeichnungen in AutoCAD oder Revit","Energieberatung mit Partnern, auf Wunsch mit Blower-Door-Test"])}<a class="mehr" href="leistungen.html">Alle Leistungen →</a></div>
</div></section>''' +
 cta("Haustechnik-Planung, Datenarbeit oder ein eiliger Entwässerungsantrag?", "Schicken Sie mir Ihre Unterlagen. Ich melde mich schnell mit einem Angebot."), start=True)

# TGA
PH=[("1","Grundlagenermittlung","Bestand aufnehmen, Bedarf klären, Ziele und Budget festhalten"),("2","Vorplanung","Systemvarianten mit Kostenschätzung, z. B. Wärmepumpe oder Hybrid"),("3","Entwurfsplanung","Heizlast, Rohrnetzberechnung, Auslegung der Anlagen, Kostenberechnung"),("4","Genehmigungsplanung","Unterlagen für Behörden, z. B. Entwässerungsantrag"),("5","Ausführungsplanung","Grundrisse, Strangschemata, Schlitz- und Durchbruchspläne für die Montage"),("6","Vorbereitung der Vergabe","Leistungsverzeichnisse mit Mengen"),("7","Mitwirkung bei der Vergabe","Angebote prüfen und vergleichen, Vergabevorschlag"),("8","Objektüberwachung","Baustelle begleiten, Ausführung prüfen, Abnahme"),("9","Objektbetreuung","Mängel in der Gewährleistung verfolgen")]
phasen_held='<div class="phasen" aria-hidden="true">'+"".join(f'<div class="phase"><b>LPH {n}</b><span>{t}</span></div>' for n,t,_ in PH)+'</div>'
phasen_tab='<table class="preise phasentab"><tr><th>Phase</th><th>Was Sie bekommen</th></tr>'+"".join(f'<tr><td>{n} {t}</td><td>{w}</td></tr>' for n,t,w in PH)+'</table>'
seite("tga-planung.html", "TGA-Planung Heizung, Lüftung, Sanitär | BIM und CAD",
 "Komplette Haustechnik-Planung nach HOAI, Leistungsphasen 1 bis 9: Heizlast, Rohrnetz, Ausführungsplanung, Ausschreibung, Bauüberwachung.",
 f'''<section class="held"><div class="wrap held-raster"><div><span class="eyebrow">TGA-Planung nach HOAI</span><h1>Heizung, Lüftung, Sanitär: <em>von der Idee bis zur Abnahme.</em></h1>
<p>Sie bauen neu, sanieren oder stellen auf Wärmepumpe um und brauchen eine Haustechnik-Planung, die auf der Baustelle funktioniert? Ich plane Ihre Anlagen komplett nach HOAI, Leistungsphasen 1 bis 9. Die Anlagen, die ich plane, habe ich jahrelang auch selbst gebaut. Deshalb können Monteure mit meinen Plänen arbeiten.</p>
<div class="knopfreihe"><a class="knopf" href="kontakt.html">Planung anfragen</a></div></div>{phasen_held}</div></section>
{LEISTE}
<section><div class="wrap">{kopf("Gewerke","Was ich plane")}<div class="raster zwei-sp">
<div class="karte"><div class="icon">{ICON["energie"]}</div><h3>Heizung</h3><p>Wärmepumpen, Gas- und Hybridanlagen, Fußbodenheizung und Heizkörper, Heizlast nach DIN EN 12831, hydraulischer Abgleich.</p></div>
<div class="karte"><div class="icon">{ICON["wasser"]}</div><h3>Sanitär</h3><p>Trinkwasser warm und kalt, Abwasser und Regenwasser.</p></div>
<div class="karte"><div class="icon">{ICON["daten"]}</div><h3>Lüftung</h3><p>Kontrollierte Wohnraumlüftung und Lüftungsanlagen.</p></div>
<div class="karte"><div class="icon">{ICON["zeichnen"]}</div><h3>Grundstücksentwässerung</h3><p>Inklusive Entwässerungsgesuch für die Stadt. <a href="entwaesserungsgesuche.html">Mehr zur Entwässerung</a></p></div>
</div></div></section>
<section class="grau"><div class="wrap">{kopf("Leistungsphasen","Alle neun Phasen oder nur die, die Sie brauchen","Viele Bauherren lassen die Phasen 1 bis 5 planen und geben die Umsetzung danach an den ausführenden Betrieb.")}{phasen_tab}</div></section>
<section><div class="wrap zwei oben">
<div>{kopf("Für wen","Für Bauherren, Architekten und Betriebe")}{liste(["Bauherren von Ein- und Mehrfamilienhäusern","Architekten, die einen Fachplaner für die Haustechnik brauchen","Bauträger und Wohnungsunternehmen","SHK-Betriebe, die eine fertige Planung für ihre Montage brauchen"])}</div>
<div>{kopf("Ablauf","So starten wir")}{liste(["Sie schicken mir Pläne und eine kurze Beschreibung Ihres Vorhabens.","Wir klären am Telefon oder vor Ort, was Sie brauchen.","Sie bekommen ein schriftliches Angebot mit Leistungsphasen, Terminen und Honorar.","Ich plane, stimme mich mit Architekt und Gewerken ab und halte Sie auf dem Laufenden."])}</div>
</div></section>
<section class="grau"><div class="wrap raster zwei-sp">
<div class="karte"><h3>Honorar</h3><p>Nach HOAI als Orientierung oder als Pauschale je Leistungsphase, vorher schriftlich vereinbart. Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.</p></div>
<div class="karte"><h3>Software</h3><p>Revit, AutoCAD und Linear. Übergabe als PDF, DWG oder IFC.</p></div>
</div></section>''' +
 cta("Erzählen Sie mir von Ihrem Vorhaben", "Ich sage Ihnen, welche Leistungen Sie wirklich brauchen und was sie kosten.", "Planung anfragen"))

# BIM
seite("bim-datenarbeit.html", "BIM-Datenarbeit: Attribute, Positionsnummern, OKS | BIM und CAD",
 "Ich befülle und prüfe Ihre Revit- und IFC-Modelle: Attribute, Positionsnummern, Ortskennzeichnung, Modellprüfung. Als Zuarbeit für Ihr Team.",
 f'''<section class="held"><div class="wrap held-raster"><div><span class="eyebrow">BIM-Datenarbeit</span><h1>Das Modell ist gezeichnet. <em>Jetzt fehlen die Daten.</em></h1>
<p>Attribute, Positionsnummern, Raum- und Ortsangaben für Hunderte oder Tausende Bauteile: wichtig, aber wiederholend, und es bindet Ihr Team. Genau diese Arbeit übernehme ich.</p>
<div class="knopfreihe"><a class="knopf" href="kontakt.html">Modell schicken</a></div></div>{modellfenster()}</div></section>
<section><div class="wrap">{kopf("Leistungen","Was ich im Modell für Sie erledige")}
<div class="raster">
<div class="karte"><div class="icon">{ICON["daten"]}</div><h3>Attribute befüllen</h3><p>Merkmale nach den Vorgaben des Auftraggebers ins Modell eintragen, z. B. Hersteller, Typ, Leistung, Wartungsangaben.</p></div>
<div class="karte"><div class="icon">{ICON["rechnen"]}</div><h3>Attribute auslesen</h3><p>Daten aus dem Modell als Liste ausgeben, z. B. für Mengen, Ausschreibung oder Betrieb.</p></div>
<div class="karte"><div class="icon">{ICON["zeichnen"]}</div><h3>Positionsnummern und OKS</h3><p>Einheitliche, lückenlose Positionsnummern und Ortskennzeichnung mit Gebäude, Geschoss und Raum nach Ihrem Schlüssel.</p></div>
<div class="karte"><div class="icon">{ICON["info"]}</div><h3>Modellprüfung</h3><p>Sind alle geforderten Daten vorhanden und richtig geschrieben? Sie bekommen eine Fehlerliste zum Abarbeiten.</p></div>
<div class="karte"><div class="icon">{ICON["hand"]}</div><h3>Abgleich mit Listen</h3><p>Excel-Listen und Modell gegeneinander prüfen und angleichen, in beide Richtungen.</p></div>
<div class="karte"><div class="icon">{ICON["energie"]}</div><h3>Kurzfristig</h3><p>Wenn eine Abgabe drängt, steige ich schnell ein. Ein Modellausschnitt reicht für die erste Einschätzung.</p></div>
</div></div></section>
<section class="grau"><div class="wrap zwei oben">
<div>{kopf("Aus der Praxis","Leuchten für einen öffentlichen Auftraggeber")}<p>Für einen öffentlichen Auftraggeber in NRW habe ich die Leuchten eines Gebäudes im Modell mit Positionsnummern und Ortskennzeichnung nach dessen Schlüssel versehen. So konnten Planung, Ausschreibung und Betrieb mit denselben Daten arbeiten.</p>
<ul class="chips"><li>Revit</li><li>IFC</li><li>Excel</li></ul></div>
<div>{kopf("Ablauf","Wie wir zusammenarbeiten")}{liste(["Sie schicken mir das Modell und die Vorgaben (Merkmalliste, Schlüssel, Beispiel).","Ich prüfe den Umfang und mache Ihnen ein Angebot, pauschal oder nach Stunden.","Ich bearbeite das Modell und liefere eine Prüfliste mit, was geändert wurde.","Sie prüfen und geben frei."])}</div>
</div></section>''' +
 cta("Sie haben ein Modell, in das viele Daten müssen?", "Schicken Sie mir einen Ausschnitt. Ich sage Ihnen, wie lange es dauert und was es kostet."))

# ENTWAESSERUNG
seite("entwaesserungsgesuche.html", "Entwässerungsgesuch erstellen lassen | BIM und CAD",
 "Entwässerungsantrag mit Bemessung, Überflutungsnachweis nach DIN 1986-100 und Versickerung. Ab 750 €, fertig in 5 Werktagen.",
 f'''<section class="held"><div class="wrap held-raster"><div><span class="eyebrow">Entwässerungsgesuche</span><h1>Komplett, prüffähig, <em>in 5 Werktagen.</em></h1>
<p>Für Neubau, Umbau oder Nutzungsänderung verlangt die Stadt meist einen Entwässerungsantrag. Ich erstelle die kompletten Unterlagen, für Bauherren und als Zuarbeit für Architektur- und Planungsbüros.</p>
<div class="knopfreihe"><a class="knopf" href="kontakt.html">Entwässerungsgesuch anfragen</a></div>
<div class="held-fakten"><div><b>ab 750 €</b>Einfamilienhaus</div><div><b>ab 1.000 €</b>Mehrfamilienhaus</div><div><b>5 Werktage</b>Bearbeitung</div></div></div>
<div>{entwaesserung_grafik()}</div></div></section>
<section><div class="wrap zwei oben">
<div>{kopf("Leistungsumfang","Was Sie bekommen")}{liste(["Bemessung der Schmutz- und Regenwasserleitungen im Gebäude und auf dem Grundstück","Lageplan, Grundrisse und Schnitte der Grundstücksentwässerung","Überflutungsnachweis nach DIN 1986-100","Auslegung von Versickerungsanlagen und Regenrückhaltung","Lösungen für Grundstücke ohne Kanalanschluss, z. B. Grau- und Schwarzwasser-Aufbereitung","Die ausgefüllten Formulare Ihrer Stadt und auf Wunsch die Einreichung"])}</div>
<div>{kopf("Preise","Klare Festpreise")}<table class="preise"><tr><th>Gebäude</th><th>Preis</th></tr><tr><td>Einfamilienhaus</td><td>ab 750 €</td></tr><tr><td>Mehrfamilienhaus</td><td>ab 1.000 €</td></tr><tr><td>Gewerbe, größere Anlagen</td><td>nach Angebot</td></tr></table>
<p class="klein-grau">Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.</p>
<div class="hinweis"><b>Eilt es?</b> Mit 50 % Expresszuschlag geht es auch kurzfristig. Rufen Sie einfach an: <a href="tel:{TEL}">{TEL_ANZ}</a></div></div>
</div></section>
<section class="grau"><div class="wrap">{kopf("Ablauf","Vom Plan zum fertigen Antrag")}
{ablauf([("Pläne schicken","Grundrisse, Schnitte und Lageplan als PDF, DWG oder IFC."),("Festpreis-Angebot","Sie bekommen schnell ein verbindliches Angebot."),("5 Werktage","Danach liegen die Unterlagen vor. Bitte etwa 2 Wochen Vorlauf einplanen."),("Einreichen","Sie prüfen und unterschreiben, oder ich reiche für Sie ein.")])}
</div></section>''' +
 cta("Schicken Sie mir Ihre Pläne", "Sie bekommen schnell ein Festpreis-Angebot.", "Entwässerungsgesuch anfragen"))

# PLANUNGSBUEROS
seite("planungsbueros.html", "Externe Zuarbeit für Planungsbüros | BIM und CAD",
 "Komplette TGA-Fachplanung als Subplaner oder Zuarbeit in Paketen: BIM-Datenarbeit, Entwässerungsgesuche, Berechnungen. Festpreis oder nach Stunden.",
 held("Für Planungsbüros","Sie planen. <em>Ich arbeite zu.</em>","Wenn gerade zu viel auf dem Tisch liegt, übernehme ich die komplette TGA-Fachplanung als Subplaner oder klar abgegrenzte Pakete. Sie behalten die Projektleitung und den Kontakt zum Bauherrn.") + LEISTE +
 f'''<section><div class="wrap zwei oben">
<div>{kopf("Pakete","Typische Aufgaben")}{liste(["Komplette TGA-Fachplanung für Heizung, Lüftung und Sanitär, Leistungsphasen 1 bis 9 oder einzelne Phasen","Attribute, Positionsnummern und Ortskennzeichnung in Revit- oder IFC-Modellen","Prüfung, ob ein Modell die Datenvorgaben des Auftraggebers erfüllt","Entwässerungsgesuche zur Unterschrift durch Ihr Büro","Heizlast, Rohrnetz- und Luftmengenberechnungen","TGA-Zeichnungen nach Ihren Vorlagen"])}</div>
<div>{kopf("Zusammenarbeit","So läuft es")}{liste(["<b>Ihre Standards:</b> Ich arbeite in Ihren Vorlagen, Layern und Benennungen.","<b>Ihre Formate:</b> DWG, PDF, Revit (RVT), IFC, Excel.","<b>Klare Preise:</b> pauschal pro Paket oder nach Stunden, vorher schriftlich vereinbart. Stundensatz auf Anfrage.","<b>Feste Termine:</b> Der Liefertermin steht im Angebot. Für wiederkehrende Aufgaben ist eine Rahmenvereinbarung möglich.","<b>Vertraulich:</b> Ihre Pläne und Kundendaten gehen nicht an Dritte. Auf Wunsch mit Geheimhaltungsvereinbarung."])}</div>
</div></section>''' +
 cta("Was steht bei Ihnen an?", "Schreiben Sie mir kurz. Ich sage Ihnen ehrlich, ob es passt und wann ich es schaffe.", "Kontakt aufnehmen"))

# LEISTUNGEN
seite("leistungen.html", "Leistungen: TGA-Planung, BIM-Daten, Entwässerung | BIM und CAD",
 "TGA-Planung nach HOAI, BIM-Datenarbeit, Entwässerungsgesuche, Heizlast nach DIN EN 12831, Rohrnetzberechnungen, TGA-Zeichnungen und Energieberatung.",
 held("Leistungen","Alle Leistungen <em>im Überblick</em>","Schwerpunkte sind die komplette TGA-Planung nach HOAI, Datenarbeit in BIM-Modellen und Entwässerungsgesuche. Dazu kommen einzelne Berechnungen und Zeichnungen für die Haustechnik.") +
 f'''<section><div class="wrap">{kopf("Schwerpunkte","Hier bin ich am stärksten")}<div class="raster">
<a class="karte" href="tga-planung.html"><div class="icon">{ICON["plan"]}</div><h3>TGA-Planung nach HOAI</h3><p>Komplette Fachplanung für Heizung, Lüftung, Sanitär und Entwässerung, Leistungsphasen 1 bis 9. Auf Wunsch auch einzelne Phasen.</p><span class="mehr">Mehr erfahren →</span></a>
<a class="karte" href="bim-datenarbeit.html"><div class="icon">{ICON["daten"]}</div><h3>BIM-Datenarbeit</h3><p>Attribute befüllen und auslesen, Positionsnummern, Ortskennzeichnung, Modellprüfung und Bauteillisten.</p><span class="mehr">Mehr erfahren →</span></a>
<a class="karte" href="entwaesserungsgesuche.html"><div class="icon">{ICON["wasser"]}</div><h3>Entwässerungsgesuche</h3><p>Bemessung, Pläne, Versickerung, Rückhaltung, Überflutungsnachweis nach DIN 1986-100. Auch ohne Kanalanschluss.</p><span class="mehr">Mehr erfahren →</span></a>
</div></div></section>
<section class="grau"><div class="wrap">{kopf("Außerdem","Einzelleistungen ohne Gesamtplanung")}<div class="raster">
<div class="karte"><div class="icon">{ICON["rechnen"]}</div><h3>Berechnungen</h3>{liste(["Heizlast nach DIN EN 12831","Heizkörper- und Fußbodenheizungsauslegung","Rohrnetz für Heizung, Trinkwasser und Abwasser","Rohrnetz und Luftmengen für Lüftung"])}</div>
<div class="karte"><div class="icon">{ICON["zeichnen"]}</div><h3>Zeichnungen</h3><p>TGA-Pläne in AutoCAD oder als Modell in Revit, nach Ihren Vorlagen und Layerstrukturen.</p></div>
<div class="karte"><div class="icon">{ICON["energie"]}</div><h3>Energieberatung</h3><p>Zusammen mit einem Energieberater und einem zertifizierten Sachverständigen für Gebäudetechnik. Auf Wunsch mit Blower-Door-Test.</p></div>
</div></div></section>''' +
 cta("Passt Ihre Aufgabe dazu?", "Rufen Sie kurz an oder schicken Sie mir die Unterlagen."))

# KONTAKT
seite("kontakt.html", "Kontakt | BIM und CAD",
 "Projekt anfragen: Unterlagen schicken und schnell ein Angebot bekommen. Telefon 01525 2190276.",
 held("Kontakt","Projekt <em>anfragen</em>","Schicken Sie mir Ihre Unterlagen oder rufen Sie kurz an. Sie bekommen schnell ein Angebot.", knopf=False) +
 f'''<section><div class="wrap"><div class="raster zwei-sp">
<div class="karte"><div class="icon">{ICON["hand"]}</div><h3>E-Mail</h3><p>Pläne und Modelle gern direkt als Anhang oder per Download-Link.</p><a class="knopf" href="mailto:{MAIL}?subject=Projektanfrage" style="align-self:flex-start">{MAIL}</a></div>
<div class="karte"><div class="icon">{ICON["energie"]}</div><h3>Telefon</h3><p>Rufen Sie gern an. Wenn ich gerade nicht erreichbar bin, rufe ich zurück.</p><a class="knopf" href="tel:{TEL}" style="align-self:flex-start">{TEL_ANZ}</a></div>
</div></div></section>
<section class="grau"><div class="wrap">{kopf("Für ein schnelles Angebot","Was ich von Ihnen brauche")}<div class="raster">
<div class="karte"><h3>Entwässerungsgesuch</h3><p>Grundrisse, Schnitte, Lageplan, Ort des Grundstücks, Wunschtermin.</p></div>
<div class="karte"><h3>BIM-Datenarbeit</h3><p>Modell oder Ausschnitt, Merkmalliste bzw. Vorgaben des Auftraggebers, ungefähre Anzahl der Bauteile.</p></div>
<div class="karte"><h3>Berechnungen und Zeichnungen</h3><p>Pläne, gewünschte Leistung, Format.</p></div>
</div></div></section>''')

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
seite("datenschutz.html", "Datenschutz | BIM und CAD", "Datenschutzerklärung von BIM und CAD.",
 f'''<section class="recht"><div class="wrap"><h1>Datenschutzerklärung</h1>
<h2>1. Verantwortlicher</h2><p>Moritz Eisbach, BIM und CAD, Hasenpfad 63, 42929 Wermelskirchen, E-Mail: {MAIL}, Telefon: {TEL_ANZ}</p>
<h2>2. Aufruf der Website</h2><p>Die Website liegt bei der STRATO AG, Otto-Ostrowski-Straße 7, 10249 Berlin. Beim Aufruf speichert der Server automatisch technische Daten wie IP-Adresse, Datum und Uhrzeit, aufgerufene Seite und Browser (Server-Logfiles). Das ist nötig, um die Seite sicher auszuliefern (Art. 6 Abs. 1 lit. f DSGVO). Mit STRATO besteht ein Vertrag zur Auftragsverarbeitung.</p>
<h2 id="cookies">3. Cookies: keine Cookies, kein Tracking</h2><p>Diese Website setzt keine Cookies und nutzt keine Analyse- oder Werbedienste. Schriften, Skripte und das 3D-Modell liegen auf diesem Server und werden nicht von fremden Servern geladen. Das 3D-Modell wird nur in Ihrem Browser berechnet, dabei werden keine Daten übertragen. Deshalb ist auch kein Cookie-Banner nötig: Es wird nichts auf Ihrem Gerät gespeichert, wofür eine Einwilligung erforderlich wäre (§ 25 TDDDG).</p>
<h2>4. Kontakt per E-Mail oder Telefon</h2><p>Wenn Sie mich kontaktieren, verarbeite ich Ihre Angaben und mitgeschickte Unterlagen, um Ihre Anfrage zu beantworten und ein Angebot zu erstellen (Art. 6 Abs. 1 lit. b DSGVO). Die Daten lösche ich, wenn sie nicht mehr gebraucht werden und keine gesetzlichen Aufbewahrungsfristen entgegenstehen.</p>
<h2>5. Werbung per Post an Geschäftskunden</h2><p>Ich nutze öffentlich zugängliche Geschäftsadressen von Planungsbüros, um ihnen per Post meine Leistungen vorzustellen (Art. 6 Abs. 1 lit. f DSGVO). Sie können dem jederzeit formlos widersprechen, z. B. per E-Mail. Ich sende Ihnen dann keine weiteren Schreiben.</p>
<h2>6. Ihre Rechte</h2><p>Sie haben das Recht auf Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung, Datenübertragbarkeit und Widerspruch. Außerdem können Sie sich bei einer Datenschutz-Aufsichtsbehörde beschweren, in NRW bei der Landesbeauftragten für Datenschutz und Informationsfreiheit Nordrhein-Westfalen.</p>
</div></section>''')
seiten=["","tga-planung.html","bim-datenarbeit.html","entwaesserungsgesuche.html","planungsbueros.html","leistungen.html","kontakt.html","impressum.html","datenschutz.html"]
open(os.path.join(ZIEL,"sitemap.xml"),"w",encoding="utf-8").write('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+"".join(f"<url><loc>https://bimundcad.de/{p}</loc></url>\n" for p in seiten)+"</urlset>\n")
open(os.path.join(ZIEL,"robots.txt"),"w",encoding="utf-8").write("User-agent: *\nAllow: /\nSitemap: https://bimundcad.de/sitemap.xml\n")
open(os.path.join(ZIEL,"google966658cb8f6c18d9.html"),"w",encoding="utf-8").write("google-site-verification: google966658cb8f6c18d9.html")
print("fertig", sorted(os.listdir(ZIEL)))
