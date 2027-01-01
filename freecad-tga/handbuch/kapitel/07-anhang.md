# Alle Tasten {teil="Anhang"}

| Taste | Wirkung |
|---|---|
| Linksklick | auswählen oder Punkt setzen |
| Linke Maustaste halten und ziehen | Leitung oder Gegenstand verschieben |
| Rechtsklick, [[Eingabe]] | Werkzeug abschließen |
| [[Esc]] | abbrechen |
| [[Rückschritt]] | letzten Punkt wegnehmen |
| Zahl, dann [[Eingabe]] | Länge oder Abstand in Metern |
| [[Tab]] | Knick wechseln, nächster Vorschlag beim Verlegen |
| [[Umschalt]] halten | freier Winkel |
| [[Umschalt]] antippen | nächster Vorschlag beim Verlegen |
| [[Umschalt]] + [[Tab]] | voriger Vorschlag |
| [[Strg]] beim Auswählen | mehrere Teile wählen |
| [[Strg]] beim Verschieben | von Anschlüssen lösen |
| [[Leertaste]] | Gegenstand oder Schacht drehen |
| [[S]] | Gegenstand spiegeln, während er am Zeiger hängt |
| [[F3]] | Objektfang aus und ein |
| [[Bild auf]], [[Bild ab]] | Geschoss höher, tiefer |
| [[Tab]] | nächstes Teil an derselben Stelle auswählen |
| [[Entf]] | löschen |
| [[Strg]] + [[Z]], [[Strg]] + [[Y]] | rückgängig, wiederholen |
| [[Strg]] + [[S]] | speichern |
| [[V]], dann [[F]] | alles zeigen |
| [[Strg]] + [[Umschalt]] + [[C]] | Chat öffnen |
| [[Strg]] + [[Umschalt]] + [[M]] | im Chat sprechen (nur Windows) |
| Mausrad | zoomen |
| mittlere Maustaste | verschieben |
| [[Umschalt]] + rechte Maustaste | in 3D drehen |

# Problem und Abhilfe

::: fehler
Ein Fenster bleibt leer oder zeigt „keine Verbindung zu FreeCAD“
: Die Fenster gehören zu FreeCAD und brauchen es. Fenster schließen, in FreeCAD ein Projekt öffnen und das Fenster neu öffnen.

Ein Klick macht nicht, was ich will
: Meist läuft noch ein anderes Werkzeug. [[Esc]] drücken und den Hinweis oben in der Tafel lesen.

Die Zeichentafel ist weg
: Leiste „Bearbeiten“, {{icon: tafel}} „Zeichentafel“.

Die Leisten fehlen
: Oben als Arbeitsbereich „TGA“ wählen. Links im Fenster „TGA Werkzeuge“ stehen dieselben Knöpfe. Lieber als Leiste: dort unten „Wieder als Leiste oben“. Fehlt dann eine einzelne: Rechtsklick in den Leistenbereich und sie anhaken.

Es ist alles weiß
: [[V]] und [[F]] drücken. Ist immer noch nichts da, das richtige Geschoss wählen.

Leitungen aus einem anderen Geschoss scheinen zu fehlen
: Im Grundriss siehst du immer nur ein Geschoss. In 3D siehst du alle.

Nach „Neu verlegen“ sind meine Handleitungen noch da und stören
: Das ist Absicht. Von Hand Gezeichnetes löschst du selbst.

Ein älteres Projekt zeigt Heizungsleitungen neben dem Heizkörper
: Die Anschlüsse sitzen in neueren Fassungen anders. Einmal neu verlegen oder die Enden auf die Anschlüsse ziehen.

Etwas ist kaputtgegangen
: [[Strg]] + [[Z]], so oft wie nötig. FreeCAD legt außerdem beim Speichern Sicherungen mit der Endung `.FCBak` neben die Datei.
:::

# Alle Gegenstände

Diese Teile stehen in der Tafel im Reiter „Gegenstände“ bereit.

{{katalog}}

# Grenzen und ungeprüfte Werte

## Noch nicht mit Normen abgeglichen {{u}}

- Nennweiten für Abwasser, Regenwasser, Trinkwasser, Zirkulation und Heizung
- Auslegung der Fußbodenheizung und Leistung der Heizkörper
- Regeln beim Verlegen: Abstände, Gefälle, längste Anschlussleitung, Höhen
- Größe von Schächten, Durchbrüchen und Schlitzen, dazu die Tabelle, welche Schlitze ohne Statiker gehen
- Dicke der Dämmung und die Hinweise „Baustelle“ in der Prüfung
- Vorgaben bei „Ganzes Haus“, etwa Heizlast je Quadratmeter, Speicher und Kanaltiefe
- Bewegungsflächen beim automatischen Setzen
- Hinweise und vorgeschlagene Armaturen in den Schemas

## Prüft das Programm nicht

- Brandschutz und Schallschutz
- Statik. Zu Schlitzen gibt es nur eine ungeprüfte Auskunft, zu Durchbrüchen keine
- ob Formstücke im engen Raum wirklich montierbar sind

## Geht noch nicht

- Dachflächen, Geräte, Armaturen und Lüftungskanäle aus einer IFC- oder Revit-Datei übernehmen
- Rohrschlangen der Fußbodenheizung von Hand ziehen, das geht nur über den Chat
- Pumpe und Ventile der Zirkulation im Grundriss automatisch setzen
- Halterungen, Positionsnummern und Sägelisten

## Noch nicht ausprobiert

- GAEB-Dateien in einem Ausschreibungsprogramm
- ausgegebene IFC-Dateien in Revit
- Dateien aus Revit 2015 bis 2018 und 2021, IFC-Dateien aus mh-software
- Rohre aus einer deutschen Revit-Datei. Geprüft ist es mit zwei englischen Beispielen von Autodesk
- echte KI beim Verlegen in 3D, beim Verbinden, bei „Ganzes Haus“ und mit einem Wunschtext
- echte KI an alten oder schlecht lesbaren Scans
- echte KI über den Zugangscode für Büros
- Sprechen mit einem echten Mikrofon

# Stichwörter

{{register}}
