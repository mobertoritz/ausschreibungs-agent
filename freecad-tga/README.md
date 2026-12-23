# TGA für FreeCAD

Kleines TGA-CAD für Entwässerung, Trinkwasser und Heizung. Grundlage ist das freie Programm
[FreeCAD](https://www.freecad.org) (Version 26.3). FreeCAD selbst bleibt unverändert, dieser Ordner ist nur eine Erweiterung.
So lassen sich neue FreeCAD-Versionen einfach übernehmen.

## Einrichten (Windows)
1. FreeCAD 26.3 von der [offiziellen Seite](https://github.com/FreeCAD/FreeCAD/releases/tag/26.3) installieren.
2. In diesem Ordner `npm ci && node bauen.mjs --paket` ausführen. Danach liegt `dist/TGA.zip` bereit.
3. In FreeCAD unter „Makro → Makros“ den angezeigten Benutzerordner öffnen und daneben in den Ordner `Mod` entpacken,
   sodass es dort `Mod/TGA/InitGui.py` gibt.
4. FreeCAD neu starten und oben in der Auswahl „TGA“ wählen. Beim nächsten Start ist die Oberfläche auf Deutsch.

## Bedienen
- **Beispielhaus öffnen** zeigt ein Einfamilienhaus mit zwei Geschossen zum Ausprobieren.
- Rechts in der Tafel ein Medium wählen und im Plan klicken. Rechtsklick beendet, Esc bricht ab.
  Beim Zeichnen eine Länge eintippen und mit Eingabe bestätigen.
- **Gegenstände** (WC, Waschtisch, Heizkörper …) drehen sich an der Wand von selbst richtig.
- **Steigstrang setzen** fragt, was der Strang in den anderen Geschossen macht, und legt ihn dort gleich mit an.
- **Layer**: ein- und ausschalten, Farbe, Linienstärke, Druck. **Geschosse**: anlegen, Höhe ändern, wechseln (Bild auf / Bild ab).
- Element anklicken, dann verschieben, drehen, kopieren oder Punkte ziehen. Angeschlossene Leitungen kommen mit.
- Oben: automatisch beschriften, Maßketten, DXF für AutoCAD, PDF-Plan mit Plankopf und Legende, 3D-Ansicht.
- Gespeichert wird wie in FreeCAD üblich mit Strg+S als `.FCStd`.

## Aufbau und Prüfen
Wie Daten, Rechenteile und Fenster zusammenhängen, steht in [web-app/CAD.md](../web-app/CAD.md).
Geprüft wird mit `test/freecad.sh pruefen`, `zeichnen` und `durchlauf` (lädt FreeCAD beim ersten Mal selbst herunter).

FreeCAD steht unter der LGPL-2.1. Die Erweiterung enthält keinen Code aus FreeCAD.
