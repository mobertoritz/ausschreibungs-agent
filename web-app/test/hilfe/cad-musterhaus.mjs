// Kleines Musterhaus für die CAD-Berechnung: EG Wohnen/Küche/Technik, OG Bad/Schlafen (erfundene Daten)
import { neuesProjekt, neuesElement, anschluesse } from "../../public/cad/modell.js";

export function musterhaus() {
  const p = neuesProjekt("Musterhaus Berechnung");
  p.geschosse = [{ id: "eg", name: "Erdgeschoss", kurz: "EG", z: 0, hoehe: 2.75 }, { id: "og", name: "Obergeschoss", kurz: "OG", z: 2.75, hoehe: 2.75 }];
  const rein = (typ, id, geschoss, f) => { const e = neuesElement(typ, { id, geschoss, ...f }); p.elemente.push(e); return e; };
  const raum = (id, g, name, x, y, b, t, heizlast, art, mehr = {}) => rein("raum", id, g, { name, umriss: [[x, y], [x + b, y], [x + b, y + t], [x, y + t]], heizlast, heizflaeche: { art, ...mehr } });
  raum("r_wo", "eg", "Wohnen", 0, 0, 6, 5, 1100, "fbh", { belag: 0.05 }); raum("r_ku", "eg", "Küche", 6, 0, 4, 5, 700, "heizkoerper"); raum("r_te", "eg", "Technik", 6, 5, 4, 3, 0, "");
  raum("r_ba", "og", "Bad", 6, 0, 4, 3, 550, "fbh"); raum("r_sc", "og", "Schlafen", 0, 0, 6, 5, 800, "heizkoerper");
  const g = (id, gs, art, x, y, mehr = {}) => rein("gegenstand", id, gs, { art, p: [x, y], ...mehr });
  const wc = g("wc", "og", "wc", 7, 0), wt = g("wt", "og", "waschtisch", 8, 0), du = g("du", "og", "dusche", 9.4, 0), sp = g("sp", "eg", "spuele", 8, 0);
  const ha = g("ha", "eg", "hausanschluss", 6.4, 7.8), sb = g("sb", "eg", "speicher", 7.6, 7.2), ka = g("ka", "eg", "kanal", 6.5, -4);
  const a = (e, id) => anschluesse(e, p.massstab).find((x) => x.id === id).p.slice(0, 2);
  const l = (id, gs, medium, punkte, mehr = {}) => rein("leitung", id, gs, { medium, punkte, ...mehr });
  const st = (id, gs, medium, strang, x, y, pfeil) => rein("strang", id, gs, { medium, strang, p: [x, y], pfeil });
  // Abwasser: Sammelleitung im Bad bei y = -0,1, Fallstrang bei x = 6,5
  st("sw_o", "og", "sw", "SW 1", 6.5, -0.1, "ab_lueftung"); st("sw_u", "eg", "sw", "SW 1", 6.5, -0.1, "ende_von_oben");
  l("sw_sammel", "og", "sw", [[a(du, "sw")[0], -0.1], [6.5, -0.1]]); l("sw_du", "og", "sw", [a(du, "sw"), [a(du, "sw")[0], -0.1]]);
  l("sw_wt", "og", "sw", [a(wt, "sw"), [8, -0.1]]); l("sw_wc", "og", "sw", [a(wc, "sw"), [7, -0.1]]);
  l("sw_sp", "eg", "sw", [a(sp, "sw"), [a(sp, "sw")[0], -1], [6.5, -1]]); l("sw_grund", "eg", "sw", [[6.5, -0.1], [6.5, -4]], { gefaelle: 1.5 });
  // Trinkwasser: Steigstränge bei y = 4
  for (const [m, x, pfad] of [["twk", 9.8, [a(ha, "twk"), [6.9, a(ha, "twk")[1]], [6.9, 6.9], [9.8, 6.9], [9.8, 4]]], ["tww", 9.6, [a(sb, "tww"), [a(sb, "tww")[0], 6.7], [9.6, 6.7], [9.6, 4]]]]) {
    const k = m === "twk" ? "Kalt 1" : "Warm 1", y = m === "twk" ? 0.3 : 0.5, v = m === "twk" ? 0 : 0.0;
    l(m + "_eg", "eg", m, pfad); st(m + "_u", "eg", m, k, x, 4, "start_auf"); st(m + "_o", "og", m, k, x, 4, "ende_von_unten");
    l(m + "_sp", "eg", m, [a(sp, m), [a(sp, m)[0], y], [x, y], [x, 4]]);
    l(m + "_og", "og", m, [[x, 4], [x, y], [a(m === "twk" ? wc : wt, m)[0], y]]);
    for (const e of m === "twk" ? [wc, wt, du] : [wt, du]) l(m + "_" + e.id, "og", m, [a(e, m), [a(e, m)[0], y + v]]);
  }
  l("twk_sb", "eg", "twk", [a(sb, "twk"), [a(sb, "twk")[0], 6.9]]);
  // Heizung: Wärmeerzeuger, Verteiler im EG, Heizkörper in Küche und Schlafen
  const we = g("we", "eg", "waermeerzeuger", 9.2, 7), vt = g("vt", "eg", "fbh_verteiler", 5.5, 4.8, { drehung: 180 }), h1 = g("hk_ku", "eg", "heizkoerper", 7, 4.8, { drehung: 180, breite: 1.4 }), h2 = g("hk_sc", "og", "heizkoerper", 3, 4.8, { drehung: 180, breite: 1.6 }), vo = g("vo", "og", "fbh_verteiler", 5.5, 4.8, { drehung: 180 });
  for (const [m, y, x] of [["hvl", 6.2, 0.2], ["hrl", 6.0, 0.4]]) {
    const q = a(we, m); l(m + "_haupt", "eg", m, [q, [q[0], y], [x, y]]);
    for (const e of [vt, h1]) { const b = a(e, m); l(m + "_" + e.id, "eg", m, [b, [b[0], y]]); }
    const k = m === "hvl" ? "VL 1" : "RL 1"; st(m + "_u", "eg", m, k, x, y, "start_auf"); st(m + "_o", "og", m, k, x, y, "ende_von_unten");
    const b = a(h2, m), c = a(vo, m); l(m + "_og", "og", m, [[x, y], [c[0], y], c]); l(m + "_sc", "og", m, [b, [b[0], y]]);
  }
  return p;
}
