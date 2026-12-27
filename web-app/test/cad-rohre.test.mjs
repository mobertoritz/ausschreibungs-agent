// Rohrarten, Darstellung (Einstrich, Mehrstrich, 3D-Rohr), eigene Stile und Übereinstimmung mit Berechnung und Materialliste
import test from "node:test";
import assert from "node:assert/strict";
import * as R from "../public/cad/rohre.js";
import { neuesElement, neuesProjekt, pruefen } from "../public/cad/modell.js";
import { szene, textInhalt } from "../public/cad/szene.js";
import { materialliste } from "../public/cad/material.js";
import { beispielProjekt } from "../public/cad/beispiel.js";
import { berechne, eintragen } from "../public/cad/rechnen/netz-cad.js";
import { abwasserRechnen } from "../public/cad/rechnen/abwasser.js";
import { trinkwasserRechnen } from "../public/cad/rechnen/trinkwasser.js";
import { dxfProjekt, pdfProjekt } from "../public/cad/ausgabe.js";
import { koerper } from "../public/cad/hoehen.js";
import { WERTE_STANDARD as W } from "../public/cad/rechnen/werte.js";

const L = (medium, punkte, mehr = {}) => neuesElement("leitung", { geschoss: "eg", medium, punkte, ...mehr });
const mit = (...elemente) => { const p = neuesProjekt("Rohre"); p.elemente.push(...elemente); return p; };
const nah = (a, b, d = 1e-6) => assert.ok(Math.abs(a - b) <= d, `${a} statt ${b}`);
const breiteVon = (t) => { const y = t.p.map((q) => q[1]); return Math.max(...y) - Math.min(...y); };

test("Jede Rohrart hat Durchmesser, ein eigenes Aussehen und steht nur beim passenden Gewerk", () => {
  for (const [g, soll] of [["abwasser", ["ht", "kg", "pe", "sml", "silent"]], ["trinkwasser", ["verbund", "kupfer", "edelstahl", "ppr"]], ["heizung", ["verbund", "kupfer", "edelstahl", "cstahl", "stahl"]]]) {
    const l = R.rohrarten(g); assert.deepEqual(l.map((x) => x.id).sort(), [...soll].sort());
    assert.equal(new Set(l.map((x) => x.farbe)).size, l.length, "Farben verschieden");
    assert.equal(new Set(l.map((x) => R.stilVorgabe(x.id).marke)).size, l.length, "Marken verschieden: " + g);
    for (const x of l) for (const r of x.reihe) assert.ok(r.da > r.di && r.di > 0, `${x.name} DN ${r.dn}: ${r.da}/${r.di}`);
  }
  for (const k of Object.keys(R.ROHRARTEN)) assert.ok(W.rohre[k], k);
});

test("Bezeichnung und Innendurchmesser passen zusammen (außen minus zwei Wände)", () => {
  for (const k of ["ht", "kg", "pe", "sml", "silent", "kupfer", "edelstahl", "cstahl", "verbund"]) for (const [dn, bez, di] of W.rohre[k].reihe) {
    const [da, s] = bez.split("x").map((x) => Number(x.replace(",", "."))); nah(da - 2 * s, di, 0.11, `${k} ${dn}`);
  }
});

test("Einstrich ist ein Strich, Mehrstrich zeigt den echten Außendurchmesser, 3D-Rohr ist schattiert", () => {
  const p = mit(L("sw", [[0, 0], [3, 0]], { dn: 100 }));
  assert.equal(szene(p, "eg").length, 1);
  R.darstellungSetzen(p, { modus: "mehrstrich" });
  let t = szene(p, "eg"); nah(breiteVon(t.find((x) => x.zu)), 0.11); assert.ok(t.some((x) => !x.zu), "Mittellinie");
  R.darstellungSetzen(p, { modus: "dreid" });
  t = szene(p, "eg"); assert.ok(new Set(t.map((x) => x.fuell)).size >= 4);
  R.darstellungSetzen(p, { modus: "quatsch" }); assert.equal(R.darstellung(p).modus, "einstrich");
});

test("Dünne Rohre bleiben auf dem Papier lesbar, mit Mindestbreite 0 maßstäblich", () => {
  const p = mit(L("twk", [[0, 0], [3, 0]], { dn: 15 })); R.darstellungSetzen(p, { modus: "mehrstrich" });
  nah(breiteVon(szene(p, "eg").find((x) => x.zu)), 0.04);
  R.darstellungSetzen(p, { mindest: 0 }); nah(breiteVon(szene(p, "eg").find((x) => x.zu)), 0.02);
});

test("Nennweiten aus der Berechnung ändern die Breite an der richtigen Stelle", () => {
  const p = mit(L("sw", [[0, 0], [4, 0]], { dn: 50, abschnitte: [{ von: 0, bis: 1, dn: 50 }, { von: 1, bis: 4, dn: 100 }] })); R.darstellungSetzen(p, { modus: "mehrstrich" });
  const l = R.laeufe(p, p.elemente[0]); assert.deepEqual(l.map((x) => [x.da, x.p[0][0], x.p[1][0]]), [[0.05, 0, 1], [0.11, 1, 4]]);
});

test("Bögen: Richtung bleibt, enge Knicke bleiben spitz", () => {
  const r = R.runden([[0, 0, 0], [1, 0, 0], [1, 1, 0]], 0.1, 0.1); assert.equal(r.bogen.length, 1); nah(r.bogen[0].w, Math.PI / 2, 1e-9);
  for (const q of r.p) assert.ok(q[0] <= 1 + 1e-9 && q[1] >= -1e-9);
  assert.equal(R.runden([[0, 0, 0], [0.02, 0, 0], [0.02, 0.02, 0]], 0.1, 0.1).bogen.length, 0);
});

test("Höhere Leitungen liegen im Plan oben, Abzweige unter der Hauptleitung", () => {
  const h = L("sw", [[0, 0], [4, 0]], { z: 0 }), ab = L("sw", [[2, 0], [2, 2]], { z: 0.1 }), hoch = L("twk", [[1, -1], [1, 1]], { z: 0.5 }), p = mit(ab, hoch, h), r = R.rohrReihe(p, "eg");
  assert.ok(r.get(h.id) > r.get(ab.id)); assert.ok(r.get(hoch.id) > r.get(h.id));
  assert.ok(szene(p, "eg").every((t) => Number.isInteger(t.o)));
});

test("Rohrart wählen: nur passende, Nennweite wird lieferbar, Gerechnetes verfällt", () => {
  const p = mit(L("sw", [[0, 0], [3, 0]], { dn: 50, abschnitte: [{ von: 0, bis: 3, dn: 50, durchfluss: 1, rohr: "50x1,8" }] }), L("twk", [[0, 1], [3, 1]], { dn: 20 })), [a, b] = p.elemente;
  assert.deepEqual(R.rohrartSetzen(p, [a.id, b.id], "kg"), { geaendert: 1, groesser: 1, rechnen: true, falsch: 1 });
  assert.equal(a.dn, 100); assert.deepEqual(a.abschnitte, [{ von: 0, bis: 3, dn: 100, rohr: "110x3,2", text: "DN 100" }]); assert.equal(b.rohrart, undefined);
  assert.equal(R.rohrartSetzen(p, [a.id], "kg").geaendert, 0);
  R.rohrartSetzen(p, [a.id], ""); assert.equal(R.rohrartVon(p, a), "ht");
  a.rohrart = "gibtsnicht"; assert.equal(R.rohrartVon(p, a), "ht"); a.rohrart = "kupfer"; assert.equal(R.rohrartVon(p, a), "ht");
});

test("Vorgabe je Gewerk gilt für alle ohne eigene Rohrart und ist dieselbe wie unter „Berechnen“", () => {
  const p = mit(L("hvl", [[0, 0], [3, 0]], { dn: 20 }), L("hrl", [[0, 1], [3, 1]], { dn: 20, rohrart: "kupfer" }));
  assert.equal(R.rohrVorgabeSetzen(p, "heizung", "stahl").geaendert, 1);
  assert.equal(p.einstellungen.berechnung.rohr_hz, "stahl"); assert.equal(R.rohrartVon(p, p.elemente[0]), "stahl"); assert.equal(R.rohrartVon(p, p.elemente[1]), "kupfer");
  assert.throws(() => R.rohrVorgabeSetzen(p, "trinkwasser", "cstahl"));
});

test("Stränge behalten eine Rohrart über alle Geschosse", () => {
  const p = neuesProjekt(); p.geschosse.push({ id: "og", name: "OG", kurz: "OG", z: 2.75, hoehe: 2.75 });
  for (const g of ["eg", "og"]) p.elemente.push(neuesElement("strang", { geschoss: g, medium: "sw", p: [1, 1], strang: "SW 1", dn: 100 }));
  R.rohrartSetzen(p, [p.elemente[0].id], "sml"); assert.deepEqual(p.elemente.map((e) => e.rohrart), ["sml", "sml"]);
});

test("Eigene Stile: anlegen, ändern, zuordnen, speichern, löschen", () => {
  let p = mit(L("twk", [[0, 0], [3, 0]]), L("twk", [[0, 1], [3, 1]])); const [a, b] = p.elemente;
  const id = R.stilSpeichern(p, { name: "Bestand", farbe: "#ff0000", linie: "strich", staerke: 0.7 });
  assert.equal(R.stilSetzen(p, [a.id], id), 1);
  p = pruefen(JSON.parse(JSON.stringify(p))).projekt; // wie Speichern und Öffnen
  let t = szene(p, "eg").filter((x) => x.e === a.id); assert.equal(t[0].farbe, "#ff0000"); assert.equal(t[0].linie, "strich"); assert.equal(t[0].staerke, 0.7);
  R.stilSpeichern(p, { ...R.stilNach(p, id), art: "mehrstrich" }); t = szene(p, "eg").filter((x) => x.e === a.id); assert.ok(t.some((x) => x.zu), "eigener Stil geht vor dem Schalter");
  R.stilZuordnen(p, id, ["verbund"]); assert.equal(R.stilVon(p, p.elemente[1]).id, id);
  R.stilLoeschen(p, id); assert.equal(p.elemente[0].stil, undefined); assert.equal(R.stilVon(p, p.elemente[1]).id, "rohr:verbund"); assert.ok(b);
  assert.throws(() => R.stilSpeichern(p, { name: "  " }), /Namen/);
  assert.throws(() => R.stilSpeichern(p, { name: "kupferrohr" }), /gibt es schon/);
  assert.throws(() => R.stilSetzen(p, [p.elemente[0].id], id), /nicht mehr/);
});

test("Mitgelieferte Stile lassen sich ändern und zurücksetzen, kaputte Angaben schaden nicht", () => {
  const p = mit(L("twk", [[0, 0], [3, 0]]));
  R.stilSpeichern(p, { ...R.stilVorgabe("verbund"), marke: "kurz" }); assert.ok(szene(p, "eg").some((t) => t.t === "Verbund")); assert.ok(R.stile(p).find((s) => s.id === "rohr:verbund").geaendert);
  R.stilLoeschen(p, "rohr:verbund"); assert.equal(R.stilVon(p, p.elemente[0]).marke, "kreis");
  p.einstellungen.rohrdarstellung = { modus: 7, stile: { x: null, y: { staerke: "dick", farbe: "rot", fuellung: 3 } }, zuordnung: { verbund: "y", kupfer: "weg" } };
  assert.ok(szene(p, "eg").length); assert.equal(R.stile(p).filter((s) => s.eigen).length, 2);
  p.einstellungen.rohrdarstellung = "kaputt"; assert.ok(szene(p, "eg").length);
});

test("Gemerkte Stile kommen in ein neues Projekt, vorhandene bleiben", () => {
  const a = neuesProjekt(), id = R.stilSpeichern(a, { name: "Meiner" }); R.stilZuordnen(a, id, ["kupfer"]);
  const b = neuesProjekt(); R.stileUebernehmen(b, a.einstellungen.rohrdarstellung); assert.equal(R.stilNach(b, id).name, "Meiner"); assert.equal(R.darstellung(b).zuordnung.kupfer, id);
  R.stileUebernehmen(b, null); assert.equal(R.stilNach(b, id).name, "Meiner");
});

test("Berechnung wählt nur Nennweiten, die es in der Rohrart gibt", () => {
  const t = (rohr) => abwasserRechnen([{ id: "a", nach: null, rohr, laenge: 2, gefaelle: 1, gegenstaende: [{ du: 0.5, dn: 40 }] }]).teile.a;
  assert.equal(t().dn, 40); assert.equal(t("kg").dn, 100); assert.equal(t("kg").rohr, "110x3,2"); assert.equal(t("silent").dn, 56);
  const wc = abwasserRechnen([{ id: "a", nach: null, rohr: "sml", laenge: 2, gefaelle: 1, gegenstaende: [{ du: 2, dn: 80, wc: true }] }]).teile.a; assert.equal(wc.dn, 80);
  const gross = abwasserRechnen([{ id: "a", nach: null, rohr: "ht", laenge: 2, gefaelle: 1, du: 900, dn_min: 200 }]).teile.a; assert.equal(gross.dn, 150); assert.match(gross.warnung, /HT-Rohr/);
});

test("Gemischte Rohrarten: jede Strecke mit ihrem Rohr, zur Quelle hin nie dünner", () => {
  const n = { wurzel: "0", knoten: [{ id: "0" }, { id: "1" }, { id: "2", vr: 0.3, dauer: true, p: 0.5 }], strecken: [{ id: "a", a: "0", b: "1", laenge: 5, rohr: "edelstahl" }, { id: "b", a: "1", b: "2", laenge: 5, rohr: "verbund" }] };
  const r = trinkwasserRechnen({ kalt: n }).strecken; assert.ok(W.rohre.edelstahl.reihe.some((x) => x[1] === r.a.rohr)); assert.ok(W.rohre.verbund.reihe.some((x) => x[1] === r.b.rohr)); assert.ok(r.a.dn >= r.b.dn);
});

test("Ganzes Haus: Zeichnung, Berechnung, Materialliste und Ausgabe nennen dasselbe Rohr", () => {
  const p = beispielProjekt(); R.rohrVorgabeSetzen(p, "abwasser", "sml"); R.rohrVorgabeSetzen(p, "trinkwasser", "edelstahl");
  eintragen(p, berechne(p)); let n = 0;
  for (const e of p.elemente) if (e.typ === "leitung") for (const a of e.abschnitte || []) { n++; const r = W.rohre[R.rohrartVon(p, e)].reihe.find((x) => x[1] === a.rohr); assert.ok(r && r[0] === a.dn, `${e.medium} ${a.rohr} DN ${a.dn}`); }
  assert.ok(n > 10);
  const m = materialliste(p); for (const x of m.rohre) { assert.ok(x.material && x.rohr, JSON.stringify(x)); const k = Object.values(W.rohre).find((r) => r.name === x.material); assert.ok(k.reihe.some((r) => r[1] === x.rohr && r[0] === x.dn)); }
  assert.ok(m.rohre.some((x) => x.material === "SML-Gussrohr")); assert.ok(m.formstuecke.every((x) => x.material));
  const e = p.elemente.find((x) => x.typ === "leitung" && x.medium === "twk"); assert.match(textInhalt(p, { vorlage: "{material} {rohr}", bezug: e.id, p: e.punkte[0] }), /^Edelstahlrohr \d+ × /);
  for (const modus of Object.keys(R.MODI)) { R.darstellungSetzen(p, { modus }); assert.ok(pdfProjekt(p).length > 2000); const d = dxfProjekt(p); assert.ok(!/NaN|undefined/.test(d)); }
  for (const k of koerper(p, {})) assert.ok(k.r > 0);
});

test("Körper für 3D: gerade Stücke und Bögen schließen aneinander an", () => {
  const p = mit(L("sw", [[0, 0, 0.5], [0, 0, 0], [2, 0, 0], [2, 2, 0]], { dn: 100 })), k = R.rohrkoerper(p)[p.elemente[0].id];
  assert.equal(k.bogen.length, 4); nah(k.r, 0.055); assert.ok(k.zylinder.length >= 5); for (const b of k.bogen) nah(b[3], 45, 0.01); // Abwasser: zwei Bögen mit 45° je Ecke
  const w = mit(L("twk", [[0, 0, 0.5], [0, 0, 0], [2, 0, 0], [2, 2, 0]])), kw = R.rohrkoerper(w)[w.elemente[0].id]; assert.equal(kw.bogen.length, 2); for (const b of kw.bogen) nah(b[3], 90, 0.01);
});

test("Festgelegte Nennweite, die es nicht gibt, wird gemeldet", () => {
  const p = mit(L("sw", [[0, 0], [3, 0]], { dn: 70, dnFest: true, rohrart: "kg" })); assert.match(berechne(p).abwasser.meldungen.map((m) => m.text).join(), /DN 70 ist festgelegt, das gibt es als KG-Rohr nicht/);
});

test("Plan in 1:100: Rohrstil, Legende und Vorschau passen, die Zeichnung bleibt gleich", async () => {
  const { layoutSeite, neuesLayout, seiteSvg } = await import("../public/cad/layout.js"), { beispielProjekt } = await import("../public/cad/beispiel.js"), R = await import("../public/cad/rohre.js");
  const p = beispielProjekt(), id = R.stilSpeichern(p, { name: "Dick", farbe: "#dc2626", staerke: 1, art: "einstrich" }), gid = p.geschosse[0].id;
  R.stilZuordnen(p, id, [R.rohrVorgabe(p, "trinkwasser")]); R.darstellungSetzen(p, { modus: "dreid" });
  const vorher = JSON.stringify(p), rot = (M) => layoutSeite(p, neuesLayout(p, { geschoss: gid, massstab: M }), { trotzdem: true });
  const [a, b] = [rot(50), rot(100)], dick = (s) => Math.max(...s.teile.filter((t) => t.farbe === "#dc2626" && t.staerke).map((t) => t.staerke));
  assert.equal(dick(a), 1); assert.equal(dick(b), 0.7);
  assert.ok(b.papier.some((t) => /HT$/.test(t.t || "")), "Legende nennt die Rohrart");
  assert.ok(b.papier.some((t) => t.ohneRand), "Legende zeigt das 3D-Rohr");
  assert.ok(!/undefined|NaN|layer"/.test(seiteSvg(b)));
  assert.equal(JSON.stringify(p), vorher);
});

test("Rohrart gilt auch in Leitungspaket, Auswahl, Einfärben und IFC", async () => {
  const { gleiche, paketZeichnen } = await import("../public/cad/hilfen.js"), { faerbung } = await import("../public/cad/faerbung.js"), { projektIfc } = await import("../public/cad/ifc-tga.js");
  const p = beispielProjekt(), g = p.geschosse[0].id;
  const [vl, rl] = paketZeichnen(p, { geschoss: g, punkte: [[1, 1], [4, 1]], paket: "heizung", abstand: 0.1, dn: { hvl: 20, hrl: 20 }, rohrart: { hvl: "kupfer", hrl: "" } }), e = (id) => p.elemente.find((x) => x.id === id);
  assert.equal(e(vl).rohrart, "kupfer"); assert.equal("rohrart" in e(rl), false);
  const treffer = gleiche(p, [vl], { merkmale: ["medium", "rohrart"] }); assert.ok(treffer.includes(vl)); assert.ok(treffer.every((id) => R.rohrartVon(p, e(id)) === "kupfer"));
  const einfach = faerbung(p, "dn"); R.darstellungSetzen(p, { modus: "mehrstrich" });
  assert.deepEqual(faerbung(p, "dn").teile[vl], einfach.teile[vl], "eingefärbt wird immer der Einstrich");
  assert.equal(p.einstellungen.rohrdarstellung.modus, "mehrstrich", "Projekt bleibt unverändert");
  const ifc = JSON.stringify(projektIfc(p)); assert.match(ifc, /Kupfer/); assert.ok(ifc.includes(String(Math.round(R.rohrAussen(p, e(vl)) * 1000))));
});
