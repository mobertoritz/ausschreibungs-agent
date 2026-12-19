"""DSGVO-Check (nur lesen): ruft alle Seiten einer Website ab und meldet, was Daten an fremde Server schicken könnte.
Aufruf: python3 dsgvo-check.py https://www.heizlast-profi.de/ [https://bimundcad.de/ ...]

Für jede Seite wird geprüft:
- Lädt die Seite etwas von fremden Servern (Skripte, Schriften, Stylesheets, iframes, Bilder, Karten)?
  Das ist wichtig, weil dabei die IP-Adresse des Besuchers an den fremden Server geht.
- Gibt es Formulare, und wohin schicken sie die Daten?
- Sind Impressum und Datenschutzerklärung verlinkt?
- Werden Cookies gesetzt (Set-Cookie) oder steht document.cookie / localStorage im Code?
Die Seiten kommen aus sitemap.xml und aus allen Links auf derselben Website. Es wird nichts verändert.
Ergebnis: Text auf der Konsole (Abschnitt ZUSAMMENFASSUNG am Ende).
"""
import re, sys, urllib.request, urllib.parse
from collections import defaultdict

MAX_SEITEN = 700
UA = {'User-Agent': 'dsgvo-check (nur lesen)'}


def holen(url):
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=25) as r:
            roh = r.read(3_000_000)
            return r.status, r.headers, roh.decode('utf-8', 'replace')
    except urllib.error.HTTPError as e:
        return e.code, e.headers, ''
    except Exception as e:  # Netzfehler
        return 0, {}, str(e)


def pruefen(start):
    basis = urllib.parse.urlparse(start)
    host = basis.netloc.removeprefix('www.')
    eigen = lambda u: urllib.parse.urlparse(u).netloc.removeprefix('www.') in ('', host)
    offen, gesehen = [start], set()
    st, _, sm = holen(urllib.parse.urljoin(start, 'sitemap.xml'))
    offen += re.findall(r'<loc>\s*([^<\s]+)\s*</loc>', sm)
    fremd = defaultdict(set)        # fremde Adresse -> Seiten
    formulare = defaultdict(set)    # Ziel -> Seiten
    ohne_ds, ohne_imp, fehler = [], [], []
    cookies = defaultdict(set)
    skripte = set()
    while offen and len(gesehen) < MAX_SEITEN:
        u = urllib.parse.urldefrag(offen.pop(0))[0]
        if u in gesehen or not eigen(u):
            continue
        gesehen.add(u)
        st, kopf, t = holen(u)
        if st != 200:
            fehler.append(f'{st} {u}')
            continue
        art = (kopf.get('Content-Type') or '') if kopf else ''
        for c in (kopf.get_all('Set-Cookie') or []) if hasattr(kopf, 'get_all') else []:
            cookies[c.split('=')[0]].add(u)
        if u.endswith('.js'):
            if 'document.cookie' in t: cookies['document.cookie (Skript)'].add(u)
            if 'localStorage' in t: cookies['localStorage (Skript)'].add(u)
            for m in re.finditer(r'https?://[a-z0-9.-]+\.[a-z]{2,}[^\s"\'`)]*', t, re.I):
                if not eigen(m.group(0)) and not m.group(0).startswith(('http://www.w3.org', 'https://www.w3.org')):
                    fremd['in Skript: ' + m.group(0)[:100]].add(u)
            continue
        if 'html' not in art:
            continue
        seite = urllib.parse.urlparse(u).path or '/'
        # fremde Ressourcen, die beim Aufruf automatisch geladen werden
        for m in re.finditer(r'<(script|img|iframe|source|video|audio|embed)\b[^>]*?\bsrc=["\']([^"\']+)', t, re.I):
            ziel = urllib.parse.urljoin(u, m.group(2))
            if not eigen(ziel) and not ziel.startswith('data:'):
                fremd[f'{m.group(1).lower()}: {ziel[:120]}'].add(seite)
            elif m.group(1).lower() == 'script':
                skripte.add(ziel)
        for m in re.finditer(r'<link\b[^>]*>', t, re.I):
            tag = m.group(0)
            if re.search(r'rel=["\']?(stylesheet|preconnect|dns-prefetch|preload|prefetch|modulepreload)', tag, re.I):
                h = re.search(r'href=["\']([^"\']+)', tag)
                if h and not eigen(urllib.parse.urljoin(u, h.group(1))):
                    fremd['link: ' + h.group(1)[:120]].add(seite)
        for m in re.finditer(r'url\(\s*["\']?(https?://[^"\')]+)', t):
            if not eigen(m.group(1)):
                fremd['css url(): ' + m.group(1)[:120]].add(seite)
        for m in re.finditer(r'https?://[a-z0-9.-]*(tile\.openstreetmap|unpkg\.com|cdnjs|jsdelivr|googleapis|gstatic|googletagmanager|google-analytics|youtube|vimeo|maps\.google|facebook|recaptcha)[^\s"\'<>]*', t, re.I):
            fremd['im Code erwähnt: ' + m.group(0)[:120]].add(seite)
        if 'document.cookie' in t: cookies['document.cookie (in Seite)'].add(seite)
        if 'localStorage' in t: cookies['localStorage (in Seite)'].add(seite)
        for m in re.finditer(r'<form\b[^>]*>', t, re.I):
            a = re.search(r'action=["\']([^"\']*)', m.group(0))
            formulare[a.group(1) if a else '(ohne action)'].add(seite)
        links = [urllib.parse.urljoin(u, h) for h in re.findall(r'<a\b[^>]*?href=["\']([^"\'#][^"\']*|#[^"\']*)', t, re.I)]
        if not re.search(r'href=["\'][^"\']*datenschutz', t, re.I):
            ohne_ds.append(seite)
        if not re.search(r'href=["\'][^"\']*impressum', t, re.I) and not re.search(r'id=["\']impressum', t, re.I):
            ohne_imp.append(seite)
        for l in links:
            l = urllib.parse.urldefrag(l)[0]
            if eigen(l) and l.startswith('http') and not re.search(r'\.(pdf|jpe?g|png|webp|gif|svg|zip|xlsx?|dwg|mp4|ico)$', l, re.I):
                offen.append(l)
    # eigene Skripte nachträglich prüfen
    for s in sorted(skripte):
        if not eigen(s):
            continue
        st, _, t = holen(s)
        if st == 200:
            if 'document.cookie' in t: cookies['document.cookie (Skript)'].add(s)
            if 'localStorage' in t: cookies['localStorage (Skript)'].add(s)
            for m in re.finditer(r'https?://[a-z0-9.-]+\.[a-z]{2,}[^\s"\'`)]*', t, re.I):
                if not eigen(m.group(0)) and 'w3.org' not in m.group(0):
                    fremd['in Skript: ' + m.group(0)[:100]].add(urllib.parse.urlparse(s).path)

    kurz = lambda xs: ', '.join(sorted(xs)[:6]) + (f' … (+{len(xs) - 6})' if len(xs) > 6 else '')
    print(f'\n==================== {start}')
    print(f'Seiten geprüft: {len(gesehen)}')
    print('\n--- Fremde Server (laden automatisch beim Aufruf):')
    for k in sorted(fremd):
        print(f'  {k}\n      auf {len(fremd[k])} Seiten: {kurz(fremd[k])}')
    if not fremd: print('  keine')
    print('\n--- Formulare (Ziel -> Seiten):')
    for k in sorted(formulare):
        print(f'  {k}  ({len(formulare[k])}): {kurz(formulare[k])}')
    if not formulare: print('  keine')
    print('\n--- Cookies / Speicher:')
    for k in sorted(cookies):
        print(f'  {k}: {kurz(cookies[k])}')
    if not cookies: print('  keine')
    print(f'\n--- Seiten OHNE Link zur Datenschutzerklärung: {len(ohne_ds)}')
    print('  ' + ', '.join(sorted(ohne_ds)[:80]) if ohne_ds else '  keine')
    print(f'\n--- Seiten OHNE Impressum-Link: {len(ohne_imp)}')
    print('  ' + kurz(ohne_imp) if ohne_imp else '  keine')
    print(f'\n--- Nicht erreichbar: {len(fehler)}')
    for f in fehler[:30]:
        print('  ' + f)


if __name__ == '__main__':
    for s in sys.argv[1:] or ['https://www.heizlast-profi.de/', 'https://bimundcad.de/']:
        pruefen(s)
