# TGA-CAD: Aufbau und Datenmodell

Kleines 2D-CAD für Entwässerung, Trinkwasser und Heizung im Auftragsmanager. Die Daten sind so abgelegt, dass Gebäude und Leitungen später auch in 3D gezeigt werden können.

## Warum so gebaut (Kurzfassung der Recherche, 23.12.2026)

| Weg | Dafür | Dagegen |
|---|---|---|
| **Eigene Zeichenfläche im Browser (gewählt)** | passt in die App ohne Bau-Schritt, läuft auf PC und Handy, TGA-Logik (Netz, Stränge, Anschlüsse) steht im Mittelpunkt | Grundfunktionen selbst bauen |
| mlightcad/cad-viewer (MIT) | liest DXF/DWG, viele CAD-Befehle | eigene Vue-Oberfläche, kennt keine Netze oder Gegenstände, der freie DWG-Leser LibreDWG steht unter GPL |
| FreeCAD (LGPL) auf einem Server | stark in 3D und IFC | braucht einen eigenen Server, keine flüssige 2D-Zeichnung im Browser |
| Chili3D (AGPL), JSketcher | 3D im Browser | Lizenz bzw. Ausrichtung auf Volumenkörper |

Von LINEAR für AutoCAD übernommen: Gegenstände aus einem Fenster setzen, Leitung bekommt Layer/Farbe/Dimension aus dem Medium, automatische Beschriftung, Berechnung trägt Dimensionen in die Zeichnung ein, Schema aus dem Netz.

## Dateien

- `public/cad/modell.js`: Datenmodell, Prüfung, Netz (`netz()`), Übernahme eines eingelesenen Geschosses. Läuft auch im Worker und in Tests.
- `public/cad/katalog.js`: Gegenstände mit Symbol, Anschlusspunkten und Vorgabewerten.
- `public/cad/erweiterungen.js`: Knöpfe weiterer Bereiche (Einlesen, Berechnen, Routing, Schema).

## Grundregeln

- Meter, x nach rechts, y nach oben, Winkel in Grad gegen den Uhrzeigersinn.
- Punkt = `[x, y]` oder `[x, y, z]`, z ab Fußboden des Geschosses. Höhe im Gebäude: `hoeheAbs(projekt, element, punkt)`.
- **Verbunden ist, was sich berührt** (1 cm) und zum Medium passt. Keine gespeicherten Verweise auf Nachbarn. `netz(projekt, { medien })` liefert Knoten, Teilstrecken und offene Enden über alle Geschosse.
- Unbekannte Zusatzfelder an Elementen bleiben beim Speichern erhalten.

## Projekt

```js
{ format: "tga-cad", version: 1, name, massstab: 50, plankopf: { bauvorhaben, bauherr, plan, nummer, datum },
  geschosse: [{ id, name, kurz, z, hoehe }],           // z = Oberkante Fußboden über ±0, hoehe = Geschosshöhe
  layer: [{ id, name, farbe, aci, staerke, linie, gewerk, sichtbar, gesperrt, drucken }],
  hintergrund: [{ id, geschoss, art: "bild"|"vektor", name, datei, p: [x, y], breite, hoehe, drehung, deckkraft, sichtbar }],
  elemente: [ … ], einstellungen: {} }
```

`hintergrund.datei` verweist auf eine eigens gespeicherte Datei (`/api/cad/datei/…`). Bild: `p` ist die linke untere Ecke, `breite`/`hoehe` in Metern. Vektor: Inhalt ist JSON `{ layer: [Name…], linien: [[x1, y1, x2, y2, layerNr]…], texte: [{ x, y, h, text, winkel? }] }` in Metern; Linienenden werden gefangen.

## Elemente (gemeinsam: `id, typ, geschoss, layer`)

| typ | Felder |
|---|---|
| `wand` | `a, b` (Mittellinie), `dicke`, `hoehe?`, `art: "aussen"/"innen"`, `unsicher?` |
| `oeffnung` | `wand` (Id), `art: "fenster"/"tuer"`, `abstand` (Mitte ab `a`), `breite, hoehe, bruestung` |
| `raum` | `umriss: [[x,y]…]`, `name, nr, nutzung, temperatur` (°C), `heizlast` (W), `heizflaeche: { art: ""/"fbh"/"heizkoerper", vorlauf, ruecklauf, … }`, `beheizt?`, `hoehe?` |
| `gegenstand` | `art` (Schlüssel im Katalog), `p, drehung, spiegel, breite?`, `werte: { du, vr_k, vr_w, leistung, … }` (je Gegenstand änderbar), `anschluesse?` (überschreibt Katalog) |
| `leitung` | `medium`, `punkte`, `z`, `dn`, `dnFest?` (von Hand festgelegt), `gefaelle?` (%), `material?`, `abschnitte?` (Rechenergebnis) |
| `strang` | `medium`, `p`, `strang` (gleicher Schlüssel in allen Geschossen, z. B. „SW 1“), `pfeil`, `dn`, `dnFest?`, `dnBerechnet?`, `berechnet?` |
| `text` | `p`, `text` oder `vorlage` + `bezug` (Element-Id, Text aktualisiert sich), `hoehe` (mm), `drehung`, `ziel?` (Hinweislinie), `rahmen?` |
| `mass` | `punkte`, `lage` (Punkt auf der Maßlinie), `winkel`, `hoehe` (mm) |
| `linie` | `punkte`, `geschlossen` |
| `bereich` | `umriss`, `art: "trasse"/"sperre"/"schacht"`, `medien: []` (leer = alle) |

Medien: `sw, rw, mw, lu, twk, tww, twz, hvl, hrl` (`MEDIEN`). Heizkörper und Verteiler gehören zu dem Raum, in dem sie liegen: `raumBei(projekt, geschossId, punkt)`.

Pfeilarten der Stränge (`PFEILE`): `start_auf, start_ab, ende_von_unten, ende_von_oben, durch_auf, durch_ab, ab_lueftung, ende_lueftung, durch_lueftung`. Jede sagt, was nach oben und unten weitergeht und wohin es fließt.

## Netz und Berechnung

```js
const n = netz(projekt, { medien: ["twk"] });
// n.knoten [{ id, p:[x,y,zAbs], geschoss, art, grad, an:[{ el, anschluss }] }]
// n.kanten [{ id, el, medium, dn, von, nach, laenge, s0, s1 }]   Teilstrecken zwischen zwei Knoten, Stränge mit `strang`
// n.netze  zusammenhängende Teile, n.offen lose Enden
abschnitteSetzen(projekt, n, { t0: { dn: 20, durchfluss: 0.42, geschwindigkeit: 1.3, druck: 5.1, text: "" }, … });
```

Damit steht das Ergebnis je Teilstrecke in `leitung.abschnitte = [{ von, bis, dn, … }]` (Meter ab Leitungsanfang) bzw. am Strang in `dnBerechnet`/`berechnet`. `dnBei(leitung, s)` liefert die gültige Dimension, `dnFest` hat Vorrang. Wird die Leitung danach geändert, verwirft die Zeichenfläche die alten Abschnitte.

## Erweiterungen

Knopf eintragen in `public/cad/erweiterungen.js` unter der eigenen Überschrift:

```js
ERWEITERUNGEN.push({ id: "berechnen", name: "Berechnen", titel: "Netz berechnen", datei: "/cad/berechnen.js" });
```

Das Modul exportiert `oeffnen(cad)`:

| | |
|---|---|
| `cad.projekt` | das Projekt (nur lesen, Änderungen über `aendern`) |
| `cad.geschoss`, `cad.auswahl` | Id des sichtbaren Geschosses, Menge (Set) gewählter Element-Ids |
| `cad.aendern(titel, (projekt) => { … })` | ändern mit einem Schritt Rückgängig, zeichnet neu und speichert |
| `cad.geschossUebernehmen(g, { geschoss? })` | eingelesenes Geschoss einfügen (Format siehe `modell.js`), Rückgängig inklusive |
| `cad.hintergrundSetzen({ art, name, geschoss, p, breite, hoehe }, inhalt)` | Hintergrund speichern und anzeigen; `inhalt` = Blob (Bild) oder Objekt (Vektor); liefert ein Promise |
| `cad.zeigen(ids)` | Elemente wählen und ins Bild holen |
| `cad.meldung(text)`, `cad.dialog(html, binden)` | kurze Meldung, Fenster |
| `cad.speichern()` | sofort speichern (Promise) |

## Schema (Strangschema Abwasser)

Entsteht aus dem Grundriss (`schemaAusProjekt(projekt)`, nutzt `netz()`) oder direkt (`neuesSchema`, `strangSetzen`, `gegenstandSetzen`, `kanalSetzen`). Gespeichert unter `projekt.einstellungen.schemaAbwasser`. Der Kern braucht keinen Browser:

| Datei | Aufgabe |
|---|---|
| `public/cad/schema-modell.js` | Daten, Ableitung aus dem Grundriss, Bearbeiten, Prüfen (Kanal fehlt, Rückstau, Entlüftung), Übergabe an die Rechnung |
| `public/cad/schema-bild.js` | ordnet alles an und liefert Linien, Kreise und Texte in mm; daraus SVG |
| `public/cad/schema-ausgabe.js` | dieselben Zeichenteile an `ausgabe.js`: DXF (mm) und PDF mit Plankopf |
| `public/cad/schema.js`, `schema.css` | Fenster `oeffnen(cad)`; braucht nur `cad.projekt`, `cad.aendern`, `cad.zeigen` |

- Das Schema ist ein Baum zum Kanal hin. Eine Kette ist eine liegende Leitung: Teil 0 liegt am weitesten weg, das letzte mündet zuerst. Teile: `gegenstand`, `zweig` (Abzweig mit eigener Kette), `strang` (mit `anschluesse` je Geschoss und Seite).
- Dimensionen kommen nur aus `rechnen/abwasser.js` und werden nie gespeichert, außer `dnFest` (von Hand festgelegt).
- `stempel` merkt sich den Stand des Grundrisses. Weicht er ab, bietet das Fenster „Schema neu erzeugen“ an.
- Regenwasser: Regenstränge haben `medium: "rw"`. Getrennt fließen sie in ein Teil mit `ende: "regen"`, als Mischwasser (`schema.misch`) in die Grundleitung zum Kanal. Dach- und Hofabläufe brauchen eine Fläche. `schema.regen_r` ist die Regenspende, sonst gilt der angenommene Startwert.
- Nebenlüftungen, Notüberläufe und Druckleitungen hinter Hebeanlagen werden nicht bemessen.

## Rechenkern (`public/cad/rechnen/`)

Läuft ohne Oberfläche und ohne Browser. Abwasser, Regenwasser, Trinkwasser, Zirkulation, Heizung und Fußbodenheizung kennen die Zeichnung nicht, sie bekommen ein einfaches Leitungsnetz. Nur `netz-cad.js` hängt am Datenmodell oben; bei einer anderen CAD-Grundlage wird allein diese Datei ausgetauscht.

| Datei | Inhalt |
|---|---|
| `werte.js` | alle Startwerte mit Quellen. Eigene Werte-Datei: `werteMischen()`, `werteFehler()` |
| `abwasser.js` | `abwasserRechnen(teile, { k, werte })`, Baum zum Kanal: Schmutz-, Regen- und Mischwasser |
| `trinkwasser.js` | `trinkwasserRechnen({ kalt, warm }, …)`: Spitzendurchfluss, Dimension, Druck bis zu jeder Entnahmestelle |
| `zirkulation.js` | `zirkulationRechnen({ warm, zirkulation, verbindungen }, …)`: Wärmeverlust, Wassermenge je Ast, Dimension, Pumpe, Drosselung |
| `heizung.js` | `heizungRechnen({ vorlauf, ruecklauf }, …)`: Dimension, Pumpe, Abgleich |
| `fussboden.js` | `fbhRaum(raum, …)`: Verlegeabstand, Heizkreise, Durchfluss, fehlende Leistung |
| `netz-cad.js` | `berechne(projekt, { werte, hf })` und `eintragen(projekt, ergebnis)` |
| `hydraulik.js`, `netz.js` | Rohrreibung, teilgefüllte Rohre, Leitungsnetz als Baum mit Fehlermeldungen |

**Noch nicht mit der Norm geprüft.** Die Werte stammen aus freien Fachquellen (Liste `QUELLEN` in `werte.js`). Normwerte kommen nie ins Repo, sondern in eine private Werte-Datei, die über die Startwerte gelegt wird. Erst was dort unter `_geprueft` steht, gilt als geprüft.

Nachgerechnet in `test/cad-rechnen.test.mjs`:

- Abwasser: drei Beispiele aus SBZ Monteur 9/2008, Abflussvermögen nach Geberit
- Trinkwasser: Beispiele von KSB und SHK Profi, Druckverlust von Hand
- Zirkulation: Gesamtmenge und Aufteilung an vier Abzweigen nach dem Beispiel aus SBZ 15/2002 (Abweichung unter 1 %). Rohrwahl, Pumpendruck und Drosselung haben noch keinen fremden Vergleichswert.
- Regenwasser: Abflussvermögen von Fall- und liegenden Leitungen nach Tabellen von Sita
- Heizung: Druckverlusttabelle von Geberit, Beispiel aus SBZ Monteur
- Fußbodenheizung: eigene Gegenrechnung mit einem zweiten Verfahren (Abweichung unter 0,5 %) sowie Tabellen von Uponor und TECE. Dort ist die gerechnete Wärmeabgabe meist kleiner, um bis zu 10 %.

Annahmen, die auffallen können:

- Trinkwasser: Bei mehreren Nutzungseinheiten zählt die Formel alle Entnahmestellen (sichere Seite). SHK Profi rechnet mit der kleineren Summe (`summe_je_einheit_begrenzt`).
- Der Versorgungsdruck ist mit 4,0 bar angenommen, Zähler, Filter und Speicher sind pauschal angesetzt.
- Regenspende 300 l/(s·ha) ist nur ein Platzhalter. Der örtliche Wert (KOSTRA-DWD) kommt in `einstellungen.berechnung.regen_r`, der für den Notüberlauf in `regen_r_not`.
- Dach- und Hofabläufe brauchen `werte.flaeche` (m², Grundfläche), wahlweise `werte.c` (Abflussbeiwert) und `werte.r`. Ohne Fläche gibt es eine Fehlermeldung.
- Die Zirkulation muss auf der Warmwasserleitung enden (höchstens 2 cm daneben) und am Warmwasserspeicher beginnen.
- Nicht enthalten: Druckleitungen von Hebeanlagen, Ringnetze, Rückhaltung und Überflutungsnachweis.
