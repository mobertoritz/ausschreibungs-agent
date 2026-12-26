// Prüft ein fertig verlegtes Haus so, wie ein Monteur hinschauen würde. Grenzen je Geschoss, siehe CAD.md „Wie ein Monteur verlegen“
import assert from "node:assert/strict";
import { SCHRITTE, schritt, uebernehmen } from "../../public/cad/ganzes-haus.js";
import { anschluesse, durchGeraete, insWelt } from "../../public/cad/modell.js";
import { KATALOG } from "../../public/cad/katalog.js";
import { pruefen3d } from "../../public/cad/pruefen-3d.js";
import { verlegeGuete } from "../../public/cad/verlege-guete.js";
import * as hf from "../../src/heizlast/heizflaechen.js";

// frist: ohne Zeitdruck rechnen, damit das Ergebnis auf jedem Rechner gleich ist
export async function ganzesHaus(p) {
  p.elemente = p.elemente.filter((e) => ["wand", "raum", "oeffnung", "bereich"].includes(e.typ));
  for (const { id } of SCHRITTE.slice(0, SCHRITTE.findIndex((s) => s.id === "berechnung") + 1)) uebernehmen(p, (await schritt(p, id, {}, { hf, frist: 900 })).aenderung);
  return p;
}
const lot = (a, b, q) => { const d = [b[0] - a[0], b[1] - a[1]], l = d[0] ** 2 + d[1] ** 2, t = l ? Math.max(0, Math.min(1, ((q[0] - a[0]) * d[0] + (q[1] - a[1]) * d[1]) / l)) : 0; return Math.hypot(a[0] + d[0] * t - q[0], a[1] + d[1] * t - q[1]); };

// AUS=1: gemessene Werte ausgeben, um Grenzen nachzuziehen
export function wieEinMonteur(p, { treppen = 0, kreuzungen, paar = 0.9, zirkulation = 0.9, kaltEng = 1.5, abwasser = 99 }) {
  assert.deepEqual(pruefen3d(p).meldungen.filter((m) => m.stufe === "fehler").map((m) => m.text), [], "keine Zusammenstöße");
  for (const g of p.geschosse) {
    const q = verlegeGuete(p, g.id), n = (x) => (typeof x === "object" ? x[g.id] ?? x.sonst : x);
    if (process.env.AUS) console.log(g.name, JSON.stringify({ treppen: q.treppen.length, kreuzungen: q.kreuzungen.length, abwasser: q.abwasser, doppelt: q.doppelt, paar: q.paar.davon / q.paar.laenge, zirkulation: q.zirkulation.davon / q.zirkulation.laenge, kaltEng: q.kaltEng }));
    assert.deepEqual(durchGeraete(p, g.id).map((x) => `${x.el.medium} durch ${x.geraet.art}`), [], g.name);
    assert.ok(q.treppen.length <= n(treppen), `${g.name}: ${q.treppen.length} Treppenwege ${JSON.stringify(q.treppen)}`);
    assert.ok(q.kreuzungen.length <= n(kreuzungen), `${g.name}: ${q.kreuzungen.length} Kreuzungen`);
    assert.ok(q.abwasser <= n(abwasser), `${g.name}: ${q.abwasser} Kreuzungen mit Abwasser`);
    assert.ok(q.doppelt <= 1, `${g.name}: ${q.doppelt} mal kreuzen sich dieselben Leitungen doppelt`);
    if (q.paar.laenge) assert.ok(q.paar.davon >= n(paar) * q.paar.laenge, `${g.name}: Vor- und Rücklauf nur ${q.paar.davon.toFixed(1)} von ${q.paar.laenge.toFixed(1)} m nebeneinander`);
    if (q.zirkulation.laenge > 1) assert.ok(q.zirkulation.davon >= n(zirkulation) * q.zirkulation.laenge, `${g.name}: Zirkulation nur ${q.zirkulation.davon.toFixed(1)} von ${q.zirkulation.laenge.toFixed(1)} m neben dem Warmwasser`);
    assert.ok(q.kaltEng <= n(kaltEng), `${g.name}: Kaltwasser liegt ${q.kaltEng.toFixed(1)} m dicht an warmen Leitungen`);
  }
  heizkoerperSauber(p);
}
// Heizkörper: gerade, parallele Stutzen, jeder Anschluss hat seine Leitung, kein Rohr durch den Heizkörper, kein Kreuzen direkt an den Stutzen
export function heizkoerperSauber(p) {
  for (const h of p.elemente.filter((e) => /heizkoerper$/.test(e.art || ""))) {
    const an = anschluesse(h, p.massstab), rohre = p.elemente.filter((e) => e.typ === "leitung" && e.geschoss === h.geschoss), b = (h.breite || KATALOG[h.art].breite) / 2;
    assert.equal(an.length, 2);
    for (const a of an) {
      assert.equal(a.stutzen.length, 1, "Stutzen ohne Knick");
      assert.ok(rohre.some((e) => e.medium === a.medium && [e.punkte[0], e.punkte[e.punkte.length - 1]].some((q) => Math.hypot(q[0] - a.p[0], q[1] - a.p[1]) < 0.02)), `${a.medium} endet am Heizkörper`);
      const andere = an.find((x) => x !== a); // Die Leitung des einen Anschlusses läuft nicht über den anderen
      for (const e of rohre) if (e.medium === a.medium) for (let i = 1; i < e.punkte.length; i++) assert.ok(lot(e.punkte[i - 1], e.punkte[i], andere.p) > 0.05, `${a.medium} läuft über den Nachbaranschluss`);
    }
    for (const u of [-b * 0.8, 0, b * 0.8]) { const q = insWelt(h, [u, 0.12]); for (const e of rohre) for (let i = 1; i < e.punkte.length; i++) assert.ok(lot(e.punkte[i - 1], e.punkte[i], q) > 0.05, `${e.medium} läuft durch einen Heizkörper`); }
  }
}
