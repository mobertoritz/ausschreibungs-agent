// Hilft test/ifc.py: tut das, was das Fenster „IFC-Gebäude laden“ beim Übernehmen tut.
//   node ifc-haus.mjs <haus.ifc> <projekt.json> → { projekt, hintergrund: [{ h, base64 }], lage }
import { readFileSync } from "node:fs";
import { dateiZuText } from "../../web-app/public/ifc/ifc-lesen.js";
import { gebaeudeAusIfc, ifcUebernehmen, deckenVorschlag, zieleVorschlagen } from "../../web-app/public/cad/einlesen/ifc-gebaeude.js";

const text = await dateiZuText(readFileSync(process.argv[2])), projekt = JSON.parse(readFileSync(process.argv[3], "utf8")), alt = (projekt.einstellungen || {}).ifc;
const haus = gebaeudeAusIfc(text, alt ? { lage: alt.lage } : {}), ziele = zieleVorschlagen(projekt, haus); haus.datei = "haus.ifc";
const da = ifcUebernehmen(projekt, haus, { ...deckenVorschlag(haus), geschosse: haus.geschosse.map((g, i) => ({ i, ziel: ziele[i] })), rohre: false }); // hier geht es ums Gebäude, Rohre prüft rohre-laden.py
const hintergrund = da.map((x) => ({ h: { art: "vektor", quelle: "ifc", name: "haus.ifc", geschoss: x.id, p: [0, 0], breite: 0, hoehe: 0 }, base64: Buffer.from(JSON.stringify(haus.geschosse[x.i].hintergrund || { linien: [[0, 0, 5, 0]] })).toString("base64") }));
process.stdout.write(JSON.stringify({ projekt, hintergrund, lage: haus.lage }));
