// Geräte, Sanitärgegenstände und Armaturen aus IFC- und Revit-Dateien → bearbeitbare Gegenstände (public/cad/einlesen/ifc-geraete.js)
import test from "node:test";
import assert from "node:assert/strict";
import { gebaeudeAusIfc, ifcUebernehmen, zieleVorschlagen } from "../public/cad/einlesen/ifc-gebaeude.js";
import { geraeteGruppen, hintergrundMitGeraeten } from "../public/cad/einlesen/ifc-geraete.js";
import { krummesRohr, rohrSysteme } from "../public/cad/einlesen/ifc-rohre.js";
import { beispielProjekt } from "../public/cad/beispiel.js";
import { projektIfc } from "../public/cad/ifc-tga.js";
import { anschluesse, netz, neuesElement, neuesProjekt, pruefen } from "../public/cad/modell.js";
import { groesseVon } from "../public/cad/bauteile.js";
import { verschieben } from "../public/cad/bearbeiten.js";
import { eigenschaften, setzen, typAnlegen, typAnwenden } from "../public/cad/eigenschaften.js";
import { haustechnik } from "./haustechnik-ifc.mjs";

const nah = (a, b, t = 0.002) => assert.ok(Math.abs(a - b) <= t, `${a} statt ${b}`), SAN = "IFCSANITARYTERMINAL", PROXY = "IFCBUILDINGELEMENTPROXY";
const lesen = (text, name = "technik.ifc") => { const h = gebaeudeAusIfc(text, { lage: { x: 0, y: 0, z: 0, drehung: 0 } }); h.datei = name; return h; };
// Ebene 1: WC an der Wand bei x = 0, Blick nach +x. Gerät ohne Namen an der Decke mit Vor- und Rücklauf. Waschtisch, dessen Abfluss von unten durch die Decke kommt. Ventil in der Leitung
const ROHRE = [["Domestic Cold Water 1", [-0.05, 2, 1], [0, 2, 1], 25.4], ["Domestic Cold Water 1", [-0.05, 2, 1], [-0.05, 8, 1], 25.4], ["Sanitary 1", [-3, 2, 0.17], [0, 2, 0.2], 101.6],
  ["Hydronic Supply 1", [2, 5, 2.5], [6, 5, 2.5], 25.4], ["Hydronic Return 1", [2, 5.2, 2.5], [6, 5.2, 2.5], 25.4], ["Sanitary 1", [4, 0.15, 2], [4, 0.15, 3.6], 38.1]];
const GERAETE = [[SAN, "Plumbing Fixtures:Public - 6.1 Lpf", [0, 2, 0], 90, 0.4, 0.7, 0.75], [PROXY, "Mechanical Equipment:14 kW (2)", [6, 5.1, 2.3], 90, 0.7, 2, 0.5], [SAN, "Plumbing Fixtures:485 mmx355 mm (3)", [4, 0, 3], 180, 0.485, 0.355, 0.25, { z: 0.6 }],
  [PROXY, "Pipe Accessories:Kugelhahn DN 25", [4, 5.05, 2.45], 0, 0.1, 0.1, 0.1], [PROXY, "Sprinklers:15 mm Pendent", [8, 8, 2.4], 0, 0.05, 0.05, 0.05], [PROXY, "Duct Fittings:Standard", [9, 9, 2.4], 0, 0.5, 0.5, 0.5], [PROXY, "Air Terminals:600x600", [9, 7, 2.4], 0, 0.6, 0.6, 0.2]];
const DATEI = haustechnik(ROHRE, [], { geraete: GERAETE }), gegen = (p) => p.elemente.filter((e) => e.typ === "gegenstand"), mit = (p, art) => gegen(p).find((e) => e.art === art);
const haengt = (p, e) => { const n = netz(p); return anschluesse(e, p.massstab).map((a) => n.knoten.some((k) => k.geschoss === e.geschoss && k.medium === a.medium && k.grad > 0 && Math.hypot(k.p[0] - a.p[0], k.p[1] - a.p[1]) < 0.003)); };

test("Geräte erkennen: Name, sonst Größe und Lage. Luft kommt nicht mit, Sprinkler nicht von selbst", () => {
  const h = lesen(DATEI), g = Object.fromEntries(geraeteGruppen(h).map((x) => [x.name, [x.art, x.sicher]]));
  assert.deepEqual(g, { "Public - 6.1 Lpf": ["wc", false], "14 kW": ["eigenes", false], "485 mmx355 mm": ["waschtisch", false], "Kugelhahn DN 25": ["hz_absperr", true], "15 mm Pendent": ["", true] });
  const arten = (l) => geraeteGruppen(lesen(haustechnik(ROHRE, [], { geraete: l.map(([n, b = 0.5, t = 0.5, H = 0.5, o = {}, k = SAN], i) => [k, n, [10 + i * 2, 10, 0], 0, b, t, H, o]) }))).reduce((a, x) => ({ ...a, [x.name]: x.art }), {});
  assert.deepEqual(arten([["Waschbecken - Freistehend"], ["APP 1_Duschtasse"], ["Duschwanne 90"], ["Badewanne"], ["Doppelwaschtisch 120"], ["WC wandhängend"], ["Urinal"], ["Ausgussbecken"], ["Kitchen Sink"], ["Tankless Water Heater", 0.3, 0.2, 0.6, {}, "IFCUNITARYEQUIPMENT"], ["Gasbrennwertgerät", 0.5, 0.4, 0.8, {}, "IFCBOILER"], ["Handtuchtrockner"], ["Plattenheizkörper 22", 1, 0.1, 0.6, {}, "IFCSPACEHEATER"]]),
    { "Waschbecken - Freistehend": "waschtisch", "APP 1_Duschtasse": "dusche", "Duschwanne 90": "dusche", Badewanne: "wanne", "Doppelwaschtisch 120": "doppelwaschtisch", "WC wandhängend": "wc", Urinal: "urinal", Ausgussbecken: "ausguss", "Kitchen Sink": "spuele", "Tankless Water Heater": "durchlauferhitzer", Gasbrennwertgerät: "waermeerzeuger", Handtuchtrockner: "badheizkoerper", "Plattenheizkörper 22": "heizkoerper" });
  // Ohne brauchbaren Namen: Art in der Datei, dann Maße
  assert.deepEqual(arten([["A", 0.5, 0.5, 0.5, { art: "BIDET" }], ["1800x800", 1.8, 0.8, 0.5], ["800 x 800", 0.8, 0.8, 0.9], ["640 x 360", 0.36, 0.64, 0.8], ["550 x 1600", 0.55, 0.08, 1.6, { z: 0.4 }], ["440 x 350", 0.44, 0.35, 0.2, { z: 0.7 }], ["Block", 3, 3, 3]]), { A: "bidet", "1800x800": "wanne", "800 x 800": "dusche", "640 x 360": "wc", "550 x 1600": "badheizkoerper", "440 x 350": "handwaschbecken", Block: "eigenes" });
});

test("Geräte stehen an ihrer Stelle, haben ihre Maße und hängen an den Rohren der Datei", () => {
  const h = lesen(DATEI), p = neuesProjekt(), r = ifcUebernehmen(p, h); assert.deepEqual(r.geraete, { geraete: 3, armaturen: 1, angeschlossen: 3, offen: 0, behalten: 0, ausgelassen: 0 }); assert.deepEqual(pruefen(p).probleme, []);
  const wc = mit(p, "wc"), g = mit(p, "eigenes"), wt = mit(p, "waschtisch"), v = mit(p, "hz_absperr");
  nah(wc.p[0], 0); nah(wc.p[1], 2); assert.equal(wc.drehung, 270); assert.deepEqual(groesseVon(wc), { breite: 0.4, tiefe: 0.7, hoehe: 0.75 }); // steht mit dem Rücken an der Wand und schaut in den Raum
  assert.deepEqual(anschluesse(wc, 50).map((a) => [a.medium, a.dn, ...a.p.map((x) => Math.round(x * 100) / 100)]).sort(), [["sw", 100, 0, 2, 0.2], ["twk", 25, 0, 2, 1]]); assert.deepEqual(haengt(p, wc), [true, true]);
  assert.equal(g.name, "Gerät 14 kW"); nah(g.z, 2.3); assert.deepEqual(groesseVon(g), { breite: 0.7, tiefe: 2, hoehe: 0.5 }); assert.deepEqual(anschluesse(g, 50).map((a) => a.medium).sort(), ["hrl", "hvl"]); assert.deepEqual(haengt(p, g), [true, true]); assert.equal(g.layer, "hz_geraete");
  assert.equal(p.geschosse.find((x) => x.id === wt.geschoss).z, 3); assert.equal(wt.drehung, 0); const ab = anschluesse(wt, 50).find((a) => a.medium === "sw"); nah(ab.p[1], 0.15); nah(ab.p[2], 0.6); assert.ok(anschluesse(wt, 50).some((a) => a.medium === "tww")); // Warmwasser fehlt in der Datei und bleibt als offener Anschluss
  nah(v.p[0], 4); nah(v.p[1], 5); assert.ok([0, 180].includes(v.drehung)); // sitzt genau auf der Leitung
});

test("Gerät verschieben: Rohre kommen mit, am Strang entsteht eine neue Leitung. Ändern geht wie bei eigenen", () => {
  const h = lesen(DATEI), p = neuesProjekt(); ifcUebernehmen(p, h); const g = mit(p, "eigenes"), wt = mit(p, "waschtisch"), n = p.elemente.length;
  verschieben(p, [g.id], 0.3, 0.4); assert.deepEqual(haengt(p, g), [true, true]); assert.equal(p.elemente.length, n);
  verschieben(p, [wt.id], 0.5, 0.3); assert.equal(p.elemente.length, n + 1); const neu = p.elemente[n], s = p.elemente.find((e) => e.typ === "strang" && e.geschoss === wt.geschoss); assert.equal(neu.medium, "sw"); assert.deepEqual(neu.punkte[0].slice(0, 2), s.p); nah(neu.punkte.at(-1)[0], 4.5); nah(neu.punkte.at(-1)[1], 0.45);
  verschieben(p, [wt.id], 0.1, 0); assert.equal(p.elemente.length, n + 1); nah(neu.punkte.at(-1)[0], 4.6); // beim zweiten Mal kommt dieselbe Leitung mit
  setzen(p, [g.id], "breite", 0.9); const g2 = p.elemente.find((e) => e.id === g.id); nah(groesseVon(g2).breite, 0.9); assert.deepEqual(haengt(p, g2), [true, true]); assert.ok(eigenschaften(p, [g.id]).gruppen.some((x) => x.name === "Größe"));
  const t = typAnlegen(p, { name: "Truhe", daten: { art: "eigenes", breite: 1, tiefe: 1, hoehe: 1, werte: { anschluesse: [{ medium: "twk", dn: 15, seite: "hinten", lage: 0, hoehe: 0.5 }] } } }); typAnwenden(p, [g.id], t); assert.deepEqual(anschluesse(p.elemente.find((e) => e.id === g.id), 50).map((a) => a.medium), ["twk"]);
});

test("Noch einmal laden: nichts doppelt, Bearbeitetes bleibt, Art umstellen und weglassen geht", () => {
  const h = lesen(DATEI), p = neuesProjekt(); ifcUebernehmen(p, h); const eigen = neuesElement("gegenstand", { geschoss: p.geschosse[0].id, art: "wc", p: [9, 1] }); p.elemente.push(eigen); const n = p.elemente.length, ziele = () => zieleVorschlagen(p, h).map((ziel, i) => ({ i, ziel }));
  let r = ifcUebernehmen(p, h, { geschosse: ziele() }); assert.equal(p.elemente.length, n); assert.equal(r.geraete.behalten, 0);
  const wc = gegen(p).find((e) => e.art === "wc" && e !== eigen); verschieben(p, [wc.id], 0, 0.5); const key = geraeteGruppen(h).find((g) => g.name === "14 kW").key;
  h.datei = "technik-neu.ifc"; r = ifcUebernehmen(p, h, { geschosse: ziele(), geraete: { [key]: "pufferspeicher" } }); assert.equal(r.geraete.behalten, 1); nah(p.elemente.find((e) => e.id === wc.id).p[1], 2.5); assert.ok(mit(p, "pufferspeicher")); assert.ok(!mit(p, "eigenes")); assert.ok(p.elemente.includes(eigen)); assert.equal(new Set(p.elemente.map((e) => e.id)).size, p.elemente.length);
  const q = neuesProjekt(); r = ifcUebernehmen(q, h, { geschosse: [{ i: 1 }], geraete: { [key]: "" } }); assert.deepEqual([r.geraete.geraete, r.geraete.ausgelassen], [1, 2]);
  const ohne = neuesProjekt(); assert.equal(ifcUebernehmen(ohne, h, { geraete: false }).geraete, undefined); assert.equal(gegen(ohne).length, 0);
  // Was nicht übernommen wird, liegt als Umriss im Hintergrund, und zwar nur das
  assert.deepEqual(hintergrundMitGeraeten(h, 0, null, {}).layer, ["Geräte, nicht übernommen"]); assert.equal(hintergrundMitGeraeten(h, 1, null, {}), null); assert.deepEqual(hintergrundMitGeraeten(h, 1, null, {}, false).layer, ["Sanitär (Architekt)"]);
});

test("Eigene IFC-Ausgabe zurück: dieselben Gegenstände an derselben Stelle, mit Anschluss", () => {
  const a = beispielProjekt(), h = lesen(projektIfc(a).text), p = neuesProjekt(); ifcUebernehmen(p, h); const soll = gegen(a).filter((e) => e.art !== "kanal"); assert.equal(gegen(p).length, soll.length); assert.ok(geraeteGruppen(h).every((g) => g.sicher));
  for (const e of soll) { const x = gegen(p).filter((y) => y.art === e.art).find((y) => Math.hypot(y.p[0] - e.p[0], y.p[1] - e.p[1]) < 0.16); assert.ok(x, e.art); assert.equal(x.drehung, e.drehung || 0, e.art); }
  for (const e of gegen(p).filter((x) => x.art === "heizkoerper")) assert.ok(haengt(p, e).every(Boolean), "Heizkörper ohne Vor- oder Rücklauf");
});

test("Gebogenes Rohr: Bogen über den Schnittpunkt der Achsen, biegsames Rohr als gerade Strecke. Kein Rohr bleibt kein Rohr", () => {
  const schlauch = (bahn, r, N = 12) => { const ringe = bahn.map(([c, u]) => { const s = Math.abs(u[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], a = [u[1] * s[2] - u[2] * s[1], u[2] * s[0] - u[0] * s[2], u[0] * s[1] - u[1] * s[0]], l = Math.hypot(...a), x = a.map((v) => v / l), y = [u[1] * x[2] - u[2] * x[1], u[2] * x[0] - u[0] * x[2], u[0] * x[1] - u[1] * x[0]]; return Array.from({ length: N }, (_, i) => c.map((v, j) => v + r * (x[j] * Math.cos((2 * Math.PI * i) / N) + y[j] * Math.sin((2 * Math.PI * i) / N)))); }), t = [], dr = (...p) => t.push(...p.flat());
    for (let k = 1; k < ringe.length; k++) for (let i = 0; i < N; i++) { const j = (i + 1) % N; dr(ringe[k - 1][i], ringe[k - 1][j], ringe[k][i]); dr(ringe[k][i], ringe[k - 1][j], ringe[k][j]); } for (const [q, c] of [[ringe[0], bahn[0][0]], [ringe.at(-1), bahn.at(-1)[0]]]) for (let i = 0; i < N; i++) dr(c, q[i], q[(i + 1) % N]); return t; };
  const bogen = krummesRohr(schlauch(Array.from({ length: 9 }, (_, i) => { const w = (i * Math.PI) / 16; return [[Math.sin(w), 1 - Math.cos(w), 2], [Math.cos(w), Math.sin(w), 0]]; }), 0.05)); assert.equal(bogen.strecken.length, 2); bogen.strecken[0][1].forEach((x, i) => nah(x, [1, 0, 2][i], 0.003)); nah(bogen.r, 0.05);
  const s = krummesRohr(schlauch([[[0, 0, 0], [1, 0, 0]], [[0.5, 0.2, 0], [1, 0, 0]], [[1, 0.3, 0], [1, 0, 0]]], 0.02)); assert.equal(s.strecken.length, 1); assert.equal(krummesRohr([]), null);
  assert.equal(rohrSysteme(lesen(DATEI), {}, null).length, 4);
});
