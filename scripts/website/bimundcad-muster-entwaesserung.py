# Erzeugt website-bimundcad/assets/muster-entwaesserungsantrag.pdf: Vorschau, wie die Unterlagen eines
# Entwässerungsgesuchs aufgebaut sind (Lageplan-Schema, Flächen, Regen- und Schmutzwasser).
# Fiktives Objekt, Beispielwerte, klar als Muster gekennzeichnet. Aufruf lokal (braucht reportlab):
#   python3 scripts/website/bimundcad-muster-entwaesserung.py
import os, math
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont

ZIEL = os.path.join(os.path.dirname(__file__), "..", "..", "website-bimundcad", "assets", "muster-entwaesserungsantrag.pdf")
pdfmetrics.registerFont(TTFont("DV", "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"))
pdfmetrics.registerFont(TTFont("DVB", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"))
pdfmetrics.registerFont(TTFont("DVM", "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf"))
W, H = A4
TUSCHE = (0.04, 0.07, 0.13); GRAU = (0.45, 0.45, 0.45); ROT = (0.75, 0.22, 0.17)
SW = (0.66, 0.44, 0.24); RW = (0.24, 0.48, 0.94)

# Beispielwerte (im echten Antrag: Regenspende aus KOSTRA-DWD für den Ort, Beiwerte nach DIN 1986-100 Tab. 9)
R52 = 300  # l/(s·ha), Beispielwert
FLAECHEN = [("Dach, Ziegel", 120, 1.0), ("Terrasse, Platten", 25, 0.9), ("Zufahrt, Pflaster Fugen > 15 %", 40, 0.7)]
DU = [("WC, Spülkasten 6 l", 2, 2.0), ("Waschtisch", 2, 0.5), ("Dusche ohne Stöpsel", 1, 0.6), ("Badewanne", 1, 0.8),
      ("Küchenspüle", 1, 0.8), ("Geschirrspüler", 1, 0.8), ("Waschmaschine bis 6 kg", 1, 0.8)]
K = 0.5  # Abflusskennzahl Wohngebäude

def muster(c):
    c.saveState(); c.setFillColorRGB(0.9, 0.9, 0.9); c.setFont("DVB", 90)
    c.translate(W / 2, H / 2); c.rotate(35); c.drawCentredString(0, 0, "MUSTER"); c.restoreState()

def rahmen(c, blatt, titel):
    muster(c)
    c.setStrokeColorRGB(*TUSCHE); c.setLineWidth(0.8); c.rect(28, 28, W - 56, H - 56)
    # Schriftfeld
    c.rect(W - 28 - 260, 28, 260, 70)
    c.setFont("DVM", 6.5); c.setFillColorRGB(*GRAU)
    for i, (k, v) in enumerate([("Objekt", "EFH Musterweg 1, 12345 Musterstadt"), ("Bauherr", "Muster (fiktiv)"),
                                ("Inhalt", titel), ("Blatt", f"{blatt} von 2 · Maßstab ohne")]):
        y = 28 + 70 - 15 - i * 15
        c.drawString(W - 28 - 254, y, k.upper()); c.setFillColorRGB(*TUSCHE); c.setFont("DV", 8)
        c.drawString(W - 28 - 190, y, v); c.setFont("DVM", 6.5); c.setFillColorRGB(*GRAU)
    c.setFont("DVB", 9); c.setFillColorRGB(*TUSCHE); c.drawString(40, 28 + 52, "BIM und CAD")
    c.setFont("DV", 7); c.setFillColorRGB(*GRAU)
    c.drawString(40, 28 + 40, "Moritz Eisbach · Wermelskirchen · bimundcad.de")
    c.setFillColorRGB(*ROT); c.setFont("DVB", 7)
    c.drawString(40, 28 + 20, "Muster zur Ansicht des Aufbaus. Fiktives Objekt,")
    c.drawString(40, 28 + 10, "Beispielwerte, ersetzt keine Bemessung.")

def kopf(c, t, u):
    c.setFillColorRGB(*TUSCHE); c.setFont("DVB", 15); c.drawString(44, H - 66, t)
    c.setFont("DV", 8.5); c.setFillColorRGB(*GRAU); c.drawString(44, H - 81, u)
    c.setStrokeColorRGB(*TUSCHE); c.setLineWidth(0.4); c.line(44, H - 90, W - 44, H - 90)

def tabelle(c, x, y, spalten, zeilen, fett_letzte=False):
    c.setFont("DVM", 6.5); c.setFillColorRGB(*GRAU)
    cx = x
    for (t, b, a) in spalten:
        c.drawRightString(cx + b - 4, y, t.upper()) if a == "r" else c.drawString(cx, y, t.upper()); cx += b
    c.setStrokeColorRGB(*TUSCHE); c.setLineWidth(0.5); c.line(x, y - 4, cx, y - 4)
    y -= 16
    for i, z in enumerate(zeilen):
        letzte = fett_letzte and i == len(zeilen) - 1
        if letzte: c.line(x, y + 11, cx, y + 11)
        c.setFont("DVB" if letzte else "DV", 8.5); c.setFillColorRGB(*TUSCHE)
        cx2 = x
        for (t, b, a), v in zip(spalten, z):
            c.drawRightString(cx2 + b - 4, y, v) if a == "r" else c.drawString(cx2, y, v); cx2 += b
        y -= 14
    return y

def n(v, d=1): return f"{v:,.{d}f}".replace(",", "X").replace(".", ",").replace("X", ".")

c = canvas.Canvas(ZIEL, pagesize=A4); c.setTitle("Muster Entwässerungsantrag · BIM und CAD"); c.setAuthor("BIM und CAD")

# ---------- Blatt 1: Lageplan-Schema ----------
rahmen(c, 1, "Lageplan Entwässerung (Schema)")
kopf(c, "Lageplan Grundstücksentwässerung", "Trennsystem: Schmutzwasser und Regenwasser getrennt an den öffentlichen Kanal. Schema, nicht maßstäblich.")
ox, oy = 70, 250; gw, gh = 455, 420
c.setStrokeColorRGB(*TUSCHE); c.setLineWidth(1.2); c.setDash(6, 3); c.rect(ox, oy, gw, gh); c.setDash()
c.setFont("DVM", 6.5); c.setFillColorRGB(*GRAU); c.drawString(ox + 4, oy + gh + 5, "GRUNDSTÜCKSGRENZE")
# Straße mit Kanälen
c.setFillColorRGB(0.93, 0.93, 0.93); c.rect(ox - 20, oy - 95, gw + 40, 70, fill=1, stroke=0)
c.setFillColorRGB(*GRAU); c.drawString(ox - 14, oy - 36, "MUSTERWEG · ÖFFENTLICHE VERKEHRSFLÄCHE")
c.setLineWidth(2.2); c.setStrokeColorRGB(*SW); c.line(ox - 20, oy - 58, ox + gw + 20, oy - 58)
c.setStrokeColorRGB(*RW); c.line(ox - 20, oy - 78, ox + gw + 20, oy - 78)
c.setFont("DV", 7); c.setFillColorRGB(*SW); c.drawString(ox + gw - 120, oy - 54, "SW-Kanal DN 250")
c.setFillColorRGB(*RW); c.drawString(ox + gw - 120, oy - 90, "RW-Kanal DN 300")
# Haus
hx, hy, hw, hh = ox + 120, oy + 190, 200, 150
c.setStrokeColorRGB(*TUSCHE); c.setLineWidth(1.6); c.setFillColorRGB(0.97, 0.97, 0.97); c.rect(hx, hy, hw, hh, fill=1)
c.setFillColorRGB(*TUSCHE); c.setFont("DVB", 9); c.drawCentredString(hx + hw / 2, hy + hh / 2 + 4, "Wohnhaus")
c.setFont("DV", 7); c.drawCentredString(hx + hw / 2, hy + hh / 2 - 8, "Dach Ziegel 120 m²  ·  EG ±0,00 = 101,20 NN")
# Terrasse, Zufahrt
c.setLineWidth(0.6); c.setFillColorRGB(0.9, 0.9, 0.9)
c.rect(hx + 40, hy + hh, 110, 40, fill=1); c.setFillColorRGB(*TUSCHE); c.drawCentredString(hx + 95, hy + hh + 17, "Terrasse 25 m²")
c.setFillColorRGB(0.9, 0.9, 0.9); c.rect(ox + 20, oy, 70, 230, fill=1)
c.setFillColorRGB(*TUSCHE); c.saveState(); c.translate(ox + 58, oy + 115); c.rotate(90); c.drawCentredString(0, 0, "Zufahrt Pflaster 40 m²"); c.restoreState()
# Schmutzwasser
c.setLineWidth(1.8); c.setStrokeColorRGB(*SW)
c.line(hx + 150, hy, hx + 150, oy + 40); c.line(hx + 150, oy + 40, hx + 150, oy - 58)
c.circle(hx + 150, oy + 40, 7); c.setFont("DV", 7); c.setFillColorRGB(*SW)
c.drawString(hx + 160, oy + 44, "SW-Kontrollschacht DN 1000"); c.drawString(hx + 160, oy + 34, "Sohle 99,10 NN")
c.drawString(hx + 156, hy - 30, "SW-Grundleitung DN 150, Gefälle 2 %")
# Regenwasser: Fallrohre an zwei Ecken, Sammelleitung
c.setStrokeColorRGB(*RW)
for fx in (hx, hx + hw):
    c.circle(fx, hy, 4); c.line(fx, hy, fx, hy - 60)
c.line(hx, hy - 60, hx + hw, hy - 60); c.line(hx + 70, hy - 60, hx + 70, oy + 40); c.line(hx + 70, oy + 40, hx + 70, oy - 78)
c.circle(hx + 70, oy + 40, 7)
c.line(ox + 55, oy + 8, ox + 55, oy + 30); c.line(ox + 55, oy + 30, hx + 70, oy + 30)  # Rinne Zufahrt
c.setFillColorRGB(*RW); c.setFont("DV", 7)
c.drawString(hx - 6, hy - 74, "RW-Grundleitung DN 125, Gefälle 1 %")
c.drawString(ox + 20 + 74, oy + 12, "Kastenrinne Zufahrt"); c.drawRightString(hx + 62, oy + 44, "RW-Kontrollschacht DN 1000")
c.drawString(hx + hw + 8, hy + 2, "FR DN 100")
# Legende
lx, ly = ox + gw - 120, oy + gh - 20
c.setFont("DVM", 6.5); c.setFillColorRGB(*GRAU); c.drawString(lx, ly, "LEGENDE")
for i, (f, t) in enumerate([(SW, "Schmutzwasser"), (RW, "Regenwasser")]):
    c.setStrokeColorRGB(*f); c.setLineWidth(2); c.line(lx, ly - 14 - i * 12, lx + 22, ly - 14 - i * 12)
    c.setFillColorRGB(*TUSCHE); c.setFont("DV", 7.5); c.drawString(lx + 28, ly - 17 - i * 12, t)
c.setStrokeColorRGB(*TUSCHE); c.setLineWidth(0.6); c.circle(lx + 11, ly - 44, 5); c.drawString(lx + 28, ly - 47, "Schacht")
# Rückstau
c.setFont("DVB", 8); c.setFillColorRGB(*TUSCHE); c.drawString(44, 140, "Rückstauebene")
c.setFont("DV", 8); c.setFillColorRGB(*TUSCHE)
c.drawString(44, 127, "Straßenoberkante am Anschlusspunkt 100,95 NN. Kein Keller, alle Entwässerungsgegenstände liegen über der")
c.drawString(44, 115, "Rückstauebene, Ableitung im freien Gefälle. Mit Keller: Hebeanlage oder Rückstauverschluss nach DIN 1986-100.")
c.showPage()

# ---------- Blatt 2: Bemessung ----------
rahmen(c, 2, "Bemessung Regen- und Schmutzwasser")
kopf(c, "Bemessung", "Regenwasser nach DIN 1986-100, Schmutzwasser nach DIN EN 12056-2 (System I). Werte beispielhaft.")
y = H - 120
c.setFont("DVB", 10); c.setFillColorRGB(*TUSCHE); c.drawString(44, y, "1  Regenwasser: abflusswirksame Flächen"); y -= 20
zeilen, summe_a, summe_ac = [], 0, 0
for name, a, cs in FLAECHEN:
    zeilen.append((name, n(a, 0) + " m²", n(cs, 1), n(a * cs, 1) + " m²")); summe_a += a; summe_ac += a * cs
zeilen.append(("Summe", n(summe_a, 0) + " m²", "", n(summe_ac, 1) + " m²"))
y = tabelle(c, 44, y, [("Fläche", 230, "l"), ("A", 90, "r"), ("Cs", 70, "r"), ("A · Cs", 110, "r")], zeilen, True) - 8
qr = R52 * summe_ac / 10000
c.setFont("DV", 8.5); c.setFillColorRGB(*TUSCHE)
c.drawString(44, y, f"Regenspende r(5,2) = {R52} l/(s·ha)  (Beispiel; im Antrag aus KOSTRA-DWD für den Ort)"); y -= 14
c.drawString(44, y, f"Regenwasserabfluss  Qr = r · Σ(A · Cs) / 10.000 = {R52} · {n(summe_ac,1)} / 10.000 = "); c.setFont("DVB", 8.5)
c.drawString(44 + c.stringWidth(f"Regenwasserabfluss  Qr = r · Σ(A · Cs) / 10.000 = {R52} · {n(summe_ac,1)} / 10.000 = ", "DV", 8.5), y, f"{n(qr,2)} l/s"); y -= 14
c.setFont("DV", 8.5)
c.drawString(44, y, f"Abflusswirksame Fläche {n(summe_a,0)} m² < 800 m²: Überflutungsnachweis nach DIN 1986-100 nicht erforderlich,"); y -= 12
c.drawString(44, y, "sofern die Kommune nichts anderes fordert. Gewählt: RW-Grundleitung DN 125, Gefälle 1 %."); y -= 30

c.setFont("DVB", 10); c.drawString(44, y, "2  Schmutzwasser: Anschlusswerte"); y -= 20
zeilen, sdu, maxdu = [], 0, 0
for name, anz, du in DU:
    zeilen.append((name, str(anz), n(du, 1), n(anz * du, 1))); sdu += anz * du; maxdu = max(maxdu, du)
zeilen.append(("Summe ΣDU", "", "", n(sdu, 1)))
y = tabelle(c, 44, y, [("Entwässerungsgegenstand", 230, "l"), ("Anzahl", 90, "r"), ("DU [l/s]", 70, "r"), ("Σ DU", 110, "r")], zeilen, True) - 8
qww = K * math.sqrt(sdu)
c.setFont("DV", 8.5)
c.drawString(44, y, f"Schmutzwasserabfluss  Qww = K · √ΣDU = {n(K,1)} · √{n(sdu,1)} = {n(qww,2)} l/s   (K = 0,5 Wohngebäude)"); y -= 14
c.drawString(44, y, f"Kleiner als der größte Einzelanschluss (WC {n(maxdu,1)} l/s), daher maßgebend: "); c.setFont("DVB", 8.5)
c.drawString(44 + c.stringWidth(f"Kleiner als der größte Einzelanschluss (WC {n(maxdu,1)} l/s), daher maßgebend: ", "DV", 8.5), y, f"Qww = {n(max(qww,maxdu),1)} l/s"); y -= 14
c.setFont("DV", 8.5)
c.drawString(44, y, "Gewählt: SW-Grundleitung DN 150, Gefälle 2 %, Kontrollschacht DN 1000 an der Grundstücksgrenze."); y -= 30

c.setFont("DVB", 10); c.drawString(44, y, "3  Im vollständigen Antrag zusätzlich"); y -= 16
c.setFont("DV", 8.5)
for t in ["Grundrisse und Schnitt mit allen Entwässerungsgegenständen, Fall- und Grundleitungen, Höhen",
          "Bemessung der Leitungen je Strang, Lüftung, Reinigungsöffnungen",
          "bei Versickerung: Nachweis nach DWA-A 138 mit kf-Wert aus dem Bodengutachten",
          "bei Drosselvorgabe: Rückhaltevolumen, ab 800 m² Überflutungsnachweis",
          "Formulare und Erklärungen der Kommune, unterschriftsreif"]:
    c.drawString(52, y, "–  " + t); y -= 13
c.showPage(); c.save()
print("geschrieben:", os.path.normpath(ZIEL))
