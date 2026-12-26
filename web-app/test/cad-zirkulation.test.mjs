// Zirkulation anlegen: Stränge, Leitungen, Berechnung. Dazu: keine Umwege für einzelne Gegenstände
import { test } from "node:test";
import assert from "node:assert/strict";
import { abstand, imUmriss, lot, netz } from "../public/cad/modell.js";
import { anwenden, medienMitBedarf, verlegen, wohnungen } from "../public/cad/routing.js";
import { straengeSetzen, straengeAnwenden } from "../public/cad/platzieren.js";
import { anwenden3d, verlegen3d } from "../public/cad/routing-3d.js";
import { pruefen3d } from "../public/cad/pruefen-3d.js";
import { zirkulationNoetig } from "../public/cad/zirkulation.js";
import { berechne } from "../public/cad/rechnen/netz-cad.js";
import { beispielProjekt } from "../public/cad/beispiel.js";
import { GRUNDRISSE, mehrfamilienhaus } from "./hilfe/grundrisse.mjs";

const regel = (p, zirkulation) => { p.einstellungen = { ...p.einstellungen, routing: { trinkwasser: { zirkulation } } }; return p; };
const alles = (p, medien) => { for (const g of p.geschosse) { const e = verlegen(p, { geschoss: g.id, ...(medien ? { medien } : {}) }); assert.deepEqual(e.fehler, [], g.name); anwenden(p, e); } return p; };
const twz = (p, gid) => p.elemente.filter((e) => e.typ === "leitung" && e.medium === "twz" && (!gid || e.geschoss === gid));
const aufWarm = (p, l) => [l.punkte[0], l.punkte.at(-1)].some((q) => p.elemente.some((e) => e.typ === "leitung" && e.medium === "tww" && e.geschoss === l.geschoss && e.punkte.some((x, i) => i && lot(e.punkte[i - 1], x, q).d < 0.02)));
const HAUS = mehrfamilienhaus(), fertig = alles(structuredClone(HAUS), ["tww", "twk", "twz"]);

test("Vorschlag: mehrere Wohnungen oder mehr als 3 Liter, sonst nicht; die Einstellung geht vor", () => {
  assert.match(zirkulationNoetig(HAUS).grund, /^4 Wohnungen hängen am selben Speicher/);
  assert.match(zirkulationNoetig(GRUNDRISSE.bungalow()).grund, /mehr als 3 Liter/);
  assert.equal(zirkulationNoetig(regel(structuredClone(HAUS), "nie")).noetig, false);
  assert.equal(zirkulationNoetig(GRUNDRISSE.wohnung()).noetig, false, "ohne Speicher keine Zirkulation");
  const nah = GRUNDRISSE.bungalow(), s = nah.elemente.find((e) => e.art === "speicher"); nah.elemente = nah.elemente.filter((e) => e.typ !== "gegenstand" || e === s || abstand(e.p, s.p) < 6.5);
  assert.equal(zirkulationNoetig(nah).noetig, false); assert.equal(zirkulationNoetig(regel(nah, "immer")).noetig, true);
});

test("Mehrfamilienhaus: neben jedem Warmwasserstrang ein Zirkulationsstrang, alles verbunden und berechnet", () => {
  const st = (m, g) => HAUS.elemente.filter((e) => e.typ === "strang" && e.medium === m && e.geschoss === g);
  for (const g of ["kg", "eg", "og"]) for (const w of st("tww", g)) assert.equal(st("twz", g).filter((z) => abstand(z.p, w.p) < 0.4).length, 1, g);
  assert.deepEqual([...new Set(st("twz", "og").map((e) => e.pfeil)), ...new Set(st("twz", "kg").map((e) => e.pfeil))], ["start_ab", "ende_von_oben"], "fließt nach unten zum Speicher");
  assert.equal(twz(fertig, "eg").length, 0, "im Durchgangsgeschoss nichts"); assert.equal(twz(fertig, "og").length, 2); assert.ok(twz(fertig, "og").every((l) => aufWarm(fertig, l)));
  const n = netz(fertig, { medien: ["twz"] }); assert.equal(n.offen.length, 0); assert.equal(n.netze.length, 1);
  const r = berechne(fertig).trinkwasser, gerade = r.dehnung.zeilen.find((z) => z.medium === "twz"); // die lange Sammelleitung im Keller meldet zu Recht die Wärmedehnung, sonst nichts
  assert.ok(gerade.laenge > 10 && gerade.zuLang === 1); assert.deepEqual(r.meldungen.filter((m) => m.stufe === "fehler" || (/Zirkulation/.test(m.text) && !/gerade ohne Ausgleich/.test(m.text))), []);
  assert.equal(r.zirkulation.anschluesse.length, 2); assert.ok(r.zirkulation.pumpe.lh > 50 && r.zirkulation.pumpe.lh < 500); assert.ok(r.zirkulation.anschluesse.every((a) => a.lh > 0));
});

test("Stränge: fehlende Zirkulation wird neben vorhandene Warmwasserstränge gesetzt, nichts doppelt", () => {
  const p = structuredClone(HAUS); p.elemente = p.elemente.filter((e) => e.medium !== "twz");
  const n = straengeSetzen(p, { geschoss: "eg" }); assert.equal(n.neu.length, 6); assert.ok(n.neu.every((e) => e.medium === "twz")); assert.match(n.zirkulation, /Wohnungen/);
  for (const e of n.neu) { const andere = p.elemente.filter((x) => x.typ === "strang" && x.geschoss === e.geschoss); assert.ok(Math.min(...andere.map((x) => abstand(x.p, e.p))) > 0.05, "steht nicht auf einem anderen Strang"); }
  straengeAnwenden(p, n); assert.equal(straengeSetzen(p, { geschoss: "eg" }).neu.length, 0);
  assert.ok(!straengeSetzen(regel(p, "nie"), { geschoss: "eg" }).neu.length);
});

test("Ohne Strang läuft sie vom Speicher bis zum letzten Abzweig; fehlt der Strang, kommt ein Hinweis", () => {
  const p = GRUNDRISSE.bungalow(); assert.ok(medienMitBedarf(p, "eg").includes("twz")); alles(p);
  assert.equal(twz(p).length, 1); assert.ok(aufWarm(p, twz(p)[0])); assert.equal(netz(p, { medien: ["twz"] }).offen.length, 0); assert.equal(berechne(p).trinkwasser.zirkulation.anschluesse.length, 1);
  assert.ok(!medienMitBedarf(regel(GRUNDRISSE.bungalow(), "nie"), "eg").includes("twz"));
  // Warmwasser neu verlegt: die Zirkulation zieht mit
  const e = verlegen(p, { geschoss: "eg", medien: ["tww"] }); assert.ok(e.neu.some((x) => x.medium === "twz")); anwenden(p, e); assert.ok(aufWarm(p, twz(p)[0]));
  const h = GRUNDRISSE.haus(); assert.ok(verlegen(h, { geschoss: "eg" }).hinweise.some((x) => /Zirkulation fehlt noch der Steigstrang/.test(x.text)));
});

test("3D: Zirkulation mündet auf gleicher Höhe in das Warmwasser, ohne Mängel", () => {
  const p = beispielProjekt(); straengeAnwenden(p, straengeSetzen(p, { geschoss: "eg" }));
  const e = verlegen3d(p, { geschosse: ["eg", "og"], ersetzen: true }); assert.deepEqual(e.fehler, []); anwenden3d(p, e);
  assert.deepEqual(pruefen3d(p).meldungen.filter((m) => m.stufe === "fehler"), []);
  const l = twz(p, "og"); assert.equal(l.length, 1);
  const treffer = [l[0].punkte[0], l[0].punkte.at(-1)].some((q) => p.elemente.some((x) => x.typ === "leitung" && x.medium === "tww" && x.geschoss === "og" && x.punkte.some((b, i) => { if (!i) return false; const a = x.punkte[i - 1], t = lot(a, b, q); return t.d < 0.02 && Math.abs(a[2] + (b[2] - a[2]) * t.t - q[2]) < 0.02; })));
  assert.ok(treffer, "gleiche Höhe");
});

test("Wohnungen: jede Zapfstelle und jeder Heizkörper hängt am Strang der eigenen Wohnung, ohne großen Umweg", () => {
  const p = alles(structuredClone(HAUS));
  for (const g of ["eg", "og"]) {
    const W = wohnungen(p, g);
    for (const m of ["sw", "tww", "twk", "hvl", "hrl"]) {
      const n = netz({ ...p, elemente: p.elemente.filter((e) => e.geschoss === g) }, { medien: [m] }), K = new Map(n.knoten.map((k) => [k.id, k])), el = new Map(p.elemente.map((e) => [e.id, e])), D = new Map(), S = new Map();
      for (const k of n.knoten) for (const a of k.an) if (el.get(a.el).typ === "strang") { D.set(k.id, 0); S.set(k.id, el.get(a.el)); }
      for (let neu = true; neu; ) { neu = false; for (const k of n.kanten) for (const [a, b] of [[k.von, k.nach], [k.nach, k.von]]) if (D.has(a) && D.get(a) + k.laenge < (D.get(b) ?? Infinity) - 1e-9) { D.set(b, D.get(a) + k.laenge); S.set(b, S.get(a)); neu = true; } }
      for (const k of n.knoten) for (const a of k.an) {
        const e = el.get(a.el); if (e.typ !== "gegenstand") continue;
        const s = S.get(k.id), raum = p.elemente.find((r) => r.typ === "raum" && r.geschoss === g && imUmriss(r.umriss, [e.p[0] * 0.98 + 9 * 0.02, e.p[1] * 0.96 + 5 * 0.04]));
        assert.ok(s, `${m} ${e.art} angeschlossen`); assert.equal((s.p[0] < 9), (e.p[0] < 9), `${m} ${e.art} ${raum ? raum.name : ""}: eigene Wohnung`); assert.ok(W(s.p) !== 0);
        const direkt = Math.abs(K.get(k.id).p[0] - s.p[0]) + Math.abs(K.get(k.id).p[1] - s.p[1]);
        assert.ok(D.get(k.id) < Math.max(direkt * 2, direkt + 4), `${g} ${m} ${e.art}: ${D.get(k.id).toFixed(1)} m statt mindestens ${direkt.toFixed(1)}`);
      }
    }
  }
});
