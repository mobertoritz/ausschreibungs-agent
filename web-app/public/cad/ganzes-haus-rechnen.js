// Rechnet „Ganzes Haus“ im Hintergrund, damit das Fenster bedienbar bleibt und sich abbrechen lässt. Aufrufer: ganzes-haus-fenster.js
// Hinein: { p, id, wahl } = ein Schritt oder { p } = nur die Prüfliste. Heraus: { melde }, { frage } (KI, antwortet das Fenster), { erg } oder { fehler }
// Beim Verlegen rechnen mehrere Wege nebeneinander: Dafür startet sich diese Datei selbst noch einmal mit { verlegen: [p, opt] }.
import { pruefliste, schritt } from "./ganzes-haus.js";
import { platzSchaffen, verlegen3d } from "./routing-3d.js";
import { berechne, eintragen } from "./rechnen/netz-cad.js";
import { werteMischen } from "./rechnen/werte.js";
let warten = null;
const neben = (...verlegen) => new Promise((ok, nein) => {
  const w = new Worker(import.meta.url, { type: "module" }), ende = (fn, x) => { w.terminate(); fn(x); };
  w.onmessage = ({ data: d }) => ("fehler" in d ? ende(nein, new Error(d.fehler)) : ende(ok, d.erg)); w.onerror = (e) => ende(nein, new Error(e.message || "Rechnen im Hintergrund ging nicht"));
  w.postMessage({ verlegen });
});
self.onmessage = async ({ data: d }) => {
  if ("antwort" in d || d.kiFehler) { const w = warten; warten = null; if (w) d.kiFehler ? w.nein(new Error(d.kiFehler)) : w.ok(d.antwort); return; }
  try {
    if (d.verlegen) return self.postMessage({ erg: verlegen3d(...d.verlegen) });
    const hf = await import("/heizlast-kern/heizflaechen.js").catch(() => null); // gleiche Heizkörper-Rechnung wie im Fenster „Berechnen“
    if (d.platz) { // Fenster „Leitungen verlegen“: enge Stellen nach dem Berechnen lösen
      const { geschosse, gewerke, werte } = d.platz, rechnen = (x) => { if (gewerke.length) eintragen(x, berechne(x, { werte: werteMischen(werte), hf }), gewerke); };
      return self.postMessage({ erg: await platzSchaffen(d.p, { geschosse, rechnen, melde: (melde) => self.postMessage({ melde }) }) });
    }
    if (!d.id) return self.postMessage({ erg: pruefliste(d.p) });
    const hilfe = { hf, verlegen: neben, melde: (melde) => self.postMessage({ melde }), frage: (text, art) => new Promise((ok, nein) => { warten = { ok, nein }; self.postMessage({ frage: text, art }); }) };
    self.postMessage({ erg: await schritt(d.p, d.id, d.wahl, hilfe) });
  } catch (e) { console.error(e); self.postMessage({ fehler: String((e && e.message) || e) }); }
};
