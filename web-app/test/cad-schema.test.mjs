import test from "node:test";
import assert from "node:assert/strict";
import * as S from "../public/cad/schema-modell.js";
import { schemaZeichnen, bildSvg, zielBei } from "../public/cad/schema-bild.js";
import { schemaDxf, schemaDxfText, schemaPdf, blattWahl } from "../public/cad/schema-ausgabe.js";
import * as schrift from "../src/pdf.js";
import { neuesProjekt, neuesElement } from "../public/cad/modell.js";
import { beispielhaus } from "./hilfe/cad-beispiel.mjs";

const arten = (kette) => S.gegenstaende(kette).map((g) => g.art).sort();
const strang = (s, name) => S.straenge(s).find((x) => x.name === name);

test("Grundriss → Schema: Stränge, Gegenstände, Kanal, Entlüftung und Einbauteile kommen an", () => {
  const p = beispielhaus(), { schema, hinweise } = S.schemaAusProjekt(p);
  assert.deepEqual(hinweise, []);
  assert.deepEqual(S.straenge(schema).map((s) => s.name), ["SW 1", "SW 2"]);
  assert.equal(S.gegenstaende(schema.teile).length, 16);
  const s1 = strang(schema, "SW 1"), eg = s1.anschluesse.find((a) => a.geschoss === "eg");
  assert.deepEqual(eg.teile.map((t) => t.art), ["dusche", "waschtisch", "wc"]); // Dusche am weitesten weg
  assert.equal(eg.seite, "r");
  assert.equal(s1.lueftung, "dach");
  assert.equal(schema.kanal.seite, "r"); assert.equal(schema.kanal.dn, 150);
  const wm = schema.teile.find((t) => t.art === "waschmaschine");
  assert.deepEqual(wm.leitung.einbau, ["rueckstau"]);
  assert.deepEqual(schema.teile.at(-1).strecke.einbau, ["revision"]);
  assert.equal(schema.teile.at(-1).strecke.laenge, 4);
  assert.deepEqual(S.schemaPruefen(schema), []);
});

test("Kanal links: Reihenfolge und Seite drehen sich mit", () => {
  const { schema } = S.schemaAusProjekt(beispielhaus({ kanalX: 0 }));
  assert.equal(schema.kanal.seite, "l");
  assert.deepEqual(S.straenge(schema).map((s) => s.name), ["SW 2", "SW 1"]);
});

test("Dimensionen: Summe am Kanal stimmt, Festlegung gewinnt, nichts wird in Fließrichtung enger", () => {
  const p = beispielhaus(), { schema } = S.schemaAusProjekt(p), r = S.schemaRechnen(schema), teile = S.rechenTeile(schema);
  const summe = S.gegenstaende(schema.teile).reduce((s, g) => s + S.duVon(g), 0), ende = teile.find((t) => t.nach === null);
  assert.ok(Math.abs(r.teile[ende.id].summeDu - summe) < 1e-9);
  assert.equal(new Set(teile.map((t) => t.id)).size, teile.length);
  for (const t of teile) { assert.ok(r.teile[t.id].dn > 0); if (t.nach) assert.ok(r.teile[t.nach].dn >= r.teile[t.id].dn, t.id); }
  const f = strang(schema, "SW 1"); f.dnFest = 125;
  assert.equal(S.schemaRechnen(schema).teile[f.id + ":f"].dn, 125);
});

test("Fehlender Kanal, lose Gegenstände und leere Zeichnung werden verständlich gemeldet", () => {
  const ohne = S.schemaAusProjekt(beispielhaus({ kanal: false, rueckstau: false }));
  const t = S.schemaPruefen(ohne.schema).map((h) => h.text).join(" ");
  assert.match(t, /Kanalanschluss fehlt/); assert.match(t, /Rückstauebene und ohne Schutz: Waschmaschine/);
  const p = beispielhaus(); p.elemente.push(neuesElement("gegenstand", { geschoss: "eg", art: "bidet", p: [20, 20] }));
  const r = S.schemaAusProjekt(p);
  assert.match(r.hinweise[0].text, /Nicht an Abwasser angeschlossen: Bidet/);
  assert.equal(S.schemaAusProjekt(neuesProjekt()).schema, null);
  // zweites Netz ohne Verbindung wird gezeigt, aber nicht in die Grundleitung gerechnet
  const q = beispielhaus(), wc = neuesElement("gegenstand", { geschoss: "kg", art: "wc", p: [20, 6] }); q.elemente.push(wc, neuesElement("leitung", { geschoss: "kg", medium: "sw", punkte: [[20, 6], [20, 3]] }));
  const z = S.schemaAusProjekt(q).schema;
  assert.equal(z.teile.at(-1).ende, "offen");
  assert.match(S.schemaPruefen(z)[0].text, /nicht mit dem Kanal verbunden/);
  assert.equal(S.rechenTeile(z).filter((x) => x.nach === null).length, 2);
});

test("Strang mit Versatz: der obere Strang mündet in einen Anschluss des unteren", () => {
  const p = beispielhaus(), g = "og1", neu = (typ, geschoss, f) => p.elemente.push(neuesElement(typ, { geschoss, ...f }));
  neu("strang", "og2", { medium: "sw", p: [16, 5], strang: "SW 3", pfeil: "ab_lueftung" }); neu("strang", g, { medium: "sw", p: [16, 5], strang: "SW 3", pfeil: "ende_von_oben" });
  neu("gegenstand", "og2", { art: "urinal", p: [16, 6] }); neu("leitung", "og2", { medium: "sw", punkte: [[16, 6], [16, 5]] });
  neu("leitung", g, { medium: "sw", punkte: [[16, 5], [16, 3], [10, 3], [10, 5]] });
  const { schema } = S.schemaAusProjekt(p), s2 = strang(schema, "SW 2");
  assert.ok(s2.anschluesse.some((a) => a.geschoss === g && S.hatStrang(a.teile)));
  const e = S.schemaRechnen(schema), svg = bildSvg(schemaZeichnen(schema, e), p.layer);
  assert.match(svg, /SW 3/); assert.doesNotMatch(svg, /NaN|undefined/);
});

function frei() {
  const s = S.neuesSchema(neuesProjekt("Neubau")); S.geschossDazu(s, "oben"); S.geschossDazu(s, "oben"); S.geschossDazu(s, "unten");
  const a = S.strangSetzen(s), og = s.geschosse[3].id;
  for (const x of ["wc", "waschtisch", "dusche"]) S.gegenstandSetzen(s, { strang: a.id, geschoss: og, seite: "r", i: 0 }, x);
  return { s, a, og };
}
test("Direkt zeichnen: setzen, übertragen, verschieben, löschen", () => {
  const { s, a, og } = frei();
  assert.deepEqual(s.geschosse.map((g) => g.kurz), ["KG", "EG", "1. OG", "2. OG"]);
  assert.equal(S.geschossKopieren(s, a.id, og, s.geschosse.slice(1, 3).map((g) => g.id)), 2);
  assert.equal(S.gegenstaende(s.teile).length, 9);
  const ids = []; S.durchlaufen(s.teile, (t) => ids.push(t.id)); assert.equal(new Set(ids).size, ids.length);
  assert.match(S.schemaPruefen(s)[0].text, /Kanalanschluss fehlt/);
  S.kanalSetzen(s, "l"); assert.deepEqual(S.schemaPruefen(s), []);
  const b = S.strangSetzen(s, 0); assert.equal(b.name, "SW 2");
  const wc = S.gegenstaende([a])[0]; const wo = S.finden(s, wc.id).teil.geschoss;
  S.verschieben(s, wc.id, { strang: b.id, geschoss: wo, seite: "l", i: 0 });
  assert.equal(S.finden(s, wc.id).strang.id, b.id);
  S.verschieben(s, a.id, { i: 0 }); assert.deepEqual(s.teile.map((t) => t.name), ["SW 1", "SW 2"]);
  S.entfernen(s, a.id); assert.deepEqual(arten(s.teile), [wc.art]);
  S.geschossWeg(s, wo); assert.equal(S.gegenstaende(s.teile).length, 0);
});

test("Klickstelle: rechts und links vom Strang, richtiges Geschoss, auch mit Kanal links", () => {
  for (const seite of ["r", "l"]) {
    const { s, a, og } = frei(); S.kanalSetzen(s, seite);
    const b = schemaZeichnen(s, S.schemaRechnen(s)), x = b.stellen.find((q) => q.strangAchse === a.id).x, y = (i) => b.y0 + (i + 0.5) * b.band;
    assert.deepEqual(zielBei(s, b, x - 10, y(1), "gegenstand").ziel, { strang: a.id, geschoss: s.geschosse[1].id, seite: "l", i: 0 });
    const z = zielBei(s, b, x + 60, y(3), "gegenstand").ziel;
    assert.deepEqual(z, { strang: a.id, geschoss: og, seite: "r", i: 0 }); // ganz außen = am weitesten weg
    assert.equal(zielBei(s, b, x + 8, y(3), "gegenstand").ziel.i, 3);
    const kanalWaerts = seite === "r" ? 1 : -1;
    assert.equal(zielBei(s, b, x + 200 * kanalWaerts, 0, "strang").ziel.i, 1); assert.equal(zielBei(s, b, x - 200 * kanalWaerts, 0, "strang").ziel.i, 0);
  }
  const leer = S.neuesSchema(neuesProjekt());
  assert.match(zielBei(leer, schemaZeichnen(leer), 50, 50, "gegenstand").fehler, /Zuerst einen Fallstrang/);
});

test("Rückstau: hoch liegende Gegenstände hinter einem Verschluss werden gemeldet", () => {
  const { s } = frei(); S.kanalSetzen(s, "r"); s.teile[0].strecke.einbau = ["rueckstau"];
  assert.match(S.schemaPruefen(s)[0].text, /über der Rückstauebene/);
});

test("Speichern und Laden: gleiche Zeichnung, kaputte Daten werfen nichts um", () => {
  const { s } = frei(); S.kanalSetzen(s, "r");
  const zurueck = S.schemaLesen(JSON.parse(JSON.stringify(s)));
  assert.deepEqual(schemaZeichnen(zurueck, S.schemaRechnen(zurueck)).teile, schemaZeichnen(s, S.schemaRechnen(s)).teile);
  for (const x of [null, {}, { teile: [], geschosse: [] }, { ...s, version: 99 }]) assert.equal(S.schemaLesen(x), null);
  const k = JSON.parse(JSON.stringify(s)); k.teile.push(null, { id: "x", typ: "gegenstand", art: "gibtsnicht" }); assert.equal(S.schemaLesen(k).teile.length, 1);
});

test("Planstempel ändert sich nur mit dem Abwasser", () => {
  const p = beispielhaus(), a = S.planStempel(p);
  p.elemente.push(neuesElement("wand", { geschoss: "eg", a: [0, 0], b: [5, 0] })); assert.equal(S.planStempel(p), a);
  p.elemente.push(neuesElement("gegenstand", { geschoss: "eg", art: "wc", p: [1, 1] })); assert.notEqual(S.planStempel(p), a);
});

test("Ausgabe: DXF mit Layern und Umlauten, PDF als ein Blatt, beide mit dem Hinweis zur Norm", () => {
  const p = beispielhaus(), { schema } = S.schemaAusProjekt(p), b = schemaZeichnen(schema, S.schemaRechnen(schema), { untertitel: "Müllerstraße (Hof)" });
  const t = schemaDxfText(b, p.layer), z = t.split("\r\n");
  assert.equal(z.filter((x) => x === "SECTION").length, z.filter((x) => x === "ENDSEC").length);
  assert.doesNotMatch(t, /NaN|undefined/);
  for (const x of ["ABW_Schmutzwasser", "ABW_Entlueftung", "SW 1", "noch nicht mit der Norm geprüft"]) assert.ok(t.includes(x), x);
  assert.ok(schemaDxf(b, p.layer).includes(0xfc)); // ü als ein Byte
  const pdf = Buffer.from(schemaPdf(b, p.layer, p, schrift)).toString("latin1");
  assert.match(pdf, /^%PDF-1\.4/); assert.match(pdf, /noch nicht mit der Norm gepr\\374ft/); assert.doesNotMatch(pdf, /NaN|undefined/);
  assert.equal(pdf.slice(Number(pdf.match(/startxref\n(\d+)/)[1]), Number(pdf.match(/startxref\n(\d+)/)[1]) + 4), "xref");
  assert.equal(blattWahl(180, 120).name, "A4"); assert.equal(blattWahl(380, 200).name, "A3");
});
