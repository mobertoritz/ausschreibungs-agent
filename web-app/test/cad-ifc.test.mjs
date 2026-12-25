// IFC-Datei → Gebäude im TGA-CAD (public/cad/einlesen/ifc-gebaeude.js). Alle Dateien sind selbst erzeugt.
import test from "node:test";
import assert from "node:assert/strict";
import { gebaeudeAusIfc, ifcUebernehmen, deckenVorschlag, zieleVorschlagen, passtZumProjekt, versatzZumProjekt, lageVersetzt } from "../public/cad/einlesen/ifc-gebaeude.js";
import { gebaeudeIfc } from "../public/cad/einlesen/ifc.js";
import { projektIfc } from "../public/cad/ifc-tga.js";
import { schnittBild } from "../public/cad/schnitt.js";
import { neuesProjekt, neuesElement, pruefen, wandHoeheBei } from "../public/cad/modell.js";
import { straengeSetzen, straengeAnwenden, platzieren } from "../public/cad/platzieren.js";
import { verlegen, anwenden } from "../public/cad/routing.js";
import { abgleichen } from "../public/cad/durchbrueche.js";
import { beispielIfc } from "./hilfe/ifc-beispiel.mjs";

const nah = (a, b, t = 0.002, text) => assert.ok(Math.abs(a - b) <= t, text || `${a} statt ${b}`);
const flaeche = (g, name) => g.raeume.find((r) => r.name === name).flaeche;
// Haus 10 × 8 m: Bad und Küche links, Wohnen rechts. n Geschosse, 2,80 m von Fußboden zu Fußboden, Räume 2,45 m hoch
function haus(n = 2) {
  const w = (id, a, b, dicke, art) => ({ id, a, b, dicke, hoehe: 2.6, art });
  return Array.from({ length: n }, (_, i) => ({ id: "g" + i, name: i ? `${i}. Obergeschoss` : "Erdgeschoss", kurz: i ? `${i}. OG` : "EG", z: i * 2.8, hoehe: 2.8,
    waende: [w("s", [0.15, 0.15], [9.85, 0.15], 0.3, "aussen"), w("o", [9.85, 0.15], [9.85, 7.85], 0.3, "aussen"), w("n", [9.85, 7.85], [0.15, 7.85], 0.3, "aussen"), w("w", [0.15, 7.85], [0.15, 0.15], 0.3, "aussen"), w("m", [4, 0.15], [4, 7.85], 0.2, "innen"), w("q", [0.15, 4], [4, 4], 0.1, "innen")],
    oeffnungen: [{ id: "f1", wand: "s", art: "fenster", abstand: 7, breite: 2, hoehe: 1.4, bruestung: 0.9 }, { id: "f2", wand: "w", art: "fenster", abstand: 2, breite: 0.8, hoehe: 0.8, bruestung: 1.4 }, { id: "t1", wand: "m", art: "tuer", abstand: 2, breite: 0.9, hoehe: 2.1, bruestung: 0 }, { id: "t2", wand: "m", art: "tuer", abstand: 6, breite: 0.8, hoehe: 2.1, bruestung: 0 }],
    raeume: [{ id: "1", name: "Küche", umriss: [[0.3, 0.3], [3.9, 0.3], [3.9, 3.95], [0.3, 3.95]] }, { id: "2", name: "Bad", umriss: [[0.3, 4.05], [3.9, 4.05], [3.9, 7.7], [0.3, 7.7]] }, { id: "3", name: "Wohnen", umriss: [[4.1, 0.3], [9.7, 0.3], [9.7, 7.7], [4.1, 7.7]] }].map((r) => ({ ...r, hoehe: 2.45 })) }));
}
const datei = (n, opt = {}) => gebaeudeIfc(haus(n), { projekt: "Testhaus", ...opt });
// Dieselbe Datei in einer anderen Längeneinheit: alle Längen teilen, Einheit austauschen
function inEinheit(text, f, einheit) {
  const t = (s) => s.replace(/-?\d+\.(\d+)?(E-?\d+)?/g, (z) => { const v = Number((Number(z) / f).toFixed(9)); return Number.isInteger(v) ? v + "." : String(v); });
  return text.replace(/=(IFCCARTESIANPOINT)(\(.*\));/g, (_, k, a) => `=${k}${t(a)};`).replace(/=IFCRECTANGLEPROFILEDEF\((.*),([^,]+),([^,]+)\);/g, (_, a, b, d) => `=IFCRECTANGLEPROFILEDEF(${a},${t(b)},${t(d)});`)
    .replace(/=IFCEXTRUDEDAREASOLID\((.*),([^,]+)\);/g, (_, a, b) => `=IFCEXTRUDEDAREASOLID(${a},${t(b)});`).replace(/(=IFCBUILDINGSTOREY\(.*),([^,]+)\);/g, (_, a, b) => `${a},${t(b)});`).replace("IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)", einheit);
}
function pruefeHaus(h, n = 2) {
  assert.equal(h.geschosse.length, n);
  h.geschosse.forEach((g, i) => {
    nah(g.z, i * 2.8); if (i < n - 1) nah(g.hoehe, 2.8);
    assert.equal(g.waende.length, 6, "Wände"); assert.equal(g.waende.filter((w) => w.art === "aussen").length, 4); assert.deepEqual(g.waende.map((w) => Math.round(w.dicke * 100)).sort((a, b) => a - b), [10, 20, 30, 30, 30, 30]);
    assert.equal(g.oeffnungen.filter((o) => o.art === "fenster").length, 2); assert.equal(g.oeffnungen.filter((o) => o.art === "tuer").length, 2);
    const f = g.oeffnungen.find((o) => o.breite > 1.9); nah(f.breite, 2, 0.003); nah(f.bruestung, 0.9, 0.003); nah(f.hoehe, 1.4, 0.003);
    nah(flaeche(g, "Küche"), 3.6 * 3.65, 0.03); nah(flaeche(g, "Wohnen"), 5.6 * 7.4, 0.05);
  });
}

test("Eigene IFC-Ausgabe wieder einlesen: Geschosse, Wände, Öffnungen, Räume, Höhen", () => {
  const h = gebaeudeAusIfc(datei(3)); pruefeHaus(h, 3);
  assert.deepEqual(h.geschosse.map((g) => g.kurz), ["EG", "1. OG", "2. OG"]); assert.equal(h.einheit, "m"); assert.deepEqual(h.hinweise.filter((x) => x.stufe === "warnung"), []);
});

test("Einheiten: Millimeter, Fuß und Zoll ergeben dasselbe Haus", () => {
  for (const [f, e, name] of [[0.001, "IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.)", "mm"], [0.3048, "IFCCONVERSIONBASEDUNIT($,.LENGTHUNIT.,'FOOT',#9001)", "Fuß"], [0.0254, "IFCCONVERSIONBASEDUNIT($,.LENGTHUNIT.,'INCH',#9001)", "Zoll"]]) {
    const t = inEinheit(datei(2), f, e).replace("DATA;", `DATA;\n#9001=IFCMEASUREWITHUNIT(IFCLENGTHMEASURE(${f}),#9002);\n#9002=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);`), h = gebaeudeAusIfc(t);
    assert.equal(h.einheit, name); pruefeHaus(h);
  }
});

test("IFC2x3: Kopf und ältere Schreibweise", () => {
  const h = gebaeudeAusIfc(datei(2).replace("FILE_SCHEMA(('IFC4'))", "FILE_SCHEMA(('IFC2X3'))").replace(/=IFCWALL\((.*),\.STANDARD\.\);/g, "=IFCWALLSTANDARDCASE($1);"));
  assert.equal(h.schema, "IFC2X3"); pruefeHaus(h);
});

test("Gedreht und in Landeskoordinaten: Haus liegt gerade auf 0/0, Ausgabe liegt wieder beim Architekten", () => {
  const ursprung = { x: 367412.5, y: 5662190.25, z: 141.3, drehung: 33.7 }, h = gebaeudeAusIfc(datei(2, { ursprung, nord: 33.7 }));
  pruefeHaus(h); nah(h.lage.drehung, 33.7, 0.001); nah(h.lage.x, ursprung.x, 0.01); nah(h.lage.y, ursprung.y, 0.01); nah(h.lage.z, 141.3); nah(h.nord, 0, 0.01);
  assert.ok(h.geschosse[0].waende.every((w) => Math.min(...w.a, ...w.b) > -0.001 && (Math.abs(w.a[0] - w.b[0]) < 0.003 || Math.abs(w.a[1] - w.b[1]) < 0.003)));
  const p = neuesProjekt("Test"); ifcUebernehmen(p, h); const zurueck = gebaeudeAusIfc(projektIfc(p).text ?? projektIfc(p), { drehen: true });
  for (const k of ["x", "y", "z"]) nah(zurueck.lage[k], h.lage[k], 0.01, `${k}: ${zurueck.lage[k]} statt ${h.lage[k]}`); nah(zurueck.lage.drehung, 33.7, 0.001); nah(zurueck.nord, 0, 0.01); pruefeHaus(zurueck);
  // auf Wunsch ungedreht
  const u = gebaeudeAusIfc(datei(1, { ursprung }), { drehen: false }); assert.equal(u.lage.drehung, 0); assert.equal(u.geschosse[0].waende.length, 6); nah(flaeche(u.geschosse[0], "Bad"), 3.6 * 3.65, 0.03);
});

test("Fremde Schreibweise: Millimeter, Mapped Items, Brep-Fenster, Decken, Satteldach", () => {
  const h = gebaeudeAusIfc(beispielIfc()); assert.deepEqual(h.geschosse.map((g) => g.kurz), ["EG", "OG"]); nah(h.geschosse[1].z, 2.75, 0.02);
  assert.ok(h.geschosse[0].raeume.some((r) => r.name === "Küche" && r.nutzung === "kueche")); assert.ok(h.geschosse[1].raeume.some((r) => r.name === "Bad" && r.nutzung === "bad"));
  assert.ok(h.geschosse.every((g) => g.waende.length >= 4 && g.oeffnungen.length)); const d = deckenVorschlag(h); assert.ok(d.decke >= 0.05 && d.aufbau >= 0.05);
});

test("Ohne Räume in der Datei: aus den Wänden erkannt und gesagt", () => {
  const h = gebaeudeAusIfc(gebaeudeIfc(haus(1).map((g) => ({ ...g, raeume: [] })))); assert.equal(h.geschosse[0].raeume.length, 3); assert.ok(h.geschosse[0].erkannt);
  assert.ok(h.hinweise.some((x) => x.stufe === "warnung" && /fehlen die Räume/.test(x.text))); nah(h.geschosse[0].raeume.reduce((s, r) => s + r.flaeche, 0), 3.6 * 3.65 * 2 + 5.6 * 7.4, 0.2);
});

test("Kaputte, leere und falsche Dateien: verständliche Meldung statt Absturz", () => {
  const sagt = (t, r) => assert.throws(() => gebaeudeAusIfc(t), (e) => { assert.ok(e.code, e.stack); assert.match(e.message, r); assert.doesNotMatch(e.message, /undefined|null|NaN|TypeError/); return true; });
  sagt("", /leer/); sagt("Hallo Welt", /IFC/); sagt('<?xml version="1.0"?><ifcXML>', /XML/); sagt("\u00d0\u00cf\u0011\u00e0", /Revit/);
  const nurRohr = datei(1).replace(/=IFCWALL\(/g, "=IFCPIPESEGMENT(").replace(/=IFCSPACE\(/g, "=IFCPIPESEGMENT("); sagt(nurRohr, /Architekturmodell/);
  const t = datei(3), halb = gebaeudeAusIfc(t.slice(0, t.length * 0.6)); assert.ok(halb.geschosse.length); assert.ok(halb.hinweise.some((x) => /abgeschnitten/.test(x.text)));
  const ohneForm = datei(1).replace(/=IFCEXTRUDEDAREASOLID\(/g, "=IFCUNBEKANNT("); sagt(ohneForm, /Form/);
});

test("Fehlende Geschosse, durchlaufende Wände und Wände, die am Fenster unterbrochen sind", () => {
  // eine Wand über beide Geschosse wird aufgeteilt
  const l = haus(2); l[0].waende.push({ id: "hoch", a: [6, 0.15], b: [6, 3], dicke: 0.24, hoehe: 5.4, art: "innen" }); const h = gebaeudeAusIfc(gebaeudeIfc(l));
  for (const g of h.geschosse) assert.equal(g.waende.filter((w) => Math.abs(w.dicke - 0.24) < 0.001).length, 1, g.name); assert.ok(h.geschosse[0].waende.every((w) => w.hoehe < 2.8));
  // Fenster steht in einer Lücke zwischen zwei Wänden: Wand wird geschlossen, Fenster sitzt darin
  const e = haus(1), s = e[0].waende[0], teile = [{ ...s, id: "s1", b: [6.15, 0.15] }, { ...s, id: "s2", a: [8.15, 0.15] }]; e[0].waende.splice(0, 1, ...teile); e[0].oeffnungen = e[0].oeffnungen.filter((o) => o.wand !== "s");
  let t = gebaeudeIfc(e); const f = gebaeudeIfc(haus(1)).split("\n"); assert.ok(f.length > 10);
  t = t.replace("ENDSEC;\nEND-ISO", ["#90001=IFCCARTESIANPOINT((7.15,0.15,0.9));", "#90002=IFCAXIS2PLACEMENT3D(#90001,$,$);", "#90003=IFCLOCALPLACEMENT($,#90002);", "#90004=IFCCARTESIANPOINT((0.,0.));", "#90005=IFCAXIS2PLACEMENT2D(#90004,$);", "#90006=IFCRECTANGLEPROFILEDEF(.AREA.,$,#90005,2.,0.1);", "#90007=IFCCARTESIANPOINT((0.,0.,0.));", "#90008=IFCAXIS2PLACEMENT3D(#90007,$,$);", "#90009=IFCDIRECTION((0.,0.,1.));", "#90010=IFCEXTRUDEDAREASOLID(#90006,#90008,#90009,1.4);", "#90011=IFCSHAPEREPRESENTATION($,'Body','SweptSolid',(#90010));", "#90012=IFCPRODUCTDEFINITIONSHAPE($,$,(#90011));", "#90013=IFCWINDOW('0Fenster00000000000001',$,'Fenster',$,$,#90003,#90012,$,1.4,2.);", "ENDSEC;\nEND-ISO"].join("\n"));
  const g = gebaeudeAusIfc(t).geschosse[0]; assert.equal(g.waende.length, 6); const o = g.oeffnungen.find((x) => x.breite > 1.9); assert.ok(o, "Fenster fehlt"); nah(o.bruestung, 0.9); nah(o.breite, 2, 0.01);
});

test("Übernehmen: Projekt ist gültig, Leitungen lassen sich verlegen, Durchbrüche werden gefunden", () => {
  const h = gebaeudeAusIfc(datei(2)), p = neuesProjekt("Test"), d = deckenVorschlag(h); h.datei = "haus.ifc"; const ids = ifcUebernehmen(p, h, d); assert.equal(ids.length, 2); assert.equal(p.geschosse.length, 2);
  const l = pruefen(JSON.parse(JSON.stringify(p))); assert.deepEqual(l[1] ?? l.hinweise ?? [], []); nah(p.geschosse[0].hoehe, 2.8); assert.equal(p.einstellungen.ifc.datei, "haus.ifc"); nah(p.einstellungen.routing.bau.decke, d.decke, 0.001);
  for (const g of p.geschosse) p.elemente.push(neuesElement("bereich", { geschoss: g.id, art: "schacht", name: "Schacht 1", umriss: [[3.2, 4.1], [3.85, 4.1], [3.85, 4.5], [3.2, 4.5]] }));
  for (const g of p.geschosse) p.elemente.push(...platzieren(p, { geschoss: g.id }).neu); straengeAnwenden(p, straengeSetzen(p));
  for (const g of p.geschosse) { const e = verlegen(p, { geschoss: g.id }); assert.deepEqual(e.fehler, []); assert.ok(e.neu.length > 5); anwenden(p, e); }
  abgleichen(p); assert.ok(p.elemente.some((e) => e.typ === "durchbruch" && e.art === "wand")); assert.ok(p.elemente.some((e) => e.typ === "durchbruch" && e.art !== "wand"));
});

test("Neue Fassung der Datei: Geschosse werden ersetzt, Leitungen, Temperatur und Heizlast bleiben", () => {
  const ursprung = { x: 500, y: 900, z: 60, drehung: 20 }, p = neuesProjekt("Test"), a = gebaeudeAusIfc(datei(2, { ursprung })); ifcUebernehmen(p, a);
  const eg = p.geschosse[0].id, bad = p.elemente.find((e) => e.typ === "raum" && e.name === "Bad" && e.geschoss === eg); Object.assign(bad, { temperatur: 24, heizlast: 640 });
  p.elemente.push(neuesElement("leitung", { geschoss: eg, medium: "twk", punkte: [[1, 1], [3, 1]] })); p.hintergrund = [{ id: "h1", geschoss: eg, quelle: "ifc", art: "vektor" }, { id: "h2", geschoss: eg, art: "bild" }];
  // Architekt hat angebaut: Ohne gemerkte Lage läge das Haus jetzt anders
  const l = haus(2); for (const g of l) g.waende.push({ id: "anbau", a: [-3, 0.15], b: [0.15, 0.15], dicke: 0.3, hoehe: 2.6, art: "aussen" });
  const b = gebaeudeAusIfc(gebaeudeIfc(l, { ursprung }), { lage: p.einstellungen.ifc.lage }); assert.ok(passtZumProjekt(p, b)); const ziele = zieleVorschlagen(p, b); assert.deepEqual(ziele, p.geschosse.map((g) => g.id));
  ifcUebernehmen(p, b, { geschosse: ziele.map((ziel, i) => ({ i, ziel })) }); assert.equal(p.geschosse.length, 2);
  const neu = p.elemente.filter((e) => e.typ === "raum" && e.name === "Bad" && e.geschoss === eg); assert.equal(neu.length, 1); assert.equal(neu[0].temperatur, 24); assert.equal(neu[0].heizlast, 640); nah(neu[0].umriss[0][0], bad.umriss[0][0], 0.003);
  assert.equal(p.elemente.filter((e) => e.typ === "leitung").length, 1); assert.deepEqual(p.hintergrund.map((x) => x.id), ["h2"]);
  // Anderes Haus am selben Nullpunkt: gemerkte Lage gilt nicht
  const anders = haus(2).map((g) => ({ ...g, oeffnungen: [], raeume: [], waende: [[[1, 1], [8, 1]], [[8, 1], [8, 6]], [[8, 6], [1, 6]], [[1, 6], [1, 1]]].map(([a, b], i) => ({ id: "x" + i, a, b, dicke: 0.3, hoehe: 2.6, art: "aussen" })) }));
  assert.ok(!passtZumProjekt(p, gebaeudeAusIfc(gebaeudeIfc(anders, { ursprung }), { lage: p.einstellungen.ifc.lage })));
  // Andere Datei weit weg: gemerkte Lage gilt nicht
  assert.ok(!passtZumProjekt(p, gebaeudeAusIfc(datei(2, { ursprung: { x: 9000, y: 0, z: 0, drehung: 0 } }), { lage: p.einstellungen.ifc.lage })));
});

test("IFC zu einem gezeichneten Grundriss: Haus wird an die vorhandenen Wände gelegt", () => {
  const p = neuesProjekt("Test"), a = gebaeudeAusIfc(datei(1)); a.geschosse[0].waende.forEach((w) => { w.a = [w.a[0] + 12, w.a[1] - 3]; w.b = [w.b[0] + 12, w.b[1] - 3]; }); ifcUebernehmen(p, a);
  const b = gebaeudeAusIfc(datei(2)), v = versatzZumProjekt(p, b); assert.ok(v.sicher); nah(v.dx, 12, 0.01); nah(v.dy, -3, 0.01);
  for (const ursprung of [undefined, { x: 5, y: 7, z: 0, drehung: 25 }]) { const c = gebaeudeAusIfc(datei(2, { ursprung })), d = gebaeudeAusIfc(datei(2, { ursprung }), { lage: lageVersetzt(c.lage, { dx: 12, dy: -3 }) }); nah(Math.min(...d.geschosse[0].waende.flatMap((w) => [w.a[0], w.b[0]])), 12.15, 0.01); nah(Math.min(...d.geschosse[0].waende.flatMap((w) => [w.a[1], w.b[1]])), -2.85, 0.01); }
});

test("Großes Gebäude: 20 Geschosse mit je fünf Wohnungen, in erträglicher Zeit", () => {
  const l = haus(20).map((g) => { const x = { ...g, waende: [], oeffnungen: [], raeume: [] }; for (let k = 0; k < 5; k++) { const v = (q) => [q[0] + k * 10, q[1]]; x.waende.push(...g.waende.map((w) => ({ ...w, id: w.id + k, a: v(w.a), b: v(w.b) }))); x.oeffnungen.push(...g.oeffnungen.map((o) => ({ ...o, id: o.id + k, wand: o.wand + k }))); x.raeume.push(...g.raeume.map((r) => ({ ...r, id: r.id + k, umriss: r.umriss.map(v) }))); } return x; });
  const t = gebaeudeIfc(l), t0 = Date.now(), h = gebaeudeAusIfc(t), ms = Date.now() - t0; assert.equal(h.geschosse.length, 20); assert.equal(h.geschosse.reduce((s, g) => s + g.raeume.length, 0), 300); assert.ok(ms < 8000, ms + " ms");
});

test("Wände unter dem Dach: schräge Oberkante überlebt Übernehmen und IFC-Ausgabe, Schnitt zeigt sie", () => {
  const l = haus(1), giebel = [[0, 0.9], [3.85, 2.55], [7.7, 0.9]]; for (const i of ["o", "w"]) Object.assign(l[0].waende.find((w) => w.id === i), { oben: giebel }); for (const i of ["s", "n"]) l[0].waende.find((w) => w.id === i).hoehe = 0.9; l[0].oeffnungen = [];
  const p = neuesProjekt("Test"); ifcUebernehmen(p, gebaeudeAusIfc(gebaeudeIfc(l))); const w = p.elemente.find((e) => e.typ === "wand" && e.oben); assert.ok(w); nah(Math.max(...w.oben.map((q) => q[1])), 2.55, 0.02); nah(wandHoeheBei(w, 0.2), 0.98, 0.1);
  const z = gebaeudeAusIfc(projektIfc(p).text ?? projektIfc(p)).geschosse[0].waende.filter((x) => x.oben); assert.equal(z.length, 2); nah(Math.max(...z[0].oben.map((q) => q[1])), 2.55, 0.02);
  const g = p.geschosse[0].id, x = { id: "x", typ: "schnitt", name: "A", geschoss: g, a: [6, -1], b: [6, 9], seite: -1, tiefe: 8 }; p.elemente.push(x);
  const b = schnittBild(p, x), t = b.teile || b.formen || b; const kante = t.find((q) => q.e && q.e === p.elemente.filter((e) => e.oben).find((e) => q.e === e.id)?.id && q.p.length > 4); assert.ok(kante, "Giebel in der Ansicht");
});

test("Wand mit abgezogenem Körper, dessen Seiten genau auf den Wandflächen liegen: Wand endet unter dem Schnitt", () => {
  const l = haus(1); l[0].oeffnungen = []; let t = gebaeudeIfc(l); const wand = t.match(/=IFCWALL\(.*?,(#\d+),(#\d+),\$,\.STANDARD\.\);/), form = t.match(new RegExp(wand[2] + "=IFCPRODUCTDEFINITIONSHAPE\\(\\$,\\$,\\(#\\d+,(#\\d+)\\)"))[1], koerper = t.match(new RegExp(form + "=IFCSHAPEREPRESENTATION\\(.*\\((#\\d+)\\)\\);"))[1];
  // Südwand: 9,70 m + halbe Nachbarwand an beiden Enden = 10 m lang, 30 cm dick
  for (const schnitt of ["#90005=IFCBLOCK(#90002,10.,0.3,2.);", "#90003=IFCRECTANGLEPROFILEDEF(.AREA.,$,#90006,10.,0.3);\n#90006=IFCAXIS2PLACEMENT2D(#90007,$);\n#90007=IFCCARTESIANPOINT((5.,0.15));\n#90008=IFCDIRECTION((0.,0.,1.));\n#90005=IFCEXTRUDEDAREASOLID(#90003,#90002,#90008,2.);"]) {
    const x = t.replace(new RegExp(`(${form}=IFCSHAPEREPRESENTATION\\(.*\\()${koerper}\\)\\);`), "$1#90004));").replace("ENDSEC;\nEND-ISO", `#90001=IFCCARTESIANPOINT((-0.15,-0.15,1.5));\n#90002=IFCAXIS2PLACEMENT3D(#90001,$,$);\n#90004=IFCBOOLEANRESULT(.DIFFERENCE.,${koerper},#90005);\n${schnitt}\nENDSEC;\nEND-ISO`);
    const w = gebaeudeAusIfc(x).geschosse[0].waende.filter((q) => q.hoehe < 2); assert.equal(w.length, 1); nah(w[0].hoehe, 1.5); nah(Math.hypot(w[0].b[0] - w[0].a[0], w[0].b[1] - w[0].a[1]), 9.7, 0.31);
  }
});
