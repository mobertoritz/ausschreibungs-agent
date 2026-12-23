// Beispielhaus für die CAD-Tests: 4 Geschosse, 2 Fallstränge, Grundleitung im Keller, Kanal rechts
import { neuesProjekt, neuesElement } from "../../public/cad/modell.js";
export function beispielhaus({ kanal = true, rueckstau = true, kanalX = 14 } = {}) {
  const p = neuesProjekt("Beispielhaus");
  p.geschosse = [
    { id: "kg", name: "Kellergeschoss", kurz: "KG", z: -2.75, hoehe: 2.75 }, { id: "eg", name: "Erdgeschoss", kurz: "EG", z: 0, hoehe: 2.75 },
    { id: "og1", name: "1. Obergeschoss", kurz: "1. OG", z: 2.75, hoehe: 2.75 }, { id: "og2", name: "2. Obergeschoss", kurz: "2. OG", z: 5.5, hoehe: 2.75 }];
  const neu = (typ, geschoss, f) => { const e = neuesElement(typ, { geschoss, ...f }); p.elemente.push(e); return e; };
  const lt = (g, ...punkte) => neu("leitung", g, { medium: "sw", punkte, gefaelle: 1 });
  const bad = (g, x, seite) => { // Bad links oder rechts vom Strang bei x: WC, Waschtisch, Dusche an einer Leitung
    const s = seite, y = 5;
    lt(g, [x + s * 3, y], [x, y]);
    for (const [art, d] of [["wc", 0.8], ["waschtisch", 1.8], ["dusche", 3]]) {
      const e = neu("gegenstand", g, { art, p: [x + s * d, y + 1, 0] });
      const ay = art === "dusche" ? y + 1.45 : y + 1;
      lt(g, [x + s * d, ay], [x + s * d, y]); e.name = "";
    }
  };
  for (const [name, x, seite] of [["SW 1", 4, 1], ["SW 2", 10, 1]]) {
    const pf = { og2: "ab_lueftung", og1: "durch_ab", eg: "durch_ab", kg: "ende_von_oben" };
    for (const g of p.geschosse) neu("strang", g.id, { medium: "sw", p: [x, 5], strang: name, pfeil: pf[g.id] });
    for (const g of ["eg", "og1", "og2"]) if (name === "SW 1") bad(g, x, seite);
    else {
      neu("gegenstand", g, { art: "spuele", p: [x + 1.21, 6] }); lt(g, [x + 1, 6], [x + 1, 5], [x, 5]);
      neu("gegenstand", g, { art: "wc", p: [x - 1, 6] }); lt(g, [x - 1, 6], [x - 1, 5], [x, 5]);
    }
  }
  neu("gegenstand", "kg", { art: "waschmaschine", p: [7, 6] }); lt("kg", [7, 6], [7, 5]);
  if (rueckstau) neu("gegenstand", "kg", { art: "rueckstau", p: [7, 5.5] });
  lt("kg", [4, 5], [10, 5]); lt("kg", [kanalX > 7 ? 10 : 4, 5], [kanalX, 5]);
  neu("gegenstand", "kg", { art: "revision", p: [((kanalX > 7 ? 10 : 4) + kanalX) / 2, 5] });
  if (kanal) neu("gegenstand", "kg", { art: "kanal", p: [kanalX, 5] });
  return p;
}
