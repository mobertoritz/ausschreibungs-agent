// Liest eine IFC-Datei im Hintergrund (Web Worker), damit die Seite bedienbar bleibt.
// Nachricht rein: File/Blob. Nachrichten raus: { fortschritt, schritt } … { modell } oder { fehler, code }.
import { ifcLesen, dateiZuText, zipEntpacken, IfcFehler } from "./ifc-lesen.js";

self.onmessage = async (e) => {
  try {
    const datei = e.data;
    self.postMessage({ fortschritt: 0, schritt: "laden" });
    const text = await dateiZuText(await datei.arrayBuffer(), (u8) => zipEntpacken(u8));
    const modell = ifcLesen(text, { fortschritt: (a, schritt) => self.postMessage({ fortschritt: a, schritt }) });
    const puffer = modell.geometrie ? modell.geometrie.teile.map((t) => t.pos.buffer) : [];
    self.postMessage({ modell }, puffer);
  } catch (f) {
    self.postMessage({ fehler: f instanceof IfcFehler ? f.message : "Die Datei konnte nicht gelesen werden: " + (f && f.message || f), code: f && f.code || "fehler" });
  }
};
