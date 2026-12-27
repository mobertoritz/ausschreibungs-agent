// Beispielprojekt: Einfamilienhaus mit Erd- und Obergeschoss, Entwässerung, Trinkwasser und Heizung.
// Zum Ausprobieren in der App und als Prüfling in den Tests.
import { einbauen } from "./einbau.js";
import { neuesElement, neuesProjekt } from "./modell.js";
import { autoBeschriften, autoMasse } from "./bearbeiten.js";

export function beispielProjekt() {
  const p = neuesProjekt("Beispiel: Einfamilienhaus");
  p.plankopf = { bauvorhaben: "Beispiel Einfamilienhaus", bauherr: "Familie Muster", plan: "Sanitär und Heizung", nummer: "TGA-01", datum: "" };
  p.geschosse = [{ id: "eg", name: "Erdgeschoss", kurz: "EG", z: 0, hoehe: 2.8 }, { id: "og", name: "Obergeschoss", kurz: "OG", z: 2.8, hoehe: 2.8 }];
  const E = (g, typ, f) => { const e = neuesElement(typ, { geschoss: g, ...f }); p.elemente.push(e); return e; };
  for (const g of ["eg", "og"]) {
    const W = (a, b, art, dicke) => E(g, "wand", { a, b, art, dicke });
    const u = W([0, 0], [10, 0], "aussen", 0.36), r = W([10, 0], [10, 8], "aussen", 0.36), o = W([10, 8], [0, 8], "aussen", 0.36), l = W([0, 8], [0, 0], "aussen", 0.36);
    const m = W([0, 5], [10, 5], "innen", 0.115), q1 = W([4, 5], [4, 8], "innen", 0.115), q2 = W([6, 0], [6, 5], "innen", 0.115);
    const O = (w, art, abstand, breite, mehr) => E(g, "oeffnung", { wand: w.id, art, abstand, breite, hoehe: art === "tuer" ? 2.01 : 1.3, bruestung: art === "tuer" ? 0 : 0.9, ...mehr });
    O(u, "fenster", 2, 1.76); O(u, "fenster", 8, 1.26); O(o, "fenster", 8, 1.01); O(o, "fenster", 2.5, 1.26); O(r, "fenster", 2.5, 1.26); O(l, "fenster", 5.5, 1.51);
    O(m, "tuer", 3.2, 0.885); O(q1, "tuer", 0.8, 0.76, { anschlag: "rechts" }); O(q2, "tuer", 4.2, 0.885);
    const R = (name, nr, t, x0, y0, x1, y1) => E(g, "raum", { name, nr, temperatur: t, umriss: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] });
    const eg = g === "eg";
    R(eg ? "Wohnen" : "Schlafen", eg ? "0.1" : "1.1", 20, 0.18, 0.18, 5.9425, 4.9425); R(eg ? "Essen" : "Kind", eg ? "0.2" : "1.2", 20, 6.0575, 0.18, 9.82, 4.9425);
    R(eg ? "Küche" : "Bad", eg ? "0.3" : "1.3", eg ? 20 : 24, 4.0575, 5.0575, 9.82, 7.82); R(eg ? "Technik" : "Flur", eg ? "0.4" : "1.4", eg ? 15 : 18, 0.18, 5.0575, 3.9425, 7.82);
  }
  const G = (g, art, x, y, drehung = 0, mehr = {}) => E(g, "gegenstand", { art, p: [x, y], drehung, ...mehr });
  const Lt = (g, medium, punkte, mehr = {}) => E(g, "leitung", { medium, punkte, ...mehr });
  const S = (g, medium, strang, p0, pfeil, dn) => E(g, "strang", { medium, strang, p: p0, pfeil, dn });
  // Bad im Obergeschoss an der Außenwand (oben), Drehung 180 = Rücken nach oben
  G("og", "waschtisch", 5.0, 7.82, 180); G("og", "wc", 6.2, 7.82, 180); G("og", "wanne", 9.82, 6.6, 90);
  S("og", "sw", "SW 1", [6.9, 7.6], "ab_lueftung", 100); S("eg", "sw", "SW 1", [6.9, 7.6], "ende_von_oben", 100);
  Lt("og", "sw", [[6.2, 7.755], [6.355, 7.6], [6.9, 7.6]], { dn: 90, gefaelle: 1 });
  Lt("og", "sw", [[5.0, 7.82], [5.0, 7.6], [6.355, 7.6]], { dn: 50, gefaelle: 1 });
  Lt("og", "sw", [[9.315, 7.2], [8.915, 7.6], [6.9, 7.6]], { dn: 50, gefaelle: 1 });
  // Küche und Technik im Erdgeschoss
  G("eg", "spuele", 5.4, 7.82, 180); G("eg", "ausguss", 0.18, 6.4, 270); G("eg", "waschmaschine", 0.18, 5.6, 270);
  G("eg", "kanal", 6.9, 9.6); G("eg", "hausanschluss", 1.2, 7.82, 180); G("eg", "speicher", 2.6, 7.82, 180, { spiegel: true, werte: { leistung: 12000 } }); G("eg", "waermeerzeuger", 3.55, 7.82, 180);
  Lt("eg", "sw", [[5.61, 7.82], [5.61, 7.6], [6.9, 7.6]], { dn: 50, gefaelle: 1 });
  Lt("eg", "sw", [[0.18, 6.4], [0.5, 6.4], [1.7, 7.6], [5.61, 7.6]], { dn: 70, gefaelle: 1 });
  Lt("eg", "sw", [[0.18, 5.6], [0.5, 5.6], [0.5, 6.4]], { dn: 50, gefaelle: 1 });
  Lt("eg", "mw", [[6.9, 7.6], [6.9, 9.6]], { dn: 100, gefaelle: 1 });
  // Trinkwasser: Steigstränge und Bad
  S("eg", "twk", "TWK 1", [4.3, 7.4], "start_auf", 20); S("og", "twk", "TWK 1", [4.3, 7.4], "ende_von_unten", 20);
  S("eg", "tww", "TWW 1", [4.3, 7.1], "start_auf", 20); S("og", "tww", "TWW 1", [4.3, 7.1], "ende_von_unten", 20);
  Lt("eg", "twk", [[0.85, 7.72], [0.85, 7.05], [4.3, 7.05], [4.3, 7.4]], { dn: 25 });
  Lt("eg", "twk", [[2.35, 7.72], [2.2, 7.72], [2.2, 7.05]], { dn: 20 });
  Lt("eg", "tww", [[2.85, 7.72], [2.99, 7.72], [2.99, 6.95], [4.3, 6.95], [4.3, 7.1]], { dn: 20 });
  Lt("og", "twk", [[4.3, 7.4], [8.525, 7.4], [9.82, 7.4], [9.82, 7.275]], { dn: 20 });
  Lt("og", "twk", [[4.925, 7.82], [4.925, 7.4]]); Lt("og", "twk", [[6.32, 7.82], [6.32, 7.4]]);
  Lt("og", "tww", [[4.3, 7.1], [9.82, 7.125]], { dn: 20 }); Lt("og", "tww", [[5.075, 7.82], [5.075, 7.1035]]);
  Lt("eg", "twk", [[4.3, 7.4], [5.535, 7.4], [5.535, 7.82]]); Lt("eg", "tww", [[4.3, 7.1], [5.685, 7.1], [5.685, 7.82]]);
  Lt("eg", "twk", [[0.85, 7.05], [0.85, 5.5], [0.18, 5.5]]); Lt("eg", "twk", [[0.85, 6.325], [0.18, 6.325]]);
  Lt("eg", "tww", [[2.99, 6.95], [1.1, 6.95], [1.1, 6.475], [0.18, 6.475]]);
  // Heizung: Wärmeerzeuger lädt den Speicher und versorgt je Geschoss drei Heizkörper
  Lt("eg", "hvl", [[3.17, 7.42], [2.925, 7.42]], { dn: 20 }); Lt("eg", "hrl", [[3.09, 7.57], [2.925, 7.57]], { dn: 20 });
  S("eg", "hvl", "HVL 1", [3.7, 6.5], "start_auf", 20); S("og", "hvl", "HVL 1", [3.7, 6.5], "ende_von_unten", 20);
  S("eg", "hrl", "HRL 1", [3.4, 6.5], "start_auf", 20); S("og", "hrl", "HRL 1", [3.4, 6.5], "ende_von_unten", 20);
  for (const g of ["eg", "og"]) {
    const vor = g === "eg" ? [[[3.17, 7.49], [3.17, 7.15], [3.7, 7.15]], [[3.09, 7.57], [3.09, 6.87], [3.4, 6.87]]] : [[[3.7, 6.5]], [[3.4, 6.5]]], H = (x, y, breite, leistung) => G(g, "heizkoerper", x, y, 0, { breite, werte: { leistung } });
    H(2.0, 0.18, 1.8, g === "eg" ? 1450 : 1250); H(8.0, 0.18, 1.4, g === "eg" ? 1100 : 950); H(5.6, 5.0575, 1.0, g === "eg" ? 750 : 600);
    Lt(g, "hvl", [...vor[0], [3.7, 0.9], [2.98, 0.9], [2.98, 0.36]], { dn: 20 }); Lt(g, "hrl", [...vor[1], [3.4, 0.7], [3.06, 0.7], [3.06, 0.28]], { dn: 20 });
    Lt(g, "hvl", [[3.7, 0.9], [8.78, 0.9], [8.78, 0.36]]); Lt(g, "hrl", [[3.4, 0.7], [8.86, 0.7], [8.86, 0.28]]);
    Lt(g, "hvl", [[3.7, 5.7], [6.18, 5.7], [6.18, 5.2375]]); Lt(g, "hrl", [[3.4, 5.5], [6.26, 5.5], [6.26, 5.1575]]);
  }
  for (const g of ["eg", "og"]) einbauen(p, g); // Wandscheiben in den Schlitz oder die Vorwand, die Leitungen gehen mit
  for (const g of ["eg", "og"]) { autoMasse(p, g, ["unten", "links"]); autoBeschriften(p, g); }
  return p;
}
