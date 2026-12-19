"""Animierte Strichzeichnungen für den Seitenkopf von bimundcad.de.
Wird von bimundcad-bauen.py importiert: ANIM_LUEFTUNG (lueftungskonzept.html) und ANIM_ENTWAESSERUNG
(entwaesserungsgesuche.html). Bewegung kommt aus assets/js/lueftung-anim.js und entwaesserung-anim.js,
Aussehen aus dem Abschnitt „Animierte Kopfbilder“ am Ende von style.css.
Ohne JavaScript steht die Zeichnung fertig da; bei „Bewegung reduzieren“ bleibt sie ruhig.
Alle Werte sind Beispielwerte."""


def _z(tag, attrs, kl=""):
    # Linie, die sich beim ersten Sichtbarwerden zeichnet
    return f'<{tag} class="z {kl}" pathLength="1" {attrs}/>'


def _fluss(d, kl):
    # Leitungsweg (blass) und darauf laufende Luft- bzw. Wasserteilchen
    return f'<path class="spur {kl}" d="{d}"/><path class="fl {kl}" d="{d}"/>'


# ---------------------------------------------------------------- Lüftungskonzept
# 90 m² Wohnung, Abluftanlage mit Außenluftdurchlässen (ALD). DIN 1946-6:
# Nennlüftung qv,ges,NE,NL = -0,001·A² + 1,15·A + 20 = 115 m³/h; FL = fWS·NL (fWS 0,2);
# RL = 0,7·NL; IL = 1,3·NL. Abluft raumweise Küche 45, Bad 45, WC 25 = 115 m³/h bei NL.
STUFEN = [("FL", "Feuchteschutz", 23), ("RL", "Reduziert", 81), ("NL", "Nennlüftung", 115), ("IL", "Intensiv", 150)]
START_STUFE = 2


def _ventil(x, y, nl, lx, ly, anker="middle"):
    return (f'<circle class="z w2" pathLength="1" cx="{x}" cy="{y}" r="14"/>'
            f'<g class="ventil" style="transform-origin:{x}px {y}px"><path d="M{x} {y}v-10M{x} {y}l8.7 5M{x} {y}l-8.7 5"/></g>'
            f'<text class="t alw" x="{lx}" y="{ly}" text-anchor="{anker}"><tspan data-al="{nl}">{nl}</tspan> m³/h</text>')


def _ald(x, y):
    # Außenluftdurchlass in der Außenwand
    return f'<rect class="ald" x="{x}" y="{y}" width="30" height="8"/>'


def _lueftung():
    w = "".join([
        _z("path", 'd="M20 20H540V320H20Z"', "w"),
        # Innenwände mit Türöffnungen
        _z("path", 'd="M20 140H150M180 140H290M320 140H350M380 140H500M530 140H540"', "w2"),
        _z("path", 'd="M20 190H220M262 190H400M430 190H540"', "w2"),
        _z("path", 'd="M200 20V140M340 20V140M440 20V140M380 190V320"', "w2"),
    ])
    zl = "".join(_fluss(d, "zl") for d in [
        "M105 28V95Q105 125 135 125H165V148",
        "M270 28V95Q270 125 290 125H305V148",
        "M115 312V255Q115 230 160 230H241V192",
        "M275 312V258Q275 236 252 236H241"])
    us = "".join(_fluss(d, "us") for d in [
        "M165 148V164H365V146",
        "M305 148V172H515V146",
        "M241 192V180H415V192"])
    al = "".join(_fluss(d, "al") for d in [
        "M365 146V112Q365 76 389 75",
        "M515 146V104Q515 76 491 75",
        "M415 192V250Q415 280 465 280"])
    ventile = (_ventil(390, 60, 45, 396, 128) + _ventil(490, 60, 25, 484, 128) + _ventil(480, 280, 45, 480, 312))
    ald = _ald(90, 16) + _ald(255, 16) + _ald(100, 316) + _ald(260, 316)
    texte = ('<text class="t" x="30" y="42">SCHLAFEN</text><text class="t" x="210" y="42">KIND</text>'
             '<text class="t" x="350" y="42">BAD</text><text class="t" x="450" y="42">WC</text>'
             '<text class="t" x="30" y="212">WOHNEN / ESSEN</text><text class="t" x="446" y="212">KÜCHE</text>'
             '<text class="t" x="30" y="170">FLUR · ÜBERSTRÖMEN</text>'
             '<text class="t hell" x="125" y="14">ALD</text>')
    svg = (f'<svg class="anim-zeich" viewBox="0 0 560 340" role="img" aria-label="Grundriss einer Wohnung mit Lüftungskonzept: '
           f'Außenluft strömt über Außenluftdurchlässe in Schlafzimmer, Kinderzimmer und Wohnraum, über den Flur nach Bad, WC und Küche und wird dort abgesaugt.">'
           f'<rect class="grund" width="560" height="340"/>{w}<g class="fluesse">{zl}{us}{al}</g>{ald}{ventile}{texte}</svg>')
    stufen = "".join(
        f'<span class="anim-wahl{" an" if i == START_STUFE else ""}" data-i="{i}" data-q="{q}">'
        f'<b>{k}</b><em>{n}</em><strong>{q} m³/h</strong><i style="--w:{round(q / 150 * 100)}%"></i></span>'
        for i, (k, n, q) in enumerate(STUFEN))
    return f'''<figure class="grafik anim-fig anim-lueftung"><div class="fenster">
<div class="fenster-leiste"><i></i><i></i><i></i><span>Lüftungskonzept · NE 90 m² · DIN 1946-6</span><span class="rechts" data-anzeige>{STUFEN[START_STUFE][1]}</span></div>
{svg}
<div class="anim-leiste" role="group" aria-label="Lüftungsstufe">{stufen}</div>
<p class="anim-text">q<sub>v,Inf</sub> 14 m³/h &lt; q<sub>v,FL</sub> 23 m³/h · <span>lüftungstechnische Maßnahme nötig</span></p>
</div><figcaption>Beispiel: Abluftanlage mit Außenluftdurchlässen, Volumenströme je Lüftungsstufe.</figcaption></figure>'''


ANIM_LUEFTUNG = _lueftung()


# ---------------------------------------------------------------- Entwässerung
# Einfamilienhaus: Regenwasser vom Dach in eine Rigole, Schmutzwasser aus dem Keller über
# Hebeanlage und Rückstauschleife in die Grundleitung, Kontrollschacht, Kanal.
# Regen: Q = r(5,5) · C · A / 10000 = 312 · 1,0 · 142 / 10000 = 4,4 l/s.
PHASEN = [
    ("regen", "Regen", "4,4 l/s", "Q<sub>r</sub> = r<sub>(5,5)</sub> · C · A = 312 l/(s·ha) · 1,0 · 142 m² = <span>4,4 l/s</span>"),
    ("sickern", "Versickern", "3,1 m³", "Rigole nach DWA-A 138-1 · k<sub>f</sub> 1·10⁻⁵ m/s · <span>V = 3,1 m³</span>"),
    ("sw", "Schmutzwasser", "DN 150", "Keller über Hebeanlage und Rückstauschleife · Grundleitung <span>DN 150, J = 1,0 %</span>"),
    ("rueckstau", "Rückstau", "RSE", "Kanal staut bis zur Straßenoberkante zurück · <span>Keller bleibt trocken</span>"),
]


def _entwaesserung():
    import random
    rnd = random.Random(7)
    def dach(x):   # Höhe der Dachlinie; Tropfen enden vorher, damit es nicht durchs Dach regnet
        return 100 - max(0, 75 - abs(x - 115)) * 50 / 75 if 34 <= x <= 200 else 186
    tropfen = []
    while len(tropfen) < 24:
        x, y = rnd.randint(24, 300), rnd.randint(2, 90)
        if y + 40 < dach(x) and (x < 186 or x > 214):
            tropfen.append(f'<path class="tropfen" style="--d:{rnd.random() * -1.2:.2f}s" d="M{x} {y}l-4 11"/>')
    regen = "".join(tropfen)
    sicker = "".join(f'<path class="sicker" style="--d:{i * -.35:.2f}s" d="M{x} 246v10m-3.5-4 3.5 4 3.5-4"/>' for i, x in enumerate((312, 336, 360, 384)))
    svg = f'''<svg class="anim-zeich" viewBox="0 0 560 340" role="img" aria-label="Schnitt durch ein Grundstück: Regenwasser vom Dach versickert in einer Rigole. Schmutzwasser aus dem Keller läuft über Hebeanlage und Rückstauschleife in die Grundleitung, den Kontrollschacht und den Kanal. Bei Rückstau steigt das Wasser im Schacht bis zur Rückstauebene.">
<defs><pattern id="anim-erde" width="12" height="12" patternUnits="userSpaceOnUse"><circle cx="3" cy="4" r=".9" fill="#22344d"/><circle cx="9" cy="10" r=".9" fill="#22344d"/></pattern>
<pattern id="anim-kies" width="8" height="8" patternUnits="userSpaceOnUse"><circle cx="4" cy="4" r="1.5" fill="#2b5aa8"/></pattern>
<clipPath id="anim-kanal"><circle cx="532" cy="296" r="19"/></clipPath></defs>
<rect class="grund" width="560" height="340"/><path d="M0 190H440L448 182H560V340H0Z" fill="url(#anim-erde)"/>
{_z("path", 'd="M0 190H440L448 182H560"', "w2")}
<path class="rse" d="M0 182H560"/><text class="t rse-t" x="214" y="176">RÜCKSTAUEBENE</text>
<g class="regen">{regen}</g>
{_z("path", 'd="M40 190V100L115 50L190 100V190"', "w")}{_z("rect", 'x="40" y="190" width="150" height="62"', "w keller")}
{_z("path", 'd="M186 100H204"', "w2")}
{_z("rect", 'x="52" y="222" width="30" height="26"', "w2")}<text class="t" x="57" y="240">HA</text>
<rect class="rigole" x="292" y="204" width="110" height="34"/><rect class="rig-wasser" x="294" y="206" width="106" height="30"/>
<g class="sicker-g">{sicker}</g>
<rect class="ks-wasser" x="464" y="184" width="16" height="114"/>{_z("rect", 'x="462" y="182" width="20" height="118"', "w2")}
<rect class="gl-voll" x="146" y="287" width="318" height="6"/>
<circle class="z w2" pathLength="1" cx="532" cy="296" r="20"/><g clip-path="url(#anim-kanal)"><rect class="kanal-wasser" x="510" y="302" width="44" height="40"/></g>
{_fluss("M200 102V214H292", "rw")}
{_fluss("M67 222V170Q67 162 75 162H140Q148 162 148 170V252", "sw dl")}
{_fluss("M148 252V290H462", "sw gl")}{_fluss("M482 292H512", "sw gl")}
<text class="t" x="206" y="140">RW</text><text class="t" x="406" y="226">RIGOLE</text><text class="t" x="196" y="282">SW DN 150 · J 1,0 %</text>
<text class="t" x="465" y="174">KS</text><text class="t" x="532" y="332" text-anchor="middle">KANAL</text><text class="t" x="76" y="154">SCHLEIFE</text>
</svg>'''
    wahl = "".join(
        f'<span class="anim-wahl{" an" if i == 0 else ""}" data-i="{i}" data-phase="{p}" data-text="{t.replace(chr(34), "&quot;")}">'
        f'<b>{i + 1}</b><em>{n}</em><strong>{v}</strong></span>'
        for i, (p, n, v, t) in enumerate(PHASEN))
    return f'''<figure class="grafik anim-fig anim-entw" data-phase="regen"><div class="fenster">
<div class="fenster-leiste"><i></i><i></i><i></i><span>Entwässerungsgesuch · EFH · DIN 1986-100</span><span class="rechts" data-anzeige>{PHASEN[0][1]}</span></div>
{svg}
<div class="anim-leiste" role="group" aria-label="Schritt">{wahl}</div>
<p class="anim-text">{PHASEN[0][3]}</p>
</div><figcaption>Beispiel: Einfamilienhaus mit Rigole und Keller unter der Rückstauebene.</figcaption></figure>'''


ANIM_ENTWAESSERUNG = _entwaesserung()
