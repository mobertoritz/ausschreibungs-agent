// „Automatisch verbinden“: Gegenstand, Auswahl, Raum, Etage, Gewerk, Ziel, festhalten, neu verlegen, KI (nachgestellt)
import test from "node:test"; import assert from "node:assert/strict";
import { beispielProjekt } from "../public/cad/beispiel.js";
import { anfrageBauen } from "../public/cad/routing-ki.js";
import { anschlussBild, benennen, festhalten, imRaum, loesungen, mitKi, offen, verbinden, verbindenAnwenden } from "../public/cad/verbinden.js";

const leer = (g = "eg") => { const p = beispielProjekt(); p.elemente = p.elemente.filter((e) => e.geschoss !== g || e.typ !== "leitung"); return p; };
const geg = (p, art, g = "eg") => p.elemente.find((e) => e.typ === "gegenstand" && e.geschoss === g && e.art === art), rohre = (p, g = "eg") => p.elemente.filter((e) => e.typ === "leitung" && e.geschoss === g);
const G = { geschoss: "eg" }, nimm = (p, o) => { const e = verbinden(p, o); verbindenAnwenden(p, e); return e; };

test("ein Gegenstand: rechnet ohne das Projekt zu ändern, danach ist genau er verbunden", () => {
  const p = leer(), s = geg(p, "spuele"), vor = JSON.stringify(p), alle = offen(p, G).length, e = verbinden(p, { ...G, ids: [s.id] });
  assert.equal(JSON.stringify(p), vor); assert.equal(e.angeschlossen, 3); assert.match(e.text, /^3 Anschlüsse verbunden: .* m · /); assert.match(e.naechstes, /noch \d+ Anschlüsse offen/);
  verbindenAnwenden(p, e); assert.equal(offen(p, { ...G, ids: [s.id] }).length, 0); assert.ok(offen(p, G).length <= alle - 3); assert.deepEqual(new Set(rohre(p).map((x) => x.medium)), new Set(["sw", "twk", "tww"]));
  const n = verbinden(p, { ...G, ids: [s.id] }); assert.equal(n.neu.length + n.entfernt.length, 0); assert.match(n.text, /schon verbunden/); assert.match(n.naechstes, /Neu verlegen/);
});
test("Raum, einzelnes Medium und ganze Etage", () => {
  const p = leer(), r = p.elemente.find((e) => e.typ === "raum" && e.geschoss === "eg" && e.name === "Küche"); assert.ok(imRaum(p, r.id).includes(geg(p, "spuele").id));
  const k = nimm(p, { ...G, raum: r.id, medien: ["twk"] }); assert.ok(k.neu.length && k.neu.every((e) => e.medium === "twk")); assert.equal(offen(p, { ...G, raum: r.id, medien: ["twk"] }).length, 0); assert.ok(offen(p, { ...G, raum: r.id }).length);
  const da = rohre(p).map((e) => e.id); nimm(p, G); assert.equal(offen(p, G).length, 0); for (const i of da) assert.ok(rohre(p).some((e) => e.id === i), "Vorhandenes bleibt");
  assert.match(verbinden(p, G).text, /alles verbunden/);
});
test("Ziel: gewählte Leitung oder Strang, Unpassendes wird erklärt", () => {
  const p = leer(), s = geg(p, "spuele"), a = geg(p, "ausguss"); nimm(p, { ...G, ids: [s.id] }); const sw = rohre(p).find((e) => e.medium === "sw");
  const e = verbinden(p, { ...G, ids: [a.id], medien: ["sw"], ziel: sw.id }); assert.equal(e.angeschlossen, 1); assert.deepEqual(e.ziele, { sw: sw.id });
  const auf = (q) => sw.punkte.slice(1).some((b, i) => { const c = sw.punkte[i], l = Math.hypot(b[0] - c[0], b[1] - c[1]) || 1, t = ((q[0] - c[0]) * (b[0] - c[0]) + (q[1] - c[1]) * (b[1] - c[1])) / l; return t > -0.02 && t < l + 0.02 && Math.abs((q[0] - c[0]) * (b[1] - c[1]) - (q[1] - c[1]) * (b[0] - c[0])) / l < 0.02; });
  const swNeu = e.neu.filter((x) => x.medium === "sw"); assert.ok(swNeu.some((x) => auf(x.punkte[0]) || auf(x.punkte.at(-1))) || e.neu.some((x) => x.id === sw.id), "endet an der gewählten Leitung");
  const hk = p.elemente.find((x) => x.typ === "gegenstand" && x.geschoss === "eg" && x.art.startsWith("heizkoerper")), f = verbinden(p, { ...G, ids: [hk.id], ziel: sw.id }); assert.ok(f.hinweise.some((h) => /passt nicht/.test(h.text)));
  assert.ok(verbinden(p, { ...G, ids: [a.id], ziel: s.id }).hinweise.some((h) => /nur eine Leitung oder ein Steigstrang/.test(h.text)));
});
test("neu verlegen ersetzt nur, was allein zum Gegenstand gehört; Festgehaltenes und Handarbeit bleiben", () => {
  const p = leer(); nimm(p, G); const s = geg(p, "spuele"), vor = new Map(rohre(p).map((e) => [e.id, JSON.stringify(e.punkte)]));
  const e = verbinden(p, { ...G, ids: [s.id], neu: true }); assert.ok(e.neu.length && e.entfernt.length && e.entfernt.length < vor.size / 2);
  const q = structuredClone(p); verbindenAnwenden(q, e); assert.equal(offen(q, G).length, 0, "die anderen hängen noch dran");
  const f = festhalten(p, e.entfernt); assert.equal(f.anzahl, e.entfernt.length); assert.match(f.text, /festgehalten/);
  nimm(p, { ...G, neu: true }); for (const i of e.entfernt) assert.equal(JSON.stringify(rohre(p).find((x) => x.id === i)?.punkte), vor.get(i), "festgehalten bleibt liegen"); assert.equal(offen(p, G).length, 0);
  assert.equal(festhalten(p, e.entfernt, false).anzahl, e.entfernt.length); assert.ok(rohre(p).every((x) => !("fest" in x))); assert.equal(festhalten(p, e.entfernt, false).anzahl, 0);
});
test("Unmögliches: kein Ziel, nichts zum Anschließen, leeres Geschoss, fehlendes Geschoss", () => {
  const p = leer(), s = geg(p, "spuele"), nackt = { ...p, elemente: p.elemente.filter((e) => e.id === s.id || !["gegenstand", "strang"].includes(e.typ)) };
  const e = verbinden(nackt, { ...G, ids: [s.id] }); assert.equal(e.neu.length, 0); assert.deepEqual(new Set(e.fehltZiel), new Set(["sw", "tww", "twk"])); assert.match(e.naechstes, /Steigsträng/); assert.ok(e.fehler.length);
  const wand = p.elemente.find((x) => x.typ === "wand" && x.geschoss === "eg"); assert.match(verbinden(p, { ...G, ids: [wand.id] }).text, /braucht keinen Anschluss/);
  assert.match(verbinden({ ...p, elemente: [] }, G).text, /nichts anzuschließen/); assert.match(verbinden(p, { ...G, raum: p.elemente.find((x) => x.typ === "raum" && x.name === "Essen").id, medien: ["sw"] }).text, /steht noch nichts/);
  assert.throws(() => verbinden(p, { geschoss: "weg" }), /gibt es nicht mehr/);
});
test("weitere Wege sind wirklich anders, schließen gleich viel an und heißen nach ihren Werten", () => {
  const p = leer(), o = { ...G, ids: [geg(p, "spuele").id] }, e = verbinden(p, o), l = [e, ...[...loesungen(p, o, e)].filter(Boolean)]; assert.ok(l.length > 1 && l.length <= 4);
  for (const x of l) { const q = structuredClone(p); verbindenAnwenden(q, x); assert.equal(offen(q, o).length, 0); }
  assert.equal(new Set(l.map((x) => JSON.stringify(x.neu.map((r) => r.punkte)))).size, l.length); assert.equal(benennen(l).length, l.length);
  assert.ok(anschlussBild(p, G).every((x) => x.name && x.medium));
});
test("KI: brauchbare, langsame, fehlerhafte und fehlende Antwort (nachgestellt)", async () => {
  const p = leer(), s = geg(p, "spuele"), o = { ...G, ids: [s.id] }, e = verbinden(p, o); let text = "";
  const gut = await mitKi(p, o, e, async (t) => { text = t; const w = e.neu.find((x) => x.medium === "twk").punkte.map((q) => ({ x: Math.round(q[0] * 100), y: Math.round(q[1] * 100) + 30 })); return { antwort: { medien: [{ medium: "twk", wege: [w], grund: "Weg wie gewünscht." }], hinweise: [] }, kosten: 0.01 }; }, "an der Fensterwand entlang");
  assert.match(text, /WUNSCH DES PLANERS\nan der Fensterwand entlang/); assert.ok(gut.erg && gut.erg.neu.length); assert.match(gut.text, /Weg wie gewünscht/); assert.equal(gut.kosten, 0.01);
  const q = structuredClone(p); verbindenAnwenden(q, gut.erg); assert.equal(offen(q, o).length, 0);
  const wirf = await mitKi(p, o, e, async () => { throw new Error("Der KI-Schlüssel fehlt."); }); assert.ok(!wirf.erg); assert.match(wirf.text, /Der KI-Schlüssel fehlt\. Die Wege nach den festen Regeln gelten weiter/);
  const lahm = await mitKi(p, o, e, () => new Promise(() => {}), "", 20); assert.match(lahm.text, /zu lange nicht geantwortet/);
  for (const r of [null, {}, { antwort: "Unsinn" }, { antwort: { medien: "x" } }]) assert.match((await mitKi(p, o, e, async () => r)).text, /nicht brauchbar/);
  assert.ok(!(await mitKi(p, o, e, async () => ({ antwort: { medien: [{ medium: "gibtsnicht", wege: [] }], hinweise: ["Passt so."] } }))).erg);
  assert.ok(anfrageBauen(p, { ...G, medien: ["sw"], basis: e }).text.length);
});
