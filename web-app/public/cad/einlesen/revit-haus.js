// =====================================================================
//  Gebäude aus einer Revit-Datei nachbessern
//  Der Umwandler (freecad-tga/umwandler, BIMCraft) macht aus *.rvt eine IFC-Datei, ifc-gebaeude.js liest sie wie jede andere.
//  Zwei Dinge sind danach noch anders als bei einer IFC aus Revit selbst:
//  1. Räume reichen dort bis zur Wandmitte und wären 6 bis 11 % zu groß. Hier werden sie aus den Wänden neu gerechnet,
//     Name, Nummer und Nutzung bleiben aus der Datei.
//  2. Was der Umwandler weglässt, meldet er auf Englisch mit Revit-Nummern. Hier wird daraus eine kurze deutsche Meldung.
// =====================================================================
import { innenpunkt, raeumeErgaenzen } from "./erkennen.js";
import { punktInPoly } from "./geometrie.js";

const viele = (n, ein, mehr) => `${n} ${n === 1 ? ein : mehr}`;
const HOHLRAUM = 1; // m²: kleinere Flächen ohne Namen sind Hohlräume zwischen Wänden und Schächte, keine Räume

// revit: Antwort des Umwandlers { revit: Jahr, glas, hinweise: ["3 rooms left out, …"] }
export function revitAnpassen(haus, revit) {
  const z = { offen: 0, gemeinsam: 0, ohneName: 0, hohl: 0 };
  haus.geschosse.forEach((g, i) => raeumeRechnen(g, i, z));
  if (revit.revit) haus.programm = "Revit " + revit.revit;
  haus.hinweise = meldungen(haus.hinweise, revit, z);
  return haus;
}

function raeumeRechnen(g, i, z) {
  const datei = g.erkannt ? [] : g.raeume; // „erkannt“: waren schon aus den Wänden gerechnet, die Datei kannte keine
  const neu = g.waende.length ? raeumeErgaenzen({ waende: g.waende.map((w) => ({ ...w })), oeffnungen: g.oeffnungen.map((o) => ({ ...o })), raeume: [], warnungen: [] }, null, {}).raeume : [];
  if (!neu.length) { for (const r of datei) { r.unsicher = OFFEN; z.offen++; } return; }
  const mitte = new Map(datei.map((r) => [r, innenpunkt(r.umriss)])), benutzt = new Set(), fertig = [];
  let laufend = 0;
  for (const n of neu) {
    const drin = datei.filter((r) => !benutzt.has(r) && punktInPoly(...mitte.get(r), n.polygon)); drin.forEach((r) => benutzt.add(r));
    if (!drin.length) {
      if (n.flaeche < HOHLRAUM) { z.hohl++; continue; }
      z.ohneName++; fertig.push({ id: null, nr: "", name: `Raum ${++laufend}`, nutzung: "sonstiges", umriss: n.polygon, hoehe: g.raumhoehe, beheizt: true, unsicher: "Raumname fehlt", flaeche: n.flaeche });
      continue;
    }
    // Mehrere Räume ohne Wand dazwischen (in Revit nur mit einer Linie getrennt) sind für die Heizung ein Raum
    drin.sort((a, b) => b.flaeche - a.flaeche); const r = drin[0]; let unsicher = r.unsicher || null;
    if (drin.length > 1) { z.gemeinsam++; unsicher = `In Revit sind das ${drin.length} Räume, dazwischen steht keine Wand`; }
    fertig.push({ ...r, nr: drin.map((x) => x.nr).filter(Boolean).join(", "), name: [...new Set(drin.map((x) => x.name))].join(" / "), umriss: n.polygon, flaeche: n.flaeche, beheizt: drin.some((x) => x.beheizt), unsicher });
  }
  for (const r of datei) if (!benutzt.has(r)) { z.offen++; fertig.push({ ...r, unsicher: OFFEN }); }
  const kennungen = new Set(fertig.map((r) => r.id)); let k = 0;
  for (const r of fertig) if (!r.id) { do r.id = `rv${i}_${++k}`; while (kennungen.has(r.id)); kennungen.add(r.id); }
  g.raeume = fertig; g.erkannt = datei.length === 0;
}
const OFFEN = "Die Wände schließen den Raum nicht ganz, die Fläche reicht bis zur Wandmitte";

// „12 rooms left out, <Grund> (ids 1, 2, …)“ → { rooms: 12 }
export function weggelassen(liste) {
  const m = {};
  for (const t of liste || []) { const a = /^(\d+) ([a-z ]+?) left out[,:]/.exec(t); if (!a) continue; const art = a[2].replace(/s$/, ""); m[art] = (m[art] || 0) + +a[1]; }
  return m;
}

function meldungen(alt, revit, z) {
  const w = weggelassen(revit.hinweise), l = [], warn = (text) => l.push({ text, stufe: "warnung" }), info = (text) => l.push({ text, stufe: "info" });
  const glas = alt.find((x) => /Glasfassade/.test(x.text));
  if (glas) warn(`${/^\d+ \S+/.exec(glas.text)[0]} ${/^1 /.test(glas.text) ? "ist" : "sind"} vereinfacht: dünne Außenwand mit einem großen Fenster. Pfosten und geschlossene Felder fehlen. Bitte die Fensterflächen vor der Heizlast prüfen.`);
  const ohneForm = +(/^(\d+) W[aä]nd.* keine lesbare Form/.exec(alt.map((x) => x.text).find((t) => /keine lesbare Form/.test(t)) || "") || [])[1] || 0;
  if (ohneForm) warn(`${viele(ohneForm, "Glasfassade steckt", "Glasfassaden stecken")} in einer festen Wand und fehl${ohneForm === 1 ? "t" : "en"}. Dort ist jetzt nur Wand. Fenster bitte von Hand ergänzen.`);
  if (z.ohneName) warn(`${viele(z.ohneName, "Raum hat", "Räume haben")} keinen Namen (gelb im Plan). Das passiert neben Glasfassaden und dort, wo Revit Räume nur mit einer Linie trennt. Namen kannst du nach dem Übernehmen in FreeCAD ändern.`);
  if (z.gemeinsam) warn(`${viele(z.gemeinsam, "Fläche steht", "Flächen stehen")} in Revit für mehrere Räume ohne Wand dazwischen. Hier ist das je ein Raum mit allen Namen.`);
  if (z.offen) warn(`${viele(z.offen, "Raum ist", "Räume sind")} nicht ganz von Wänden umschlossen. Dort ist die Fläche etwas zu groß (bis zur Wandmitte). Bitte nachmessen.`);
  if (w.wall) warn(`${viele(w.wall, "Wand ließ", "Wände ließen")} sich nicht aus der Revit-Datei lesen und fehl${w.wall === 1 ? "t" : "en"}. Bitte den Grundriss mit dem Plan vergleichen.`);
  const o = (w.door || 0) + (w.window || 0); if (o) warn(`${viele(o, "Fenster oder Tür", "Fenster und Türen")} ließ${o === 1 ? "" : "en"} sich nicht lesen und fehl${o === 1 ? "t" : "en"}, meist in Glasfassaden.`);
  if (w.level) info(`${viele(w.level, "Hilfsebene", "Hilfsebenen")} aus Revit ${w.level === 1 ? "ist" : "sind"} weggelassen.`);
  const d = (w.floor || 0) + (w.roof || 0) + (w.ceiling || 0); if (d) info(`${viele(d, "Decke oder Dachfläche fehlt", "Decken und Dachflächen fehlen")}. Bitte die Deckenmaße hier im Fenster prüfen.`);
  info("Die Raumflächen sind zwischen den Wänden gerechnet, Namen und Nummern kommen aus Revit.");
  if (z.hohl) info(`${viele(z.hohl, "kleiner Hohlraum", "kleine Hohlräume")} unter 1 m² zwischen Wänden ${z.hohl === 1 ? "ist" : "sind"} nicht als Raum eingetragen.`);
  // Über Räume und Fassaden ist oben schon alles gesagt; „IFC noch einmal ausgeben“ passt bei Revit nicht
  return [...l.filter((x) => x.stufe === "warnung"), ...alt.filter((x) => !/Glasfassade|fehlen die Räume|lesbare Grundfläche|keine lesbare Form/.test(x.text)), ...l.filter((x) => x.stufe !== "warnung")];
}
