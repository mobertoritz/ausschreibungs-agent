// Grundriss einlesen: DWG, PDF und Scan → Gebäude → Heizlast und 3D. Alle Pläne sind erfunden (test/hilfe/einlesen-haus.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { haus, zeichnen, dwg, pdf, bild } from "./hilfe/einlesen-haus.mjs";
import { planOeffnen, planAusBild, erkennen, pruefliste, fuerZeichenflaeche, hintergrund, dateiArt, ausrichtung, skalieren } from "../public/cad/einlesen/ablauf.js";
import { planZuDwg, dxfZuDwg, dwgLesen } from "../public/cad/dwg.js";
import { ausschnitt } from "../public/cad/einlesen/plan.js";
import { raeumeErgaenzen } from "../public/cad/einlesen/erkennen.js";
import { erfassungAusGebaeude, lageAusName } from "../public/cad/einlesen/heizlast.js";
import { geschossWahl, rangAusText } from "../public/cad/einlesen/geschoss.js";
import { gebaeudeIfc } from "../public/cad/einlesen/ifc.js";
import { ifcLesen } from "../public/ifc/ifc-lesen.js";
import { heizlastApi, HEIZLAST_SCHEMA } from "../src/heizlast/api.js";
import { einzelTeile } from "../public/cad/szene.js";
import { d1, EINSTELLUNGEN } from "./hilfe/d1.mjs";

const nahe = (a, b, tol, was) => assert.ok(Math.abs(a - b) <= tol, `${was}: ${a} statt ${b}`);
// Erkanntes mit der bekannten Lösung vergleichen
function vergleiche(g, h, { tol = 0.02, namen = true } = {}) {
  assert.equal(g.raeume.length, h.raeume.length, "Anzahl Räume");
  assert.equal(g.waende.length, h.waende.length, "Anzahl Wände");
  const fenster = h.waende.flatMap((w) => w.o).filter((o) => o[3] === "F").length, tueren = h.waende.flatMap((w) => w.o).filter((o) => o[3] === "T").length;
  assert.equal(g.oeffnungen.filter((o) => o.art === "fenster").length, fenster, "Fenster");
  assert.equal(g.oeffnungen.filter((o) => o.art === "tuer").length, tueren, "Türen");
  if (namen) for (const r of h.raeume) { const e = g.raeume.find((x) => x.name === r.name); assert.ok(e, `Raum ${r.name} fehlt`); nahe(e.flaeche, r.flaeche, r.flaeche * tol, r.name); }
  else { const a = g.raeume.map((r) => r.flaeche).sort((x, y) => x - y), b = h.raeume.map((r) => r.flaeche).sort((x, y) => x - y); b.forEach((z, i) => nahe(a[i], z, z * tol, "Fläche")); }
}

test("DWG: Gebäude mit richtigen Räumen, Fenstern und Türen", async () => {
  const h = haus("EG"), s = erkennen(await planOeffnen(await dwg(zeichnen(h)), "eg.dwg"));
  assert.equal(s.massstab.sicher, true); assert.equal(s.massstab.faktor, 0.001);
  vergleiche(s.gebaeude, h);
  assert.deepEqual(pruefliste(s), []);
});
test("DWG: alles auf Ebene 0 und ohne Einheit geht auch", async () => {
  const h = haus("EG"), s = erkennen(await planOeffnen(await dwg(zeichnen(h), { allesLayer0: true, ohneEinheit: true }), "eg.dwg"));
  assert.equal(s.massstab.faktor, 0.001);
  assert.equal(s.gebaeude.raeume.length, 6);
});
test("DWG in Metern und Zentimetern gezeichnet", async () => {
  for (const [einheit, f] of [[1, 1], [100, 0.01]]) {
    const s = erkennen(await planOeffnen(await dwg(zeichnen(haus("EG")), { einheit }), "eg.dwg"));
    nahe(s.massstab.faktor, f, f * 0.001, einheit); assert.equal(s.gebaeude.raeume.length, 6);
  }
});
test("Vektor-PDF: Maßstab aus den Maßzahlen, Gebäude richtig", async () => {
  for (const massstab of [50, 100]) {
    const h = haus("OG"), s = erkennen(await planOeffnen(pdf(zeichnen(h, { gefuellt: true, massstab }), { massstab }), "og.pdf"));
    assert.equal(s.massstab.nenner, massstab); assert.equal(s.massstab.sicher, true);
    vergleiche(s.gebaeude, h);
  }
});
test("Scan ohne Texte: Wände und Räume, wenn der Maßstab bekannt ist", () => {
  const h = haus("EG"), p = planAusBild(bild(zeichnen(h)));
  assert.match(p.hinweise.join(" "), /schief/);
  const ohne = erkennen(p);
  assert.equal(ohne.gebaeude, null); assert.match(ohne.fehler, /Maßstab ist nicht zu erkennen/);
  assert.equal(pruefliste(ohne)[0].art, "massstab");
  const s = erkennen(p, { faktor: 1 / 79 });
  vergleiche(s.gebaeude, h, { namen: false });
  assert.ok(pruefliste(s).some((x) => /Raumname fehlt/.test(x.text)));
});
test("Kaputte, leere und fremde Dateien werden verständlich gemeldet", async () => {
  const t = (s) => new TextEncoder().encode(s);
  await assert.rejects(planOeffnen(new Uint8Array(0), "a.dwg"), /leer/);
  await assert.rejects(planOeffnen(t("Hallo"), "a.docx"), /DWG, DXF, PDF, PNG und JPG/);
  await assert.rejects(planOeffnen(t("kein dwg ".repeat(50)), "a.dwg"), /keine gültige DWG/);
  await assert.rejects(planOeffnen((await dwg(zeichnen(haus("EG")))).slice(0, 3000), "a.dwg"), (e) => /[a-zäöü]{4}/.test(e.message) && !/undefined|TypeError|offset|range/i.test(e.message));
  await assert.rejects(planOeffnen(t("%PDF-1.4 kaputt"), "a.pdf"), /beschädigt|kein gültiges PDF|PDF/);
  await assert.rejects(planOeffnen(pdf(zeichnen(haus("EG")), { massstab: 100 }), "a.pdf", { seite: 3 }), /nur 1 Seite/);
  assert.throws(() => planAusBild({ data: new Uint8ClampedArray(4 * 100 * 100), width: 100, height: 100 }), /zu klein/);
  assert.equal(dateiArt(new Uint8Array([0xff, 0xd8, 0, 0]), "scan"), "bild");
});
test("Plan ohne Wände: Hinweis statt Absturz", async () => {
  const z = { linien: [{ a: [0, 0], b: [5, 3], layer: "X" }], boegen: [], texte: [], flaechen: [] };
  const s = erkennen(await planOeffnen(await dwg(z), "x.dwg"), { faktor: 0.001 });
  assert.equal(s.gebaeude.raeume.length, 0); assert.match(pruefliste(s)[0].text, /Keine Wände/);
});
test("Von Hand korrigiert: Wand entfernt, Räume verschmelzen, Namen bleiben", async () => {
  const s = erkennen(await planOeffnen(await dwg(zeichnen(haus("EG"))), "eg.dwg")), g = s.gebaeude;
  const tuer = g.oeffnungen.length, kanten = (n) => g.raeume.find((r) => r.name === n).kanten, weg = g.waende.find((w) => w.dicke < 0.13 && kanten("Wohnen").includes(w.id) && kanten("Küche").includes(w.id));
  const neu = raeumeErgaenzen({ ...g, waende: g.waende.filter((w) => w !== weg), oeffnungen: g.oeffnungen.filter((o) => o.wand !== weg.id) }, s.m);
  assert.equal(neu.raeume.length, 5); assert.ok(neu.oeffnungen.length < tuer);
  assert.ok(neu.raeume.some((r) => r.name === "Diele"));
});
test("PDF wird DWG: gleiches Gebäude nach Schreiben und Lesen, auch als DXF", async () => {
  const h = haus("OG"), s = erkennen(await planOeffnen(pdf(zeichnen(h, { gefuellt: true }), { massstab: 100 }), "og.pdf"));
  for (const format of ["dwg", "dxf"]) {
    const bytes = await planZuDwg(s.m, null, { format }), z = erkennen(await planOeffnen(bytes, "neu." + format));
    assert.equal(dateiArt(bytes), format); nahe(z.massstab.faktor, 0.001, 1e-6, "Millimeter");
    assert.equal(z.gebaeude.raeume.length, 6); nahe(z.gebaeude.raeume.find((r) => r.name === "Kind 1").flaeche, 16.62, 0.2, "Kind 1");
  }
  const mit = await dwgLesen(await planZuDwg(s.m, s.gebaeude), "a.dwg"), ebenen = [...mit.layer.map((l) => l.name), ...mit.texte.map((t) => t.layer)];
  for (const e of ["BAU_Waende", "BAU_Fenster_Tueren", "BAU_Raeume", "BAU_Raumstempel"]) assert.ok(ebenen.includes(e), e);
  const ausDxf = await dxfZuDwg(new TextDecoder().decode(await planZuDwg(s.m, s.gebaeude, { format: "dxf" })));
  assert.equal(dateiArt(ausDxf), "dwg"); assert.equal((await dwgLesen(ausDxf, "a.dwg")).linien.length, mit.linien.length);
});

const geschoss = async (g, z) => ({ id: g.toLowerCase(), ...fuerZeichenflaeche(erkennen(await planOeffnen(await dwg(zeichnen(haus(g))), "a.dwg")), { name: haus(g).name, kurz: g, z }) });

test("Übergabe an die Heizlast: Außenwände, Himmelsrichtung, Fenster und Nachbarn stimmen", async () => {
  const eg = await geschoss("EG", 0), e = erfassungAusGebaeude([eg], { nord: 0 }), r = Object.fromEntries(e.geschosse[0].raeume.map((x) => [x.name, x]));
  assert.equal(e.geschosse[0].lage, "erdgeschoss");
  const w = r.Wohnen, sued = w.aussenwaende.find((x) => x.richtung === "S"), west = w.aussenwaende.find((x) => x.richtung === "W");
  assert.equal(w.aussenwaende.length, 2); nahe(sued.laenge, 4.135, 0.02, "Südwand"); nahe(west.laenge, 4.635, 0.02, "Westwand");
  assert.deepEqual(sued.fenster.map((f) => [f.breite, f.hoehe]), [[2.01, 1.385]]); assert.deepEqual(west.fenster.map((f) => [f.breite, f.hoehe]), [[2.26, 2.135]]);
  assert.equal(w.laenge, 4.635); assert.ok(w.nachbarn.some((n) => n.raum_name === "Küche" && Math.abs(n.wandlaenge - 4.135) < 0.1));
  assert.equal(r.Arbeiten.aussenwaende.length, 1); assert.equal(r.Diele.aussenwaende.flatMap((x) => x.tueren).length, 1);
  const fenster = e.geschosse[0].raeume.flatMap((x) => x.aussenwaende.flatMap((y) => y.fenster));
  assert.equal(fenster.length, eg.oeffnungen.filter((o) => o.art === "fenster").length, "jedes Fenster genau einmal");
  // Nordpfeil um 90° nach links gedreht: unten im Plan ist Westen. Ohne Nordpfeil bleibt es offen
  assert.ok(erfassungAusGebaeude([eg], { nord: 90 }).geschosse[0].raeume.find((x) => x.name === "Arbeiten").aussenwaende[0].richtung === "W");
  const ohne = erfassungAusGebaeude([eg]); assert.equal(ohne.geschosse[0].raeume[0].aussenwaende[0].richtung, "unbekannt"); assert.match(ohne.unklarheiten.join(), /Nordrichtung/);
  assert.equal(lageAusName("1. OG"), "obergeschoss"); assert.equal(lageAusName("Kellergeschoss"), "keller"); assert.equal(lageAusName("Ebene 3", 6), "obergeschoss");
});
test("Heizlast-Projekt aus zwei Geschossen anlegen und rechnen", async () => {
  const env = d1([EINSTELLUNGEN, ...HEIZLAST_SCHEMA]), ruf = (p, m, b) => heizlastApi(env, p, m, b || {});
  const p = await ruf("/heizlast", "POST", { name: "Erfundenes Haus" }), e = erfassungAusGebaeude([await geschoss("EG", 0), await geschoss("OG", 2.8)], { nord: 0 });
  await assert.rejects(ruf(`/heizlast/${p.id}/cad`, "POST", { erfassung: { geschosse: [] } }), /noch keine Räume/);
  await assert.rejects(ruf(`/heizlast/${p.id}/cad`, "POST", { erfassung: { geschosse: [{ name: "EG", raeume: [{ name: "" }] }] } }), /unvollständig/);
  const q = await ruf(`/heizlast/${p.id}/cad`, "POST", { erfassung: e });
  assert.equal(q.daten.raeume.length, 12); assert.match(q.daten.ki.modell, /CAD/); assert.equal(q.status, "Prüfen");
  for (const u of Object.values(q.daten.gebaeude.katalog)) u.u = 1;
  Object.assign(q.daten.gebaeude, { theta_e: -10, baujahr: 1980 });
  await ruf(`/heizlast/${p.id}`, "PUT", { daten: q.daten });
  const erg = await ruf(`/heizlast/${p.id}/rechnen`, "POST"), text = JSON.stringify(erg);
  assert.ok(!/NaN/.test(text)); assert.equal((erg.ergebnis || erg).raeume.length, 12);
});
test("IFC: FreeCAD und der eigene IFC-Leser bekommen Geschosse, Wände, Öffnungen und Räume", async () => {
  const eg = await geschoss("EG", 0), og = await geschoss("OG", 2.8); eg.hintergrund = { linien: [[0, 0, 1, 0, 0]] }; eg.raeume[0].name = "Gäste & 'Büro'\n"; eg.waende[0].unsicher = "schief";
  const t = gebaeudeIfc([eg, og], { projekt: "Müller", nord: 30 }), m = ifcLesen(t);
  assert.deepEqual(m.geschosse.map((g) => [g.name, g.hoehe, g.raeume]), [["Erdgeschoss", 0, 6], ["Obergeschoss", 2.8, 6]]);
  assert.equal(m.raeume[0].name, "Gäste & 'Büro' "); nahe(m.raeume.find((r) => r.name === "Kind 1").flaeche, 16.62, 0.05, "Kind 1");
  assert.equal((t.match(/=IFCWALL\(/g) || []).length, 22); assert.equal((t.match(/=IFCRELVOIDSELEMENT\(/g) || []).length, eg.oeffnungen.length + og.oeffnungen.length);
  const ids = [...t.matchAll(/=IFC\w+\('([^']{22})',/g)].map((x) => x[1]); assert.equal(new Set(ids).size, ids.length, "Kennungen eindeutig");
  assert.ok(!/NaN|undefined|null/.test(t)); assert.match(t, /Bitte pr\\X2\\00FC\\X0\\fen: schief/);
  assert.equal(gebaeudeIfc([eg, og], { projekt: "Müller", nord: 30, zeit: new Date(0) }).split("DATA;")[1], t.split("DATA;")[1]); // gleiche Kennungen beim nächsten Export
  assert.throws(() => gebaeudeIfc([]), /noch kein Gebäude/);
});
test("Zweites Geschoss: liegt nach dem Ausrichten genau über dem ersten", async () => {
  const a = erkennen(await planOeffnen(await dwg(zeichnen(haus("EG"))), "a.dwg")), eg = fuerZeichenflaeche(a, { versatz: ausrichtung(a.gebaeude) });
  assert.ok(Math.abs(Math.min(...eg.waende.map((w) => w.a[0] - w.dicke / 2))) < 0.001, "Hausecke liegt auf 0");
  const b = erkennen(await planOeffnen(pdf(zeichnen(haus("OG"), { gefuellt: true }), { massstab: 50 }), "b.pdf")), v = ausrichtung(b.gebaeude, eg.waende), og = fuerZeichenflaeche(b, { versatz: v });
  assert.equal(v.sicher, true); for (const w of og.waende) assert.ok(eg.waende.some((x) => [0, 1].some((k) => Math.abs(w.a[k] - w.b[k]) < 0.01 && Math.abs(x.a[k] - w.a[k]) < 0.01 && Math.abs(x.b[k] - w.b[k]) < 0.01)), w.id);
  const h = hintergrund(a.m, ausrichtung(a.gebaeude)), x = Math.min(...h.linien.filter((l) => h.layer[l[4]] === "A_WAND").map((l) => l[0])); nahe(x, 0, 0.02, "Grundriss mitverschoben");
  for (const g of [a.gebaeude, b.gebaeude]) { const aussen = g.waende.filter((w) => w.dicke > 0.3); for (const w of aussen) for (const q of [w.a, w.b]) assert.ok(aussen.some((x) => x !== w && [x.a, x.b].some((r) => Math.hypot(r[0] - q[0], r[1] - q[1]) < 0.01)), `Hausecke an ${w.id} offen`); }
  assert.equal(ausrichtung(b.gebaeude, [{ a: [0, 0], b: [0.7, 0.7], dicke: 0.1 }]).sicher, false);
});
test("Maßstab nachträglich ändern: Korrekturen bleiben, Flächen passen", async () => {
  const s = erkennen(await planOeffnen(await dwg(zeichnen(haus("EG"))), "a.dwg")), g = skalieren(s.gebaeude, 2);
  assert.equal(g.waende.length, s.gebaeude.waende.length); nahe(g.waende[0].dicke, s.gebaeude.waende[0].dicke * 2, 0.001, "Dicke"); nahe(g.raeume[0].flaeche, s.gebaeude.raeume[0].flaeche * 4, 0.05, "Fläche");
});
// Zwei Grundrisse nebeneinander auf einem Blatt
const zweiAufEinemBlatt = () => {
  const a = zeichnen(haus("EG")), b = zeichnen(haus("OG")), r = (p) => [p[0] + 25, p[1]];
  return { ...a, linien: [...a.linien, ...b.linien.map((l) => ({ ...l, a: r(l.a), b: r(l.b) }))], boegen: [...a.boegen, ...b.boegen.map((q) => ({ ...q, m: r(q.m) }))], texte: [...a.texte, ...b.texte.map((t) => ({ ...t, x: t.x + 25 }))] };
};
test("Zwei Geschosse auf einem Blatt: Hinweis, und der Ausschnitt liest nur eins", async () => {
  const plan = await planOeffnen(await dwg(zweiAufEinemBlatt()), "blatt.dwg");
  assert.match(pruefliste(erkennen(plan)).map((x) => x.text).join(" "), /2 getrennte Zeichnungen/);
  for (const [k, g] of [[{ x1: -4000, y1: -4000, x2: 17000, y2: 20000 }, "EG"], [{ x1: 21000, y1: -4000, x2: 45000, y2: 20000 }, "OG"]]) {
    const s = erkennen(ausschnitt(plan, k));
    vergleiche(s.gebaeude, haus(g));
    assert.ok(!pruefliste(s).some((x) => /getrennte/.test(x.text)));
  }
});
test("Ausschnitt aus einem Scan: gleiche Räume wie auf dem ganzen Blatt", () => {
  const p = planAusBild(bild(zeichnen(haus("EG")))), r = p.raster, t = ausschnitt(p, { x1: 20, y1: 20, x2: r.b - 20, y2: r.h - 20 });
  assert.equal(t.raster.b, r.b - 40); assert.equal(t.raster.grau.length, t.raster.b * t.raster.h);
  vergleiche(erkennen(t, { faktor: 1 / 79 }).gebaeude, haus("EG"), { namen: false });
});
test("Schlechter Scan: dickere Striche und mehr Rauschen", () => {
  for (const [pxJeMeter, dick, rauschen] of [[59, 3, 30], [118, 6, 30]]) {
    const g = erkennen(planAusBild(bild(zeichnen(haus("EG")), { pxJeMeter, dick, rauschen })), { faktor: 1 / pxJeMeter }).gebaeude;
    assert.equal(g.raeume.length, 6, `${pxJeMeter} Pixel je Meter`);
  }
});
test("Fehlende externe Referenz in der DWG wird genannt", async () => {
  const A = await import("@node-projects/acad-ts"), doc = new A.CadDocument(); doc.header.version = A.ACadVersion.AC1024;
  const l = new A.Line(); l.startPoint = new A.XYZ(0, 0, 0); l.endPoint = new A.XYZ(5000, 0, 0); doc.modelSpace.entities.add(l);
  const b = new A.BlockRecord("ARCH"); doc.blockRecords.add(b); b.blockEntity.xRefPath = "..\\Architekt\\grundriss.dwg";
  doc.modelSpace.entities.add(new A.Insert(b));
  assert.deepEqual((await planOeffnen(new Uint8Array(A.DwgWriter.writeToBuffer(doc)), "tga.dwg")).fehlt, ["grundriss.dwg"]);
});
test("Hintergrund: Raumstempel stehen nicht doppelt im Plan", async () => {
  const s = erkennen(await planOeffnen(await dwg(zeichnen(haus("EG"))), "eg.dwg")), alle = hintergrund(s.m).texte.map((t) => t.text), ohne = hintergrund(s.m, { dx: 1, dy: 0 }, s.gebaeude.raeume).texte;
  assert.ok(alle.includes("Küche")); assert.ok(!ohne.some((t) => t.text === "Küche" || /m²/.test(t.text)));
  assert.ok(ohne.length > 5 && ohne.length < alle.length);
});
test("Türen gehen in der Zeichnung so auf wie im Plan darunter, sonst steht jede Tür doppelt da", async () => {
  for (const [was, datei, name] of [["DWG", dwg, "eg.dwg"], ["PDF", pdf, "eg.pdf"]]) {
    const s = erkennen(await planOeffnen(await datei(zeichnen(haus("EG"))), name)), g = s.gebaeude, tueren = g.oeffnungen.filter((o) => o.art === "tuer");
    assert.ok(tueren.length > 3);
    for (const o of tueren) {
      const w = { ...g.waende.find((x) => x.id === o.wand), typ: "wand", geschoss: "g" }, bogen = einzelTeile({ massstab: 50, layer: [], elemente: [w] }, { ...o, typ: "oeffnung", geschoss: "g" }).filter((t) => t.p).at(-1).p;
      const mitte = bogen[Math.floor(bogen.length / 2)], weg = Math.min(...s.m.boegen.map((b) => Math.abs(Math.hypot(mitte[0] - b.m[0], mitte[1] - b.m[1]) - b.r) + (Math.abs(Math.atan2(Math.sin(Math.atan2(mitte[1] - b.m[1], mitte[0] - b.m[0]) - (b.w1 + b.w2) / 2), Math.cos(Math.atan2(mitte[1] - b.m[1], mitte[0] - b.m[0]) - (b.w1 + b.w2) / 2))) > 0.6 ? 9 : 0)));
      assert.ok(weg < 0.08, `${was}: Türbogen liegt ${weg.toFixed(2)} m neben dem Bogen im Plan (${o.anschlag}, ${o.seite})`);
    }
  }
});
test("Geschoss aus Dateiname und Plankopf: Mehrfamilienhaus überschreibt nichts", () => {
  const rang = (t) => rangAusText(t)?.rang;
  assert.deepEqual(["2. Obergeschoss", "OG2.pdf", "Grundriss 1.OG", "Haus_EG.dwg", "Kellergeschoss", "2. UG", "Dachgeschoss", "OG", "KG 410 Wasser", "25 kg", "Dogge", "Schnitt A-A"].map(rang), [2, 2, 1, 0, -1, -2, 100, 1, undefined, undefined, undefined, undefined]);
  const p = { geschosse: [{ id: "eg", name: "Erdgeschoss", kurz: "EG", z: 0, hoehe: 2.8 }], elemente: [] };
  const lesen = (datei, texte = []) => { const g = geschossWahl(p, datei, texte), id = g.ziel || "g" + p.geschosse.length; if (!g.ziel) p.geschosse.push({ ...g, id, hoehe: 2.8 }); p.elemente.push({ typ: "wand", geschoss: id }); (p.hintergrund ||= []).push({ name: datei, geschoss: id }); return [g.name, g.z, g.ziel]; };
  assert.deepEqual(lesen("a.dwg", [{ text: "Kellergeschoss", h: 0.2 }]), ["Kellergeschoss", -2.6, undefined]);
  assert.deepEqual(lesen("b.dwg", [{ text: "EG", h: 0.1 }, { text: "Grundriss Erdgeschoss", h: 0.3 }]), ["Erdgeschoss", 0, "eg"]);
  assert.deepEqual(lesen("OG.pdf"), ["Obergeschoss", 2.8, undefined]);
  assert.deepEqual(lesen("Plan.pdf", [{ text: "Obergeschoss", h: 0.2 }]), ["2. Obergeschoss", 5.6, undefined], "ohne Nummer: nächstes darüber, nichts überschreiben");
  assert.deepEqual(lesen("3.OG.pdf"), ["3. Obergeschoss", 8.4, undefined]);
  assert.deepEqual(lesen("DG.pdf"), ["Dachgeschoss", 11.2, undefined]);
  assert.deepEqual(lesen("OG.pdf").slice(0, 1).concat(geschossWahl(p, "OG.pdf").ziel), ["Obergeschoss", "g2"], "dieselbe Datei noch einmal ersetzt ihr Geschoss");
});

test("Eingelesene Raumhöhe wird zur Geschosshöhe, passend zum Fußboden darüber", async () => {
  const { geschossUebernehmen, neuesProjekt } = await import("../public/cad/modell.js"), p = neuesProjekt("Haus"), rein = (name, z, hoehe, mehr = {}) => geschossUebernehmen(p, { name, z, hoehe }, { decke: 0.36, ...mehr }), hoehen = () => p.geschosse.map((g) => [g.z, g.hoehe]);
  rein("Erdgeschoss", 0, 2.5, { geschoss: "eg" }); assert.deepEqual(hoehen(), [[0, 2.86]]);
  rein("Kellergeschoss", -2.6, 2.3); assert.deepEqual(hoehen(), [[-2.6, 2.6], [0, 2.86]]);
  rein("2. Obergeschoss", 5.6, 2.5); assert.deepEqual(hoehen()[1], [0, 2.86], "1. OG fehlt noch: Erdgeschoss bleibt");
  rein("1. Obergeschoss", 2.8, 2.5); assert.deepEqual(hoehen(), [[-2.6, 2.6], [0, 2.8], [2.8, 2.8], [5.6, 2.86]]);
});
