"""Fachartikel für bimundcad.de.

Quellen: inhalte/fachartikel/*.md (ein Artikel je Datei). Aufbau einer Datei:

    ---
    titel: Überschrift des Artikels
    beschreibung: Ein Satz für Google und die Übersicht (max. ~160 Zeichen)
    datum: 2026-12-10
    thema: TGA-Recht
    quellen:
      - Bundesregierung: Neues Gebäudemodernisierungsgesetz | https://...
    ---
    Text in einfachem Markdown: ## Zwischenüberschrift, Absätze, - Listen,
    **fett**, *kursiv*, [Linktext](https://...).

Nur Artikel mit datum <= heute erscheinen. Der Dateiname (ohne .md) wird die Adresse:
fachartikel-<dateiname>.html. Erzeugt außerdem fachartikel.html (Übersicht) und feed.xml (RSS).
"""
import os, re, html, datetime

MONATE = ["Januar","Februar","März","April","Mai","Juni","Juli","August","September","Oktober","November","Dezember"]

def datum_lang(d):
    return f"{d.day}. {MONATE[d.month-1]} {d.year}"

def lesen(pfad):
    roh = open(pfad, encoding="utf-8").read()
    m = re.match(r"^---\n(.*?)\n---\n(.*)$", roh, re.S)
    if not m:
        raise SystemExit(f"{pfad}: Kopfbereich (--- ... ---) fehlt")
    kopf, text = m.group(1), m.group(2)
    a = {"quellen": []}
    liste = None
    for zeile in kopf.splitlines():
        if re.match(r"^\s+-\s", zeile) and liste:
            a[liste].append(zeile.strip()[2:].strip())
        elif ":" in zeile:
            k, v = zeile.split(":", 1)
            k, v = k.strip(), v.strip()
            if v == "":
                a[k], liste = [], k
            else:
                a[k], liste = v, None
    for pflicht in ("titel", "beschreibung", "datum"):
        if not a.get(pflicht):
            raise SystemExit(f"{pfad}: Feld '{pflicht}' fehlt")
    a["datum"] = datetime.date.fromisoformat(a["datum"])
    a["slug"] = os.path.splitext(os.path.basename(pfad))[0]
    a["datei"] = f"fachartikel-{a['slug']}.html"
    a["text"] = text.strip()
    return a

def inline(t):
    t = html.escape(t, quote=False)
    t = re.sub(r"\[([^\]]+)\]\((https?://[^)\s]+)\)", r'<a href="\2" rel="noopener">\1</a>', t)
    t = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", t)
    t = re.sub(r"(?<![*\w])\*(?!\s)(.+?)(?<!\s)\*(?![*\w])", r"<em>\1</em>", t)
    return t

def markdown(text):
    aus, absatz, liste = [], [], None
    def absatz_zu():
        if absatz:
            aus.append("<p>" + inline(" ".join(absatz)) + "</p>"); absatz.clear()
    def liste_zu():
        nonlocal liste
        if liste:
            tag = liste[0]
            aus.append(f"<{tag}>" + "".join(f"<li>{inline(i)}</li>" for i in liste[1]) + f"</{tag}>")
            liste = None
    for z in text.splitlines():
        s = z.strip()
        if not s:
            absatz_zu(); liste_zu(); continue
        h = re.match(r"^(#{2,3})\s+(.*)$", s)
        lu = re.match(r"^[-*]\s+(.*)$", s)
        lo = re.match(r"^\d+[.)]\s+(.*)$", s)
        if h:
            absatz_zu(); liste_zu()
            n = len(h.group(1))
            aus.append(f"<h{n}>{inline(h.group(2))}</h{n}>")
        elif lu or lo:
            absatz_zu()
            tag = "ul" if lu else "ol"
            if not liste or liste[0] != tag:
                liste_zu(); liste = (tag, [])
            liste[1].append((lu or lo).group(1))
        elif s.startswith(">"):
            absatz_zu(); liste_zu()
            aus.append(f"<blockquote>{inline(s.lstrip('> '))}</blockquote>")
        else:
            liste_zu(); absatz.append(s)
    absatz_zu(); liste_zu()
    return "\n".join(aus)

def quellen_html(quellen):
    if not quellen:
        return ""
    li = []
    for q in quellen:
        if "|" in q:
            name, url = [x.strip() for x in q.rsplit("|", 1)]
            li.append(f'<li><a href="{html.escape(url)}" rel="noopener">{inline(name)}</a></li>')
        else:
            li.append(f"<li>{inline(q)}</li>")
    return '<div class="artikel-quellen"><h2>Quellen</h2><ol>' + "".join(li) + "</ol></div>"

def bauen(ziel, seite, held, cta, quelle="inhalte/fachartikel", heute=None):
    heute = heute or datetime.date.today()
    if not os.path.isdir(quelle):
        return []
    artikel = [lesen(os.path.join(quelle, f)) for f in sorted(os.listdir(quelle)) if f.endswith(".md") and f != "ANLEITUNG.md"]
    artikel = sorted([a for a in artikel if a["datum"] <= heute], key=lambda a: (a["datum"], a["slug"]), reverse=True)

    for i, a in enumerate(artikel):
        weitere = [b for b in artikel if b is not a][:3]
        weiter_html = ""
        if weitere:
            weiter_html = '<div class="artikel-weitere"><h2>Weitere Fachartikel</h2><ul class="artikel-liste">' + "".join(
                f'<li><a href="{b["datei"]}"><span class="mono">{datum_lang(b["datum"])}{" · " + html.escape(b.get("thema","")) if b.get("thema") else ""}</span><b>{html.escape(b["titel"])}</b></a></li>' for b in weitere) + "</ul></div>"
        # Titel für Google/Browser-Tab: optional kürzer (seo_titel), Marke nur, wenn es unter ca. 60 Zeichen bleibt
        kurz = a.get("seo_titel") or a["titel"]
        tab = f"{kurz} | BIM und CAD" if len(kurz) <= 46 else kurz
        seite(a["datei"], html.escape(tab), html.escape(a["beschreibung"], quote=True),
              held("Fachartikel" + (f' · {html.escape(a["thema"])}' if a.get("thema") else ""), html.escape(a["titel"]), html.escape(a["beschreibung"]),
                   felder=[("Datum", datum_lang(a["datum"])), ("Autor", "Moritz Eisbach"), ("Thema", html.escape(a.get("thema", "TGA"))), ("Nr.", f"{len(artikel)-i:03d}")], klein=True) +
              f'''<section class="artikel"><div class="wrap"><article class="artikel-text">
{markdown(a["text"])}
{quellen_html(a["quellen"])}
<p class="artikel-hinweis">Stand: {datum_lang(a["datum"])}. Der Beitrag gibt einen Überblick und ersetzt nicht die Prüfung im Einzelfall.</p>
<p class="artikel-zurueck"><a href="fachartikel.html">← Alle Fachartikel</a></p>
{weiter_html}
</article></div></section>''' + cta("Projekt mit diesem Thema?", "Pläne schicken oder kurz anrufen. Sie bekommen Preis und Liefertermin.", "Anfrage zum Fachartikel"),
              og_typ="article", daten=[{"@context": "https://schema.org", "@type": "Article", "headline": a["titel"], "description": a["beschreibung"],
                "datePublished": str(a["datum"]), "inLanguage": "de", "mainEntityOfPage": "https://bimundcad.de/" + a["datei"],
                "image": "https://bimundcad.de/assets/img/vorschau.jpg",
                "author": {"@type": "Person", "name": "Moritz Eisbach"}, "publisher": {"@id": "https://bimundcad.de/#firma", "@type": "Organization", "name": "BIM und CAD"}}])

    liste = "".join(
        f'<li><a href="{a["datei"]}"><span class="mono">{datum_lang(a["datum"])}{" · " + html.escape(a.get("thema","")) if a.get("thema") else ""}</span><b>{html.escape(a["titel"])}</b><span class="artikel-kurz">{html.escape(a["beschreibung"])}</span></a></li>'
        for a in artikel) or "<li><span class=\"artikel-kurz\">Der erste Beitrag erscheint in Kürze.</span></li>"
    seite("fachartikel.html", "Fachartikel: TGA, BIM, Entwässerung | BIM und CAD",
          "Aktuelles aus TGA-Planung, BIM und Grundstücksentwässerung: Gesetze, Normen, Förderung, Praxis. Kurz eingeordnet für Planungsbüros.",
          held("Fachartikel", "Aus der <em>Branche.</em>", "Gesetze, Normen, Förderung und Praxis in TGA, BIM und Entwässerung. Kurz eingeordnet.",
               felder=[("Beiträge", str(len(artikel))), ("Takt", "alle 3 Tage"), ("RSS", '<a href="feed.xml">feed.xml</a>')], klein=True) +
          f'<section class="artikel"><div class="wrap"><ul class="artikel-liste gross">{liste}</ul></div></section>')

    # RSS
    def rfc822(d):
        return datetime.datetime(d.year, d.month, d.day, 6, 0, tzinfo=datetime.timezone.utc).strftime("%a, %d %b %Y %H:%M:%S +0000")
    items = "".join(
        f"<item><title>{html.escape(a['titel'])}</title><link>https://bimundcad.de/{a['datei']}</link><guid>https://bimundcad.de/{a['datei']}</guid><pubDate>{rfc822(a['datum'])}</pubDate><description>{html.escape(a['beschreibung'])}</description></item>\n"
        for a in artikel[:30])
    open(os.path.join(ziel, "feed.xml"), "w", encoding="utf-8").write(
        '<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"><channel><title>BIM und CAD: Fachartikel</title>'
        '<link>https://bimundcad.de/fachartikel.html</link><description>TGA, BIM und Entwässerung, kurz eingeordnet.</description><language>de-de</language>\n'
        + items + "</channel></rss>\n")
    return ["fachartikel.html"] + [a["datei"] for a in artikel]
