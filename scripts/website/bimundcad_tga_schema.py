# Kopfbild der TGA-Seite: Strangschema einer Wohnung, von links nach rechts.
# Kaltwasser und Gas kommen von links ins Haus, der Kessel macht Heizwasser und
# Warmwasser, die Leitungen laufen nach rechts zu Küche, Bad und Heizkörpern.
# Gegenstände nur sehr blass, die Leitungen tragen das Bild.
# Wird vom Bauskript (bimundcad-bauen.py) als TGA_SCHEMA eingesetzt.
# Darstellung: CSS-Abschnitt „TGA-Kopfbild“ in style.css, ohne JavaScript.

B, H = 1440, 190          # Zeichenfläche
FFB = 168                  # Fertigfußboden

# Leitungen: (Klasse, Pfad). Pfade laufen in Fließrichtung, damit die
# Teilchen richtig herum laufen.
LEITUNGEN = [
    # Gas von links zum Kessel
    ("gas", "M0 146H150V112"),
    # Kaltwasser vom Hausanschluss bis ganz rechts (nächste Wohnung)
    ("pwc", f"M0 156H{B}"),
    ("pwc", "M196 156V112"),            # Kessel
    ("pwc", "M492 156V130"),            # Spüle
    ("pwc", "M604 156V150"),            # Spülmaschine
    ("pwc", "M752 156V134"),            # Waschtisch
    ("pwc", "M892 156V98"),             # WC-Spülkasten
    ("pwc", "M1188 156V112"),           # Dusche
    # Warmwasser vom Kessel bis zur Dusche
    ("pwh", "M184 40V22H1230V112H1212"),
    ("pwh", "M520 22V130"),             # Spüle
    ("pwh", "M778 22V134"),             # Waschtisch
    # Zirkulation von der Dusche zurück zum Kessel
    ("pwhc", "M1230 22V12H172V40"),
    # Heizung: Vorlauf und Rücklauf, Wohnzimmer-Heizkörper und Bad-Heizkörper
    ("vl", f"M206 62H1330V54"),
    ("vl", "M318 62V90"),
    ("rl", "M1316 140V150H1356V72H240V138H286"),
    # Schmutzwasser zur Fallleitung rechts
    ("sw", "M506 134V180H1392"),
    ("sw", "M765 148V180"),
    ("sw", "M624 160V180"),             # Spülmaschine
    ("sw", "M906 128V180"),
    ("sw", "M1160 164V180"),
    ("sw fall", f"M1392 0V{H}"),
]

# Gegenstände (blass): Pfade in einer Gruppe
GEGENSTAENDE = [
    # Wasserzähler und Absperrventil am Hausanschluss
    '<circle cx="46" cy="156" r="7"/>',
    '<path d="M78 150l12 12v-12l-12 12z"/>',
    # Kessel (wandhängend) mit Brennerfenster
    '<rect x="150" y="40" width="56" height="72" rx="3"/>',
    '<path d="M162 92h32M162 98h20"/>',
    # Heizkörper Wohnen
    '<rect x="286" y="90" width="84" height="48" rx="2"/>',
    '<path d="M298 90v48M310 90v48M322 90v48M334 90v48M346 90v48M358 90v48"/>',
    # Küche: Unterschränke, Arbeitsplatte, Spüle mit Armatur, Spülmaschine
    f'<path d="M430 118H648M432 118V{FFB}H646V118M560 118V{FFB}"/>',
    '<path d="M470 118v10q0 6 6 6h48q6 0 6-6v-10"/>',
    '<path d="M506 118V96q0-6 6-6h16v6"/>',
    '<path d="M570 128h66M626 136h6"/>',
    '<path d="M440 132v28M548 132v28"/>',
    # Waschtisch mit Armatur und Siphon
    '<path d="M718 112h94q0 22-30 24h-34q-30-2-30-24z"/>',
    '<path d="M765 112V98h12"/>',
    '<path d="M765 136v6q0 6 6 6h-12q6 0 6-6"/>',
    # WC mit Vorwandelement, Spülkasten und Drückerplatte
    f'<rect x="872" y="54" width="28" height="{FFB-54}"/>',
    '<rect x="878" y="66" width="18" height="32" rx="2"/>',
    '<rect x="902" y="70" width="16" height="12"/>',
    '<path d="M900 112h46q4 0 4 4q0 16-24 16h-26"/>',
    # Dusche: Wanne, Brausestange mit Kopf, Armatur
    f'<path d="M1100 {FFB-6}h132v6"/>',
    '<path d="M1200 34V128M1200 40q0-6 6-6h12q8 0 8 6"/>',
    '<path d="M1212 46h18"/>',
    '<rect x="1184" y="108" width="32" height="8" rx="2"/>',
    # Bad-Heizkörper (Handtuchheizkörper)
    '<path d="M1312 54V140M1350 54V140M1312 64h38M1312 80h38M1312 96h38M1312 112h38M1312 128h38"/>',
    # Fußboden und Rohdecke
    f'<path class="boden" d="M0 {FFB}H{B}"/>',
]

BESCHRIFTUNG = [
    (8, 166, "PWC"), (8, 142, "GAS"), (36, 174, "WZ"), (164, 56, "WE"),
    (250, 33, "PWH"), (250, 8, "PWH-C"), (420, 59, "VL"), (420, 77, "RL"),
    (1240, 188, "SW"), (1398, 10, "FL"),
]


def schema_svg():
    pfade = "".join(f'<path class="{k}" d="{d}"/>' for k, d in LEITUNGEN)
    fluss = "".join(f'<path class="fl {k.split()[0]}" d="{d}"/>' for k, d in LEITUNGEN)
    texte = "".join(f'<text x="{x}" y="{y}">{t}</text>' for x, y, t in BESCHRIFTUNG)
    return (f'<svg class="tga-schema" viewBox="0 0 {B} {H}" aria-hidden="true" focusable="false">'
            f'<defs><clipPath id="tga-auf"><rect class="auf" width="{B}" height="{H}"/></clipPath></defs>'
            f'<g clip-path="url(#tga-auf)">'
            f'<g class="gg">{"".join(GEGENSTAENDE)}</g>'
            f'<g class="ltg">{pfade}</g><g class="fluss">{fluss}</g>'
            f'<g class="bez">{texte}</g></g></svg>')


TGA_SCHEMA = schema_svg()
