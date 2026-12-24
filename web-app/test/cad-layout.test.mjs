// TGA-CAD: Pläne mit Maßstab, Beschriftungsstile, Maßstab der Zeichnung wechseln
import test from "node:test";
import assert from "node:assert/strict";
import * as M from "../public/cad/modell.js";
import { beispielProjekt } from "../public/cad/beispiel.js";
import { massstabWechseln, stilAnwenden } from "../public/cad/massstab.js";
import { STILE, stilFuer, stilLoeschen, stilSpeichern, stilVon, stilVorlage, stile } from "../public/cad/stile.js";
import { auswege, aufteilen, fuerLayout, layoutDxf, layoutSeite, layoutsPdf, neuesLayout, planNummer, seiteSvg } from "../public/cad/layout.js";
import { pdfProjekt, planOhneMasse } from "../public/cad/ausgabe.js";
import { massText, szene } from "../public/cad/szene.js";
import { breite } from "../public/cad/schrift.js";
import * as B from "../public/cad/bearbeiten.js";

const klon = (x) => JSON.parse(JSON.stringify(x)), von = (p, typ, g) => p.elemente.filter((e) => e.typ === typ && (!g || e.geschoss === g));
const pdfText = (u) => new TextDecoder("latin1").decode(u);
// Überdeckungen zwischen Beschriftungen in mm auf dem Papier
function ueberdeckt(p, gid) {
  const mm = p.massstab / 1000, k = szene(p, gid, { druck: true }).filter((t) => t.t && p.elemente.some((e) => e.id === t.e && (e.typ === "text" || e.typ === "mass"))).map((t) => { const b = breite(t.t, t.h / 0.72) / 2, h = t.h / 2, s = Math.abs(t.w) > 45; return { t: t.t, x: t.x, y: t.y, b: s ? h : b, h: s ? b : h }; });
  return k.flatMap((a, i) => k.slice(i + 1).filter((b) => Math.abs(a.x - b.x) < a.b + b.b - 0.2 * mm && Math.abs(a.y - b.y) < a.h + b.h - 0.2 * mm).map((b) => a.t + " / " + b.t));
}

test("Plan 1:50 und 1:100: PDF ist maßstäblich, Schrift passt, Zeichnung bleibt unverändert", () => {
  const p = beispielProjekt(), vorher = JSON.stringify(p), x = von(p, "wand", "eg").flatMap((w) => [w.a[0], w.b[0]]), y = von(p, "wand", "eg").flatMap((w) => [w.a[1], w.b[1]]);
  // eine Hilfslinie von genau 10 m als Messstrecke
  p.elemente.push(M.neuesElement("linie", { geschoss: "eg", id: "mess", punkte: [[0, -0.5], [10, -0.5]] })); const mit = JSON.stringify(p);
  for (const [massstab, mm] of [[20, 500], [50, 200], [75, 133.333], [100, 100], [200, 50]]) {
    const l = neuesLayout(p, { geschoss: "eg", massstab }), t = pdfText(layoutsPdf(p, [l])), s = layoutSeite(p, l);
    const strecken = [...t.matchAll(/([\d.]+) ([\d.]+) m ([\d.]+) ([\d.]+) l S/g)].map((m) => m.slice(1).map(Number)).filter((m) => Math.abs(m[1] - m[3]) < 0.01).map((m) => ((m[2] - m[0]) / 72) * 25.4);
    assert.ok(strecken.some((v) => Math.abs(v - mm) < 0.01), `1:${massstab}: ${mm} mm`);
    const [, bb, hh] = t.match(/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/).map(Number); assert.ok(Math.abs((bb / 72) * 25.4 - s.breite) < 0.01 && Math.abs((hh / 72) * 25.4 - s.hoehe) < 0.01);
    assert.match(t, /PrintScaling \/None/); assert.ok(t.includes(`(1:${massstab})`));
    // Buchstaben im Symbol eines Gegenstands (z. B. „WM“) gehören zum Bauteil und schrumpfen mit
    const symbol = new Set(von(p, "gegenstand").map((e) => e.id)), kl = Math.min(...s.teile.filter((k) => k.t && !symbol.has(k.e)).map((k) => (k.h * 1000) / massstab)); assert.ok(kl >= 1.79, `kleinste Schrift ${kl}`);
    assert.deepEqual(ueberdeckt(fuerLayout(p, l), "eg"), [], `1:${massstab}`);
  }
  assert.equal(JSON.stringify(p), mit); assert.ok(vorher.length && x.length && y.length);
});

test("Stile: je Maßstab der passende, sonst der nächste mit Hinweis; ein Maßstab gehört nur zu einem Stil", () => {
  const p = beispielProjekt();
  assert.equal(stilFuer(p, 50).stil.id, "ausfuehrung"); assert.equal(stilFuer(p, 100).stil.id, "entwurf"); assert.equal(stilFuer(p, 100).passend, true);
  assert.deepEqual([stilFuer(p, 60).stil.id, stilFuer(p, 60).passend], ["ausfuehrung", false]);
  const neu = stilVorlage(p, 60); assert.deepEqual(neu.massstaebe, [60]); neu.leitung.hoehe = 3; neu.massstaebe.push(100); stilSpeichern(p, neu);
  assert.equal(stilFuer(p, 60).stil.name, "Stil 1:60"); assert.equal(stilFuer(p, 100).stil.id, neu.id); assert.deepEqual(stile(p).find((s) => s.id === "entwurf").massstaebe, [75]);
  assert.deepEqual(STILE.find((s) => s.id === "entwurf").massstaebe, [75, 100], "Vorgabe bleibt unberührt");
  const { projekt } = M.pruefen(klon(p)); assert.deepEqual(projekt.beschriftungsstile, p.beschriftungsstile, "Speichern und Laden");
  stilSpeichern(p, { ...neu, name: "", leitung: { hoehe: "abc" }, mass: { einheit: "Fuß" }, massstaebe: ["x", 60] }); const s = stile(p).find((x) => x.id === neu.id);
  assert.equal(s.leitung.hoehe, 2.5); assert.equal(s.mass.einheit, "m"); assert.deepEqual(s.massstaebe, [60]); assert.ok(s.name);
  const l = neuesLayout(p, { massstab: 60, stil: neu.id }); p.layouts = [l]; stilLoeschen(p, neu.id); assert.equal(l.stil, "");
  for (const x of stile(p).slice(1)) stilLoeschen(p, x.id); assert.throws(() => stilLoeschen(p, stile(p)[0].id), /übrig bleiben/);
});

test("Maßstab der Zeichnung hin und zurück: automatisch Gesetztes kommt gleich wieder, Verschobenes bleibt je Maßstab stehen", () => {
  const p = beispielProjekt(), lage = () => Object.fromEntries(von(p, "text").map((e) => [e.bezug || e.id, [e.p, e.ziel, e.hoehe]]));
  massstabWechseln(p, 100); massstabWechseln(p, 50); const a = lage(), t = von(p, "text", "eg").find((e) => e.bezug && e.auto), id = t.id;
  t.p = [3.21, 2.34]; const frei = M.neuesElement("text", { geschoss: "eg", text: "Hinweis", p: [4, 4], ziel: [5, 4] }); p.elemente.push(frei);
  massstabWechseln(p, 100); const h = p.elemente.find((e) => e.id === id); assert.notDeepEqual(h.p, [3.21, 2.34], "in 1:100 neu gesetzt"); assert.equal(h.hoehe, 1.8);
  assert.ok(Math.abs(frei.p[0] - 3) < 1e-6, "gleicher Abstand auf dem Papier"); assert.deepEqual(frei.ziel, [5, 4]); assert.equal(frei.hoehe, 2);
  h.p = [1.5, 1.5]; frei.p = [3.5, 3]; massstabWechseln(p, 50);
  assert.deepEqual(p.elemente.find((e) => e.id === id).p, [3.21, 2.34]); assert.deepEqual(frei.p, [4, 4]);
  massstabWechseln(p, 200); massstabWechseln(p, 100); assert.deepEqual(p.elemente.find((e) => e.id === id).p, [1.5, 1.5]); assert.deepEqual(frei.p, [3.5, 3]);
  massstabWechseln(p, 50); const b = lage(); for (const k of Object.keys(a)) assert.ok(b[k], k);
  // Plan in 1:100 nimmt die dort von Hand gesetzte Lage, auch wenn die Zeichnung auf 1:50 steht
  assert.deepEqual(fuerLayout(p, neuesLayout(p, { geschoss: "eg", massstab: 100 })).elemente.find((e) => e.id === id).p, [1.5, 1.5]);
  // Leitung verschoben: die gemerkte Lage passt nicht mehr, der Text wird neu gesetzt
  B.verschieben(p, [p.elemente.find((e) => e.id === id).bezug], 0.5, 0.4); massstabWechseln(p, 100); assert.notDeepEqual((p.elemente.find((e) => e.id === id) || {}).p, [1.5, 1.5]);
  frei.p = [6, 6]; massstabWechseln(p, 50); assert.ok(Math.abs(frei.p[0] - 4) < 1e-6);
});

test("Von Hand gelöschte Beschriftung kommt im Plan nicht wieder, ein Klick auf „Beschriften“ holt sie zurück", () => {
  const p = beispielProjekt(), t = von(p, "text", "eg").find((e) => e.bezug), b = p.elemente.find((e) => e.id === t.bezug); p.elemente = p.elemente.filter((e) => e !== t); b.ohneText = true;
  const da = (q) => q.elemente.some((e) => e.bezug === b.id); for (const massstab of [50, 100]) assert.equal(da(fuerLayout(p, neuesLayout(p, { geschoss: "eg", massstab }))), false);
  B.autoBeschriften(p, "eg", { alle: true }); assert.ok(da(p)); assert.equal(b.ohneText, undefined);
});

test("Stil der Zeichnung ändern: vorhandene Texte und Maße ziehen nach", () => {
  const p = beispielProjekt(), alt = klon(stilVon(p)), s = klon(alt); s.leitung.hoehe = 3.5; s.leitung.vorlage = "DN {dn}"; s.mass.einheit = "m_cm"; s.mass.hoehe = 3; stilSpeichern(p, s); stilAnwenden(p, alt);
  const l = von(p, "text").filter((e) => p.elemente.find((x) => x.id === e.bezug)?.typ === "leitung"); assert.ok(l.length > 5 && l.every((e) => e.hoehe === 3.5 && e.vorlage === "DN {dn}")); assert.ok(von(p, "mass").every((e) => e.hoehe === 3));
  assert.deepEqual([massText(0.365, "m_cm"), massText(0.24, "m_cm"), massText(3.51, "m_cm"), massText(1.135, "cm"), massText(2, "mm"), massText(0.24)], ["36,5", "24", "3,51", "113,5", "2000", "0,24"]);
});

test("Passt nicht aufs Blatt: verständlicher Fehler, Auswege und Aufteilen", () => {
  const p = beispielProjekt(), l = neuesLayout(p, { geschoss: "eg", massstab: 50, format: "A4" });
  assert.throws(() => layoutSeite(p, l), /passt im Maßstab 1:50 nicht auf A4/); const s = layoutSeite(p, l, { trotzdem: true }); assert.equal(s.passt, false);
  const a = auswege(s, l); assert.ok(layoutSeite(p, { ...l, format: a.format }).passt); assert.ok(layoutSeite(p, { ...l, massstab: a.massstab }).passt);
  const t = aufteilen(s, l); assert.equal(t.length, a.teile); assert.ok(t.length > 1); for (const ausschnitt of t) assert.ok(layoutSeite(p, { ...l, ausschnitt }).passt);
  const rand = [0, 1].map((i) => Math.min(...t.map((x) => x[i]))).concat([2, 3].map((i) => Math.max(...t.map((x) => x[i])))); rand.forEach((v, i) => assert.ok(Math.abs(v - s.grenzen[i]) < 0.002, "alles kommt vor"));
  assert.equal(layoutSeite(p, { ...l, format: "auto", ausrichtung: "hoch" }).ausrichtung, "hoch");
  assert.throws(() => layoutSeite(p, { ...l, format: "auto", massstab: 5 }), /größer als A0/); assert.throws(() => layoutSeite(p, { ...l, geschoss: "weg" }), /gibt es nicht mehr/);
  const leer = M.neuesProjekt("Leer"); assert.doesNotThrow(() => seiteSvg(layoutSeite(leer, neuesLayout(leer))));
});

test("Plan: Gewerke, Maßketten und hinterlegter Grundriss ohne doppelte Maße, DXF und Nummern", () => {
  const p = beispielProjekt(), l = neuesLayout(p, { geschoss: "eg", massstab: 100, gewerke: ["heizung"], masse: ["oben"] }), q = fuerLayout(p, l);
  assert.ok(!q.elemente.some((e) => e.geschoss === "eg" && e.medium === "sw")); assert.deepEqual([...new Set(von(q, "mass", "eg").filter((e) => e.auto).map((e) => e.auto))], ["oben"]);
  const h = { id: "h", geschoss: "eg", art: "vektor", p: [0, 0] }, mitLayer = { layer: ["A_WAND", "A_MASS"], linien: [[0, 0, 1, 0, 0], [0, -2, 9, -2, 1]], texte: [{ x: 1, y: -2, h: 0.1, text: "9,00" }] }, ohne = { ...mitLayer, layer: ["Plan"], linien: [[1, 1, 2, 1, 0], [0, -2, 9, -2, 0]] };
  for (const v of [mitLayer, ohne]) { const e = planOhneMasse(p, h, v); assert.equal(e.linien.length, 1); assert.equal(e.texte.length, 0); }
  p.hintergrund = [h]; assert.ok(!pdfText(layoutsPdf(p, [l], { plaene: { h: mitLayer } })).includes("(9,00)")); assert.ok(pdfText(layoutsPdf(p, [{ ...l, plan: "ganz" }], { plaene: { h: mitLayer } })).includes("(9,00)"));
  assert.match(layoutDxf(p, l, { plaene: { h: mitLayer } }), /EOF\s*$/);
  p.plankopf.nummer = "TGA-01"; p.layouts = [l, l]; assert.equal(planNummer(p, l), "TGA-01-H-EG");
  assert.ok(pdfText(pdfProjekt(p, { massstab: 100 })).includes("(1:100)")); assert.equal(p.massstab, 50);
  p.geschosse = p.geschosse.filter((g) => g.id !== "eg"); assert.equal(M.pruefen(klon(p)).projekt.layouts.length, 0);
});
