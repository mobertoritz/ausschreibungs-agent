# TGA-CAD: Aufbau und Datenmodell

CAD für Entwässerung, Trinkwasser und Heizung. Grundlage ist **FreeCAD 26.3**. Unsere Teile stecken in einer Erweiterung (Ordner `freecad-tga/`), FreeCAD selbst bleibt unverändert und kann jederzeit aktualisiert werden.

## Warum FreeCAD (Vergleich vom 23.12.2026)

| Programm | Dafür | Dagegen |
|---|---|---|
| **FreeCAD 26.3 (gewählt)** | Layer, Bemaßung, Geschosse, Wände, DXF/PDF/IFC vorhanden; eigene Zeichenwerkzeuge und Fenster möglich; 200 Rohrstränge in rund 2,5 s | Oberfläche unruhig, deshalb eigener Arbeitsbereich „TGA“ |
| SolidCraft 0.70 | sehr viele Mitwirkende, moderne Oberfläche | für Maschinenteile: keine Layer oder Geschosse gefunden, keine eigenen Mauswerkzeuge; 98 Rohrstränge in rund 13 s, 2 von 100 mit Fehler |
| mlightcad/cad-viewer, Open CAD Studio | gutes 2D | fast nur ein Entwickler bzw. Lizenz GPL |

## Aufteilung

- `web-app/public/cad/*.js`: Datenmodell und Rechenkerne, reines JavaScript, läuft im Browser, in Tests und in FreeCAD.
- `freecad-tga/tga/dokument.py`: Projekt ↔ FreeCAD-Dokument. Jedes Element ist ein FreeCAD-Objekt, sein Feld `Daten` (JSON) ist maßgebend. Dadurch gelten Speichern und Rückgängig von FreeCAD.
- `freecad-tga/tga/ansicht.py`, `form.py`: Planbild (aus `szene.js`) und 3D-Körper.
- `freecad-tga/tga/kern.py`: ruft die JavaScript-Kerne aus Python auf: `kern.ruf("modell", "netz", projekt)`.
- `freecad-tga/tga/server.py`, `bruecke.py`: kleiner Server nur auf 127.0.0.1, liefert die Fenster aus und nimmt ihre Änderungen an.
- `freecad-tga/seiten/`: Rahmen der Fenster und das Objekt `cad`.

## Starten und prüfen (Container ohne Bildschirm)

```sh
freecad-tga/test/freecad.sh pruefen                 # Projekt ↔ Dokument, Rückgängig, Speichern, Laden
freecad-tga/test/freecad.sh fenster berechnen &     # Beispielhaus in FreeCAD, Adresse steht in /tmp/tga-adressen.txt
freecad-tga/test/freecad.sh skript mein.py          # eigenes Skript in FreeCAD mit Oberfläche
node freecad-tga/bauen.mjs --paket                  # dist/TGA.zip für den PC
```

Beim ersten Mal wird FreeCAD geladen (rund 1 GB). Die Adresse aus der Datei mit Playwright öffnen, dort läuft das Fenster gegen das echte FreeCAD. Bild der Zeichnung: Datei `/tmp/tga-foto` anlegen, kurz darauf liegt `/tmp/tga-foto.png` da. Mit `cad.datei` Gespeichertes landet dabei in `/tmp/tga-ausgabe/`.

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
// erg = { neu, entfernt, fehler: [{ medium, el, els, text }], hinweise: [{ medium, el, els?, text }], bilanz: { sw: { angeschlossen, laenge, boegen } } }
cad.aendern("Leitungen verlegt", (p) => anwenden(p, erg));                                       // ein Schritt Rückgängig
const mitKi = await verlegenMitKi(projekt, { geschoss, modus, hinweis }, (text) => cad.holen("/cad/routing-ki", "POST", { text }));
cad.aendern("Gegenstände gesetzt", (p) => p.elemente.push(...platzieren(p, { geschoss }).neu));
```

- **Frei oder in Bereichen:** Bei `bereiche` laufen Leitungen nur in `bereich`-Elementen mit `art: "trasse"` (und im Schacht), dazu kommt der kurze Stich zum Anschluss. Sperrflächen (`sperre`) gelten immer. `medien` am Bereich begrenzt ihn auf einzelne Medien.
- **Regeln:** `projekt.einstellungen.routing = { abwasser: { … }, trinkwasser: { … }, heizung: { … } }`, fehlende Werte kommen aus `REGELN`. Neue Regel: ein Eintrag in `REGELN`, dann in `kostenAn()` (Preis je Meter an einer Stelle) oder `kante()` (Preis je Strecke) auswerten. Das Einstellungsfenster baut sich aus `REGELN` auf.
- **Von Hand ändern:** Automatische Leitungen tragen `auto: { lauf, spur }`. Weicht die Leitung von `spur` ab, gilt sie als von Hand geändert und bleibt beim nächsten Verlegen stehen (außer mit `alles: true`).
- **Steigstränge:** `straengeSetzen(p, { geschoss })` plant immer das ganze Haus: jeder Strang bis zur Quelle bzw. zum Kanal, `straengeAnwenden(p, erg)` übernimmt neue Stränge und angepasste Pfeile. Leeres Ergebnis = nichts fehlt.
- **Wände:** werden nur gekreuzt, Leitungen laufen nie darin entlang. Zum Kanalanschluss draußen geht es auch bei „Außenwände tabu“ einmal gerade hinaus, davor läuft das Abwasser drinnen zusammen.
- **Ziele:** Steigstränge, Kanalanschluss und Quellen (Hausanschluss, Speicher, Wärmeerzeuger). Steht eine Quelle im Geschoss, werden die Stränge von dort versorgt.
- **KI:** Hinaus gehen nur Geometrie, Raum- und Gegenstandsnamen, Regeln und der eigene Hinweis. Ein Plan, der schlechter anschließt oder die Länge mehr als verdoppelt, wird verworfen. Der echte Aufruf ist noch nicht getestet (Schlüssel fehlt), geprüft ist er mit nachgestellten Antworten.
- **Grenzen:** nur 2D und nur ein Geschoss je Lauf; keine Prüfung von Deckenbalken oder Statik; Zahlen in den Regeln sind Erfahrungswerte und nicht mit der Norm abgeglichen.

## Erweiterungen (eigenes Fenster in FreeCAD)

Eintragen in `public/cad/erweiterungen.js` unter der eigenen Überschrift, mehr ist nicht nötig. FreeCAD macht daraus einen Knopf und öffnet das Fenster als Seite.

```js
ERWEITERUNGEN.push({ id: "berechnen", name: "Berechnen", titel: "Netz berechnen", datei: "/cad/berechnen.js", groesse: [560, 860] });
```

Symbol: `freecad-tga/bilder/x_<id>.svg` (sonst ein allgemeines). Das Modul exportiert `oeffnen(cad)`:

| | |
|---|---|
| `cad.projekt`, `cad.geschoss`, `cad.auswahl` | sofort lesbar: Projekt, Id des sichtbaren Geschosses, Menge (Set) gewählter Element-Ids |
| `cad.aendern(titel, (projekt) => { … })` | wirkt im Fenster sofort, in FreeCAD als ein Schritt Rückgängig. Promise mit dem Rückgabewert der Funktion. Wurde inzwischen gezeichnet, läuft die Funktion auf dem neuen Stand noch einmal, sie darf also nichts außerhalb des Projekts ändern |
| `cad.seite(html, binden)` | Inhalt des Fensters, `binden(element)` |
| `cad.dialog(html, binden)` | Fenster darüber, `binden(hintergrund)`, `hintergrund.remove()` schließt, Knopf mit `id="zu"` auch |
| `cad.meldung(text)` | kurze Meldung |
| `cad.zeigen(ids)`, `cad.geschossWaehlen(id)` | in der Zeichnung wählen und ins Bild holen, Geschoss wechseln |
| `await cad.werkzeug("bereich", { art, medien })` | lässt in FreeCAD zeichnen, liefert die neue Id oder `null` |
| `await cad.geschossUebernehmen(g, { geschoss? })` | eingelesenes Geschoss einfügen, liefert dessen Id |
| `await cad.hintergrundSetzen({ art, name, geschoss, p, breite, hoehe }, inhalt)` | Grundriss hinterlegen (Blob oder Objekt), wird in die FreeCAD-Datei eingebettet; lesen mit `cad.hintergrundLaden(id)` |
| `await cad.datei(name, inhalt)` | fragt nach dem Speicherort (Text, Blob oder Bytes), liefert den Pfad oder `null` |
| `await cad.holen(pfad, methode, daten)` | Auftragsmanager, z. B. `/heizlast`. Auch `fetch("/api/…")` geht, dann mit Kopf `X-TGA` |
| `cad.bei("projekt" \| "auswahl" \| "geschoss", fn)` | läuft bei Änderungen in FreeCAD |
| `cad.speichern()` | FreeCAD-Datei speichern |

Ausgeliefert werden `/cad/`, `/style.css`, `/heizlast-kern/heizflaechen.js`, `/cad-kern/pdf.js`, `/cad-bausteine/`. Nichts aus dem Internet laden.
