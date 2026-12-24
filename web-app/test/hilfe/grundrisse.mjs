// ERFUNDENE Grundrisse zum Prüfen des Verlegens (keine Kundenpläne): verschiedene Formen, Schacht innen und außen, zwei Stränge, gedreht.
import { neuesProjekt, geschossUebernehmen, neuesElement } from "../../public/cad/modell.js";
import { platzieren, straengeSetzen, straengeAnwenden } from "../../public/cad/platzieren.js";
import { beispielProjekt as routingBeispiel } from "../../public/cad/beispiel-routing.js";
import { beispielProjekt as beispielhaus } from "../../public/cad/beispiel.js";

// waende: [x1, y1, x2, y2, dicke, [türen: [abstand, breite]…], [fenster …]] als Achsen; dicke ≥ 0,3 = Außenwand. raeume: [name, x1, y1, x2, y2]
function bauGeschoss(waende, raeume, D = (q) => q) {
  const g = { name: "Erdgeschoss", kurz: "EG", z: 0, hoehe: 2.75, oeffnungen: [], raeume: raeume.map(([n, a, b, c, d]) => ({ name: n, umriss: [[a, b], [c, b], [c, d], [a, d]].map(D) })),
    waende: waende.map(([a, b, c, d, dicke], i) => ({ id: "w" + i, a: D([a, b]), b: D([c, d]), dicke, art: dicke >= 0.3 ? "aussen" : "innen" })) };
  waende.forEach((x, i) => { for (const [art, l] of [["tuer", x[5]], ["fenster", x[6]]]) for (const [abstand, breite] of l || []) g.oeffnungen.push({ wand: "w" + i, art, abstand, breite, hoehe: 2, bruestung: art === "tuer" ? 0 : 0.9 }); });
  return g;
}
function bau(name, waende, raeume, schaechte, quellen = [], drehung = 0) {
  const w = (drehung * Math.PI) / 180, D = ([x, y]) => [Math.round((x * Math.cos(w) - y * Math.sin(w)) * 1e4) / 1e4, Math.round((x * Math.sin(w) + y * Math.cos(w)) * 1e4) / 1e4];
  const p = neuesProjekt(name); geschossUebernehmen(p, bauGeschoss(waende, raeume, D), { geschoss: "eg" });
  for (const [a, b, c, d] of schaechte) p.elemente.push(neuesElement("bereich", { geschoss: "eg", art: "schacht", umriss: [[a, b], [c, b], [c, d], [a, d]].map(D) }));
  for (const [art, x, y, dr] of quellen) p.elemente.push(neuesElement("gegenstand", { geschoss: "eg", art, p: D([x, y]), drehung: dr + drehung }));
  p.elemente.push(...platzieren(p, { geschoss: "eg" }).neu);
  return straengeAnwenden(p, straengeSetzen(p, { geschoss: "eg" }));
}
const wohnung = (drehung) => bau("Wohnung mit innenliegendem Bad" + (drehung ? ", gedreht" : ""), [
  [0, 0, 12, 0, 0.36, [], [[2.5, 1.8], [7, 1.5], [10.3, 1.2]]], [12, 0, 12, 9, 0.36, [], [[2, 1.2], [6.8, 1.4]]], [12, 9, 0, 9, 0.36, [], [[2, 1.5], [9.5, 1.8]]], [0, 9, 0, 0, 0.36, [[4.5, 1.01]], []],
  [0.18, 3.8, 11.82, 3.8, 0.115, [[2, 0.885], [6, 0.885], [9.2, 0.885]]], [0.18, 5.4, 11.82, 5.4, 0.115, [[1.4, 0.885], [5.2, 0.76], [6.9, 0.76], [9.4, 0.885]]],
  [5, 0.18, 5, 3.74, 0.115], [8.4, 0.18, 8.4, 3.74, 0.115], [4.4, 5.46, 4.4, 8.82, 0.24], [6.6, 5.46, 6.6, 8.82, 0.115], [8.2, 5.46, 8.2, 8.82, 0.24],
], [["Wohnen", 0.18, 0.18, 4.94, 3.74], ["Kind", 5.06, 0.18, 8.34, 3.74], ["Schlafen", 8.46, 0.18, 11.82, 3.74], ["Flur", 0.18, 3.86, 11.82, 5.34], ["Küche", 0.18, 5.46, 4.28, 8.82], ["Bad", 4.52, 5.46, 6.54, 8.82], ["WC", 6.66, 5.46, 8.08, 8.82], ["Büro", 8.32, 5.46, 11.82, 8.82]],
  [[6.7, 8.4, 7.5, 8.8]], [], drehung);
// Mehrfamilienhaus: je Geschoss zwei gespiegelte Wohnungen am Treppenhaus, in jedem Bad ein Schacht, Technik im Keller
export function mehrfamilienhaus(ohneStraenge) {
  const p = neuesProjekt("Mehrfamilienhaus"), B = 18, sp = (x) => rundMm(B - x);
  p.geschosse.push({ id: "og", name: "Obergeschoss", kurz: "OG", z: 2.8, hoehe: 2.8 }, { id: "kg", name: "Keller", kurz: "KG", z: -2.6, hoehe: 2.6 });
  const huelle = [[0, 0, B, 0, 0.36], [B, 0, B, 10, 0.36], [B, 10, 0, 10, 0.36], [0, 10, 0, 0, 0.36]];
  const halb = [[7.6, 0.18, 7.6, 9.82, 0.24, [[5, 1.01]]], [0.18, 4.4, 7.48, 4.4, 0.115, [[1.6, 0.885], [6, 0.885]]], [0.18, 6, 7.48, 6, 0.115, [[1.4, 0.885], [5.4, 0.76]]], [3.8, 6.06, 3.8, 9.82, 0.115], [4.6, 0.18, 4.6, 4.34, 0.115]];
  const spiegel = ([a, b, c, d, dicke, t]) => [sp(a), b, sp(c), d, dicke, t];
  const raeume = [["Wohnen", 0.18, 0.18, 4.54, 4.34], ["Schlafen", 4.66, 0.18, 7.48, 4.34], ["Flur", 0.18, 4.46, 7.48, 5.94], ["Küche", 0.18, 6.06, 3.74, 9.82], ["Bad", 3.86, 6.06, 7.48, 9.82]];
  for (const gid of ["kg", "eg", "og"]) {
    const kg = gid === "kg", w = [...huelle, ...(kg ? [[7.6, 0.18, 7.6, 9.82, 0.24, [[5, 1.01]]], [sp(7.6), 0.18, sp(7.6), 9.82, 0.24, [[5, 1.01]]]] : [...halb, ...halb.map(spiegel)])];
    const x = bauGeschoss(w, kg ? [["Technik", 0.18, 0.18, 7.48, 9.82], ["Treppenhaus", 7.72, 0.18, sp(7.72), 9.82], ["Waschküche", sp(7.48), 0.18, sp(0.18), 9.82]] : [...raeume, ["Treppenhaus", 7.72, 0.18, sp(7.72), 9.82], ...raeume.map(([n, a, b, c, d]) => [n, sp(c), b, sp(a), d])]);
    geschossUebernehmen(p, { ...x, ...p.geschosse.find((g) => g.id === gid) }, { geschoss: gid });
    if (!kg) for (const x1 of [6.6, sp(7.4)]) p.elemente.push(neuesElement("bereich", { geschoss: gid, art: "schacht", umriss: [[x1, 8.9], [x1 + 0.8, 8.9], [x1 + 0.8, 9.6], [x1, 9.6]] }));
  }
  for (const [art, x, y, dr] of [["kanal", 9, 13, 0], ["hausanschluss", 0.18, 3, 270], ["speicher", 0.18, 5, 270], ["waermeerzeuger", 0.18, 7, 270]]) p.elemente.push(neuesElement("gegenstand", { geschoss: "kg", art, p: [x, y], drehung: dr }));
  for (const g of ["eg", "og", "kg"]) p.elemente.push(...platzieren(p, { geschoss: g }).neu);
  return ohneStraenge ? p : straengeAnwenden(p, straengeSetzen(p, { geschoss: "eg" }));
}
const rundMm = (x) => Math.round(x * 1000) / 1000;
export const GRUNDRISSE = {
  beispiel: routingBeispiel,
  wohnung: () => wohnung(0),
  gedreht: () => wohnung(27),
  haus: () => { const p = beispielhaus(); p.elemente = p.elemente.filter((e) => !["leitung", "text", "mass"].includes(e.typ)); return p; },
  // Zwei Bäder an getrennten Schächten; Technikraum und Kanal draußen
  bungalow: () => bau("Bungalow mit Technikraum", [
    [0, 0, 16, 0, 0.4, [], [[3, 2.5], [8, 1.5], [13.5, 1.5]]], [16, 0, 16, 8, 0.4, [], [[2, 1.2], [6, 1.2]]], [16, 8, 0, 8, 0.4, [], [[2, 1], [5, 1.2], [13, 1.8]]], [0, 8, 0, 0, 0.4, [[3.7, 1.01]], []],
    [0.2, 3.6, 15.8, 3.6, 0.175, [[2.5, 1.01], [8, 0.885], [13, 0.885]]], [0.2, 5, 15.8, 5, 0.115, [[1.5, 0.885], [5.6, 0.885], [8.6, 0.76], [11.2, 0.885], [14, 0.885]]],
    [6, 0.2, 6, 3.5, 0.175], [10.6, 0.2, 10.6, 3.5, 0.175], [4, 5.06, 4, 7.8, 0.175], [7.6, 5.06, 7.6, 7.8, 0.115], [9.8, 5.06, 9.8, 7.8, 0.115], [12.4, 5.06, 12.4, 7.8, 0.175],
  ], [["Wohnen", 0.2, 0.2, 5.91, 3.51], ["Kind 1", 6.09, 0.2, 10.51, 3.51], ["Schlafen", 10.69, 0.2, 15.8, 3.51], ["Flur", 0.2, 3.69, 15.8, 4.94], ["Küche", 0.2, 5.06, 3.91, 7.8], ["Technik", 4.09, 5.06, 7.54, 7.8], ["WC", 7.66, 5.06, 9.74, 7.8], ["Hauswirtschaft", 9.86, 5.06, 12.31, 7.8], ["Bad", 12.49, 5.06, 15.8, 7.8]],
    [], [["kanal", 7, 11, 0], ["hausanschluss", 4.8, 7.8, 180], ["speicher", 5.8, 7.8, 180], ["waermeerzeuger", 6.9, 7.8, 180]]),
};
