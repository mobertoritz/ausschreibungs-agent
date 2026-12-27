# Revit-Umwandler

Kleines Programm, das aus einer Revit-Datei (`*.rvt`, Revit 2015 bis 2027) eine IFC-Datei macht. Das TGA-CAD ruft es auf, wenn im Fenster „IFC-Gebäude laden“ eine Revit-Datei gewählt wird. Revit muss nicht installiert sein. Die Datei bleibt auf dem PC.

Das Lesen macht [BIMCraft](https://github.com/ipedrax/bimcraft) (Apache-2.0), fest auf einen geprüften Stand gesetzt (`Cargo.toml`).

| Datei | Zweck |
|---|---|
| `src/main.rs` | ruft BIMCraft auf, gibt Glasfassaden einen Körper, meldet Fehler als eine Zeile JSON |
| `lizenzen.mjs` | sammelt alle Lizenztexte in `bin/LIZENZEN.txt`, bricht bei unpassender Lizenz ab |
| `pruefen.mjs` | prüft das fertige Programm an einer echten Revit-Datei (wird geladen und wieder gelöscht) |
| `bin/` | fertiges Programm und Lizenztexte, nicht im Repo |

## Bauen
Am einfachsten auf GitHub: Ablauf „Revit-Umwandler bauen“ starten, das Ergebnis „revit-umwandler“ nach `bin/` entpacken.

Selbst bauen (rund 10 Minuten, braucht [Rust](https://rustup.rs)):
```
cargo build --release --locked --target x86_64-pc-windows-gnu
cp target/x86_64-pc-windows-gnu/release/rvt-nach-ifc.exe bin/
node lizenzen.mjs
node pruefen.mjs bin/rvt-nach-ifc.exe
```
Unter Linux zum Entwickeln: `cargo build --release --locked`, Ergebnis als `bin/rvt-nach-ifc`.

Danach packt `node ../bauen.mjs --paket` (oder `--buero`) Programm und Lizenztexte mit ein. Fehlt das Programm, meldet das der Bau, und im CAD steht beim Laden einer Revit-Datei, dass der Umwandler fehlt.

## Neue Fassung von BIMCraft
In `Cargo.toml` beide `rev` ändern, `cargo update -p bimcraft-rvt -p bimcraft-core`, bauen, `pruefen.mjs` laufen lassen (zweite Angabe: Ordner mit eigenen Revit-Dateien zum Vergleichen). Kann BIMCraft neuere Revit-Fassungen, die Zahl in `src/main.rs` (`FASSUNGEN`), in `tga/revit.py` und im Fenster (`web-app/public/cad/ifc-fenster.js`) anpassen.

## Grenzen
- Glasfassaden werden eine dünne Außenwand mit großem Fenster.
- Räume an offenen Stellen kommen ohne Namen, siehe `web-app/public/cad/einlesen/revit-haus.js`.
- Das Programm ist nicht signiert. Ein Virenschutz kann es beim ersten Start sperren, das Fenster nennt dann die Datei zum Freigeben.
- Autodesk veröffentlicht den Aufbau von Revit-Dateien nicht. Eine neue Revit-Fassung geht deshalb erst, wenn BIMCraft sie kann.
