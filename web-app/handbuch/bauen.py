#!/usr/bin/env python3
"""Baut aus kapitel/*.md und bilder/ das Handbuch als PDF: python3 bauen.py [Ziel.pdf]

Braucht: pip install weasyprint markdown pillow. Schrift liegt in schrift/.
Zusätze in den Kapiteln:
  # Titel {teil="…"}                 neuer Teil beginnt mit diesem Kapitel
  {{wo: | Ort | Taste}}              Zeile unter einer Überschrift: wo man es findet
  {{bild: name | Unterschrift | breit, mittel, schmal, klein oder halb}}   {{u}} = ungeprüft
  {{seite: Überschrift}} = „Seite 12“, {{titel: Überschrift}} = „Überschrift“ (Seite 12)
  [[Taste]]   ::: fehler … :::   ::: tipp … :::   ::: ungeprueft … :::   Liste mit {: .nr} = rote Nummern wie im Bild
"""
import datetime, html, re, sys
from pathlib import Path
import markdown
from PIL import Image
from weasyprint import HTML

HIER = Path(__file__).resolve().parent
BREITE = {"breit": 1900, "mittel": 1300, "schmal": 900, "klein": 900, "halb": 800}  # Bildpunkte im PDF
probleme, anker = [], {}


def marke(t):
    t = re.sub(r"<[^>]+>|\{\{.*?\}\}|\{.*?\}|„|“", "", html.unescape(t)).strip().lower()
    for a, b in (("ä", "ae"), ("ö", "oe"), ("ü", "ue"), ("ß", "ss")):
        t = t.replace(a, b)
    return "k-" + re.sub(r"[^a-z0-9]+", "-", t).strip("-")


def druckbild(p, breite):
    """Kleine JPG-Kopie in .roh/druck/, damit das PDF nicht riesig wird"""
    ziel = HIER / ".roh" / "druck" / f"{p.stem}-{breite}.jpg"
    if not ziel.exists() or ziel.stat().st_mtime < p.stat().st_mtime:
        ziel.parent.mkdir(parents=True, exist_ok=True)
        b = Image.open(p).convert("RGB"); b.thumbnail((breite, breite * 2), Image.LANCZOS); b.save(ziel, quality=86)
    return ziel.as_uri()


def bild(teile):
    name, text, art = (teile + ["", "", "mittel"])[:3] if len(teile) >= 3 else (teile + [""])[:2] + ["mittel"]
    p = HIER / "bilder" / f"{name}.webp"
    if not p.exists():
        probleme.append(f"Bild fehlt: {name}"); return ""
    benutzt.add(name)
    return f'<figure class="{art}"><img src="{druckbild(p, BREITE[art])}" alt="{html.escape(text)}"><figcaption>{text}</figcaption></figure>'


def verweis(art, titel):
    k = marke(titel); verweise.append((k, titel))
    return f'<a class="seite" href="#{k}"></a>' if art == "seite" else f'<a class="titel" href="#{k}">„{titel}“</a>'


def makro(m):
    art, _, rest = m.group(1).partition(":"); art, rest = art.strip(), rest.strip(); t = [x.strip() for x in rest.split("|")]
    if art == "u":
        return '<span class="u" title="ungeprüft">ungeprüft</span>'
    if art in ("seite", "titel"):
        return verweis(art, rest)
    if art == "bild":
        return "\n\n" + bild(t) + "\n\n"
    if art == "wo":
        taste = f'<kbd>{t[2]}</kbd>' if len(t) > 2 else ""
        return f'<div class="wo"><span>{t[1]}</span>{taste}</div>'
    if art == "register":
        return "@@REGISTER@@"
    probleme.append("unbekannt: " + m.group(0)); return ""


def umwandeln(text):
    text = re.sub(r"\[\[(.+?)\]\]", lambda m: f"<kbd>{m.group(1)}</kbd>", text)
    text = re.sub(r"\{\{(.+?)\}\}", makro, text)
    titel = {"fehler": "Was oft schiefgeht", "tipp": "Gut zu wissen", "ungeprueft": "Bitte prüfen"}
    text = re.sub(r"^::: (\w+)\n(.*?)^:::$", lambda m: f'<div class="kasten {m.group(1)}" markdown="1">\n<p class="kopf">{titel[m.group(1)]}</p>\n\n{m.group(2)}\n</div>', text, flags=re.S | re.M)
    h = markdown.markdown(text, extensions=["tables", "def_list", "attr_list", "md_in_html", "sane_lists"])
    # {: .nr} landet am letzten Punkt, gemeint ist die ganze Liste
    return re.sub(r"<ol>((?:(?!<ol).)*?)<li class=\"(nr[^\"]*)\">", r'<ol class="\2">\1<li>', h, flags=re.S)


def ueberschriften(h):
    """Anker, Nummern, Liste fürs Verzeichnis"""
    global nr
    def f(m):
        global nr, nr2
        ebene, attr, inhalt = int(m.group(1)), m.group(2), m.group(3); rein = re.sub(r'<span class="u".*?</span>|<[^>]+>', "", inhalt).strip(); k = marke(rein)
        if k in anker:
            k += f"-{nr}"
        t = re.search(r'teil="([^"]+)"', attr); vor = ""
        if ebene == 1:
            nr += 1; nr2 = 0; n = str(nr)
            if t:
                teile.append(t.group(1)); vor = ""
            verzeichnis.append((1, n, rein, k, t.group(1) if t else ""))
            anker[k] = rein
            return f'<h1 id="{k}"><span class="nummer">{n}</span><span class="name">{inhalt}</span></h1>'
        if ebene == 2:
            nr2 += 1; n = f"{nr}.{nr2}"; verzeichnis.append((2, n, rein, k, "")); anker[k] = rein
            return f'<h2 id="{k}"><span class="nummer">{n}</span>{inhalt}</h2>'
        if k not in anker:
            anker[k] = rein
        return f'<h3 id="{k}">{inhalt}</h3>'
    return re.sub(r"<h([1-3])([^>]*)>(.*?)</h\1>", f, h, flags=re.S)


def register():
    """Stichwörter: alles aus stichwoerter.txt, dazu die Seite der Überschrift, zu der es gehört"""
    zeilen = []
    for z in (HIER / "stichwoerter.txt").read_text("utf-8").splitlines():
        if "=" in z and not z.startswith("#"):
            wort, ziele = z.split("=", 1); l = []
            for t in ziele.split(";"):
                k = marke(t); verweise.append((k, t.strip())); l.append(f'<a class="nurseite" href="#{k}"></a>')
            zeilen.append((wort.strip(), l))
    zeilen.sort(key=lambda x: marke(x[0])); aus, b = [], ""
    for wort, l in zeilen:
        if marke(wort)[2].upper() != b:
            b = marke(wort)[2].upper(); aus.append(f"<h4>{b}</h4>")
        aus.append(f"<p>{wort} {', '.join(l)}</p>")
    return '<div class="register">' + "".join(aus) + "</div>"


nr = nr2 = 0
teile, verzeichnis, verweise, benutzt = [], [], [], set()
MONATE = "Januar Februar März April Mai Juni Juli August September Oktober November Dezember".split()


def main():
    ziel = Path(sys.argv[1] if len(sys.argv) > 1 else HIER / "Auftragsmanager-Handbuch.pdf").resolve()
    koerper = "".join(ueberschriften(umwandeln(p.read_text("utf-8"))) for p in sorted((HIER / "kapitel").glob("*.md")))
    koerper = koerper.replace("<p>@@REGISTER@@</p>", register())
    inhalt = []
    for ebene, n, t, k, teil in verzeichnis:
        if teil:
            inhalt.append(f'<h3>{teil}</h3>')
        inhalt.append(f'<div class="e{ebene}"><span class="n">{n}</span><a class="t" href="#{k}">{t}</a><span class="p"><a href="#{k}"></a></span></div>')
    for k, t in verweise:
        if k not in anker:
            probleme.append(f"Verweis ohne Ziel: {t}")
    for p in sorted((HIER / "bilder").glob("*.webp")):
        if p.stem not in benutzt and not p.stem.startswith("aufbau-titel"):
            print("nicht benutzt:", p.stem)
    heute = datetime.date.today(); stand = f"Stand {heute.day}. {MONATE[heute.month - 1]} {heute.year}"
    seite = f"""<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><title>Handbuch Auftragsmanager</title><meta name="author" content="BIM und CAD"></head><body>
<section class="deckel"><div class="oben">Auftragsmanager</div><h6>Handbuch</h6><p>Von der ersten Mail bis zur bezahlten Rechnung. Mit allen KI-Funktionen.</p>
<img src="{druckbild(HIER / 'bilder' / 'aufbau-titel.webp', 1900)}" alt=""><footer><span>BIM und CAD</span><span>bimundcad.de</span><span>{stand}</span></footer></section>
<nav class="inhalt"><h5>Inhalt</h5><div class="spalten">{''.join(inhalt)}</div></nav>
<main>{koerper}</main></body></html>"""
    if probleme:
        sys.exit("\n".join(probleme))
    doc = HTML(string=seite, base_url=str(HIER)).render(stylesheets=[str(HIER / "handbuch.css")], presentational_hints=True)
    doc.write_pdf(ziel); print(f"{ziel}: {len(doc.pages)} Seiten, {ziel.stat().st_size / 1e6:.1f} MB")


main()
