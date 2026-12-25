"""Setzt Nummern auf ein Bild, schneidet es zu und speichert es klein ab: marken.py <von> <nach> <JSON>"""
import json, os, sys
from PIL import Image, ImageDraw, ImageFont

FARBE = (200, 40, 30)
von, nach, o = sys.argv[1], sys.argv[2], json.loads(sys.argv[3])
b = Image.open(von).convert("RGB")
f = o.get("faktor") or 1
r = round(11 * f)
schrift = next((ImageFont.truetype(p, round(14 * f)) for p in ("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf") if os.path.exists(p)), ImageFont.load_default())
m = ImageDraw.Draw(b)
for i, (x, y) in enumerate(o.get("marken") or [], 1):
    x, y = max(r + 1, min(b.width - r - 2, x)), max(r + 1, min(b.height - r - 2, y))
    m.ellipse((x - r - f, y - r - f, x + r + f, y + r + f), fill="white")
    m.ellipse((x - r, y - r, x + r, y + r), fill=FARBE)
    m.text((x, y), str(i), fill="white", font=schrift, anchor="mm")
if o.get("ausschnitt"):
    x, y, w, h = o["ausschnitt"]
    b = b.crop((x, y, min(b.width, x + w), min(b.height, y + h)))
if b.width > 1800:
    b = b.resize((1800, round(b.height * 1800 / b.width)), Image.LANCZOS)
b.save(nach, lossless=True, quality=60, method=4)
