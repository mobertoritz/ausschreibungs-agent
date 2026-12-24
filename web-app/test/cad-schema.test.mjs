import test from "node:test";
import assert from "node:assert/strict";
import * as S from "../public/cad/schema-modell.js";
import { schemaZeichnen, bildSvg, zielBei, textBreite } from "../public/cad/schema-bild.js";
import { schemaDxf, schemaPdf } from "../public/cad/schema-ausgabe.js";
import { neuesProjekt, neuesElement } from "../public/cad/modell.js";
import { abwasserAusNetz } from "../public/cad/rechnen/netz-cad.js";
import { abwasserRechnen } from "../public/cad/rechnen/abwasser.js";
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
  assert.match(S.schemaPruefen(z)[0].text, /nicht an einen Kanal oder eine Einleitung/);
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
  const t = schemaDxf(b, p.layer), z = t.split("\r\n");
  assert.equal(z.filter((x) => x === "SECTION").length, z.filter((x) => x === "ENDSEC").length);
  assert.doesNotMatch(t, /NaN|undefined/);
  for (const x of ["ABW_Schmutzwasser", "ABW_Entlueftung", "SW 1", "noch nicht mit der Norm gepr\\U+00FCft"]) assert.ok(t.includes(x), x);
  const pdf = Buffer.from(schemaPdf(b, p.layer, p)).toString("latin1");
  assert.match(pdf, /^%PDF-1/); assert.match(pdf, /noch nicht mit der Norm gepr\\374ft/); assert.doesNotMatch(pdf, /NaN|undefined/);
  assert.equal(pdf.match(/\/Type \/Page /g).length, 1);
});

test("Regenwasser: getrennt oder als Mischwasser, Fläche fehlt, Stränge bleiben getrennt", () => {
  const { s, a, og } = frei(); S.kanalSetzen(s, "r");
  const rw = S.strangSetzen(s, 0, { medium: "rw" }), da = S.gegenstandSetzen(s, { strang: rw.id, geschoss: og, seite: "r" }, "dachablauf");
  assert.equal(rw.name, "RW 1"); assert.equal(s.teile.at(-1).ende, "regen");
  assert.match(S.schemaPruefen(s)[0].text, /Fläche in m² fehlt: Dachablauf/);
  da.werte.flaeche = 100; assert.match(S.schemaPruefen(s)[0].text, /nur angenommen/); s.regen_r = 300; assert.deepEqual(S.schemaPruefen(s), []);
  let r = S.schemaRechnen(s).teile; const sw = r[a.id + ":s"];
  assert.ok(Math.abs(r[rw.id + ":f"].regen - 3) < 1e-9); assert.equal(sw.regen, 0); // 100 m² bei 300 l/(s·ha)
  assert.throws(() => S.gegenstandSetzen(s, { strang: rw.id, geschoss: og, seite: "r" }, "wc"), /getrennte Fallstränge/);
  assert.throws(() => S.verschieben(s, da.id, { strang: a.id, geschoss: og, seite: "l" }), /getrennte/);
  S.mischSetzen(s, true); assert.equal(s.teile.some((t) => t.ende), false);
  r = S.schemaRechnen(s).teile; assert.ok(Math.abs(r[s.teile.at(-1).id + ":s"].regen - 3) < 1e-9);
  const svg = bildSvg(schemaZeichnen(s, S.schemaRechnen(s)), neuesProjekt().layer); assert.match(svg, /#0b7fc7/); assert.match(svg, /#7a3ea8/);
  S.mischSetzen(s, false); assert.equal(s.teile.at(-1).ende, "regen"); assert.equal(S.schemaLesen(s).teile.at(-1).ende, "regen");
  S.entfernen(s, rw.id); assert.equal(s.teile.length, 1);
});

test("Regenwasser aus dem Grundriss: eigene Einleitung, gleiche Rechnung wie „Berechnen“", () => {
  const p = beispielhaus(), neu = (typ, g, f) => p.elemente.push(neuesElement(typ, { geschoss: g, ...f }));
  const pf = { og2: "start_ab", og1: "durch_ab", eg: "durch_ab", kg: "ende_von_oben" };
  for (const g of p.geschosse) neu("strang", g.id, { medium: "rw", p: [2, 9], strang: "RW 1", pfeil: pf[g.id] });
  neu("gegenstand", "og2", { art: "dachablauf", p: [4, 9], werte: { flaeche: 80 } }); neu("leitung", "og2", { medium: "rw", punkte: [[4, 9], [2, 9]] });
  neu("gegenstand", "kg", { art: "kanal_rw", p: [2, 12] }); neu("leitung", "kg", { medium: "rw", punkte: [[2, 9], [2, 12]] });
  const { schema, hinweise } = S.schemaAusProjekt(p), z = schema.teile.at(-1);
  assert.deepEqual(hinweise, []); assert.equal(z.ende, "regen"); assert.equal(S.gegenstaende(schema.teile).length, 17);
  const rw = strang(schema, "RW 1"), dnSchema = S.schemaRechnen(schema).teile[rw.id + ":f"], netzErg = abwasserRechnen(abwasserAusNetz(p).teile).teile;
  const imNetz = Object.values(netzErg).filter((x) => x.art === "fallstrang" && x.regen > 0);
  assert.ok(imNetz.length); for (const x of imNetz) { assert.equal(x.dn, dnSchema.dn); assert.ok(Math.abs(x.regen - dnSchema.regen) < 1e-9); }
});

test("Waschküche vor dem ersten Strang: im Schema dieselbe Weite wie im Grundriss", () => {
  const { schema } = S.schemaAusProjekt(beispielhaus()), teile = S.rechenTeile(schema);
  const strangIds = new Set(S.straenge(schema).map((s) => s.id)); let nachStrang = false;
  for (const t of schema.teile) {
    if (strangIds.has(t.id)) nachStrang = true;
    const stueck = teile.find((x) => x.id === t.id + ":s");
    if (stueck) assert.equal(stueck.art, nachStrang ? "grundleitung" : "sammelanschluss");
  }
  assert.ok(nachStrang);
});

// Prüft die fertige Zeichnung auf Überdeckungen: Text auf Text, Leitung durch Text, Text außerhalb des Blatts
function ueberdeckungen(bild) {
  const T = bild.teile.filter((f) => f.t === "t" && f.layer !== "sanitaer").map((f) => { const b = textBreite(f.text, f.h, f.fett), x = f.x - { l: 0, m: b / 2, r: b }[f.anker]; return { text: f.text, k: f.dreh ? [f.x - f.h, f.y - b / 2, f.x, f.y + b / 2] : [x, f.y, x + b, f.y + f.h] }; });
  const L = bild.teile.filter((f) => f.t === "l" && ["sw", "rw", "mw", "lu"].includes(f.layer) && !f.rse).flatMap((f) => f.p.slice(0, -2).map((_, i) => i).filter((i) => i % 2 === 0).map((i) => [Math.min(f.p[i], f.p[i + 2]), Math.min(f.p[i + 1], f.p[i + 3]), Math.max(f.p[i], f.p[i + 2]), Math.max(f.p[i + 1], f.p[i + 3])]));
  const trifft = (a, b) => a[0] < b[2] - 0.05 && b[0] < a[2] - 0.05 && a[1] < b[3] - 0.05 && b[1] < a[3] - 0.05, dick = (l) => [l[0] - 0.1, l[1] - 0.1, l[2] + 0.1, l[3] + 0.1], r = [];
  T.forEach((a, i) => { for (const b of T.slice(i + 1)) if (trifft(a.k, b.k)) r.push(`${a.text} auf ${b.text}`); for (const l of L) if (trifft(a.k, dick(l))) r.push(`Leitung durch ${a.text}`); if (a.k[0] < 0 || a.k[1] < 0 || a.k[2] > bild.breite || a.k[3] > bild.hoehe) r.push(`${a.text} neben dem Blatt`); });
  return r;
}
const zeichne = (s) => schemaZeichnen(s, S.schemaRechnen(s), { untertitel: "Test" });
test("Zeichnung ohne Überdeckungen: Beispielhaus, Kanal links, ohne Keller, Zweige, Einbauteile, alle Gegenstände", () => {
  for (const p of [{}, { kanalX: 0 }, { kanal: false, rueckstau: false }]) assert.deepEqual(ueberdeckungen(zeichne(S.schemaAusProjekt(beispielhaus(p)).schema)), []);
  const klein = S.neuesSchema(neuesProjekt("Bungalow")), g = klein.geschosse[0].id, st = S.strangSetzen(klein); assert.deepEqual(ueberdeckungen(zeichne(klein)), []);
  for (const x of ["wc", "waschtisch", "dusche"]) S.gegenstandSetzen(klein, { strang: st.id, geschoss: g, seite: "r", i: 0 }, x);
  for (const x of ["bodenablauf", "waschmaschine"]) S.gegenstandSetzen(klein, { grund: true, geschoss: g, i: 0 }, x);
  for (const seite of ["r", "l"]) { S.kanalSetzen(klein, seite); assert.deepEqual(ueberdeckungen(zeichne(klein)), []); }
  const { s, a, og } = frei(), rw = S.strangSetzen(s, 0, { medium: "rw" }); S.kanalSetzen(s, "r"); let n = 0;
  for (const k of S.schemaArten()) { const t = S.gegenstandSetzen(s, { strang: (k.regen ? rw : a).id, geschoss: og, seite: n++ % 2 ? "l" : "r", i: 0 }, k.art); if (k.regen) t.werte.flaeche = 40; if (n % 7 === 0) t.leitung.einbau = ["rueckstau"]; if (n % 5 === 0) t.name = "Bad Eltern links"; }
  const an = a.anschluesse[0], rest = an.teile.splice(0, 3); an.teile.unshift({ id: "zw", typ: "zweig", leitung: { einbau: [], els: [] }, strecke: { einbau: [], els: [] }, teile: rest });
  assert.deepEqual(ueberdeckungen(zeichne(s)), []);
});

test("Gegenstände stehen auf dem Fußboden, ihre Sammelleitung liegt unter der Decke darunter", () => {
  const { schema } = S.schemaAusProjekt(beispielhaus()), b = zeichne(schema), wc = S.finden(schema, strang(schema, "SW 1").anschluesse.find((a) => a.geschoss === "og1").teile.find((t) => t.art === "wc").id).teil;
  const boden = b.y0 + 2 * b.band, tief = (id) => Math.min(...b.teile.filter((f) => f.id === id && f.t === "l").flatMap((f) => f.p.filter((_, i) => i % 2)));
  assert.ok(Math.abs(tief(wc.id) - boden) < 1e-6); assert.ok(tief(wc.id + ":s") < boden - 5); assert.ok(tief(wc.id + ":s") > b.y0 + b.band + 15);
  assert.equal(b.teile.filter((f) => f.wand).length, 5); // 3 Decken, Bodenplatte, Dach
  for (const x of ["Rückstauverschluss", "Waschtisch", "Entlüftung"]) assert.ok(b.teile.some((f) => f.text === x), x); // Legende
});
