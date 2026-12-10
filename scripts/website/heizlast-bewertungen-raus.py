"""Entfernt den Bewertungsblock aus den Stadtseiten von heizlast-profi.de.
Aufruf: python3 heizlast-bewertungen-raus.py <ordner_mit_html> <zielordner>
Schreibt nur geänderte Dateien in den Zielordner. Bricht ab, wenn danach noch Bewertungen übrig sind."""
import json, re, sys, os, glob
quelle, ziel = sys.argv[1], sys.argv[2]
os.makedirs(ziel, exist_ok=True)
geaendert = 0
for pfad in sorted(glob.glob(os.path.join(quelle, 'heizlastberechnung-*.html'))):
    s = open(pfad, encoding='utf-8', newline='').read()
    alt = s
    # 1) Sterne im Kopfbereich
    s = re.sub(r'\s*<div class="hero-rating">.*?</div>\s*</div>', '', s, count=1, flags=re.S)
    # 2) Abschnitt Kundenbewertungen (bis zum nächsten Abschnitts-Kommentar)
    s = re.sub(r'\s*<!-- BEWERTUNGEN -->.*?(?=\s*<!-- )', '', s, count=1, flags=re.S)
    # 3) aggregateRating im strukturierten Datenblock
    s = re.sub(r',\s*"aggregateRating":\s*\{[^{}]*\}', '', s)
    if s == alt:
        continue
    rest = re.findall(r'★|aggregateRating|Kundenbewertung|class="review-card"|120 Bewertungen|120\+', s)
    if rest:
        sys.exit(f'{pfad}: noch Reste {set(rest)}')
    for m in re.finditer(r'<script type="application/ld\+json">(.*?)</script>', s, flags=re.S):
        json.loads(m.group(1))  # JSON muss gültig bleiben
    open(os.path.join(ziel, os.path.basename(pfad)), 'w', encoding='utf-8', newline='').write(s)
    geaendert += 1
print('geaendert:', geaendert)
