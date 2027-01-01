// Rohre aus IFC- und Revit-Dateien → bearbeitbare Leitungen (public/cad/einlesen/ifc-rohre.js).
// Die Haustechnik-Datei hier ist so gebaut, wie der Umwandler sie aus Revit liefert: gerade Zylinder, dazwischen Formteile nur als Form, keine Verbindungen, keine Nennweite.
import test from "node:test";
import assert from "node:assert/strict";
import { gebaeudeAusIfc, ifcUebernehmen, passtZumProjekt, zieleVorschlagen } from "../public/cad/einlesen/ifc-gebaeude.js";
import { hintergrundMitRohren, kreisflaechen, mediumAus, reiheErkennen, rohreZuordnen, rohrSysteme, unveraendert, verbinden, zylinder } from "../public/cad/einlesen/ifc-rohre.js";
import { beispielProjekt } from "../public/cad/beispiel.js";
import { projektIfc } from "../public/cad/ifc-tga.js";
import { netz, neueId, neuesElement, neuesProjekt, pruefen } from "../public/cad/modell.js";
import { koerper, strangBereich } from "../public/cad/hoehen.js";
import { rohrAussen, rohrkoerper } from "../public/cad/rohre.js";
import { eigenschaften, setzen } from "../public/cad/eigenschaften.js";

const nah = (a, b, t = 0.002) => assert.ok(Math.abs(a - b) <= t, `${a} statt ${b}`);
// rohre: [System, a, b, Durchmesser mm], teile: [Mitte, Kantenlänge]. Millimeter wie aus Revit, zwei Geschosse
function haustechnik(rohre, teile = [], { dazu = "", ebenen = [0, 3] } = {}) {
  const z = []; let nr = 0; const e = (t) => (z.push(`#${++nr}=${t};`), `#${nr}`), f = (x) => { const s = String(Math.round(x * 1e7) / 1e7); return /[.]/.test(s) ? s : s + "."; }, mm = (q) => `(${q.map((x) => f(x * 1000)).join()})`;
  const pt = (q) => e(`IFCCARTESIANPOINT(${mm(q)})`), ri = (q) => e(`IFCDIRECTION((${q.map(f).join()}))`), ax = (q, n, x) => e(`IFCAXIS2PLACEMENT3D(${pt(q)},${n ? ri(n) : "$"},${x ? ri(x) : "$"})`), guid = (i) => "G" + String(i).padStart(21, "0");
  const ort = (q) => e(`IFCLOCALPLACEMENT($,${ax(q)})`), kontext = e(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-5,${ax([0, 0, 0])},$)`), einheit = e(`IFCUNITASSIGNMENT((${e("IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.)")}))`);
  e(`IFCPROJECT('${guid(900)}',$,'Test',$,$,$,$,(${kontext}),${einheit})`); const geb = e(`IFCBUILDING('${guid(901)}',$,'Haus',$,$,${ort([0, 0, 0])},$,$,.ELEMENT.,$,$,$)`);
  const st = ebenen.map((h, i) => e(`IFCBUILDINGSTOREY('${guid(910 + i)}',$,'Ebene ${i + 1}',$,$,${ort([0, 0, h])},$,$,.ELEMENT.,${f(h * 1000)})`)); e(`IFCRELAGGREGATES('${guid(920)}',$,$,$,${geb},(${st.join()}))`);
  const form = (fl, a, n, x, l) => e(`IFCPRODUCTDEFINITIONSHAPE($,$,(${e(`IFCSHAPEREPRESENTATION(${kontext},'Body','SweptSolid',(${e(`IFCEXTRUDEDAREASOLID(${fl},${ax(a, n, x)},${ri([0, 0, 1])},${f(l * 1000)})`)}))`)}))`), ids = [], je = {};
  rohre.forEach(([system, a, b, d], i) => { const v = b.map((x, j) => x - a[j]), l = Math.hypot(...v), n = v.map((x) => x / l), x = Math.abs(n[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1];
    const id = e(`IFCPIPESEGMENT('${guid(i + 1)}',$,'Pipe Types:Standard',$,$,${ort([0, 0, 0])},${form(e(`IFCCIRCLEPROFILEDEF(.AREA.,$,$,${f(d / 2)})`), a, n, x, l)},$,$)`); ids.push(id); if (system) (je[system] ||= []).push(id); });
  teile.forEach(([m, k], i) => ids.push(e(`IFCPIPEFITTING('${guid(i + 500)}',$,'Elbow',$,$,${ort(m)},${form(e(`IFCRECTANGLEPROFILEDEF(.AREA.,$,$,${f(k * 1000)},${f(k * 1000)})`), [0, 0, -k / 2], [0, 0, 1], [1, 0, 0], k)},$,$)`)));
  e(`IFCRELCONTAINEDINSPATIALSTRUCTURE('${guid(930)}',$,$,$,(${ids.join()}),${st[0]})`); Object.entries(je).forEach(([n, l], i) => e(`IFCRELASSIGNSTOGROUP('${guid(950 + i)}',$,$,$,(${l.join()}),$,${e(`IFCDISTRIBUTIONSYSTEM('${guid(940 + i)}',$,'${n}',$,$,$,$)`)})`));
  return `ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION((''),'2;1');\nFILE_NAME('','',(''),(''),'','','');\nFILE_SCHEMA(('IFC4'));\nENDSEC;\nDATA;\n${z.join("\n")}\n${dazu}\nENDSEC;\nEND-ISO-10303-21;\n`;
}
const lesen = (text) => gebaeudeAusIfc(text, { lage: { x: 0, y: 0, z: 0, drehung: 0 } });
// Vorlauf: an der Decke nach rechts, Bogen, nach hinten. Abzweig mit kleinerer Weite. Strang aus Ebene 1 bis unter die Decke von Ebene 2
const ANLAGE = [["Hydronic Supply 1", [0.05, 0, 2.5], [2, 0, 2.5], 25.4], ["Hydronic Supply 1", [2.1, 0, 2.5], [3.95, 0, 2.5], 25.4], ["Hydronic Supply 1", [4, 0.05, 2.5], [4, 3, 2.5], 25.4], ["Hydronic Supply 1", [2.05, 0.05, 2.5], [2.05, 1, 2.5], 19.05],
  ["Hydronic Supply 1", [0, 0, 2.55], [0, 0, 5], 25.4], ["Fire Protection Wet 1", [0, 5, 2.5], [6, 5, 2.5], 50.8], ["Sanitary 1", [6, 0, 0.5], [9, 0, 0.44], 101.6]];
const TEILE = [[[0, 0, 2.5], 0.1], [[2.05, 0, 2.5], 0.1], [[4, 0, 2.5], 0.1]];

test("Medium aus dem Systemnamen, deutsch und englisch", () => {
  for (const [n, m] of [["Hydronic Supply", "hvl"], ["Hydronic Return 2", "hrl"], ["Heizung Vorlauf", "hvl"], ["RL_Heizkreis 1", "hrl"], ["Domestic Cold Water 1", "twk"], ["Domestic Hot Water 1", "tww"], ["Domestic Hot Water Return", "twz"], ["Trinkwasser kalt", "twk"], ["PWC", "twk"], ["PWH", "tww"], ["PWH-C", "twz"], ["Zirkulation", "twz"],
    ["Sanitary 1", "sw"], ["Schmutzwasser", "sw"], ["Regenwasser", "rw"], ["Storm Drainage", "rw"], ["Mischwasser", "mw"], ["Vent 1", "lu"], ["Entlüftung", "lu"], ["Fire Protection Wet 1", ""], ["Löschwasser", ""], ["Erdgas", ""], ["Kälte Vorlauf", ""], ["Chilled Water Supply", ""], ["Supply Air 1", ""], ["", ""], ["System 7", ""]])
    if (n !== "Domestic Hot Water Return") assert.equal(mediumAus(n), m, n); else assert.ok(["twz", "tww"].includes(mediumAus(n)), n);
  assert.equal(mediumAus("System 7", "SEWAGE"), "sw");
});

test("Nennweite: aus Außendurchmesser, Nennmaß oder Zoll, je nachdem was zu allen Rohren passt", () => {
  const l = (...d) => d.map((da) => ({ da })), h = (d, g = "heizung", revit) => { const r = reiheErkennen(l(...d), g, revit, "kupfer"); return [r.art, r.rohr, d.map(r.dn)]; };
  assert.deepEqual(h([15, 18, 22, 28, 35]), ["aussen", "kupfer", [12, 15, 20, 25, 32]]);
  assert.deepEqual(h([15, 20, 25, 32, 50]), ["nenn", undefined, [15, 20, 25, 32, 50]]);
  assert.deepEqual(h([12.7, 19.05, 25.4, 152.6]), ["zoll", undefined, [15, 20, 25, 150]]);
  assert.deepEqual(h([33.7, 42.4, 168.3]), ["aussen", "stahl", [25, 32, 150]]);
  assert.deepEqual(h([50, 75, 110], "abwasser"), ["aussen", "ht", [50, 70, 100]]);
});

test("Zylinder und Kreisflächen aus Dreiecken, auch schräg im Raum. Kasten ist kein Rohr", () => {
  const rohr = (a, b, r, n = 16) => { const v = b.map((x, i) => x - a[i]), l = Math.hypot(...v), u = v.map((x) => x / l), h = Math.abs(u[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], k = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]], n1 = k(u, h), g = Math.hypot(...n1), s = n1.map((x) => x / g), t = k(u, s), aus = [];
    const at = (m, i) => m.map((x, j) => x + r * (s[j] * Math.cos((2 * Math.PI * i) / n) + t[j] * Math.sin((2 * Math.PI * i) / n))); for (let i = 0; i < n; i++) aus.push(...a, ...at(a, i + 1), ...at(a, i), ...b, ...at(b, i), ...at(b, i + 1), ...at(a, i), ...at(a, i + 1), ...at(b, i), ...at(b, i), ...at(a, i + 1), ...at(b, i + 1)); return aus; };
  const t = rohr([1, 2, 3], [2, 4, 3.5], 0.05), z = zylinder(t), e = [z.a, z.b].sort((p, q) => p[0] - q[0]); [1, 2, 3].forEach((x, i) => nah(e[0][i], x)); [2, 4, 3.5].forEach((x, i) => nah(e[1][i], x)); nah(z.r, 0.05); assert.equal(kreisflaechen(t).length, 2);
  const q = [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]].flatMap(([x, y]) => [x, y, 0]); assert.equal(zylinder([...q, ...q, ...q]), null); assert.equal(zylinder([]), null);
});

test("Haustechnik-Datei ohne Wände: Rohre werden Leitungen und Steigstrang mit Weite, Gewerk und Verbindung", () => {
  const h = lesen(haustechnik(ANLAGE, TEILE)); h.datei = "technik.ifc"; assert.ok(h.nurRohre); assert.equal(h.geschosse.length, 2); assert.ok(!h.hinweise.some((x) => x.stufe === "warnung"), JSON.stringify(h.hinweise));
  const s = rohrSysteme(h, {}, null); assert.deepEqual(s.map((x) => [x.name, x.medium, x.anzahl, ...x.dn]), [["Hydronic Supply 1", "hvl", 5, 20, 25], ["Fire Protection Wet 1", "", 1, 50, 50], ["Sanitary 1", "sw", 1, 100, 100]]);
  const p = neuesProjekt(), aus = ifcUebernehmen(p, h); assert.deepEqual(aus.rohre, { rohre: 6, leitungen: 3, straenge: 1, behalten: 0, ausgelassen: 0 }); assert.deepEqual(pruefen(p).probleme, []);
  const l = p.elemente.filter((e) => e.typ === "leitung"), haupt = l.find((e) => e.medium === "hvl" && e.dn === 25), ab = l.find((e) => e.dn === 20), sw = l.find((e) => e.medium === "sw"), st = p.elemente.filter((e) => e.typ === "strang");
  // Der Hauptzug geht über den Abzweig hinweg und um die Ecke, ohne Punkt am Abzweig. Die Ecke liegt im Schnitt der Achsen
  const zug = haupt.punkte[0][0] < 1 ? haupt.punkte : [...haupt.punkte].reverse(); assert.deepEqual(zug, [[0, 0, 2.5], [4, 0, 2.5], [4, 3, 2.5]]);
  assert.ok(ab.punkte.some((q) => q[0] === 2.05 && q[1] === 0), JSON.stringify(ab.punkte)); assert.ok(l.every((e) => e.dnFest && unveraendert(e)));
  assert.deepEqual(sw.punkte.map((q) => q[2]), [0.5, 0.44]); nah(sw.gefaelle, 2, 0.01); // läuft nach unten
  assert.equal(st.length, 2); assert.equal(new Set(st.map((e) => e.strang)).size, 1); const [u, o] = ["start_auf", "ende_von_unten"].map((f) => st.find((e) => e.pfeil === f)); nah(u.von, 2.5); assert.equal(u.bis, undefined); assert.equal(o.von, undefined); nah(o.bis, 2);
  const n = netz(p), k = n.knoten.find((x) => x.geschoss === u.geschoss && Math.hypot(...x.p.slice(0, 2)) < 0.01); assert.equal(n.knoten.filter((x) => x.geschoss === u.geschoss && Math.hypot(...x.p.slice(0, 2)) < 0.01).length, 1); assert.ok(k.an.length && k.grad > 0); // Strang und Leitung hängen zusammen
  // Nicht Übernommenes liegt als graue Linie im Hintergrund
  const g = hintergrundMitRohren(h, 0, {}); assert.deepEqual(g.layer, ["Rohre, nicht übernommen"]); assert.equal(g.linien.length, 1); assert.equal(hintergrundMitRohren(h, 0, { "Fire Protection Wet 1": "twk" }), null); assert.equal(hintergrundMitRohren(h, 0, {}, false).linien.length, 6);
});

test("Steigstrang mit Unter- und Oberkante: Körper, 3D, Ausgabe und Eigenschaften halten sich daran", () => {
  const p = neuesProjekt(), gid = p.geschosse[0].id, e = neuesElement("strang", { geschoss: gid, medium: "hvl", dn: 25, strang: "HVL 1", pfeil: "start_auf", p: [1, 1], von: 2.5 }); p.elemente.push(e);
  assert.deepEqual(strangBereich(p, e).slice(0, 2), [2.5, p.geschosse[0].hoehe]); nah(koerper(p)[0].a[2], p.geschosse[0].z + 2.5); nah(rohrkoerper(p)[e.id].unten, p.geschosse[0].z + 2.5); assert.match(projektIfc(p).text, /IFCPIPESEGMENT/);
  const feld = (k) => eigenschaften(p, [e.id]).gruppen.flatMap((g) => g.felder).find((f) => f.key === k); assert.equal(feld("von").wert, 2.5);
  setzen(p, [e.id], "bis", 2.7); nah(rohrkoerper(p)[e.id].oben, p.geschosse[0].z + 2.7); assert.throws(() => setzen(p, [e.id], "bis", 2), /Oberkante/); setzen(p, [e.id], "von", null); assert.ok(!("von" in e)); assert.deepEqual(strangBereich(p, e).slice(0, 2), [0, 2.7]);
});

test("Noch einmal laden: nichts doppelt, Bearbeitetes bleibt, Gewerk umstellen geht, Geschoss ohne Haken fehlt", () => {
  const h = lesen(haustechnik(ANLAGE, TEILE)), p = neuesProjekt(); h.datei = "technik.ifc"; ifcUebernehmen(p, h); const eigen = neuesElement("leitung", { geschoss: p.geschosse[0].id, medium: "twk", punkte: [[8, 8], [9, 8]] }); p.elemente.push(eigen); const n = p.elemente.length;
  const ziele = () => zieleVorschlagen(p, h).map((ziel, i) => ({ i, ziel })); assert.ok(ziele().every((z) => z.ziel)); assert.ok(passtZumProjekt(p, h));
  let r = ifcUebernehmen(p, h, { geschosse: ziele() }); assert.equal(p.elemente.length, n); assert.equal(r.rohre.behalten, 0);
  const sw = p.elemente.find((e) => e.medium === "sw"); sw.punkte = sw.punkte.map(([x, y, z]) => [x, y + 1, z]); const s = p.elemente.find((e) => e.typ === "strang"); s.p = [0, 0.5]; // nur unten verschoben: der ganze Strang bleibt
  h.datei = "technik-neu.ifc"; r = ifcUebernehmen(p, h, { geschosse: ziele(), rohre: { "Fire Protection Wet 1": "twk" } }); assert.equal(r.rohre.behalten, 3); assert.equal(p.elemente.length, n + 1); assert.equal(p.elemente.find((e) => e.id === sw.id).punkte[0][1], 1); assert.ok(p.elemente.includes(eigen)); assert.equal(new Set(p.elemente.map((e) => e.id)).size, p.elemente.length);
  const q = neuesProjekt(); r = ifcUebernehmen(q, h, { geschosse: [{ i: 1 }] }); assert.equal(r.rohre.leitungen, 0); assert.equal(r.rohre.ausgelassen, 5); // der Strang liegt zur Hälfte oben und kommt dort mit
  const ohne = neuesProjekt(); assert.equal(ifcUebernehmen(ohne, h, { rohre: false }).rohre, undefined); assert.equal(ohne.elemente.length, 0);
});

test("Haustechnik-Datei in ein Projekt mit Gebäude: Wände, Räume und Name bleiben", () => {
  const p = beispielProjekt(), vor = p.elemente.filter((e) => ["wand", "raum", "oeffnung"].includes(e.typ)).length, namen = p.geschosse.map((g) => g.name), h = lesen(haustechnik(ANLAGE, TEILE)); h.datei = "technik.ifc"; assert.ok(passtZumProjekt(p, h));
  const r = ifcUebernehmen(p, h, { geschosse: zieleVorschlagen(p, h).map((ziel, i) => ({ i, ziel })), aufbau: 0.1, decke: 0.3 }); assert.ok(r.rohre.leitungen > 0);
  assert.equal(p.elemente.filter((e) => ["wand", "raum", "oeffnung"].includes(e.typ)).length, vor); assert.ok(namen.every((n) => p.geschosse.some((g) => g.name === n)));
});

test("Eigene IFC-Ausgabe zurück: gleiche Rohre mit Weite und Rohrart", () => {
  const p = beispielProjekt(), gid = p.geschosse[0].id; p.elemente = p.elemente.filter((e) => ["wand", "raum", "oeffnung"].includes(e.typ));
  const neu = (medium, dn, punkte, mehr = {}) => p.elemente.push(neuesElement("leitung", { geschoss: gid, medium, dn, dnFest: true, z: punkte[0][2], punkte, ...mehr }));
  neu("hvl", 20, [[1, 1, 2.4], [5, 1, 2.4], [5, 4, 2.4]]); neu("twk", 25, [[1, 2, 2.3], [4, 2, 2.3]], { rohrart: "edelstahl" }); neu("sw", 100, [[2, 3, 0.3], [5, 3, 0.27]]);
  const h = gebaeudeAusIfc(projektIfc(p).text), q = neuesProjekt(), r = ifcUebernehmen(q, h), l = q.elemente.filter((e) => e.typ === "leitung"), von = (m) => l.find((e) => e.medium === m);
  assert.ok(!h.nurRohre); assert.equal(l.length, 3, JSON.stringify(r.rohre)); assert.equal(von("hvl").punkte.length, 3); assert.equal(von("hvl").dn, 20); nah(rohrAussen(q, von("hvl")), 0.022); assert.equal(von("twk").dn, 25); nah(rohrAussen(q, von("twk")), 0.028); assert.equal(von("sw").dn, 100); nah(von("sw").gefaelle, 1, 0.11);
  const lang = (e) => e.punkte.reduce((s, x, i) => s + (i ? Math.hypot(x[0] - e.punkte[i - 1][0], x[1] - e.punkte[i - 1][1]) : 0), 0); nah(lang(von("hvl")), 7, 0.01);
});

test("Formteil an Formteil und Rohrarten, die es in der Weite nicht gibt", () => {
  const rohr = (guid, a, b, dn = 25) => ({ guid, a, b, dn, medium: "hvl", system: "" }), teil = (p, c1, n1, c2, n2) => ({ p, kasten: [p[0] - 0.05, p[1] - 0.05, p[2] - 0.05, p[0] + 0.05, p[1] + 0.05, p[2] + 0.05], kreise: [{ c: c1, n: n1 }, { c: c2, n: n2 }] });
  // zwei Bögen direkt hintereinander: das kurze Stück dazwischen gibt es in der Datei nicht als Rohr
  const n = verbinden([rohr("a", [0, 0, 1], [0.95, 0, 1]), rohr("b", [1.05, 0.1, 1], [2, 0.1, 1])], [teil([1, 0, 1], [0.95, 0, 1], [-1, 0, 0], [1, 0.05, 1], [0, 1, 0]), teil([1, 0.1, 1], [1, 0.05, 1], [0, -1, 0], [1.05, 0.1, 1], [1, 0, 0])]);
  assert.equal(n.kanten.length, 3); assert.equal(n.knoten.filter((k) => k.an.length === 1).length, 2); assert.equal(n.knoten.filter((k) => k.an.length === 2).length, 2);
  const h = lesen(haustechnik([["Trinkwasser kalt", [0, 0, 1], [3, 0, 1], 80], ["Trinkwasser kalt", [0, 1, 1], [3, 1, 1], 25], ["Trinkwasser kalt", [0, 2, 1], [3, 2, 1], 15]])); assert.deepEqual(rohreZuordnen(h, {}, neuesProjekt()).map((t) => [t.dn, t.rohrart]), [[80, "kupfer"], [25, undefined], [15, undefined]]); // Verbundrohr endet bei DN 50
});

test("Räume aus der eigenen Ausgabe zeigen keine innere Kennung als Nummer", () => {
  const p = beispielProjekt(); for (const r of p.elemente) if (r.typ === "raum") r.id = neueId(); const h = gebaeudeAusIfc(projektIfc(p).text), l = h.geschosse.flatMap((g) => g.raeume);
  assert.ok(l.length > 3 && l.every((r) => r.name && !r.nr), JSON.stringify(l.map((r) => r.nr)));
});
