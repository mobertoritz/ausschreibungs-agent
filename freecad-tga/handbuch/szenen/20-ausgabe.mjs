// Kapitel Ausgabe: PDF-Plan, DXF, IFC, Materialliste, Raumbuch, KI-Zugang. Braucht 02-beispiel-plaene (bsp-fertig).
import { bild, fc, projekt, pruefe, speichert, warte } from "../helfer.mjs";

const weg = () => fc(`r = fenster() is not Gui.getMainWindow()
if r: f = fenster(); QtCore.QTimer.singleShot(0, f.reject)`);
export default async function () {
  await projekt("bsp-fertig");
  await fc(`befehl("TGA_PDF")`); await warte(700); await bild("aus-pdf");
  let l = await speichert(() => fc(`druecke("Plan speichern …")`)); pruefe("PDF-Plan", l[0][1] > 20000, l); await warte(500); await weg();
  for (const [b, e, kb] of [["DXF", ".dxf", 20], ["IFC", ".ifc", 20], ["Material", "", 1], ["Raumbuch", "", 1]]) {
    l = await speichert(() => fc(`befehl("TGA_${b}")`)); pruefe(`${b}: ${l.map((x) => x[0])}`, l[0][0].endsWith(e) && l[0][1] > kb * 1000, l); await warte(500); await weg(); await warte(200);
  }
  await fc(`befehl("TGA_KiZugang")`); await warte(700); await bild("aus-ki"); await weg();
}
