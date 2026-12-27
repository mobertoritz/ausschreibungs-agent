// Liest das Gebäude aus einer IFC-Datei im Hintergrund (Web Worker), damit das Fenster bedienbar bleibt.
// Rein: { datei, revit } (einmal, File oder Blob; revit = Antwort des Umwandlers, wenn die IFC aus einer Revit-Datei stammt), danach { nr, opt } so oft wie nötig (Gebäude, Drehung, Lage).
// Raus: { nr, anteil, schritt } … dann { nr, haus } oder { nr, fehler, code }.
import { dateiZuText, zipEntpacken } from "../../ifc/ifc-lesen.js";
import { gebaeudeAusIfc } from "./ifc-gebaeude.js";
import { revitAnpassen } from "./revit-haus.js";

let datei = null, text = null, revit = null;
self.onmessage = async (e) => {
  if (e.data.datei) { datei = e.data.datei; revit = e.data.revit || null; text = null; return; }
  const { nr, opt } = e.data;
  try {
    if (text == null) { self.postMessage({ nr, anteil: 0, schritt: "Datei öffnen" }); text = await dateiZuText(await datei.arrayBuffer(), (u8) => zipEntpacken(u8)); }
    let zuletzt = 0;
    const haus = gebaeudeAusIfc(text, { ...opt, fortschritt: (anteil, schritt) => { const t = Date.now(); if (t - zuletzt > 80) { zuletzt = t; self.postMessage({ nr, anteil, schritt }); } } });
    self.postMessage({ nr, haus: revit ? revitAnpassen(haus, revit) : haus });
  } catch (f) {
    console.error(f);
    self.postMessage({ nr, code: (f && f.code) || "fehler", fehler: f && f.name === "NotReadableError" ? "Die Datei ist nicht mehr lesbar. Vielleicht wurde sie verschoben oder ist noch in einem anderen Programm offen." : f && f.code ? f.message : revit ? "Aus dieser Revit-Datei ließ sich kein Gebäude bauen. Bitte den Absender, das Modell als IFC auszugeben." : "Diese IFC-Datei konnte nicht gelesen werden. Bitte noch einmal ausgeben lassen, am besten als „IFC4 Reference View“ oder „IFC2x3 Coordination View“." });
  }
};
