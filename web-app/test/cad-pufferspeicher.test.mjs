// Wärmepumpe und Pufferspeicher: Das automatische Verlegen verbindet nie Heizflächen direkt mit der Wärmepumpe, die Prüfung meldet es in gezeichneten Netzen
import test from "node:test";
import assert from "node:assert/strict";
import { beispielProjekt } from "../public/cad/beispiel.js";
import { pruefliste, schritt, uebernehmen } from "../public/cad/ganzes-haus.js";
import { anlage, armaturenPlaetze, kettePruefen } from "../public/cad/heizkette.js";
import { heizschemaSvg, kettenText } from "../public/cad/heizschema.js";
import { anschluesse, neuesElement, neuesProjekt, netz } from "../public/cad/modell.js";
import { pruefen3d } from "../public/cad/pruefen-3d.js";
import { berechne, eintragen } from "../public/cad/rechnen/netz-cad.js";
import { pufferGroesse } from "../public/cad/rechnen/puffer.js";
import { anwenden, anschlussStand, verlegen } from "../public/cad/routing.js";
import { anwenden3d, verlegen3d } from "../public/cad/routing-3d.js";
import { GRUNDRISSE, mehrfamilienhaus } from "./hilfe/grundrisse.mjs";
import * as hf from "../src/heizlast/heizflaechen.js";

const HAEUSER = { Beispielhaus: beispielProjekt, ...GRUNDRISSE, Mehrfamilienhaus: () => mehrfamilienhaus(true) }, FLAECHEN = ["heizkoerper", "badheizkoerper", "fbh_verteiler"];
const leer = (p) => { p.elemente = p.elemente.filter((e) => ["wand", "raum", "oeffnung"].includes(e.typ)); p.layouts = []; return p; };
async function bis(p, wahl, letzter = "straenge", hilfe = {}) { for (const id of ["technik", "gegenstaende", "straenge", "abwasser", "trinkwasser", "heizung", "berechnung"]) { uebernehmen(p, (await schritt(p, id, wahl, hilfe)).aenderung); if (id === letzter) return p; } }
// Unabhängig von heizkette.js: Welche Anschlüsse hängen im selben Netz wie dieser?
function dran(p, medium, el, id = medium) {
  const n = netz(p, { medien: [medium] }), kn = new Map(n.knoten.map((k) => [k.id, k])), t = n.netze.find((x) => x.knoten.some((k) => kn.get(k).an.some((a) => a.el === el.id && a.anschluss === id)));
  return t ? t.knoten.flatMap((k) => kn.get(k).an).map((a) => ({ e: p.elemente.find((e) => e.id === a.el), id: a.anschluss })) : [];
}
const eins = (p, art) => p.elemente.find((e) => e.art === art);
function pruefeHaus(p, name, reihe) {
  const wp = eins(p, "waermepumpe"), pu = eins(p, "pufferspeicher"), sp = eins(p, "speicher"); assert.ok(wp && pu && sp, name + ": Geräte");
  for (const m of ["hvl", "hrl"]) {
    const l = dran(p, m, wp), flaechen = l.filter((x) => FLAECHEN.includes(x.e.art));
    assert.ok(l.some((x) => x.e === sp), `${name}: Warmwasserspeicher am Gerät, ${m}`);
    if (reihe && m === "hvl") continue; // Reihenspeicher: Der Vorlauf geht durch, der Puffer sitzt im Rücklauf
    assert.equal(flaechen.length, 0, `${name}: Heizflächen direkt an der Wärmepumpe, ${m}`);
    assert.ok(l.some((x) => x.e === pu && x.id === m + "_e"), `${name}: Puffer am Gerät, ${m}`); assert.ok(!l.some((x) => x.id === m + "_v"), `${name}: Kurzschluss am Puffer, ${m}`);
    assert.ok(dran(p, m, pu, m + "_v").some((x) => FLAECHEN.includes(x.e.art) || x.e.typ === "strang"), `${name}: Heizkreise hinter dem Puffer, ${m}`);
  }
  assert.deepEqual(kettePruefen(p), [], name);
}

test("Alle Testhäuser: Wärmepumpe, Puffer, dann erst die Heizflächen", async () => {
  for (const [name, bauen] of Object.entries(HAEUSER)) for (const heizung of ["heizkoerper", "fbh"]) for (const puffer of ["trenn", "ruecklauf"]) {
    const p = await bis(leer(bauen()), { heizung, erzeuger: "aussen", puffer }), n = `${name}, ${heizung}, ${puffer}`;
    for (const g of p.geschosse) { const e = verlegen(p, { geschoss: g.id, medien: ["hvl", "hrl"] }); assert.deepEqual(e.fehler, [], n); anwenden(p, e); }
    pruefeHaus(p, n, puffer === "ruecklauf");
    for (const g of p.geschosse) for (const m of ["hvl", "hrl"]) assert.ok(anschlussStand(p, g.id, m).enden.every((x) => x.verbunden), n + ": alles verbunden");
    const a = armaturenPlaetze(p); assert.deepEqual(a.neu.map((x) => x.art), puffer === "trenn" ? ["hz_umschalt", "hz_pumpe"] : ["hz_umschalt"], n); assert.deepEqual(a.offen, [], n);
  }
});

test("Ganzes Haus in 3D bis zur Berechnung: keine Mängel, Puffer mit Inhalt, Schema vollständig", async () => {
  const p = await bis(leer(beispielProjekt()), { heizung: "fbh", erzeuger: "aussen" }, "berechnung", { hf, frist: 900, feinschliff: 10 }); pruefeHaus(p, "Beispielhaus");
  assert.ok(!eins(p, "heizkoerper")); assert.ok(p.elemente.some((e) => (e.heizflaeche || {}).art === "fbh")); assert.deepEqual(pruefliste(p).filter((x) => x.stufe === "fehlt").map((x) => x.text), []);
  assert.deepEqual(pruefen3d(p).meldungen.filter((m) => m.stufe === "fehler").map((m) => m.text), []);
  assert.ok(eins(p, "pufferspeicher").werte.inhalt >= 50); const A = anlage(p);
  assert.ok(A.pufferDa && A.wwVorne && A.umschalt && A.pumpe && A.gefaess && A.fbDa === A.verteiler, JSON.stringify(A)); assert.ok(kettenText(A).every((x) => x.ok));
  assert.match(heizschemaSvg(A), /^<svg[\s\S]*Puffer[\s\S]*<\/svg>$/); assert.doesNotMatch(heizschemaSvg(A), /NaN|undefined|fehlt/);
});

// Kleines Haus: Geräte und Heizkörper auf freier Fläche
function klein(arten) {
  const p = neuesProjekt("Test"), gid = p.geschosse[0].id, da = {}; p.elemente.push(neuesElement("raum", { geschoss: gid, name: "Raum", umriss: [[-1, -1], [12, -1], [12, 9], [-1, 9]], heizlast: 4000 }));
  for (const [name, art, x, y, mehr] of arten) p.elemente.push((da[name] = neuesElement("gegenstand", { geschoss: gid, art, p: [x, y], drehung: 0, ...mehr }))); return { p, gid, ...da };
}
const leitung = (p, gid, medium, a, ida, b, idb) => { const q = (e, id) => anschluesse(e, p.massstab).find((x) => x.id === id).p.slice(0, 2); p.elemente.push(neuesElement("leitung", { geschoss: gid, medium, punkte: [q(a, ida), q(b, idb)], dn: 20 })); };

test("Direkte Verbindung in gezeichneten Netzen wird gemeldet, richtig gezeichnete nicht", () => {
  const { p, gid, wp, hk } = klein([["wp", "waermepumpe", 1, 1], ["hk", "heizkoerper", 6, 6]]); assert.deepEqual(kettePruefen(p), [], "ohne Leitung nichts zu melden");
  leitung(p, gid, "hvl", wp, "hvl", hk, "hvl"); leitung(p, gid, "hrl", hk, "hrl", wp, "hrl");
  const [m] = kettePruefen(p); assert.equal(m.art, "direkt"); assert.match(m.text, /hängt ein Heizkörper ohne Pufferspeicher/); assert.deepEqual(m.els, [wp.id, hk.id]);
  assert.ok(pruefen3d(p).meldungen.some((x) => x.art === "kette" && x.stufe === "fehler")); assert.ok(berechne(p).heizung.meldungen.some((x) => x.kette && x.el === wp.id));
  const g = klein([["wp", "waermepumpe", 1, 1], ["hk", "heizkoerper", 9, 6], ["pu", "pufferspeicher", 5, 3], ["sp", "speicher", 3, 6, { werte: { leistung: 8000, inhalt: 200 } }]]), q = g.p;
  for (const x of ["hvl", "hrl"]) { leitung(q, gid, x, g.wp, x, g.pu, x + "_e"); leitung(q, gid, x, g.pu, x + "_v", g.hk, x); } assert.deepEqual(kettePruefen(q), []);
  const mitSp = structuredClone(q); for (const x of ["hvl", "hrl"]) leitung(mitSp, gid, x, g.pu, x + "_v", g.sp, x); assert.deepEqual(kettePruefen(mitSp).map((x) => x.art), ["speicher"]);
  const kurz = structuredClone(q); leitung(kurz, gid, "hvl", g.pu, "hvl_e", g.pu, "hvl_v"); assert.ok(kettePruefen(kurz).some((x) => x.art === "kurzschluss") && kettePruefen(kurz).some((x) => x.art === "direkt"));
  const dreh = klein([["wp", "waermepumpe", 1, 1], ["pu", "pufferspeicher", 5, 3]]); leitung(dreh.p, gid, "hvl", dreh.wp, "hvl", dreh.pu, "hvl_v"); assert.deepEqual(kettePruefen(dreh.p).map((x) => x.art), ["verdreht"]);
  const um = structuredClone(q); um.elemente.find((e) => e.art === "pufferspeicher").werte = { anschlussart: "ruecklauf" }; const u = kettePruefen(um); assert.deepEqual(u.map((x) => x.art), ["umbau"]); assert.match(u[0].text, /Verlege die Heizung neu/);
  const gas = klein([["we", "waermeerzeuger", 1, 1], ["hk", "heizkoerper", 6, 6]]); for (const x of ["hvl", "hrl"]) leitung(gas.p, gid, x, gas.we, x, gas.hk, x); assert.deepEqual(kettePruefen(gas.p), [], "andere Wärmeerzeuger brauchen keinen Puffer");
});

test("Automatisch verlegen setzt einen fehlenden Puffer selbst, ohne Platz wird nichts falsch verbunden", async () => {
  for (const [v, a, opt] of [[verlegen, anwenden, {}], [verlegen3d, anwenden3d, {}], [verlegen, anwenden, { nur: true }]]) {
    const p = await bis(leer(GRUNDRISSE.bungalow()), { heizung: "fbh", erzeuger: "aussen" }); p.elemente = p.elemente.filter((e) => e.art !== "pufferspeicher"); const vorher = p.elemente.length, gid = p.geschosse[0].id;
    const e = v(p, { geschoss: gid, medien: ["hvl", "hrl"], ...(opt.nur ? { nur: [eins(p, "fbh_verteiler").id] } : {}) }); assert.equal(p.elemente.length, vorher, "ändert p nicht"); assert.equal(e.gesetzt.length, 1);
    a(p, e); a(p, { ...e, neu: [], entfernt: [] }); assert.equal(p.elemente.filter((x) => x.art === "pufferspeicher").length, 1, "nur einmal"); if (!opt.nur) pruefeHaus(p, "nachgesetzt"); assert.deepEqual(kettePruefen(p), []);
  }
  const p = await bis(leer(GRUNDRISSE.bungalow()), { heizung: "fbh", erzeuger: "aussen" }), gid = p.geschosse[0].id; p.elemente = p.elemente.filter((e) => e.art !== "pufferspeicher");
  for (const r of p.elemente.filter((e) => e.typ === "raum")) p.elemente.push(neuesElement("bereich", { geschoss: gid, art: "schacht", umriss: r.umriss })); // alles zugestellt
  const e = verlegen(p, { geschoss: gid, medien: ["hvl", "hrl"] }); assert.equal(e.neu.length, 0); assert.match(e.fehler[0].text, /kein Platz frei/);
});

test("Puffergröße: Faustwert, Sperrzeit, Mindestmenge, mehrere Speicher", () => {
  assert.equal(pufferGroesse({ kw: 6, spreizung: 10 }).liter, 150); // 120 l nötig
  const s = pufferGroesse({ kw: 6, spreizung: 10, sperrzeit: 2 }); assert.ok(Math.abs(s.noetig - 6 * 2 * 1000 / 11.63) < 0.01); assert.equal(s.liter, 1500);
  assert.equal(pufferGroesse({ kw: 6, spreizung: 10, liter_kw: 1 }).noetig, 18, "3 l je kW sind das Mindeste"); assert.equal(pufferGroesse({ kw: 20, spreizung: 5, anzahl: 2 }).liter, 200);
  for (const x of [{ kw: 0, spreizung: 5 }, { kw: 5, spreizung: 0 }, { kw: 500, spreizung: 5 }]) { const r = pufferGroesse(x); assert.equal(r.liter, null); assert.equal(r.meldungen[0].stufe, "fehler"); }
});

test("Berechnung: Umschaltventil und Reihenspeicher zählen richtig", async () => {
  const menge = {};
  for (const puffer of ["trenn", "ruecklauf"]) {
    const p = await bis(leer(GRUNDRISSE.bungalow()), { heizung: "heizkoerper", erzeuger: "aussen", puffer }), gid = p.geschosse[0].id; anwenden(p, verlegen(p, { geschoss: gid, medien: ["hvl", "hrl"] })); eins(p, "pufferspeicher").werte.inhalt = 100;
    const e = berechne(p), H = e.heizung, last = H.koerper.reduce((s, k) => s + k.phi, 0), ab = H.pumpen.find((x) => /Wärmepumpe/.test(x.ab)), wasser = (w) => w / (1.163 * H.spreizung);
    assert.ok(Math.abs(ab.lh - Math.max(wasser(last), wasser(eins(p, "speicher").werte.leistung))) < 1, "größere Menge, nicht die Summe"); assert.ok(Math.abs(H.puffer.kw - last / 1000) < 1e-6);
    // Jede Leitung zum Heizkörper und jede Leitung im Rücklauf hat eine Dimension
    eintragen(p, e); const ohne = p.elemente.filter((x) => x.typ === "leitung" && !(x.abschnitte || []).length); assert.equal(ohne.length, 0, `${puffer}: ${ohne.length} Leitungen ohne Dimension`);
    menge[puffer] = H.abnehmer.filter((a) => /Heizk/.test(a.name)).map((a) => Math.round(a.lh)).sort().join(); assert.ok(!H.meldungen.some((m) => /fehlt der Rücklauf|kein Rücklauf/.test(m.text)), puffer);
  }
  assert.equal(menge.trenn, menge.ruecklauf);
});
