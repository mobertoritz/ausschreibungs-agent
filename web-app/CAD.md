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
- `freecad-tga/tga/server.py`, `bruecke.py`: kleiner Server nur auf 127.0.0.1, liefert die Fenster aus und nimmt ihre Änderungen an. Der Browser erlaubt nur 6 Verbindungen je Adresse, darum warten höchstens `LANG_WARTEN` Fenster dauerhaft auf Neues, die übrigen fragen in kurzen Abständen nach.
- `freecad-tga/seiten/`: Rahmen der Fenster und das Objekt `cad`.

## Starten und prüfen (Container ohne Bildschirm)

```sh
freecad-tga/test/freecad.sh pruefen                 # Projekt ↔ Dokument, Rückgängig, Speichern, Laden
freecad-tga/test/freecad.sh fenster berechnen &     # Beispielhaus in FreeCAD, Adresse steht in /tmp/tga-adressen.txt
freecad-tga/test/freecad.sh skript mein.py          # eigenes Skript in FreeCAD mit Oberfläche
node freecad-tga/bauen.mjs --paket                  # dist/TGA.zip für den PC
```

Beim ersten Mal wird FreeCAD geladen (rund 1 GB). Die Adresse aus der Datei mit Playwright öffnen, dort läuft das Fenster gegen das echte FreeCAD. Bild der Zeichnung: Datei `/tmp/tga-foto` anlegen, kurz darauf liegt `/tmp/tga-foto.png` da. Mit `cad.datei` Gespeichertes landet dabei in `/tmp/tga-ausgabe/`.

## Fassung für andere Büros

Ein Büro installiert FreeCAD und das Paket `dist/TGA-CAD-Buero.zip` (`node freecad-tga/bauen.mjs --buero`) und trägt unter „KI-Zugang“ seinen Code ein. Claude Code oder ein eigener Anthropic-Schlüssel sind nicht nötig.

- **Weg der KI:** Fenster → Erweiterung (`verbindung.py`) → `/api/cad-buero/…` (`src/cad-zugang.js`) → Claude. Der Schlüssel `ANTHROPIC_API_KEY` bleibt im Worker.
- **Der Code** (`tga1.<Adresse>.<Schlüssel>`) enthält die Serveradresse. Er öffnet nur die Wege in `BUERO_WEGE`. Ein neuer KI-Aufruf für Büros braucht einen Eintrag dort und in `KI` (`verbindung.py`). Der Test in `cad-zugang.test.mjs` erinnert daran.
- **Grenze** je Kalendermonat in US-Dollar. Vor jedem Aufruf wird ein Schätzpreis gebucht (`SCHAETZUNG`), danach der echte. Überzogen wird höchstens um den letzten Aufruf. Das Büro sieht nur Prozent.
- **Gespeichert** werden Zeit, Art und Preis eines Aufrufs, nie Plan, Frage oder Antwort.
- **`cad.buero`** ist in den Fenstern wahr, wenn die Büro-Fassung läuft (Datei `buero.txt`). Alles, was den Auftragsmanager braucht, wird dann nicht angezeigt. Eigene Rechenwerte liegen im FreeCAD-Profil.
- **Prüfen:** `freecad-tga/test/freecad.sh ki`. Zum Durchklicken: `node web-app/test/hilfe/ki-server.mjs` (echter Worker, Claude nachgestellt).
- Ungetestet: echter Claude-Aufruf, `TGA einrichten.cmd` und FreeCAD unter Windows.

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
  layouts: [{ id, name, geschoss, massstab, stil, format, ausrichtung, gewerke, ausschnitt, plan, masse, ergaenzen, inhalt, nummer }],
  beschriftungsstile: [ … ], stil: "",                 // leer = Vorgaben aus stile.js, stil leer = nach Maßstab
  elemente: [ … ], einstellungen: {} }
```

`hintergrund.datei` verweist auf eine eigens gespeicherte Datei (`/api/cad/datei/…`). Bild: `p` ist die linke untere Ecke, `breite`/`hoehe` in Metern. Vektor: Inhalt ist JSON `{ layer: [Name…], linien: [[x1, y1, x2, y2, layerNr]…], texte: [{ x, y, h, text, winkel? }] }` in Metern; Linienenden werden gefangen.

## Elemente (gemeinsam: `id, typ, geschoss, layer`)

| typ | Felder |
|---|---|
| `wand` | `a, b` (Mittellinie), `dicke`, `hoehe?`, `oben?` (unter dem Dach: Verlauf der Oberkante `[[Weg ab a, Höhe], …]`, Höhe an einer Stelle: `wandHoeheBei`), `art: "aussen"/"innen"`, `unsicher?` |
| `oeffnung` | `wand` (Id), `art: "fenster"/"tuer"`, `abstand` (Mitte ab `a`), `breite, hoehe, bruestung` |
| `raum` | `umriss: [[x,y]…]`, `name, nr, nutzung, temperatur` (°C), `heizlast` (W), `heizflaeche: { art: ""/"fbh"/"heizkoerper", vorlauf, ruecklauf, … }`, `beheizt?`, `hoehe?` |
| `gegenstand` | `art` (Schlüssel im Katalog), `p, drehung, spiegel, breite?`, `werte: { du, vr_k, vr_w, leistung, … }` (je Gegenstand änderbar), `anschluesse?` (überschreibt Katalog) |
| `leitung` | `medium`, `punkte`, `z`, `dn`, `dnFest?` (von Hand festgelegt), `gefaelle?` (%), `rohrart?`, `stil?` (siehe „Rohre: Arten und Darstellung“), `material?` (Freitext aus alten Dateien), `abschnitte?` (Rechenergebnis) |
| `heizkreis` | Rohrschlange der Fußbodenheizung: `raum`, `verteiler` (Ids), `nr`, `punkte` (vom Verteiler durch den Raum und zurück), `abstand` (m), `flaeche` (m²), `laenge` (m), `z`. Layer `hz_fbh` |
| `strang` | `medium`, `p`, `strang` (gleicher Schlüssel in allen Geschossen, z. B. „SW 1“), `pfeil`, `von?`/`bis?` (Meter über dem Fußboden, nur wenn er nicht von Boden bis Decke geht, siehe `strangBereich()` in `hoehen.js`), `dn`, `dnFest?`, `dnBerechnet?`, `berechnet?` |
| `text` | `p`, `text` oder `vorlage` + `bezug` (Element-Id, Text aktualisiert sich), `hoehe` (mm), `drehung`, `ziel?` (Hinweislinie), `rahmen?` |
| `mass` | `punkte`, `lage` (Punkt auf der Maßlinie), `winkel`, `hoehe` (mm) |
| `linie` | `punkte`, `geschlossen` |
| `durchbruch` | `art: "wand"/"decke"/"boden"`, `nr`, `p` (Mitte), `z` (Mitte, nur Wand), `winkel`, `form: "rund"/"eckig"`, `breite, hoehe, tiefe`, `wand?`, `els, medien`, `status`, `notiz`, `auto?`, `fest?` (Maße von Hand), `entfallen?` |
| `schnitt` | `a, b` (Schnittlinie, gilt für alle Geschosse), `seite` (1 = links), `tiefe` (Blicktiefe), `name` |
| `bereich` | `umriss`, `art: "trasse"/"sperre"/"schacht"`, `medien: []` (leer = alle) |

Medien: `sw, rw, mw, lu, twk, tww, twz, hvl, hrl` (`MEDIEN`). Heizkörper und Verteiler gehören zu dem Raum, in dem sie liegen: `raumBei(projekt, geschossId, punkt)`.

Pfeilarten der Stränge (`PFEILE`): `start_auf, start_ab, ende_von_unten, ende_von_oben, durch_auf, durch_ab, ab_lueftung, ende_lueftung, durch_lueftung`. Jede sagt, was nach oben und unten weitergeht und wohin es fließt.

## Bauteilkatalog und Eigenschaften

| Datei | Aufgabe |
|---|---|
| `public/cad/katalog.js` | feste Liste der Gegenstände, dazu `HAEUFIG` (Reihenfolge) und `SUCHWORTE` |
| `public/cad/bauteile.js` | Heizkörper: lieferbare Größen, Normleistung mit Quelle, Anschlussarten. `eintrag(e)` liefert den Katalogeintrag mit den Maßen **dieses** Teils |
| `public/cad/eigenschaften.js` | welche Felder ein Teil hat (`eigenschaften`), ändern mit Prüfung (`setzen`), eigene Typen |
| `freecad-tga/tga/eigenschaften.py` | Fenster „Eigenschaften“, baut nur Felder aus dem, was `eigenschaften.js` liefert |

- Maße und Anschlüsse eines Teils immer über `eintrag(e)` holen (in Python `kern.eintrag(e)`), nie direkt aus `KATALOG`.
- Heizkörper: `werte.typ, werte.hoehe, breite, tiefe, werte.anschlussart`. Leistung über `normleistung(e)`; ohne belegte Quelle ist `geprueft: false`, und das Fenster zeigt es.
- Eigene Typen liegen in `einstellungen.bauteile`, am Teil stehen `bauteil` (Id) und `typName`. Wird am Teil die Größe geändert, löst es sich vom Typ. Für andere Projekte liegen sie im FreeCAD-Profil („Bauteile“).
- Eigene Angaben: `merkmale: [{ name, wert }]`, auch an Leitungen, Räumen und Wänden. Sie gehen in die IFC-Datei.
- **Neues Feld:** in `eigenschaften.js`, dazu in `chat-felder.js`. Prüfen: `test/cad-bauteile.test.mjs`, `freecad.sh bauteile`.

## Netz und Berechnung

```js
const n = netz(projekt, { medien: ["twk"] });
// n.knoten [{ id, p:[x,y,zAbs], geschoss, art, grad, an:[{ el, anschluss }] }]
// n.kanten [{ id, el, medium, dn, von, nach, laenge, s0, s1 }]   Teilstrecken zwischen zwei Knoten, Stränge mit `strang`
// n.netze  zusammenhängende Teile, n.offen lose Enden
abschnitteSetzen(projekt, n, { t0: { dn: 20, durchfluss: 0.42, geschwindigkeit: 1.3, druck: 5.1, text: "" }, … });
```

Damit steht das Ergebnis je Teilstrecke in `leitung.abschnitte = [{ von, bis, dn, … }]` (Meter ab Leitungsanfang) bzw. am Strang in `dnBerechnet`/`berechnet`. `dnBei(leitung, s)` liefert die gültige Dimension, `dnFest` hat Vorrang. Wird die Leitung danach geändert, verwirft die Zeichenfläche die alten Abschnitte.

## Grundriss einlesen

Aus DWG, DXF, PDF oder einem Foto/Scan entsteht das Gebäude mit Wänden, Fenstern, Türen und Räumen. Bedienung in `public/cad/einlesen.js`, gerechnet wird in `public/cad/einlesen/`:

| Datei | Aufgabe |
|---|---|
| `ablauf.js` | der Weg als Ganzes: `planOeffnen` → `erkennen` → `pruefliste` → `fuerZeichenflaeche`/`hintergrund` |
| `pdf.js`, `scan.js`, `plan.js` | Linien und Texte aus PDF und Bild holen, Maßstab finden und an Maßzahlen prüfen |
| `erkennen.js` | Wände (parallele Linien), Öffnungen, Räume. Feste Regeln, keine KI |
| `ki.js`, `../../src/cad-ki.js` | nur auf Knopfdruck: Claude liest Texte und Öffnungen aus einem Scan. Der Server prüft die Antwort streng. Hinaus geht nur der gewählte Ausschnitt ohne leeren Rand (`kiRahmen`) |
| `heizlast.js` | macht aus den Geschossen die Eingabe für den Reiter Heizlast. Der Rechenkern bleibt unverändert |
| `ifc.js`, `../dwg.js` | als IFC, DWG oder DXF speichern |

- Was unsicher ist, trägt `unsicher: "Grund"` und steht im Fenster unter „Bitte prüfen“.
- Mehrere Zeichnungen auf einem Blatt: „Ausschnitt“ nimmt nur den aufgezogenen Rahmen (`ausschnitt` in `plan.js`), „Ganzes Blatt“ geht zurück. Quer liegende Scans dreht „Bild um 90° drehen“.
- Scans werden mit mehreren Strichbreiten gelesen, `guete` wählt das beste Ergebnis. Gelesen wird möglichst in der Auflösung des Scans (`scanDpi`).
- Verweist eine DWG auf eine andere Datei, die fehlt, steht deren Name in `plan.fehlt` und im Fenster.
- Raumname, Fläche und Höhe kommen nicht in den Hintergrund, FreeCAD schreibt sie am erkannten Raum.
- Ein weiteres Geschoss wird von selbst über das vorhandene geschoben (`ausrichtung`).
- `node cad-bausteine.mjs [ordner]` legt acad-ts (MIT) und pdf.js (Apache-2.0) samt Lizenzen ab. Das Fenster lädt sie von `/cad-bausteine/`.
- `public/cad/beispiel/`: drei erfundene Pläne, erzeugt von `test/hilfe/einlesen-haus.mjs`.
- Grenzen: Alte, möblierte Scans werden nur teilweise erkannt. Schräge Wände in Scans und Pläne ohne parallele Wandlinien müssen von Hand oder mit der KI ergänzt werden. Geschriebene DWG-Dateien wurden mit zwei fremden Lesern geprüft, nicht mit AutoCAD.

## Heizlast und Auftragsmanager

Gerechnet wird nur im Auftragsmanager (`src/heizlast/`). Das CAD sendet das Gebäude und holt den Wärmebedarf.

| Datei in `public/cad/` | Aufgabe |
|---|---|
| `heizlast-verbindung.js` | senden, vergleichen, übernehmen: `erfassungAusProjekt`, `abgleich`, `uebernehmen`, `merken`, `raumStaende` |
| `heizlast-fenster.js` | Fenster „Heizlast“ |
| `heizkoerper-auslegen.js` | `auslegen(p, { hand })` setzt fehlende Heizkörper und vergrößert zu kleine |
| `raumfarben.js`, `chat-farben.js` | Räume einfärben, Sätze dazu im Chat |
| `heizkreisliste.js`, `heizkreis-fenster.js` | Liste je Verteiler, PDF und Excel. Liest Elemente `heizkreis` (`nr`, `verteiler`, `raum`, `abstand`, `punkte`) oder rechnet ohne sie |

- Räume haben im Auftragsmanager `cad_id` = Kennung im CAD. Erneutes Senden (`POST /api/heizlast/:id/cad`) ändert nur Räume, die sich im CAD geändert haben (`src/heizlast/cad.js`). Von Hand ergänzte Räume bleiben.
- `GET /api/heizlast/:id/cad` rechnet frisch und speichert nichts.
- Am Raum: `heizlastQuelle = { el, projekt, raum, wert, temperatur, zeit, form, neu? }`. `wert` weicht von `heizlast` ab = von Hand geändert, `neu` = im Auftragsmanager steht etwas anderes, `form` = Gebäudestand beim Senden. `beheizt: false` = unbeheizt.
- Am Projekt: `einstellungen.heizlast = { projekt, name, nord, gesendet: { zeit, raeume } }`.
- Räume mit fehlenden Angaben lassen sich nicht übernehmen, ihr Wert wäre zu klein.
- Prüfen: `test/cad-heizlast-verbindung.test.mjs` und `freecad-tga/test/freecad.sh heizlast`.

## Handskizze übernehmen

Foto oder Scan eines ausgedruckten Grundrisses mit Handzeichnung → Teile im Modell. Fenster `skizze`, setzt ein Gebäude im Projekt voraus.

| Datei | Aufgabe |
|---|---|
| `public/cad/skizze.js` | Fenster: Foto wählen, Lage prüfen, Vorschau, übernehmen (ein Schritt in „Rückgängig“) |
| `public/cad/skizze/lage.js` | Foto auf den Plan legen, ohne KI: gerade Linien, Fluchtpunkte, Wandabstände vergleichen, an den Wandkanten nachziehen. `H` = Matrix Plan (m) → Foto (Bildpunkte) |
| `public/cad/skizze/teile.js` | Text für die KI, Antwort prüfen, Striche gerade ziehen, `anwenden(p, geschoss, teile)`. Die Vorschau ruft dieselbe Funktion auf einer Kopie auf |
| `src/cad/skizze-ki.js` | Claude-Aufruf (`POST /api/cad/skizze-ki`), ein Aufruf je Klick. Bekommt nur den gerade gerückten Ausschnitt mit dem Gebäude |

- Was die KI nicht sicher erkennt, kommt als Frage (`offen`) und ohne Antwort nicht ins Modell. Eine Leitung, unter der im Foto kaum Farbe liegt, wird auch dann gefragt, wenn die KI sicher ist (`strichbild`).
- Was an derselben Stelle schon im Plan steht, ist abgewählt.
- Wird die Lage nachträglich geändert, wandert das Erkannte mit. Ein neuer KI-Aufruf ist nicht nötig.
- Sehr schräge Fotos gelten als unsicher: vier Punkte von Hand auf die Ecken ziehen, „Einrasten“ macht den Rest.
- Testfoto neu malen: `node test/hilfe/skizze-beispiel.mjs test/hilfe/skizze-foto.jpg`. Prüfen: `test/cad-skizze.test.mjs` und `freecad.sh skizze` (Claude nachgestellt). Mit echter KI und echten Handyfotos noch nicht erprobt.

## IFC-Gebäude laden

Aus dem Architekturmodell (IFC2x3 bis IFC4.3) entsteht dasselbe Gebäude wie beim Grundriss. Fenster `public/cad/ifc-fenster.js`, gerechnet wird in `einlesen/ifc-gebaeude.js`, bei großen Dateien im Hintergrund (`einlesen/ifc-arbeiter.js`). Gelesen wird mit dem eigenen Leser `public/ifc/ifc-lesen.js`, ohne fremde Bausteine.

- `gebaeudeAusIfc(text, { gebaeude, drehen, lage })` → `{ geschosse, lage, nord, decke, hinweise, … }`. Wände entstehen aus den Dreiecken der Körper (Paare gegenüberliegender Flächen), nicht aus Achsen. So geht jede Schreibweise. Fehler sind `IfcFehler` mit fertigem deutschen Text.
- Geschosse: Die Höhe des Fußbodens kommt aus Räumen und Platten, erst danach aus der Angabe am Geschoss. Durchlaufende Wände werden je Geschoss geteilt, Lücken an Fenstern geschlossen, fehlende Räume mit `erkennen.js` ergänzt.
- `lage { x, y, z, drehung }` sagt, wo der Nullpunkt des Plans im Modell des Architekten liegt. Sie steht in `einstellungen.ifc`. Die nächste Fassung wird damit gelesen, `ifc-tga.js` gibt das Haus damit wieder an derselben Stelle aus.
- `ifcUebernehmen(p, haus, { geschosse: [{ i, ziel, name, kurz }], aufbau, decke })` ersetzt nur Wände, Öffnungen und Räume. Temperatur, Heizlast und Kennungen gleicher Räume bleiben.
- Hintergründe kommen im selben Rückgängig-Schritt mit: `cad.aendern(titel, fn, { anhang: (wert) => [{ h, inhalt }] })`.
- Grenzen: Runde Wände werden Stücke. Treppen und Stützen liegen nur als Linien im Hintergrund, Dachflächen fehlen. `oben` kennen 3D, Schnitt und IFC-Ausgabe, Leitungen unter der Schräge werden nicht geprüft.
- Revit (`*.rvt`): `cad.revit(datei, signal)` schickt die Datei an `freecad-tga/tga/revit.py`, dort macht der Umwandler (`freecad-tga/umwandler`, liest mit BIMCraft) daraus IFC. Danach läuft alles wie oben, nur bessert `einlesen/revit-haus.js` nach: Raumflächen aus den Wänden (der Umwandler misst bis zur Wandmitte), deutsche Meldungen zu allem, was fehlt. Ohne `cad.revit` sagt das Fenster, dass Revit nur im TGA-CAD auf dem PC geht. Prüfen: `test/cad-revit.test.mjs`, `freecad-tga/umwandler/pruefen.mjs`.
- **Rohre** (`einlesen/ifc-rohre.js`): Rohre aus IFC- und Revit-Dateien werden beim Übernehmen zu `leitung` und `strang`, bearbeitbar wie selbst gezeichnete.
  - `rohreLesen()` holt Zylinder (aus den Dreiecken), Formteile und Systeme. `mediumAus()` schließt vom Systemnamen auf das Medium, deutsch und englisch. Löschwasser, Gas, Kälte und Unbekanntes schlägt das Fenster nicht vor, sie liegen als graue Linien im Hintergrund. Der Nutzer kann jedes System umstellen.
  - In der Datei steht nicht, was verbunden ist. `verbinden()` nimmt dafür die Formteile: Rohrenden im selben Formteil treffen sich im Schnitt ihrer Achsen. Formteile, die aneinander sitzen (T-Stück mit Reduzierung), werden über ihre Kreisflächen verbunden. `rohreBauen()` macht daraus durchgehende Züge, Abzweige und Steigstränge. Getrennt wird nach der Höhe, nicht nach dem Geschoss in der Datei.
  - Nennweite: `reiheErkennen()` sucht über alle Rohre eines Gewerks die Reihe, die passt (Außendurchmesser einer Rohrart, Nennweiten, Zoll). Die Rohrart ist nur daraus geschlossen.
  - Merkmal am Element: `datei { dn, system, name, spur }`. `spur` hält den Zustand nach dem Laden fest. Beim nächsten Laden derselben Datei werden unveränderte Rohre ersetzt, bearbeitete bleiben, gelöschte kommen wieder.
  - Dateien nur mit Rohren (`haus.nurRohre`) gehen auch: Das Gebäude im Plan bleibt, die Lage kommt aus `einstellungen.ifc`. Hintergrund dann mit `quelle: "ifc-rohre"`.
  - `krummesRohr()` baut gebogene und biegsame Rohre aus geraden Stücken nach (Schnitt der beiden Achsen, sonst gerade von Ende zu Ende).
  - Grenzen: Bögen und Abzweige zeichnet das CAD selbst, Lüftungskanäle fehlen. Prüfen: `test/cad-ifc-rohre.test.mjs`, `freecad-tga/test/freecad.sh rohreladen [datei]`.
- **Geräte, Sanitärgegenstände, Armaturen** (`einlesen/ifc-geraete.js`): werden beim Übernehmen zu `gegenstand`.
  - `geraeteLesen()` holt Name, Klasse und gedrehten Kasten. Aus Revit kommen viele Geräte nur als `IFCBUILDINGELEMENTPROXY`, dann zählt die Kategorie im Namen („Mechanical Equipment:14 kW“).
  - `geraeteGruppen(haus, zu)` fasst gleiche Namen zusammen und schlägt je Typ einen Gegenstand aus dem Katalog vor: nach der Art in der Datei, dem Namen, zuletzt nach Größe, Höhe und Rohren daran (`sicher: false`, das Fenster sagt „geraten“). Unbekanntes wird `eigenes` mit Namen und Maßen. `zu: { Typ: Art oder "" }` ist die Wahl des Nutzers.
  - Anschlüsse: `geraeteUebernehmen()` läuft nach den Rohren und gibt jedes freie Rohr- oder Strangende dem nächsten Gerät (höchstens 25 cm). Sie stehen in `e.anschluesse` und gehen dem Katalog vor. `einbauWahl: "putz"` verhindert, dass das Programm das Gerät vor eine Vorwand rückt.
  - Beim Verschieben kommen die Leitungen mit. Sitzt das Gerät direkt auf einem Steigstrang, legt `transformieren()` eine neue Leitung dazwischen.
  - `datei { name, spur }` wie bei den Rohren. Was nicht übernommen wird, zeichnet `hintergrundMitGeraeten()` als Umriss.
  - Nicht in der Datei: Leistung, was woran hängt, oft auch die Art. Armaturen gab es in keinem echten Beispiel, sie sind nur mit selbst gebauten Dateien geprüft. Prüfen: `test/cad-ifc-geraete.test.mjs`, `freecad.sh rohreladen [datei]`.
- Prüfen: `test/cad-ifc.test.mjs` und `freecad-tga/test/freecad.sh ifc`. Fremde Beispieldateien nicht ins Repo legen, ihre Lizenz ist oft unklar.

## Leitungen automatisch verlegen

Die KI darf den Verlauf vorschlagen, gezeichnet und geprüft wird immer mit festem Code. Alles hier läuft ohne Oberfläche und braucht nur ein Projekt im Format von `modell.js`.

| Datei | Aufgabe |
|---|---|
| `public/cad/routing.js` | Wegsuche, Regeln (`REGELN`), Netz prüfen, Meldungen |
| `public/cad/vorschlaege.js` | Mehrere Lösungen je Gewerk rechnen, vergleichen und benennen |
| `public/cad/routing-ki.js` | Kurztext für die KI bauen, Antwort prüfen, Rückfall auf die festen Regeln |
| `src/cad/routing-ki.js` | Claude-Aufruf (`POST /api/cad/routing-ki`, Secret `ANTHROPIC_API_KEY`), ein Aufruf je Klick |
| `public/cad/platzieren.js` | Gegenstände nach Raumname setzen, Steigstränge im Schacht aufreihen. Seitenabstand zum Nachbarn, zur Wand und zum Schacht: `SEITENABSTAND` (ungeprüfte Richtwerte), je Projekt änderbar in `einstellungen.seitenabstand` (Meter) |
| `public/cad/schutzabstand.js` | Abstand der Außen-Wärmepumpe zu Fenstern, Türen und Lichtschächten: Vorgabe 1 m (ungeprüft, der Hersteller legt den Schutzbereich fest), je Gerät in `werte.schutzabstand`. „Ganzes Haus“ setzt danach, `pruefen-3d.js` meldet zu dichte Geräte. Das Gerät gehört zum Geschoss der Technik, `z` hebt es auf das Gelände (`gelaendeHoehe`, angenommen) |
| `public/cad/heizkette.js`, `heizschema.js` | Kette Wärmeerzeuger → Pufferspeicher → Heizkreise: Kreise trennen (`kreisVon`), falsche Verbindungen melden (`kettePruefen`), Plätze für Umschaltventil und Pumpe (`armaturenPlaetze`), Stand der Anlage (`anlage`) und Bild dazu (`heizschemaSvg`) |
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
- **Mehrere Vorschläge:** `vorschlaege(p, { geschoss, medien, …wie verlegen })` rechnet ein Gewerk (Vor- und Rücklauf bzw. warm und kalt zusammen) mit verschiedenen Zielen und liefert höchstens fünf `{ id, name, text, vorteil, kennwerte: { laenge, boegen, durchbrueche, kreuzungen }, erg }`. Aussortiert wird, was fast gleich liegt, schlechter anschließt oder deutlich aufwendiger ist. Namen wie „Kürzester Weg“ kommen aus den Messwerten. Neue Art: ein Eintrag in `ARTEN`. `vorschlaegeLangsam()` macht dasselbe mit Pausen fürs Fenster.
- **Durchschalten in FreeCAD:** `cad.vorschlaege(liste, { titel, fest })` zeigt die Vorschau (`freecad-tga/tga/vorschau.py`). Tab oder Umschalt antippen: nächster, Umschalt+Tab: voriger, Eingabetaste übernimmt, Esc bricht ab. Umschalt allein ist in FreeCAD Zusatztaste zur Maus, deshalb zählt nur das Antippen ohne Mausklick dazwischen. Ein Gewerk kommt nach dem anderen, das nächste weicht der Wahl schon aus. Ins Projekt kommt alles am Ende als ein Schritt zum Rückgängigmachen.
- **Wohnungen:** Räume, die über Türen zusammenhängen, ohne durchs Treppenhaus zu gehen (ab drei Räumen), gelten als Wohnung (`wohnungen()`). Durch Wohnungstrennwände geht eine Leitung nur, wenn es sonst nicht geht. Voraussetzung: Ein Raum heißt „Treppe…“.
- **Steigstränge:** Bei mehreren Schächten bekommt jeder einen eigenen Strangsatz, wenn der nächste Strang sonst zu weit weg oder in einer anderen Wohnung wäre. `straengeSetzen(p, { geschoss })` plant immer das ganze Haus: jeder Strang bis zur Quelle bzw. zum Kanal, `straengeAnwenden(p, erg)` übernimmt neue Stränge und angepasste Pfeile. Leeres Ergebnis = nichts fehlt.
- **Zirkulation:** `zirkulation.js`. Vorschlag, wenn mehrere Wohnungen an einem Speicher hängen oder bis zur letzten Zapfstelle rund 3 Liter im Rohr stehen (Regel „Zirkulation“: anlegen, wenn sinnvoll / immer / nicht). `straengeSetzen()` stellt neben jeden Warmwasserstrang einen Zirkulationsstrang. Im Geschoss mit dem Speicher läuft sie neben dem Warmwasser zurück, im letzten Geschoss mündet sie neben dem Strang in die Warmwasserleitung (`zirkulationsEnden()`). Gibt es keinen Strang, beginnt sie am letzten Abzweig vor der entferntesten Zapfstelle. Wassermenge, Rohrweite und Pumpe kommen aus „Berechnen“.
- **Kurze Wege:** `NAH` bestimmt, wie viel zusätzliches Rohr ein Meter kürzerer Weg zu einem Gegenstand wert ist. Ohne das liefe Warmwasser auch einmal ums ganze Bad, nur um ein paar Zentimeter Rohr zu sparen. Wasser und Abwasser meiden Schlaf- und Kinderzimmer (Regel „Räume meiden“).
- **Anschlüsse neben dem Gerät:** `seitlich(…)` in `katalog.js` setzt Vor- und Rücklauf als zwei runde Anschlüsse mit 8 und 16 cm Abstand neben Heizkörper, Verteiler und Wärmeerzeuger (`stutzen` = kurzes Stück dazwischen, wird mitgedruckt). `hindernis` am Katalogeintrag: Leitungen laufen um das Gerät herum. `durchGeraete(p, geschoss)` findet Leitungen, die trotzdem hindurchlaufen. Sitzen die Anschlüsse in einer Wand, dreht `seitenRichten` den Heizkörper beim Verlegen auf die andere Seite, solange noch nichts daran hängt.
- **Wandscheiben:** Trinkwasseranschlüsse der Gegenstände in `MIT_SCHEIBE` (`katalog.js`) haben eine Wandscheibe (`scheibe` am Anschluss). Sie ist kein eigenes Element, sondern gehört zum Gegenstand: Grundriss, Ausdruck, DXF, 3D, Wandansicht und Materialliste zeigen sie von selbst, auch in älteren Projekten. Läuft die Leitung am Anschluss weiter, zählt die Liste eine Doppelwandscheibe. Abschalten je Gegenstand: Eigenschaft „OhneWandscheiben“ (`ohneScheiben`).
- **Einbau an der Wand:** `einbau.js`, wie auf der Baustelle. Dicke Innenwand: Rohre und Wandscheibe liegen im Schlitz (`einbau: "wand"`). Außenwand, WC, oder es bleibt hinter dem Schlitz zu wenig Wand (`restwand()` in `praxisregeln.js`, mindestens der Wert aus den Durchbruch-Einstellungen): Vorwand (`"vorwand"`, Tiefe in `vorwand`, der Gegenstand rückt vor). Keller: sichtbar vor der Wand (`"putz"`). Das Rohr kommt immer senkrecht hoch. Das Programm entscheidet beim Setzen und beim Verlegen, von Hand geht es über die Eigenschaft „Einbau“ (`einbauWahl`). `setzeEinbau()` zieht angeschlossene Leitungen mit. Nach dem Verlegen zeichnet `nachVerlegen()` in `durchbrueche.js` die Schlitze ein; Durchbrüche ziehen nur mit, wenn sie schon geplant sind. Alle Maße sind ungeprüft, der Schlitz braucht die Freigabe des Statikers, das steht als Hinweis in der Prüfung.
- **Ältere Projekte:** Die Anschlüsse sitzen dort jetzt an anderer Stelle. Einmal neu verlegen, dann passt es wieder. Von Hand gezeichnete Heizungsleitungen müssen von Hand an den neuen Anschluss.
- **Wände:** werden nur gekreuzt, Leitungen laufen nie darin entlang. Zum Kanalanschluss draußen geht es auch bei „Außenwände tabu“ einmal gerade hinaus, davor läuft das Abwasser drinnen zusammen.
- **Ziele:** Steigstränge, Kanalanschluss und Quellen (Hausanschluss, Speicher, Wärmeerzeuger). Steht eine Quelle im Geschoss, werden die Stränge von dort versorgt.
- **KI:** Hinaus gehen nur Geometrie, Raum- und Gegenstandsnamen, Regeln und der eigene Hinweis. Ein Plan, der schlechter anschließt, öfter gegen die Praxisregeln verstößt oder die Länge mehr als verdoppelt, wird verworfen. Echter Aufruf am 25.12.2026 mit dem Beispiel-Erdgeschoss: 23 Sekunden, 5,5 US-Cent, Trinkwasser sinnvoll umgelegt.
- **Praxisregeln:** Was auf der Baustelle üblich ist, steht mit Quelle und Sicherheit in [PRAXISREGELN.md](PRAXISREGELN.md). Die Datei entsteht aus `public/cad/praxisregeln.js` (`node scripts/praxisregeln-doku.mjs`), dort stehen auch die Zahlen (`WERTE`). `praxisPruefen(p, { geschosse, nur, regeln })` in `praxis-pruefen.js` prüft fertige Leitungen, egal ob vom Programm, von der KI oder von Hand, in 2D und 3D. Verstöße sind Hinweise, keine Fehler (`art: "praxis"`, `regel`). `pruefen3d()` nimmt sie nur mit `praxis: true` dazu, weil es beim Suchen sehr oft läuft. Neue Regel: Eintrag in `PRAXISREGELN`, Funktion in `PRUEFUNGEN`, Fall in `test/cad-praxisregeln.test.mjs`.
- **Abwasser mit 45°:** `abwasser-boegen.js`. Gespeichert bleibt der gezeichnete Weg mit seinen Ecken. `gebaut(p)` rechnet daraus das Rohr, wie es gebaut wird: jede Ecke mit zwei Bögen zu 45° (auch senkrecht nach waagerecht), kurze Versätze mit einem gemeinsamen Schrägstück, rechtwinklige Zuläufe mit Bogen und Abzweig zu 45° in Fließrichtung, am Fuß von Fallleitungen über 10 m Höhe 25 cm Rohr zwischen den Bögen. Dadurch gilt es für jede Leitung, egal ob automatisch, von Hand, mit der Maus oder per Chat entstanden, auch in alten Projekten. **Wer Leitungen ausgibt oder prüft, nimmt `bauElemente(p)` oder `gebauteLeitungen(p, e)` statt `e.punkte`** (so machen es Grundriss, 3D, Schnitt, Zusammenstoß, Durchbrüche, Mengen, IFC). Zeichnen, Fangen und Ziehen arbeiten mit den gespeicherten Punkten. Passt es an einer Stelle nicht, bleibt die Ecke stehen, steht in `gebaut(p).eng` und wird über die Praxisregeln gemeldet. `test/hilfe/bogen-pruefen.mjs` sucht unabhängig davon nach steilen Ecken. Entlüftung ist ausgenommen, Umgehungsleitungen (Fallhöhe ab 22 m) zeichnet das CAD nicht.
- **Grenzen:** nur ein Geschoss je Lauf; Pumpe, Rückflussverhinderer und Regulierventile der Zirkulation werden berechnet, aber nicht gezeichnet; keine Prüfung von Deckenbalken oder Statik; Zahlen in den Regeln sind Erfahrungswerte und nicht mit der Norm abgeglichen.

## Chat, Sprache und Gedächtnis
| Datei | Inhalt |
|---|---|
| `public/cad/chat-verstehen.js` | deutsche Sätze (auch mit Hörfehlern) in Befehle übersetzen, Rückfragen. `null` = nicht verstanden, dann KI |
| `public/cad/chat-befehle.js` | feste Liste `BEFEHLE`, ausführen auf einer Kopie. **Neuer Befehl:** hier in `T` und `BEFEHLE`, Satzmuster in `chat-verstehen.js`, Felder in `public/cad/chat-ki.js`, Schema und Anweisung in `src/cad/chat-ki.js` |
| `public/cad/verbinden.js` | rechnet die Chat-Befehle `verlegen` (`neu`, `ziel`, `weg` = der wievielte andere Weg) und `festhalten` |
| `public/cad/chat-rand.js` | Leitungen in einem Raum an die Wand schieben, Anschlüsse bleiben |
| `public/cad/chat-platz.js` | Gegenstände umstellen: ganz an die Wand, unter das Fenster, neben etwas, in die Ecke, in einen anderen Raum |
| `public/cad/chat-aendern.js` | Eigenschaften ändern (Maße in %, cm oder als Watt, auf lieferbare Größen gerechnet, mit Platzprüfung), tauschen, durch etwas anderes ersetzen, kopieren, auch ganze Geschosse |
| `public/cad/chat-knoepfe.js` | jeder Knopf aus Leiste und Menü und jedes Zeichenwerkzeug im Chat. **Neuer Knopf:** hier eintragen, sonst wird `test/cad-chat-knoepfe.test.mjs` rot |
| `public/cad/chat-felder.js` | alle übrigen Felder aus „Eigenschaften“ im Chat. **Neues Feld:** hier eintragen, sonst wird `test/cad-chat-felder.test.mjs` rot |
| `public/cad/chat-geschosse.js` | Geschosse anlegen, löschen, umbenennen und in der Höhe ändern, dazu Maßstab und Layerfarben |
| `public/cad/chat-auskunft.js` | Fragen beantworten: Größe und Leistung, reicht der Heizkörper, Räume ohne …, Leitungen zu dicht |
| `public/cad/chat-saetze.js` | Satzmuster dazu. Achtung: Die Rechenmaschine in FreeCAD kennt kein `(?<=…)` und kein `\p{…}`, sonst startet das ganze CAD nicht (geprüft in `test/cad-chat.test.mjs`) |
| `public/cad/chat-ki.js`, `src/cad/chat-ki.js` | Kurztext und strenge Prüfung, Claude-Aufruf (`POST /api/cad/chat-ki`). Gemessen am 25.12.2026: rund 2 US-Cent je Satz, fast alles davon die feste Anweisung. Deshalb liegt sie 5 Minuten im Zwischenspeicher von Claude |
| `public/cad/chat-heizflaeche.js` | Sätze zu „Fußbodenheizung statt Heizkörpern“ und zurück, ohne KI |
| `public/cad/gedaechtnis.js` | Vorlieben: prüfen, als Satz zeigen, aus Verbesserungen lernen |
| `public/cad/chat.js` | Eingang für FreeCAD: `verstehen`, `rechnen` (mit Vorschau-Bild) |
| `freecad-tga/tga/werkzeugfenster.py`, `befehle.py` (`TASTEN`) | Werkzeuge als Fenster oder Leisten, Tastenkürzel. **Neues Werkzeug:** auch ein freies Kürzel eintragen, `freecad.sh werkzeuge` prüft es |
| `freecad-tga/tga/chat.py`, `gedaechtnis.py` | Fenster, Speichern in `TGA-Gedaechtnis.json` im FreeCAD-Benutzerprofil |
| `freecad-tga/tga/rechnen.py`, `seiten/rechnen.html` | Rechenhilfe: unsichtbarer Edge oder Chrome, dort läuft die Wegsuche rund 25-mal schneller als in FreeCADs eigener Maschine. Ohne Browser rechnet FreeCAD selbst |
| `freecad-tga/tga/sprache.py`, `hoeren.py` | Spracherkennung laden (geprüfte Prüfsummen) und in eigenem Prozess aufnehmen |

- Gemerktes kommt über `vorliebenSetzen(liste)` in `routing.js`. Reihenfolge in `regelnAus`: Vorgabe, dann Vorliebe, dann Einstellung im Projekt. Je Raum: `regeln[gewerk].raeume`.
- Bausteine der Sprache, erst beim Anwender geladen: sherpa-onnx (Apache 2.0), sounddevice/PortAudio und cffi (MIT), pycparser (BSD), Modell Parakeet TDT 0.6B v3 von NVIDIA (CC BY 4.0, Nennung im Fenster und in `fertig.txt`).
- Prüfen: `node --test test/cad-chat.test.mjs`, `freecad-tga/test/freecad.sh chat`. Mit Ton: `TGA_SPRACHE` (Ordner mit `pakete/`, `modell/`, `fertig.txt`) und `TGA_TON` (Ordner mit WAV-Dateien).

## Fußbodenheizung statt Heizkörpern
Chat-Befehl `heizflaeche` mit `ziel`: `fbh` (hin), `heizkoerper` (zurück), `neu` (Rohrschlangen neu zeichnen), `kreis` (Auskunft zum eigenen Heizkreis). Dazu `geschoss`, `raeume`, `ausser`, `vorlauf`, `abstand`, `ohneZusatz`.

- `fussboden-umbau.js`: `umbauen(p, { ziel, raeume, … })` ändert das Projekt. Vorlauf wählen, Heizkörper samt Leitungen weg, Verteiler setzen, Schlangen zeichnen, anschließen, rechnen. Reicht der Boden nicht, bleibt ein Heizkörper.
- `fbh-schlangen.js`: `schlangenVerlegen()` legt je Heizkreis eine Spirale und sucht die Zuleitungen zum Verteiler. Bei 10 bis 15 cm Abstand kreuzen sich einzelne Zuleitungen, das wird gemeldet. „Ganzes Haus“ zeichnet die Schlangen im Schritt „Berechnung“.
- Eigener Heizkreis: Mischer und Pumpe sitzen am Verteiler im Geschoss, nicht im Heizraum. Sie ergeben sich beim Rechnen, sobald das Netz wärmer ist als der Boden (`verteiler.berechnet.mischer`).
- Genau zurück: `einstellungen.fbhUmbau` merkt sich je Umbau, was weg, geändert und neu ist. Hat dort jemand weitergezeichnet, setzt der Rückweg stattdessen neue Heizkörper.
- Fremde Zuleitungen, die durch einen Raum laufen (oft der Flur), zählen in `netz-cad.js` mit 0,1 m² je Meter als beheizte Fläche. Das ist eine Annahme.
- Prüfen: `node --test test/cad-fussbodenheizung.test.mjs`, `freecad-tga/test/freecad.sh fussboden [projekt.json]`.

## Automatisch verbinden

Knopf „Automatisch verbinden“ in der Zeichentafel. In der Zeichnung anklicken: Gegenstand, freier Platz im Raum (= ganzer Raum) oder erst eine Leitung
und dann den Gegenstand, der daran soll. Strg nimmt weitere dazu. Tab = anderer Weg, Eingabe oder Rechtsklick übernimmt, Esc verwirft, Strg+Z macht rückgängig.
Oben in der Zeichnung steht immer der nächste Schritt. Geht ohne KI; die KI ist ein zusätzlicher Vorschlag (mit echtem Schlüssel noch nicht getestet).

Rechenkern `public/cad/verbinden.js`, reines JS, auch für das Chatfenster:

```js
const erg = verbinden(p, { geschoss, ids?, raum?, medien?, ziel?, neu? }); // ändert nichts; ohne ids/raum die ganze Etage; ziel = Leitung oder Strang; neu = Vorhandenes neu legen
erg.text; erg.naechstes; erg.fehler; erg.hinweise; erg.angeschlossen; erg.fehltZiel; erg.offenDanach;
for (const weg of loesungen(p, opt, erg)) {}   // weitere Wege (null = Versuch ohne neuen Weg)
await mitKi(p, opt, erg, frage, wunsch);        // { erg?, text, kosten }, wirft nicht wegen der KI
verbindenAnwenden(p, erg);                      // übernimmt samt Wandschlitzen
festhalten(p, ids, true | false);               // Feld `fest`, Eigenschaft „Festgehalten“: bleibt beim Neuverlegen liegen
offen(p, { geschoss, ids?, raum? });            // [{ el, name, medium, p }]
```

Aufteilung: `verbinden-fenster.js` entscheidet, was ein Klick bedeutet, `verbinden-rechnen.js` rechnet im Hintergrund, `freecad-tga/tga/verbinden.py` zeigt Ringe,
Vorschau und Leiste und meldet Klicks (`cad.verbinden()`). Gerechnet wird im Browser-Fenster, weil der Kern in FreeCAD dafür rund 20-mal langsamer ist.
Prüfen: `freecad-tga/test/freecad.sh verbinden [projekt.json]`.

## Ganzes Haus

Knopf „Ganzes Haus“: Aus dem geladenen Gebäude entsteht in zehn Schritten ein Vorschlag, vom Gegenstand bis zum Plan. Höchstens vier Fragen vorab, alle mit Vorgabe.

| Datei in `public/cad/` | Aufgabe |
|---|---|
| `ganzes-haus.js` | Ablauf: `fragen`, `pruefenVorher`, `schritt` (ändert p nicht), `uebernehmen`, `stand`, `pruefliste`, `zuruecknehmen` |
| `ganzes-haus-platz.js` | sucht Plätze: Technik, Schächte durch alle Geschosse, Kanalanschluss, Verteiler, Größe der Heizkörper |
| `ganzes-haus-spur.js` | erkennt, ob ein Element noch dem Ablauf gehört |
| `ganzes-haus-fenster.js`, `ganzes-haus-rechnen.js` | Bedienung und Rechnen im Hintergrund. Beim Verlegen rechnen mehrere Wege nebeneinander |

```js
const erg = await schritt(p, "abwasser", wahl, { hf, werte, frage, melde, verlegen }); // { aenderung, text, punkte }
uebernehmen(p, erg.aenderung); // liefert, wie viele Teile inzwischen von Hand geändert und deshalb gelassen wurden
```

- **Von Hand Gezeichnetes bleibt.** Jedes Ergebnis trägt `haus: { s: Schritt, spur }`. Passt die Spur nicht mehr, hat es jemand geändert, dann fasst der Ablauf es nicht mehr an. Leitungen, die beim Schieben nur mitgezogen wurden, bekommen eine neue Spur (`mitgezogen` in `bearbeiten.js`).
- Annahmen an fremden Elementen (vorläufige Heizlast, Fußbodenheizung am Raum) stehen mit dem alten Wert in `einstellungen.ganzesHaus.schritte[id].geaendert` und lassen sich zurücknehmen.
- Jeder Schritt ist ein Rückgängig-Schritt. Ein neuer Lauf ab einem Schritt entfernt vorher dessen Ergebnisse und alles danach.
- Verlegen: Mehrere Regelsätze (`ANDERS`) werden gerechnet. Es gewinnt der mit den wenigsten offenen Anschlüssen und Zusammenstößen, dann der kürzeste. Eigene Vorgaben aus „Leitungen verlegen“ gehen vor.
- KI ist freiwillig (`wahl.ki`) und erscheint nur mit Verbindung zum Auftragsmanager. Ihr Weg gilt nur, wenn die Prüfung ihn besser findet. Mit echtem Schlüssel noch nicht ausprobiert.
- Alle Vorgaben (Speicherladung, Schachtgrößen, W/m², Tiefe des Kanals) sind Erfahrungswerte ohne Normabgleich und stehen so in der Prüfliste.
- Dauer: Einfamilienhaus unter 30 Sekunden, Mehrfamilienhaus mit sechs Wohnungen rund zwei Minuten (Prüfrechner mit vier Kernen).
- Prüfen: `node --test test/cad-ganzes-haus.test.mjs`, `freecad-tga/test/freecad.sh ganzeshaus [projekt.json]`, für große Häuser mit `TGA_KURZ=1`.

## Leitungen in 3D verlegen
Reiter „In 3D“ im Fenster „Leitungen verlegen“ (`verlegen-3d.js`). Der Weg im Grundriss kommt weiter aus `routing.js`, dazu kommen echte Höhen.
- `routing-3d.js`: Ablauf. `verlegen3d(p, { geschosse, medien, ersetzen })` arbeitet von oben nach unten und legt die Gewerke nacheinander. Bleiben Mängel, kommen die Druckleitungen in anderer Reihenfolge noch einmal dran. Hilft das nicht, sucht eine der beteiligten Druckleitungen im Grundriss einen anderen Weg um die enge Stelle (`ausweichen()`, höchstens drei Runden je Geschoss), übernommen wird nur, was weniger Mängel hat. Was dann noch bleibt, steht in der Prüfung. Wasser und Heizung laufen im Keller von selbst unter der Decke. `vorschlaege3d()` liefert mehrere Lösungen je Gewerk mit Kennwerten, der Reiter zeigt sie mit `cad.vorschlaege()` (`haus: true` = mehrere Geschosse, Blättern erlaubt) und fasst die Wahl mit `unterschied3d()` zu einem Schritt zusammen, `hoehenNeu()` ordnet nur die Höhen (zum Beispiel nach dem Berechnen). `platzSchaffen(p, { geschosse, rechnen })` geht danach weiter: Bleibt es mit den berechneten Nennweiten eng, suchen die beteiligten Druckleitungen einen neuen Weg und werden neu berechnet. Abwasser, von Hand Gezeichnetes und Festgehaltenes bleiben liegen, keine Leitung weicht in eine andere Wohnung aus. Knopf „Enge Stellen lösen“ (rechnet im Hintergrund über `ganzes-haus-rechnen.js`), auch in „Ganzes Haus“. Mehrfamilienhaus rund 20 bis 40 Sekunden. Übernehmen mit `anwenden3d()`, das beschriftet auch neu.
- **Wie ein Monteur verlegen:** Was baubar ist, soll auch ordentlich aussehen. Drei Stufen, alle ohne KI:
  1. `routing.js` verlegt nacheinander, danach sucht in `verlegen3d()` jede Druckleitung mit allen anderen vor Augen noch einmal (`reihum()`). `begradigen.js` schiebt gerade Stücke, bis Versätze und kurze Knicke weg sind. Vor- und Rücklauf sowie Warmwasser und Zirkulation bleiben nebeneinander, so weit auseinander, wie ihre Dämmung es braucht. Liegt die Zirkulation abseits, darf auch das Warmwasser ihr folgen.
     Das Abwasser kommt zuerst und lässt sich später kaum noch kreuzen. Deshalb schätzt `vorahnung()` vorher grob, wo Wasser und Heizung laufen würden. Diese Wege werden nie gezeichnet, das Abwasser macht dafür nur einen kleinen Umweg (`GEIST` in `routing.js`).
  2. „Ganzes Haus“ schätzt vorher die Nennweiten (`weitenSchaetzen()`), damit nach dem Berechnen nicht alles umziehen muss.
  3. `platzSchaffen()` löst enge Stellen (löst ein neuer Weg die alte Stelle und macht woanders eine neue, sucht es von dort aus weiter) und glättet zum Schluss (`glaetten()`). Übernommen wird nur, was nach `verlege-guete.js` besser ist. Bleibt ein Treppenweg, dürfen die beteiligten Leitungen versuchsweise näher an die Wand (`wandpreis`) oder Bögen kosten beim Suchen doppelt. Das gilt auch bei doppelten Kreuzungen und wenn Kaltwasser lange dicht an Warmem liegt. Zum Schluss suchen in Geschossen mit vielen Kreuzungen alle Druckleitungen einzeln und zusammen mit anderen Vorlieben noch einmal. Zwei Durchgänge über alle Geschosse: erst jede Leitung einzeln, dann die hartnäckigen Stellen, damit kein Geschoss die ganze Zeit verbraucht. Verstöße gegen die Praxisregeln für den Fußboden (`BODENREGELN`) zählen dabei als Nachteil.
- `verlege-guete.js`: misst Bögen, Treppenwege, Kreuzungen (die mit Abwasser getrennt), Vor-/Rücklauf und Zirkulation nebeneinander, Kaltwasser zu dicht an Warmem (`verlegeGuete()`), als eine Zahl `aufwand()`. Geprüft in `test/cad-verlegen-monteur*.test.mjs`, `test/cad-ganzes-haus.test.mjs` und `test/cad-ganzes-haus-gross.test.mjs` für sechs Häuser. Die Tests rechnen ohne Zeitgrenze (`frist`), damit sie überall gleich ausfallen. Mit `AUS=1` geben sie die gemessenen Werte aus. Jedes Haus wird nur einmal so gerechnet, weitere Prüfungen am selben Haus stehen in `test/hilfe/haus-pruefen.mjs`; wo es nur um Zusammenstöße geht, ist das Glätten am Ende kurz gehalten (`feinschliff` in Sekunden). In der App gilt eine Zeitgrenze (45 Sekunden bei „Enge Stellen lösen“, 90 beim Schritt Berechnen in „Ganzes Haus“), auf einem langsamen Rechner kann das Ergebnis deshalb etwas anders aussehen.
- Kaltwasser hält 15 cm Abstand (Mitte zu Mitte) zu warmen Leitungen (Regel `kaltabstand`, einstellbar), im reinen Grundriss ohne Höhen mindestens 25 cm. Dass es getrennt liegen soll, steht in den Unterlagen von bosy-online.de. Die Zahlen sind unsere **Annahme**. Wo der Platz fehlt, wird es enger. Mit 20 oder 25 cm in 3D stieß in engen Häusern etwas zusammen.
- „Enge Stellen lösen“ hört nach 45 Sekunden auf und sagt, was übrig bleibt und was man tun kann (`platz-text.js`). Im großen Mehrfamilienhaus blieb nach dem ersten Klick eine Stelle übrig, der zweite Klick hat sie gelöst.
- Heizkörper werden 14 cm tief gezeichnet (5 cm Abstand zur Wand), damit beide Stutzen gerade und parallel herauskommen. Die runden Anschlüsse liegen wie vorher, alte Zeichnungen passen weiter.
- `ki-pruefung.js`: Knopf „KI drüberschauen lassen“, bei „Ganzes Haus“ mit KI einmal am Ende. Eine Anfrage fürs ganze Haus, höchstens sechs Hinweise zu dem, was Regeln nicht sehen. Die KI ändert nichts. Server: `src/cad/routing-ki.js` mit `art: "pruefung"`. Der echte Aufruf ist ungetestet (kein Schlüssel).
- `hoehen.js`: vergibt die Höhen. Jedes Netz ist ein Baum zum Strang oder Kanal; von den Enden zur Wurzel wird je Stelle die günstigste Höhe gerechnet. Abwasser rechnet „ohne Gefälle“, das Gefälle stimmt dadurch immer.
- `daemmung.js`: Dicke der Dämmung nach Rohr und Lage (`daemmungVon(regeln, medium, dn, lage)`). Warme Rohre in Schacht, Keller, unter der Decke und im Fußboden über Keller oder Erdreich: 20 mm, ab DN 25 dann 30 mm, ab DN 40 so dick wie das Rohr. Im beheizten Bereich 9 mm, Zirkulation immer voll. Kaltes Wasser 9 mm, in Schacht und unter der Decke 13 mm. An Kreuzungen und in Wanddurchbrüchen zählt die halbe Dicke (`daemmungEng`). Einstellung `daemmart`: „nach Rohr und Lage“ oder „überall gleich dick“; ältere Projekte mit eigener Dicke behalten sie. Werte aus dem Internet (Quellen in der Datei), nicht mit der Norm abgeglichen. Nicht unterschieden: ob nebenan ein anderer Nutzer wohnt, Leitungen an Außenluft, Kellerräume mit Heizung.
- Rund um Wärmeerzeuger und Speicher (60 cm um die Anschlüsse) dürfen Druckleitungen offen über dem Fußboden laufen, dort wäre es im Fußboden zu eng (`amWaermegeraet()` in `hoehen.js`). Dort zählt wie an Kreuzungen die halbe Dämmung, weil die Anschlüsse am Gerät dicht beieinander sitzen (Annahme, nicht mit der Norm abgeglichen).
- **Pufferspeicher trennt zwei Kreise.** Steht einer auf dem Geschoss, wird die Heizung in zwei Durchgängen verlegt: `auto.kreis = "e"` (Wärmepumpe, Warmwasserspeicher, Ausdehnungsgefäß, Anschlüsse `…_e`) und `"v"` (Heizflächen, Stränge, Anschlüsse `…_v`). Leitungen des anderen Kreises sind Hindernisse. Beim Reihenspeicher (`werte.anschlussart = "ruecklauf"`) gilt das nur für den Rücklauf; der Vorlauf wird erst zum Warmwasserspeicher verlegt, dann gehen alle Heizkreise an einer Stelle ab, dort sitzt das Umschaltventil.
- Fehlt bei einer Wärmepumpe der Puffer, setzen ihn `verlegen()` und `verlegen3d()` dazu: Er steht in `erg.gesetzt`, `anwenden()` fügt ihn ein. Wer Ergebnisse zusammenfasst, muss `gesetzt` mitnehmen.
- `pruefen-3d.js`: `pruefen3d(p)` findet Zusammenstöße, fehlendes Gefälle, falsche Lage und listet Durchbrüche. Prüft auch von Hand gezeichnete Leitungen.
- Daten: Punkte sind `[x, y, z]`, z über dem Fußboden des Geschosses. Senkrechtes Stück = zwei Punkte mit gleichem x, y. `auto.dreid` und `auto.lage` merken sich, wie die Leitung entstanden ist. In 2D verlegte Leitungen haben weiter nur `[x, y]`.
- Einstellungen: je Gewerk Höhenlage, Decke durchbohren und Dämmung (`REGELN` mit `drei`), Maße des Gebäudes in `einstellungen.routing.bau` (`BAUREGELN`).
- KI: `verlegen3dMitKi()` fragt je Geschoss einmal und übernimmt nur, was nicht mehr Mängel macht. Der echte Aufruf ist ungetestet (kein Schlüssel), geprüft sind nur nachgestellte Antworten.
- Grenzen: Alle Vorgaben sind Erfahrungs- und Internetwerte, nicht mit der Norm abgeglichen. Möbel, Unterzüge und die Maße von Formstücken zählen nicht als Hindernis. Bei wenig Platz bleiben Mängel, die Liste zeigt sie.

## Durchbrüche, Schnitte, Zeichenhilfen, Auswertung
- `durchbrueche.js`: `abgleichen(p, { probe? })` findet die Stellen (Leitungen mit und ohne echte Höhen, Steigstränge), fasst dicht liegende zusammen und gleicht mit den vorhandenen ab. Nummer, Stand und Notiz bleiben; freigegebene ohne Leitung werden `entfallen` statt gelöscht. `vonHand()`, `liste()`, `tabelle()` (Excel). Zuschläge in `einstellungen.durchbrueche`, Erfahrungswerte, keine Normwerte. Kein Brandschutz.
  Schlitze sind dasselbe Element (`art: "senkrecht" | "waagerecht"`, `inWand()`, `istSchlitz()` in `modell.js`): `schlitze(p)` findet Leitungen, deren Achse in der Wand liegt. Dazu eine einstellbare Restwand.
- `schlitz-grenzen.js`: `schlitzUrteil(p, e)` sagt je Schlitz `frei` (darf gefräst werden), `mauern` (nur beim Mauern aussparen) oder `statiker`. Tabelle `GRENZEN` je Wanddicke, Quelle ist ein Merkblatt von DGfM/ZDB zum Eurocode 6 (11/2015). **Ungeprüft**, nicht mit der Norm abgeglichen. Eigene Werte stehen in `einstellungen.durchbrueche.grenzen`. Rechnet so, als ob jede Wand trägt.
- `schacht.js`: `schachtGroesse(p, rohre, { reihen, abstand, gedreht })` → Maße und Plätze, `schachtSetzen(p, q, …)` legt Bereich „Schacht“, Stränge mit Pfeilen und Deckendurchbrüche an. Gleiche Regeln wie `abgleichen()`, deshalb ändert ein späterer Abgleich nichts. Bedienung in `freecad-tga/tga/schacht.py`.
- `durchbruchsplan.js`: Gewerk `["durchbruch"]` in `nurGewerke()`, `BLATTARTEN` und Layouts. `nurDurchbrueche(p)` macht die Kopie, `durchbruchTexte(q, gid)` setzt Maße und Texte im Maßstab des Plans. `durchbruchLayouts(p)` in `layout.js` legt je Geschoss einen Plan an.
- `reihenfolge.js`: feste Reihenfolge nach Art (`REIHE`), davon abweichend `layer.reihe` (Zahl auf derselben Skala). `layerSchieben(p, id, "vor" | "zurueck" | "ganz_vor" | "ganz_zurueck" | "standard")`. `szene()` sortiert danach und gibt für FreeCAD die Höhe `v` mit; `HOEHE` muss zu `RANG` in `ansicht.py` passen.
- `bearbeiten.js`: `streckeSchieben`, `punktSetzen`, `verschieben` ziehen Abzweige, Einbauteile und Texte mit. `freecad-tga/tga/fangen.py` ist der Objektfang (reines Python, Raster). Wird beim Verschieben ein Stutzen schräg, macht `begradigen()` ihn wieder gerade.
- `ziehen.js`: `umsetzen(p, id, q, drehung, opt)` versetzt und dreht einen Gegenstand samt Leitungen, auch an eine andere Wand. `maengel(p, nur)` und `probe(p, fn, argumente, ids)` liefern Vorschau und Warnung während des Ziehens (nur neu entstandene Mängel). Gewarnt wird, verboten nichts.
- Direkt mit der Maus: `freecad-tga/tga/direkt.py`. `Direkt` hört je Zeichnung auf Maus und Tasten, solange kein Werkzeug läuft, und startet das Werkzeug `Ziehen` (baut auf `Griffe` in `werkzeuge.py` auf). Doppelklicks behandelt es selbst: FreeCAD meldet sie auf unseren Teilen nicht. Prüfen: `test/cad-ziehen.test.mjs` und `freecad-tga/test/freecad.sh direkt`.
- `wandansicht.js`: `wandAnsicht(p, raumId, { massstab, alle, leitungen })` zeichnet die Wände eines Raums von innen gesehen, mit Achsmaßen und Anschlusshöhen. `wandPdf()`, `wandDxf()`. Nichts wird gespeichert. `bildflaeche()` in `bild-svg.js` ist die Zeichenfläche zum Zoomen und Ziehen für dieses Fenster und den Schnitt.
- `mengen.js`: `leistungen(p)` macht aus `materialliste()` und den Durchbrüchen Titel und Positionen, `gaeb(p, { phase: 81 | 83 })` schreibt GAEB DA XML 3.2 ohne Preise, `tabelle(p)` Excel. Auswahl, Texte und eigene Positionen in `einstellungen.mengen`. Aufbau nach öffentlichen Beschreibungen, nicht gegen das amtliche Schema geprüft.
- `schnitt.js`: `schnittBild(p, schnitt, { hinterWand, beschriften, gewerke, massstab })` liefert Teile wie `szene()`, `schnittPdf()`, `schnittDxf()`. Nur die Linie wird gespeichert, das Bild ist immer aktuell. `bild-svg.js` zeigt Teile im Fenster.
- `hilfen.js`: `paketZeichnen`, `teilen`, `umgehen`, `gleiche`, `raumbuch`. `faerbung.js`: `faerbung(p, "dn" | "v" | "r" | "gefaelle" | "hoehe" | "stand" | "raum_heizlast" | "raum_temperatur" | "raum_heizung" | "raum_stand")` nur für die Anzeige, die Räume rechnet `raumfarben.js`.
- `ifc-tga.js`: `projektIfc(p)` baut auf `einlesen/ifc.js` auf. Rohre, Bögen, Gegenstände, Durchbrüche (`PROVISIONFORVOID`), je Medium ein System. Mit IfcOpenShell geprüft, ohne Meldungen; in Revit nicht getestet.
- FreeCAD: `tga/hilfen.py` (Werkzeuge, Einfärben), Fenster `durchbrueche-fenster.js` und `schnitt-fenster.js`, Prüfung mit `test/freecad.sh hilfen`.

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
| `await cad.vorschlaege(liste, { titel, fest })` | Lösungen in der Zeichnung durchschalten, liefert `{ fertig, zeige(i), uebernehmen(i), abbrechen(), bei(fn) }` |
| `await cad.werkzeug("bereich", { art, medien })` | lässt in FreeCAD zeichnen, liefert die neue Id oder `null` |
| `await cad.geschossUebernehmen(g, { geschoss? })` | eingelesenes Geschoss einfügen, liefert dessen Id |
| `await cad.hintergrundSetzen({ art, name, geschoss, p, breite, hoehe }, inhalt)` | Grundriss hinterlegen (Blob oder Objekt), wird in die FreeCAD-Datei eingebettet; lesen mit `cad.hintergrundLaden(id)` |
| `await cad.datei(name, inhalt)` | fragt nach dem Speicherort (Text, Blob oder Bytes), liefert den Pfad oder `null` |
| `await cad.tabelle(name, [[Blatt, Zeilen]])` | Excel-Datei, erste Zeile = Überschriften |
| `await cad.holen(pfad, methode, daten)` | Auftragsmanager, z. B. `/heizlast`. Auch `fetch("/api/…")` geht, dann mit Kopf `X-TGA` |
| `cad.bei("projekt" \| "auswahl" \| "geschoss", fn)` | läuft bei Änderungen in FreeCAD |
| `await cad.einfaerben(nach)` | Leitungen oder Räume einfärben wie im Reiter „Layer“, `""` = aus |
| `cad.speichern()` | FreeCAD-Datei speichern |

Ausgeliefert werden `/cad/`, `/heizlast-kern/heizflaechen.js`, `/cad-kern/pdf.js`, `/cad-bausteine/`. Nichts aus dem Internet laden.

## Aussehen („Planblatt“)

Das CAD sieht aus wie ein Plan, nicht wie eine Webseite. Alles steht an einer Stelle:

| Datei | Inhalt |
|---|---|
| `freecad-tga/seiten/werte.css` | Farben, Schrift, Maße, hell und dunkel. **Nur hier ändern.** Fenster, Tafel, Dialoge und Zeichenhilfen lesen alle diese Datei |
| `freecad-tga/seiten/fenster.css` | Bedienteile aller Fenster. Ein neues Fenster braucht nur normale `button`, `select`, `h3`, `table` |
| `freecad-tga/tga/stil.py` | dasselbe für Qt: `stil.Dialog`, `stil.QMessageBox`, `stil.QInputDialog`, `stil.farbe(name)`, `stil.bild(name)` |
| `freecad-tga/bilder/zeichnen.mjs` | zeichnet alle Symbole hell und dunkel (`node bilder/zeichnen.mjs`). SVG nicht von Hand ändern |

- Tinte (dunkel gefüllt, `class="haupt"`) löst etwas aus, je Fenster möglichst einmal. Gelb heißt „gerade gewählt“ (`aria-pressed`, `aria-selected`, `.an`). In der Zeichnung liegt dafür ein gelber Marker (`--z-wahl`) hinter dem Teil, seine Farbe bleibt.
- Andere Farben nur für Medien (kalt, warm, Abwasser …) und Meldungen (`class="hinweis"`, `class="stand gut"`, `class="stand schlecht"`).
- Gerade Ecken, keine Schatten, keine Verläufe. Überschriften tragen eine Maßlinie, der Kopf ist aufgeteilt wie ein Schriftfeld.
- Symbole: Umriss in Tinte, gelb nur das, worum es geht.
- Hell oder dunkel folgt FreeCAD. Die Zeichnung liegt immer auf hellem Blatt wie im Druck.
- Schrift: Barlow, SIL Open Font License, liegt samt Lizenz in `freecad-tga/seiten/schrift/`.

## Rohre: Arten und Darstellung
`public/cad/rohre.js`, reines JS. Zeichnung, Berechnung, Materialliste und 3D holen sich Rohrart und Maße alle von dort.

- **Rohrart** (woraus das Rohr ist): `e.rohrart` an Leitung oder Strang. Fehlt sie, gilt die Vorgabe des Gewerks in
  `einstellungen.berechnung` (`rohr_aw`, `rohr_tw`, `rohr_hz`), dieselbe wie im Fenster „Berechnen“. Maße stehen in `rechnen/werte.js`
  unter `rohre` (`[DN, "Außen x Wand", innen]`), Farbe, Bogen und Muffen in `ROHRARTEN`. Neue Rohrart = Eintrag an beiden Stellen.
- **Stil** (wie es aussieht): `e.stil`, sonst `einstellungen.rohrdarstellung.zuordnung[rohrart]`, sonst der mitgelieferte `rohr:<rohrart>`.
- **Schalter** `rohrdarstellung.modus`: `einstrich`, `mehrstrich`, `dreid`. Ein Stil mit leerem `art` folgt ihm.
- Immer über `rohrartSetzen`, `rohrVorgabeSetzen` ändern: Sie nehmen die nächste lieferbare Nennweite und verwerfen alte Rechenwerte.
- `rohrTeile` liefert das Planbild, `rohrReihe` die Reihenfolge übereinander (Teil-Feld `o`), `rohrkoerper` die 3D-Körper, `rohrProbe` Muster für Legende und Vorschau.
- Auf dem Plan ist ein Rohr mindestens 0,8 mm breit (`mindest`), damit dünne Rohre erkennbar bleiben. In 3D gilt das echte Maß.
- Bedienung in FreeCAD: `freecad-tga/tga/rohrtafel.py`. Eigene Stile stehen im Projekt und zusätzlich in den FreeCAD-Einstellungen (`Mod/TGA/Rohrstile`).
- Maße stammen aus Herstellerangaben und freien Quellen, nicht mit Normen abgeglichen.

## Schema (Strangschema Abwasser)

Entsteht aus dem Grundriss (`schemaAusProjekt(projekt)`, nutzt `netz()`) oder direkt (`neuesSchema`, `strangSetzen`, `gegenstandSetzen`, `kanalSetzen`). Gespeichert unter `projekt.einstellungen.schemaAbwasser`. Der Kern braucht keinen Browser:

| Datei | Aufgabe |
|---|---|
| `public/cad/schema-modell.js` | Daten, Ableitung aus dem Grundriss, Bearbeiten, Prüfen (Kanal fehlt, Rückstau, Entlüftung), Übergabe an die Rechnung |
| `public/cad/schema-bild.js` | ordnet alles an und liefert Linien, Kreise und Texte in mm; daraus SVG |
| `public/cad/schema-ausgabe.js` | dieselben Zeichenteile an `ausgabe.js`: DXF (mm) und PDF mit Plankopf |
| `public/cad/schema.js`, `schema.css` | Fenster `oeffnen(cad)`; braucht `cad.projekt`, `cad.aendern`, `cad.zeigen`, `cad.datei` und `cad.bei` |

- Das Schema ist ein Baum zum Kanal hin. Eine Kette ist eine liegende Leitung: Teil 0 liegt am weitesten weg, das letzte mündet zuerst. Teile: `gegenstand`, `zweig` (Abzweig mit eigener Kette), `strang` (mit `anschluesse` je Geschoss und Seite).
- Dimensionen kommen nur aus `rechnen/abwasser.js` und werden nie gespeichert, außer `dnFest` (von Hand festgelegt).
- `stempel` merkt sich den Stand des Grundrisses. Weicht er ab, bietet das Fenster „Schema neu erzeugen“ an.
- Regenwasser: Regenstränge haben `medium: "rw"`. Getrennt fließen sie in ein Teil mit `ende: "regen"`, als Mischwasser (`schema.misch`) in die Grundleitung zum Kanal. Dach- und Hofabläufe brauchen eine Fläche. `schema.regen_r` ist die Regenspende, sonst gilt der angenommene Startwert.
- Nebenlüftungen, Notüberläufe und Druckleitungen hinter Hebeanlagen werden nicht bemessen.
- Aufbau der Zeichnung wie ein Schnitt durchs Haus: Decken als Balken, Gegenstände stehen auf dem Fußboden, ihre Sammelleitung hängt unter der Decke darunter (Dachabläufe: unter dem Dach). Strichdicke: Fallstrang und Grundleitung, Sammelleitung, einzelner Anschluss. Unter der Zeichnung stehen Tabelle und Legende. Maße oben in `schema-bild.js` (`M`). Der Test „Zeichnung ohne Überdeckungen“ findet Text auf Text und Leitungen durch Text.

## Schema Trinkwasser

Eigenes Fenster (`schema_tw`), gleiche Bedienung und gleiches Aussehen wie beim Abwasser. Gespeichert unter `projekt.einstellungen.schemaTrinkwasser`.

| Datei | Aufgabe |
| --- | --- |
| `public/cad/schema-tw-modell.js` | Daten, Ableitung aus dem Grundriss (`twAusProjekt`), freies Zeichnen (`twNeu`), Bearbeiten, Prüfen, Rechnen (`twRechnen`) |
| `public/cad/schema-tw-bild.js` | Anordnung und Zeichnung (`twZeichnen`), Ziel unter der Maus (`twZielBei`) |
| `public/cad/schema-tw.js` | Fenster `oeffnen(cad)` |
| `public/cad/schema-zeichen.js`, `schema-fenster.js` | Bausteine für beide Schemata: Decken, Gegenstände, Tabelle, Legende; Eingabefelder, Datei ausgeben |

- Die Leitungen bleiben das echte Netz aus dem Grundriss: `knoten` und `strecken` je Medium (`twk`, `tww`, `twz`), von der Quelle weg gerichtet. Gerechnet wird mit demselben Kern wie im Fenster „Berechnen“ (`trinkwasserLoesen` in `netz-cad.js`), die Nennweiten sind deshalb gleich.
- `straenge` fassen kalt, warm und Zirkulation zusammen, die nebeneinander stehen. `gegenstaende` hängen an einem Strang (`an`, `seite`) oder direkt an der Verteilung.
- Wandscheiben kommen aus dem Katalog (Feld `scheibe` am Anschluss). Läuft die Leitung weiter, wird eine Doppelwandscheibe gezeichnet, ohne Wandscheibe ein kleiner Kreis. `ohneScheiben` schaltet sie je Gegenstand ab.
- Von Hand gesetzte Leitungen haben angenommene Längen (`angenommen`), das Fenster weist darauf hin. „Übliche Armaturen ergänzen“ ist ein Vorschlag ohne Normabgleich.
- „Neu erzeugen“ ersetzt Änderungen von Hand; Rückgängig holt sie zurück.

## Entwässerungsgegenstände

`katalog-abwasser.js` enthält alles, was Abwasser oder Regenwasser liefert, führt oder aufnimmt (70 mit den älteren aus `katalog.js`). Neuer Gegenstand = ein Eintrag dort (Zeichen, Seitenansicht fürs Schema, Kürzel, 3D-Körper, Anschlüsse) plus Rechenwert in `rechnen/werte.js`. Was er tut, sagen Merkmale statt fester Listen im Code: `regen`, `einbau`, `schacht`, `pumpe`, `ende`, `schutz`, `belueftet`, `abscheider` (Erklärung am Dateianfang).

- 3D: `freecad-tga/tga/koerper.py` baut die Körper aus Quadern, Zylindern und Wannen. Einbauteile liegen auf der Höhe ihrer Leitung.
- Einbauteile stehen im Schema in Fließrichtung. Kanal, Schächte und andere Ziele rasten beim Setzen auf der Leitung ein.
- `annahme` am Rechenwert: In den Tabellen gibt es keinen eigenen Wert, die App sagt das beim Rechnen.
- Nicht berechnet: Größe von Abscheidern, Rigole, Sickerschacht, Zisterne, Grube, Druckleitung hinter Pumpen.
- Prüfen: `test/cad-abwasser-gegenstaende.test.mjs` und in FreeCAD `freecad-tga/test/freecad.sh gegenstaende` (setzt jeden Gegenstand mit der Maus).

## Mehrere Geschosse, Pläne, Material

| Aufruf | Aufgabe |
|---|---|
| `geschossUebertragen(p, von, nach, was?, { ersetzen })` in `bearbeiten.js` | Planung in andere Geschosse kopieren. Gleiches an gleicher Stelle wird nicht doppelt angelegt, vorhandene Steigstränge bleiben |
| `kopieren(p, elemente, dx, dy)` | Steigstränge kommen in allen Geschossen mit und bekommen eine neue Nummer |
| `pdfProjekt(p, { geschosse, blattart, format })` in `ausgabe.js` | Seiten je Geschoss, `blattart` siehe `BLATTARTEN` (`nurGewerke` filtert). Plannummer bekommt Gewerk und Geschoss angehängt |
| `dxfProjekt(p, { geschosse: [id] })` | ein Geschoss, mehrere Ids legen sie auf ihrer Höhe übereinander |
| `materialliste(p)` in `material.js` | Rohrmeter, Formstücke, Gegenstände je Geschoss; `freecad-tga/tga/tabelle.py` schreibt daraus Excel |
| `geschossWahl(projekt, dateiname, texte)` in `einlesen/geschoss.js` | erkennt das Geschoss eines Plans |

## Pläne und Beschriftungsstile

| Datei | Aufgabe |
|---|---|
| `stile.js` | Vorgaben und Verwaltung der Stile. Ein Maßstab gehört nur zu einem Stil. `stilFuer(p, M)` → passender, sonst nächstgelegener |
| `massstab.js` | `massstabWechseln(p, M)`: automatische Texte und Maßketten neu setzen, Verschobenes je Maßstab merken. `stilAnwenden(p, alt)` nach Stiländerung |
| `layout.js` | Plan → Blatt: `layoutSeite`, `layoutsPdf`, `layoutDxf`, Vorschau `seiteSvg`, `auswege` und `aufteilen`, wenn es nicht passt |
| `plaene.js`, `plaene.css` | Fenster „Pläne“ |

- Ein Plan ändert die Zeichnung nie: `fuerLayout` arbeitet auf einer Kopie und stellt dort den Maßstab um.
- Schrifthöhen und Abstände immer in mm auf dem Papier, im Raum also × `massstab / 1000`.
- Gemerkte Lagen: automatische Texte am Bauteil (`textLagen[Maßstab]`), eigene Texte und Maße an sich selbst (`lagen[Maßstab]`). `auto` am Text hält die automatisch gesetzte Lage fest, eine andere heißt „von Hand verschoben“.
- `ohneText` am Bauteil: Beschriftung wurde gelöscht und wird nicht von selbst ergänzt.
- `planOhneMasse` blendet Maße und Texte im hinterlegten Grundriss aus, damit neben den eigenen Maßketten nichts doppelt steht.
- Die Vorgabe für neue Projekte liegt als `TGA-Vorgaben.json` im FreeCAD-Benutzerordner.

## Rechenkern (`public/cad/rechnen/`)

Läuft ohne Oberfläche und ohne Browser. Abwasser, Regenwasser, Trinkwasser, Zirkulation, Heizung und Fußbodenheizung kennen die Zeichnung nicht, sie bekommen ein einfaches Leitungsnetz. nur `netz-cad.js` hängt am Datenmodell oben.

| Datei | Inhalt |
|---|---|
| `werte.js` | alle Startwerte mit Quellen. Eigene Werte-Datei: `werteMischen()`, `werteFehler()` |
| `abwasser.js` | `abwasserRechnen(teile, { k, werte })`, Baum zum Kanal: Schmutz-, Regen- und Mischwasser |
| `trinkwasser.js` | `trinkwasserRechnen({ kalt, warm }, …)`: Spitzendurchfluss, Dimension, Druck bis zu jeder Entnahmestelle |
| `zirkulation.js` | `zirkulationRechnen({ warm, zirkulation, verbindungen }, …)`: Wärmeverlust, Wassermenge je Ast, Dimension, Pumpe, Drosselung |
| `heizung.js` | `heizungRechnen({ vorlauf, ruecklauf }, …)`: Dimension, Pumpe, Abgleich |
| `fussboden.js` | `fbhRaum(raum, …)`: Verlegeabstand, Heizkreise, Durchfluss, fehlende Leistung |
| `ausdehnung.js` | `gefaessHeizung()`, `gefaessTrinkwasser()`: Größe, Vordruck und Rechenweg des Ausdehnungsgefäßes |
| `waermedehnung.js` | `dehnung()`: Längenänderung, Zahl und Schenkel der Dehnungsbögen. `geradeStrecken()`: gerade Strecken über Leitungsgrenzen hinweg |
| `speicher.js` | `wohnungenAusZeichnung(p)` und `speicherGroesse()`: Bedarfskennzahl N und Größe des Warmwasserspeichers |
| `puffer.js` | `pufferGroesse()`: Liter je kW, Sperrzeit und Mindestmenge |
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
- Versetzte Fallleitung (`abwasser.verzug`): Bis 1 m Versprung darf dort nichts angeschlossen werden. Liegen mehr als 10 m Fallleitung darüber, prüft `versetzteFallleitungen()` den Abstand der Anschlüsse zu den Bögen, nennt eine nötige Umgehungsleitung und gibt der Fallleitung die Nennweite des liegenden Stücks. Das ist der Stand des Normentwurfs von 2025, die fertige Norm kann abweichen. Das freie Schema kennt keine Stranglängen, dort wird nichts geprüft.
- Grundleitung außen (`abwasser.aussen`): `liegtAussen()` erkennt sie an den Räumen aller Geschosse. Sie darf zu 70 % gefüllt sein und muss mindestens 0,7 m/s erreichen. Liegt nur ein Teil draußen, gilt weiter die kleinere Füllung.
- Belüftete Anschlussleitung (`abwasser.belueftet`): Warnung über 10 m Länge oder 3 m Höhenunterschied.
- Fußbodenheizung (`fbh.unten`): `lageUnten()` erkennt, was unter dem Raum liegt (unterstes Geschoss = Erdreich, sonst der Raum darunter, unbeheizt bis 15 °C). Am Raum umstellbar. Die Temperaturen darunter sind Annahmen.
- Ausdehnungsgefäß Heizung (`heizung.gefaess`): Der Inhalt kommt aus Rohren, Fußbodenheizung und Heizkörpern (9 l je kW Normleistung), dazu `werte.inhalt` an Puffer, Wärmeerzeuger und Wärmepumpe. Ohne Pufferinhalt gibt es kein Ergebnis. Gerechnet wird mindestens mit 70 °C und wie für eine einzige Anlage. Trinkwasser (`trinkwasser.gefaess`): nur mit `werte.inhalt` am Speicher, Ruhedruck 4 bar ist angenommen, die Leitung zum Gefäß wird nicht bemessen. Beide sind gegen die Tabellen von bosy-online gerechnet (`test/cad-ausdehnung.test.mjs`). `werte.liter` am Gefäß (`hz_mag`, `tw_mag`) legt die Größe von Hand fest, sonst schreibt „Eintragen“ sie nach `berechnet.liter`.
- Wärmedehnung (`trinkwasser.dehnung`, `heizung.dehnung`): nur Warmwasser, Zirkulation, Vor- und Rücklauf. Einbau bei 10 °C ist angenommen. Ab 10 m gerader Strecke kommt eine Warnung mit der Schenkellänge. Ein Versatz unterbricht die Strecke nur, wenn er so lang ist wie der nötige Schenkel. Dehnung je Rohrart und die Formel für Kupfer und Stahl stehen bei bosy-online.de, die Beiwerte für Verbundrohr und PP-R sind aus dem Biegeschenkel der SBZ für die halbe Dehnung umgerechnet. Einstellbar: `dehn_einbau`, `dehn_grenze`, `tw_temp` in `einstellungen.berechnung`, je Rohrart `dehnung` und `bogen` in der Werte-Datei. Festpunkte und Schiebestücke kennt die Zeichnung nicht.
- Speichergröße (`trinkwasser.speicher`): Verfahren der DIN 4708 nach bosy-online.de, nur für Wohnhäuser. Jede Küche ist eine Wohnung. Wohn-, Schlaf-, Kinder-, Ess- und Arbeitszimmer zählen als Zimmer, Küche, Bad und Flur nicht (Annahme). Es zählt nur die größte Badewanne oder Dusche der Wohnung. Die Literzahl kommt aus dem Datenblatt eines Herstellers und ist nur ein Beispiel, eigene Speicher in `speicher.reihe`. Eigene Angaben je Wohnung: `einstellungen.berechnung.wohnungen[Raum-id der Küche] = { personen, bad }`. „Ganzes Haus“ trägt den Vorschlag als Annahme ein (`werte.inhaltAngenommen`).
- Puffergröße (`heizung.puffer`): 20 l je kW (IKZ-Haustechnik 22/2014) und mindestens 3 l je kW (VdZ-Leitfaden Wärmepumpen), beides ungeprüft. bosy-online.de erklärt Zweck und Anschlussarten, nennt aber keine Literzahl. Warmwasser und Heizung laufen an der Wärmepumpe nacheinander: In der gemeinsamen Leitung zählt die größere Menge, nicht die Summe.
- Noch nicht drin: Überströmventil beim Reihenspeicher, Kombispeicher, mehrere Wärmepumpen an einem Puffer.
- Rohrschellen (`schellen.js`): je gerades Stück ab 0,5 m Länge geteilt durch Abstand, aufgerundet. Fallleitungen mindestens zwei je Geschoss, KG und Leitungen im Erdreich keine. Eigene Abstände in `einstellungen.mengen.schellen_abstand`, nicht in der Werte-Datei.
- Nicht enthalten: Vorschaltgefäß, Druckleitungen von Hebeanlagen, Ringnetze, Rückhaltung und Überflutungsnachweis.
