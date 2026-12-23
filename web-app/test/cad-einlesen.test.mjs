// Grundriss einlesen: DWG, PDF und Scan → Gebäude → Heizlast und 3D. Alle Pläne sind erfunden (test/hilfe/cad-haus.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { haus, zeichnen, dwg, pdf, bild } from "./hilfe/cad-haus.mjs";
import { planOeffnen, planAusBild, erkennen, pruefliste, fuerZeichenflaeche, hintergrund, dateiArt } from "../public/cad/einlesen/ablauf.js";
import { planZuDwg, dxfZuDwg, dwgLesen } from "../public/cad/dwg.js";
import { raeumeErgaenzen } from "../public/cad/einlesen/erkennen.js";
import { erfassungAusGebaeude, lageAusName } from "../public/cad/einlesen/heizlast.js";
import { gebaeudeKoerper, dreiecke } from "../public/cad/einlesen/dreid.js";
import { heizlastApi, HEIZLAST_SCHEMA } from "../src/heizlast/api.js";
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
test("3D: Wände mit Öffnungen, Räume und Grundriss auf ihrer Höhe", async () => {
  const eg = await geschoss("EG", 0), og = await geschoss("OG", 2.8), plan = await planOeffnen(await dwg(zeichnen(haus("EG"))), "a.dwg"); eg.hintergrund = hintergrund(erkennen(plan).m);
  const k = gebaeudeKoerper([eg, og]), z = (t) => t.pos.filter((_, i) => i % 3 === 2);
  assert.equal(k.teile.filter((t) => t.kat === "wand").length, 22); assert.equal(k.teile.filter((t) => t.kat === "fenster").length, [...eg.oeffnungen, ...og.oeffnungen].filter((o) => o.art === "fenster").length);
  assert.ok(k.teile.every((t) => t.pos.length % 9 === 0 && t.pos.every(Number.isFinite)));
  nahe(Math.min(...z(k.teile.find((t) => t.geschoss === "og" && t.kat === "wand"))), 2.8, 0.001, "OG-Höhe"); nahe(k.groesse[2], 5.3, 0.001, "Gesamthöhe");
  assert.equal(k.teile.filter((t) => t.kat === "plan").length, 1);
  const L = [[0, 0], [4, 0], [4, 1], [1, 1], [1, 3], [0, 3]], A = dreiecke(L).reduce((s, [a, b, c]) => s + Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2, 0); nahe(A, 6, 1e-9, "Fläche der Dreiecke");
  assert.deepEqual(gebaeudeKoerper([{ id: "x", name: "leer", waende: [], oeffnungen: [], raeume: [] }]).teile, []);
});
