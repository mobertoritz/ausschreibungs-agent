// Kleiner erfundener Grundriss zum Ausprobieren und für die Tests: Bad, WC, Küche, Flur, Wohnen, Technikschacht.
import { neuesProjekt, neuesElement, geschossUebernehmen } from "./modell.js";

export function beispielGrundriss() {
  const R = (name, nutzung, x1, y1, x2, y2, temperatur) => ({ name, nutzung, temperatur, umriss: [[x1, y1], [x2, y1], [x2, y2], [x1, y2]] });
  const W = (id, a, b, dicke, art) => ({ id, a, b, dicke, art });
  return {
    name: "Erdgeschoss", kurz: "EG", z: 0, hoehe: 2.75,
    // Innenmaß 9,00 × 7,00 m, Ursprung = innere Ecke unten links
    waende: [
      W("s", [-0.18, -0.18], [9.18, -0.18], 0.36, "aussen"), W("o", [9.18, -0.18], [9.18, 7.18], 0.36, "aussen"),
      W("n", [9.18, 7.18], [-0.18, 7.18], 0.36, "aussen"), W("w", [-0.18, 7.18], [-0.18, -0.18], 0.36, "aussen"),
      W("flur_n", [0, 4.06], [9, 4.06], 0.12, "innen"), W("flur_s", [0, 2.74], [4.5, 2.74], 0.12, "innen"), W("wohn_w", [4.56, 0], [4.56, 4], 0.12, "innen"),
      W("bad_o", [3.06, 4.12], [3.06, 7], 0.12, "innen"), W("wc_o", [4.76, 4.12], [4.76, 7], 0.12, "innen"),
    ],
    oeffnungen: [
      { wand: "flur_n", art: "tuer", abstand: 2.4, breite: 0.885, hoehe: 2.01, bruestung: 0 }, { wand: "flur_n", art: "tuer", abstand: 4.2, breite: 0.76, hoehe: 2.01, bruestung: 0 },
      { wand: "wohn_w", art: "tuer", abstand: 3.4, breite: 0.885, hoehe: 2.01, bruestung: 0 }, { wand: "flur_n", art: "tuer", abstand: 6.2, breite: 0.885, hoehe: 2.01, bruestung: 0 },
      { wand: "flur_s", art: "tuer", abstand: 1.2, breite: 0.885, hoehe: 2.01, bruestung: 0 }, { wand: "w", art: "tuer", abstand: 3.76, breite: 1.01, hoehe: 2.1, bruestung: 0 },
      { wand: "n", art: "fenster", abstand: 7.7, breite: 1.0, hoehe: 1.2, bruestung: 1.0 }, { wand: "n", art: "fenster", abstand: 5.2, breite: 0.6, hoehe: 0.8, bruestung: 1.4 },
      { wand: "n", art: "fenster", abstand: 2.2, breite: 1.4, hoehe: 1.1, bruestung: 1.1 }, { wand: "s", art: "fenster", abstand: 7.0, breite: 2.0, hoehe: 1.4, bruestung: 0.8 },
      { wand: "s", art: "fenster", abstand: 2.4, breite: 1.4, hoehe: 1.3, bruestung: 0.9 },
    ],
    raeume: [R("Bad", "bad", 0, 4.12, 3, 7, 24), R("WC", "wc", 3.12, 4.12, 4.7, 7, 20), R("Küche", "kueche", 4.82, 4.12, 9, 7, 20), R("Flur", "flur", 0, 2.8, 4.5, 4, 15), R("Schlafen", "schlafen", 0, 0, 4.5, 2.68, 18), R("Wohnen", "wohnen", 4.62, 0, 9, 4, 20)],
  };
}
// Fertiges Projekt mit Gegenständen und Strängen im Schacht an der Wand zwischen WC und Küche
export function beispielProjekt() {
  const p = neuesProjekt("Beispiel Leitungen"), gid = geschossUebernehmen(p, beispielGrundriss(), { geschoss: "eg" });
  const G = (art, x, y, drehung, mehr) => p.elemente.push(neuesElement("gegenstand", { id: "g_" + art + (mehr && mehr.nr ? mehr.nr : ""), geschoss: gid, art, p: [x, y], drehung }));
  const S = (medium, x, y, pfeil) => p.elemente.push(neuesElement("strang", { id: "s_" + medium, geschoss: gid, medium, p: [x, y], pfeil, strang: medium.toUpperCase() + " 1" }));
  G("wanne", 0, 6.1, 270); G("waschtisch", 3, 6.2, 90); G("wc", 3, 5.2, 90); G("badheizkoerper", 0.5, 4.12, 0);
  G("wc", 3.9, 7, 180, { nr: 2 }); G("handwaschbecken", 3.12, 5.6, 270);
  G("spuele", 6.4, 7, 180); G("geschirrspueler", 7.25, 7, 180); G("heizkoerper", 9, 5.6, 90);
  p.elemente.push(neuesElement("bereich", { id: "schacht", geschoss: gid, art: "schacht", umriss: [[4.1, 4.12], [4.7, 4.12], [4.7, 4.42], [4.1, 4.42]] }));
  S("sw", 4.6, 4.27, "ab_lueftung"); S("twk", 4.46, 4.32, "ende_von_unten"); S("tww", 4.36, 4.32, "ende_von_unten"); S("hvl", 4.26, 4.32, "ende_von_unten"); S("hrl", 4.16, 4.32, "start_ab");
  return p;
}
