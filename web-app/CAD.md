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

## Leitungen automatisch verlegen

Die KI darf den Verlauf vorschlagen, gezeichnet und geprüft wird immer mit festem Code. Alles hier läuft ohne Oberfläche und braucht nur ein Projekt im Format von `modell.js`.

| Datei | Aufgabe |
|---|---|
| `public/cad/routing.js` | Wegsuche, Regeln (`REGELN`), Netz prüfen, Meldungen |
| `public/cad/routing-ki.js` | Kurztext für die KI bauen, Antwort prüfen, Rückfall auf die festen Regeln |
| `src/cad/routing-ki.js` | Claude-Aufruf (`POST /api/cad/routing-ki`, Secret `ANTHROPIC_API_KEY`), ein Aufruf je Klick |
| `public/cad/platzieren.js` | Gegenstände nach Raumname setzen, Steigstränge im Schacht aufreihen |
| `public/cad/verlegen.js` | Fenster: Verlegen, Gegenstände setzen, Einstellungen |
| `public/cad/beispiel-routing.js` | Beispielgrundriss mit Bad, WC und Küche |

```js
const erg = verlegen(projekt, { geschoss, modus: "frei" | "bereiche", medien?, nur?, regeln? });   // ändert nichts
// erg = { neu, entfernt, fehler: [{ medium, el, els, text }], hinweise: [{ medium, el, text }], bilanz: { sw: { angeschlossen, laenge, boegen } } }
cad.aendern("Leitungen verlegt", (p) => anwenden(p, erg));                                       // ein Schritt Rückgängig
const mitKi = await verlegenMitKi(projekt, { geschoss, modus, hinweis }, (text) => post("/api/cad/routing-ki", { text }));
cad.aendern("Gegenstände gesetzt", (p) => p.elemente.push(...platzieren(p, { geschoss }).neu));
```

- **Frei oder in Bereichen:** Bei `bereiche` laufen Leitungen nur in `bereich`-Elementen mit `art: "trasse"` (und im Schacht), dazu kommt der kurze Stich zum Anschluss. Sperrflächen (`sperre`) gelten immer. `medien` am Bereich begrenzt ihn auf einzelne Medien.
- **Regeln:** `projekt.einstellungen.routing = { abwasser: { … }, trinkwasser: { … }, heizung: { … } }`, fehlende Werte kommen aus `REGELN`. Neue Regel: ein Eintrag in `REGELN`, dann in `kostenAn()` (Preis je Meter an einer Stelle) oder `kante()` (Preis je Strecke) auswerten. Das Einstellungsfenster baut sich aus `REGELN` auf.
- **Von Hand ändern:** Automatische Leitungen tragen `auto: { lauf, spur }`. Weicht die Leitung von `spur` ab, gilt sie als von Hand geändert und bleibt beim nächsten Verlegen stehen (außer mit `alles: true`).
- **Ziele:** Steigstränge, Kanalanschluss und Quellen (Hausanschluss, Speicher, Wärmeerzeuger). Steht eine Quelle im Geschoss, werden die Stränge von dort versorgt.
- **KI:** Hinaus gehen nur Geometrie, Raum- und Gegenstandsnamen, Regeln und der eigene Hinweis. Ein Plan, der schlechter anschließt oder die Länge mehr als verdoppelt, wird verworfen. Der echte Aufruf ist noch nicht getestet (Schlüssel fehlt), geprüft ist er mit nachgestellten Antworten.
- **Grenzen:** nur 2D und nur ein Geschoss je Lauf; keine Prüfung von Deckenbalken oder Statik; Zahlen in den Regeln sind Erfahrungswerte und nicht mit der Norm abgeglichen.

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
