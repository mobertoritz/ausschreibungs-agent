"""Baut favicon.ico (16/32/48) aus den PNGs von bimundcad-bilder.js."""
import sys, os
from PIL import Image
z = sys.argv[1]
bilder = [Image.open(os.path.join(z, f"assets/icons/icon-{g}.png")).convert("RGBA") for g in (48, 32, 16)]
bilder[0].save(os.path.join(z, "favicon.ico"), sizes=[(48, 48), (32, 32), (16, 16)], append_images=bilder[1:])
