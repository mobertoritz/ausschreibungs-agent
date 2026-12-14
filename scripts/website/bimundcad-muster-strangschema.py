# Erzeugt website-bimundcad/assets/muster-strangschema.pdf: Muster eines Strangschemas Heizung
# (fiktives Mehrfamilienhaus, Luft-Wasser-Wärmepumpe, 2 Stränge, 3 Geschosse) mit Heizlast,
# Volumenstrom und Rohrdimension je Abschnitt. Werte beispielhaft, klar als Muster gekennzeichnet.
# Aufruf lokal (braucht reportlab): python3 scripts/website/bimundcad-muster-strangschema.py
import os
from reportlab.lib.pagesizes import A4, landscape
from reportlab.pdfgen import canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont

ZIEL = os.path.join(os.path.dirname(__file__), "..", "..", "website-bimundcad", "assets", "muster-strangschema.pdf")
pdfmetrics.registerFont(TTFont("DV", "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"))
pdfmetrics.registerFont(TTFont("DVB", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"))
pdfmetrics.registerFont(TTFont("DVM", "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf"))
W, H = landscape(A4)
TUSCHE = (0.04, 0.07, 0.13); GRAU = (0.45, 0.45, 0.45); VL = (0.85, 0.2, 0.2); RL = (0.2, 0.42, 0.9); ROT = (0.75, 0.22, 0.17)
DT = 7.0  # Spreizung 45/38 °C
# Kupferrohr: Bezeichnung, Innendurchmesser mm. Auswahl bei v <= 0,5 m/s
ROHRE = [("Cu 15×1", 13), ("Cu 18×1", 16), ("Cu 22×1", 20), ("Cu 28×1,5", 25), ("Cu 35×1,5", 32), ("Cu 42×1,5", 39)]
def vstrom(w): return w / (1.163 * DT)  # l/h
def rohr(lh):
    for n, d in ROHRE:
        if lh / 3600 / 1000 / (3.14159 * (d / 2000) ** 2) <= 0.5: return n
    return ROHRE[-1][0]
def z(v, d=0): return f"{v:,.{d}f}".replace(",", ".")

# Räume je Geschoss und Strang: (Raum, Heizlast W)
GESCHOSSE = ["DG", "OG", "EG"]
STRANG = {1: {"DG": [("Wohnen", 1350), ("Schlafen", 720)], "OG": [("Wohnen", 1180), ("Schlafen", 640)], "EG": [("Wohnen", 1420), ("Schlafen", 760)]},
          2: {"DG": [("Küche", 610), ("Bad", 540)], "OG": [("Küche", 520), ("Bad", 480)], "EG": [("Küche", 650), ("Bad", 560)]}}

c = canvas.Canvas(ZIEL, pagesize=(W, H)); c.setTitle("Muster Strangschema Heizung · BIM und CAD"); c.setAuthor("BIM und CAD")
# Wasserzeichen
c.saveState(); c.setFillColorRGB(0.92, 0.92, 0.92); c.setFont("DVB", 110); c.translate(W / 2, H / 2); c.rotate(25); c.drawCentredString(0, -30, "MUSTER"); c.restoreState()
c.setStrokeColorRGB(*TUSCHE); c.setLineWidth(0.8); c.rect(24, 24, W - 48, H - 48)
c.setFillColorRGB(*TUSCHE); c.setFont("DVB", 14); c.drawString(40, H - 52, "Strangschema Heizung")
c.setFont("DV", 8); c.setFillColorRGB(*GRAU)
c.drawString(40, H - 66, f"Fiktives Mehrfamilienhaus, 3 Wohnungen. Luft-Wasser-Wärmepumpe, Auslegung 45/38 °C (Δθ = {z(DT,0)} K). Volumenstrom V = Φ / (1,163 · Δθ), Rohr bei v ≤ 0,5 m/s.")

# Geschosslinien
x0, x1 = 60, W - 300
ebenen = {"DG": 430, "OG": 320, "EG": 210, "KG": 100}
for g, y in ebenen.items():
    c.setStrokeColorRGB(0.7, 0.7, 0.7); c.setLineWidth(0.4); c.setDash(4, 3); c.line(x0, y - 30, x1, y - 30); c.setDash()
    c.setFont("DVM", 7); c.setFillColorRGB(*GRAU); c.drawString(x0 - 26, y - 26, g)

def hk(x, y, raum, w):
    # Heizkörper mit Thermostatventil
    c.setStrokeColorRGB(*TUSCHE); c.setLineWidth(0.8); c.setFillColorRGB(1, 1, 1); c.rect(x, y, 46, 22, fill=1)
    for i in range(1, 6): c.line(x + i * 7.6, y + 3, x + i * 7.6, y + 19)
    c.setFillColorRGB(*TUSCHE); c.setFont("DVB", 7); c.drawString(x, y + 34, raum)
    c.setFont("DV", 6.5); c.drawString(x, y + 26, f"{z(w)} W · {z(vstrom(w))} l/h")
    c.setFillColorRGB(*TUSCHE); c.circle(x - 6, y + 18, 2.4, fill=1)  # TV

gesamt = 0; strang_w = {}
for s, sx in ((1, 170), (2, 390)):
    vx, rx = sx, sx + 14
    sw = 0
    for g in GESCHOSSE:
        y = ebenen[g]; raeume = STRANG[s][g]
        for i, (raum, w) in enumerate(raeume):
            hx = sx + 40 + i * 80 if True else 0
            hk(hx, y - 10, raum, w)
            c.setLineWidth(1.1); c.setStrokeColorRGB(*VL); c.line(vx, y + 8, hx - 6, y + 8)
            c.setStrokeColorRGB(*RL); c.line(rx, y - 6, hx + 46, y - 6); c.line(hx + 46, y - 6, hx + 46, y)
            sw += w
    strang_w[s] = sw; gesamt += sw
    # Steigleitungen mit abschnittsweiser Dimension
    oben = ebenen["DG"] + 8
    c.setLineWidth(1.6); c.setStrokeColorRGB(*VL); c.line(vx, ebenen["KG"] + 20, vx, oben)
    c.setStrokeColorRGB(*RL); c.line(rx, ebenen["KG"] + 6, rx, ebenen["DG"] - 6)
    rest = sw
    for g in ["EG", "OG", "DG"]:
        yb = ebenen[g] - 30 if g != "EG" else ebenen["KG"] + 20
        lh = vstrom(rest)
        c.saveState(); c.translate(vx - 5, (yb + ebenen[g]) / 2 - 18); c.rotate(90)
        c.setFont("DV", 6.3); c.setFillColorRGB(*TUSCHE); c.drawString(0, 0, f"{rohr(lh)} · {z(lh)} l/h"); c.restoreState()
        rest -= sum(w for _, w in STRANG[s][g])
    c.setFont("DVB", 8); c.setFillColorRGB(*TUSCHE); c.drawString(vx - 6, oben + 50, f"Strang {s}")
    c.setFont("DV", 6.5); c.drawString(vx - 6, oben + 41, f"{z(sw)} W · {z(vstrom(sw))} l/h")
    # Strangregulierventil im Rücklauf
    yv = ebenen["KG"] + 40
    c.setStrokeColorRGB(*TUSCHE); c.setLineWidth(0.8); c.setFillColorRGB(1, 1, 1)
    p = c.beginPath(); p.moveTo(rx - 5, yv - 5); p.lineTo(rx + 5, yv + 5); p.lineTo(rx + 5, yv - 5); p.lineTo(rx - 5, yv + 5); p.close(); c.drawPath(p, fill=1)
    c.setFont("DV", 6.3); c.setFillColorRGB(*TUSCHE); c.drawString(rx + 8, yv - 2, "SRV, Einstellwert nach Abgleich")

# Verteiler / Erzeuger im KG
vy = ebenen["KG"]
c.setLineWidth(1.8); c.setStrokeColorRGB(*VL); c.line(120, vy + 20, 390, vy + 20)
c.setStrokeColorRGB(*RL); c.line(120, vy + 6, 404, vy + 6)
lh = vstrom(gesamt)
c.setFont("DV", 6.5); c.setFillColorRGB(*TUSCHE); c.drawString(250, vy + 24, f"{rohr(lh)} · {z(lh)} l/h")
# Pufferspeicher und WP
c.setStrokeColorRGB(*TUSCHE); c.setLineWidth(1); c.setFillColorRGB(1, 1, 1)
c.roundRect(70, vy - 20, 40, 70, 8, fill=1); c.setFillColorRGB(*TUSCHE); c.setFont("DV", 6.5); c.drawCentredString(90, vy + 12, "Puffer"); c.drawCentredString(90, vy + 4, "200 l")
c.line(110, vy + 20, 120, vy + 20); c.line(110, vy + 6, 120, vy + 6)
# Pumpe im Vorlauf
c.setFillColorRGB(1, 1, 1); c.circle(140, vy + 20, 6, fill=1); c.setFillColorRGB(*TUSCHE); c.setFont("DV", 6.3); c.drawString(132, vy + 30, "Pumpe")
# WP außen
c.setFillColorRGB(1, 1, 1); c.rect(x0 - 22, vy - 58, 74, 28, fill=1); c.setFillColorRGB(*TUSCHE); c.setFont("DVB", 7)
c.drawCentredString(x0 + 15, vy - 42, "Luft-Wasser-WP"); c.setFont("DV", 6.3); c.drawCentredString(x0 + 15, vy - 52, f"Heizlast {z(gesamt/1000,1)} kW")
c.setStrokeColorRGB(*VL); c.setLineWidth(1.4); c.line(x0 + 36, vy - 30, x0 + 36, vy - 20)
c.setStrokeColorRGB(*RL); c.line(x0 + 20, vy - 30, x0 + 20, vy - 20)

# Legende und Tabelle rechts
lx = W - 270; ly = H - 110
c.setFont("DVM", 7); c.setFillColorRGB(*GRAU); c.drawString(lx, ly, "LEGENDE")
for i, (f, t) in enumerate([(VL, "Vorlauf"), (RL, "Rücklauf")]):
    c.setStrokeColorRGB(*f); c.setLineWidth(1.8); c.line(lx, ly - 15 - i * 13, lx + 24, ly - 15 - i * 13)
    c.setFont("DV", 7.5); c.setFillColorRGB(*TUSCHE); c.drawString(lx + 32, ly - 18 - i * 13, t)
c.setFillColorRGB(*TUSCHE); c.circle(lx + 12, ly - 44, 2.4, fill=1); c.drawString(lx + 32, ly - 47, "Thermostatventil, voreinstellbar")
c.drawString(lx + 32, ly - 60, "SRV = Strangregulierventil")

ty = ly - 95
c.setFont("DVM", 7); c.setFillColorRGB(*GRAU); c.drawString(lx, ty, "ZUSAMMENSTELLUNG")
c.setStrokeColorRGB(*TUSCHE); c.setLineWidth(0.5); c.line(lx, ty - 5, lx + 230, ty - 5)
reihen = [(f"Strang {s}", strang_w[s]) for s in strang_w] + [("Gebäude", gesamt)]
for i, (n, w) in enumerate(reihen):
    y = ty - 20 - i * 14
    c.setFont("DVB" if n == "Gebäude" else "DV", 8); c.setFillColorRGB(*TUSCHE)
    c.drawString(lx, y, n); c.drawRightString(lx + 110, y, f"{z(w)} W"); c.drawRightString(lx + 170, y, f"{z(vstrom(w))} l/h"); c.drawRightString(lx + 230, y, rohr(vstrom(w)))
c.setFont("DV", 7); c.setFillColorRGB(*GRAU)
for i, t in enumerate(["Heizlast je Raum aus der Berechnung nach DIN EN 12831-1.", "Im Projekt zusätzlich: Druckverlust je Teilstrecke,",
                       "Pumpenauslegung, Voreinstellwerte der Ventile und", "Dämmung der Rohrleitungen."]):
    c.drawString(lx, ty - 80 - i * 11, t)

# Schriftfeld
c.setStrokeColorRGB(*TUSCHE); c.setLineWidth(0.8); c.rect(W - 24 - 270, 24, 270, 66)
c.setFont("DVM", 6.5)
for i, (k, v) in enumerate([("Objekt", "MFH Musterstraße 3 (fiktiv)"), ("Inhalt", "Strangschema Heizung"), ("Planer", "BIM und CAD · bimundcad.de"), ("Stand", "Muster · ohne Maßstab")]):
    y = 24 + 66 - 14 - i * 14
    c.setFillColorRGB(*GRAU); c.drawString(W - 24 - 264, y, k.upper()); c.setFillColorRGB(*TUSCHE); c.setFont("DV", 8); c.drawString(W - 24 - 200, y, v); c.setFont("DVM", 6.5)
c.setFillColorRGB(*ROT); c.setFont("DVB", 7)
c.drawString(40, H - 80, "Muster zur Ansicht des Aufbaus. Fiktives Objekt, Beispielwerte, ersetzt keine Berechnung.")
c.showPage(); c.save(); print("geschrieben:", os.path.normpath(ZIEL))
