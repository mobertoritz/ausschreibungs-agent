# Handbuch zum TGA-CAD

Aus diesen Dateien entsteht das Handbuch als PDF.

| Was | Wo |
|---|---|
| Texte | `kapitel/*.md` |
| Stichwörter | `stichwoerter.txt` |
| Aussehen | `handbuch.css` |
| Bilder | `bilder/` (werden automatisch gemacht, nicht von Hand ändern) |
| Schritte zum Nachklicken | `szenen/*.mjs` |

## Text ändern
1. Datei in `kapitel/` ändern. Die besonderen Zeichen (Bilder, Tasten, Symbole) sind oben in `bauen.py` erklärt.
2. PDF bauen: `python3 bauen.py TGA-CAD-Handbuch.pdf`
   Einmalig vorher: `pip install markdown weasyprint pillow`

Fehlt ein Bild, ein Symbol oder ein Kapitel, auf das verwiesen wird, bricht der Bau ab und nennt die Stelle.

## Bilder erneuern
Hat sich das Programm geändert, macht das Skript alle Bilder neu. Dabei klickt es jede Anleitung in FreeCAD nach und meldet, wenn ein Schritt nicht mehr stimmt.

- alles: `./bilder.sh` (rund 10 Minuten, Linux)
- nur einen Teil: `./bilder.sh 01 02` (Nummern aus `szenen/`; 01 zuerst, die anderen bauen darauf auf)

Die Heizlasten und Namen im Beispiel sind frei erfunden.
