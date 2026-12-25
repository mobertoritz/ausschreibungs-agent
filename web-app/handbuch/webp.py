"""Macht aus den Rohbildern (.roh/*.png) kleine .webp-Dateien in bilder/."""
from pathlib import Path
from PIL import Image

hier = Path(__file__).parent
(hier / "bilder").mkdir(exist_ok=True)
for f in sorted((hier / ".roh").glob("*.png")):
    if not f.name.startswith("fehler-"):
        Image.open(f).convert("RGB").save(hier / "bilder" / (f.stem + ".webp"), quality=82, method=4)
        f.unlink()
