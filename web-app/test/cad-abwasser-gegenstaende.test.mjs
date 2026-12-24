// Jeder Entwässerungsgegenstand: im Grundriss setzen, anschließen, berechnen, speichern und im Schema zeigen
import test from "node:test";
import assert from "node:assert/strict";
import { KATALOG, KATALOG_GRUPPEN } from "../public/cad/katalog.js";
import { NEU } from "../public/cad/katalog-abwasser.js";
import { neuesProjekt, neuesElement, anschluesse } from "../public/cad/modell.js";
import { szene } from "../public/cad/szene.js";
import { abwasserAusNetz } from "../public/cad/rechnen/netz-cad.js";
import { abwasserRechnen } from "../public/cad/rechnen/abwasser.js";
import { WERTE_STANDARD } from "../public/cad/rechnen/werte.js";
import * as S from "../public/cad/schema-modell.js";
import { schemaZeichnen, bildSvg } from "../public/cad/schema-bild.js";
import { schemaDxf } from "../public/cad/schema-ausgabe.js";
import { HOEHEN } from "../public/cad/schnitt.js";
import { projektIfc } from "../public/cad/ifc-tga.js";

const alle = Object.values(KATALOG), arten = S.schemaArten().map((k) => k.art), einbau = Object.keys(S.EINBAU), W = WERTE_STANDARD;
const merken = (x) => JSON.parse(JSON.stringify(x));
// Kleines Haus: ein Gegenstand, eine Leitung, ein Ziel
function haus(art, ziel, mitte = []) {
  const p = neuesProjekt("Probe"), g = p.geschosse[0].id, neu = (typ, f) => { const e = neuesElement(typ, { geschoss: g, ...f }); p.elemente.push(e); return e; };
  const e = neu("gegenstand", { art, p: [0, 0] }), rw = KATALOG[art].regen; if (rw) e.werte = { ...e.werte, flaeche: 50 };
  const a = anschluesse(e).find((x) => x.medium === (rw ? "rw" : "sw"));
  neu("leitung", { medium: rw ? "rw" : "sw", punkte: [a.p.slice(0, 2), [a.p[0], -3], [12, -3]], gefaelle: 2 });
  for (const m of mitte) neu("gegenstand", { art: m, p: [6, -3] });
  if (ziel) neu("gegenstand", { art: ziel, p: [12, -3] });
  return { p, e };
}

test("Katalog: jeder Gegenstand ist vollständig beschrieben", () => {
  assert.ok(Object.keys(NEU).length >= 45);
  for (const k of alle.filter((x) => ["sanitaer", "entwaesserung", "regen"].includes(x.gruppe))) {
    assert.ok(KATALOG_GRUPPEN[k.gruppe] && k.name && k.zeichen.length, k.art);
    assert.ok(k.koerper && k.koerper.every((q) => "qszorp".includes(q[0]) && q.slice(1).every(Number.isFinite)), "3D-Körper " + k.art);
    assert.ok(k.regen || k.ende || k.schacht || k.pumpe || k.einbau || k.werte.du > 0, "Aufgabe " + k.art);
  }
  assert.equal(new Set(alle.map((k) => k.name + k.gruppe)).size, alle.length, "Namen eindeutig");
  for (const a of arten) {
    const k = KATALOG[a], w = W.gegenstaende[a];
    assert.ok(k.kurz && k.kurz.length <= 5 && k.seite, "Schema-Zeichen " + a); assert.ok(w && w.dn, "Rechenwert " + a);
    if (!k.regen) assert.equal(k.werte.du, w.du, "gleicher Anschlusswert in Katalog und Rechnung: " + a);
  }
});

test("Grundriss: jeder Ablauf wird angeschlossen, berechnet und gespeichert", () => {
  for (const art of arten) {
    const { p, e } = haus(art, KATALOG[art].regen ? "kanal_rw" : "kanal"), q = merken(p), t = abwasserAusNetz(q);
    assert.deepEqual(t.meldungen.filter((m) => m.stufe !== "info"), [], art);
    const r = abwasserRechnen(t.teile, { k: 0.5 }), ende = Object.values(r.teile).at(-1);
    assert.ok(ende.dn >= Math.min(W.gegenstaende[art].dn, 100), `${art}: DN ${ende.dn}`);
    assert.ok(JSON.stringify(szene(q, q.geschosse[0].id)).includes(`"e":"${e.id}"`), "gezeichnet " + art);
  }
});

test("Schema: jeder Ablauf kommt aus dem Grundriss an und lässt sich direkt setzen", () => {
  for (const art of arten) {
    const regen = KATALOG[art].regen, { schema } = S.schemaAusProjekt(haus(art, regen ? "kanal_rw" : "kanal").p);
    assert.deepEqual(S.gegenstaende(schema.teile).map((g) => g.art), [art]);
    const s = S.neuesSchema(neuesProjekt("Frei")); S.kanalSetzen(s, "r");
    S.gegenstandSetzen(s, { grund: true, kette: s.teile, i: 0, geschoss: s.geschosse[0].id }, art);
    if (regen) S.gegenstaende(s.teile)[0].werte = { flaeche: 50 };
    const s2 = S.schemaLesen(merken(s)), erg = S.schemaRechnen(s2), bild = schemaZeichnen(s2, erg, {});
    assert.equal(S.gegenstaende(s2.teile)[0].art, art);
    assert.ok(bild.teile.some((x) => x.t === "t" && x.text === KATALOG[art].kurz), "Kürzel " + art);
    assert.ok(bild.teile.some((x) => x.t === "t" && /^DN \d/.test(x.text)), "Dimension " + art);
  }
});

test("Einbauteile, Schächte und Pumpen: auf die Leitung gesetzt stehen sie auch im Schema", () => {
  const p0 = neuesProjekt("x");
  for (const art of einbau) {
    const k = KATALOG[art];
    if (!k.pumpe) {
      const { p } = haus("spuele", "kanal", [art]), t = abwasserAusNetz(p);
      assert.deepEqual(t.meldungen.filter((m) => m.stufe !== "info"), [], art);
      const { schema } = S.schemaAusProjekt(merken(p)); let n = 0;
      S.durchlaufen(schema.teile, (x) => { for (const st of [x.leitung, x.strecke]) n += (st.einbau || []).filter((e) => e === art).length; });
      assert.equal(n, 1, art);
    }
    const s = S.neuesSchema(p0); S.kanalSetzen(s, "r"); S.gegenstandSetzen(s, { grund: true, kette: s.teile, i: 0, geschoss: s.geschosse[0].id }, "spuele");
    s.teile[0].leitung.einbau = [art];
    const leer = merken(s); leer.teile[0].leitung.einbau = [];
    const mit = schemaZeichnen(s, S.schemaRechnen(s), {}), ohne = schemaZeichnen(leer, S.schemaRechnen(leer), {});
    assert.ok(mit.teile.length > ohne.teile.length, "gezeichnet " + art);
    assert.ok(!/NaN|undefined/.test(bildSvg(mit, p0.layer) + schemaDxf(mit, p0.layer)), art);
  }
});

test("Pumpe im Grundriss: Zulauf und Druckleitung hängen im Schema zusammen", () => {
  for (const art of alle.filter((k) => k.pumpe).map((k) => k.art)) {
    const p = neuesProjekt("Pumpe"), g = p.geschosse[0].id, neu = (typ, f) => { const e = neuesElement(typ, { geschoss: g, ...f }); p.elemente.push(e); return e; };
    const a = anschluesse(neu("gegenstand", { art, p: [5, 0] })), zu = a.find((x) => x.id === "sw").p, ab = a.find((x) => x.id === "druck").p;
    const wc = anschluesse(neu("gegenstand", { art: "wc", p: [0, 0] })).find((x) => x.medium === "sw").p;
    neu("leitung", { medium: "sw", punkte: [wc.slice(0, 2), zu.slice(0, 2)] }); neu("leitung", { medium: "sw", punkte: [ab.slice(0, 2), [12, 0]] }); neu("gegenstand", { art: "kanal", p: [12, 0] });
    const { schema } = S.schemaAusProjekt(p); let da = false;
    S.durchlaufen(schema.teile, (t) => { if ([t.leitung, t.strecke].some((st) => (st.einbau || []).includes(art))) da = true; });
    assert.ok(da, art); assert.ok(!schema.teile.some((t) => t.ende === "offen"), art);
  }
});

test("Ziele: Kleinkläranlage, Grube, Rigole, Sickerschacht und Zisterne nehmen das Wasser auf", () => {
  for (const [ende, art] of [["kanal", "waschtisch"], ["regen", "hofablauf"]]) for (const [ziel] of S.zieleFuer(ende)) {
    const { p } = haus(art, ziel); assert.deepEqual(abwasserAusNetz(p).meldungen.filter((m) => m.stufe !== "info"), [], ziel);
    const { schema } = S.schemaAusProjekt(p);
    const da = ende === "kanal" ? schema.kanal.art || "kanal" : schema.teile.find((t) => t.ende === "regen").ziel || "kanal_rw";
    assert.equal(da, ziel);
    assert.ok(schemaZeichnen(S.schemaLesen(merken(schema)), S.schemaRechnen(schema), {}).teile.some((x) => x.t === "t" && x.text === KATALOG[ziel].kurz), ziel);
  }
});

test("Schacht mitten im Netz stört die Berechnung nicht", () => {
  assert.deepEqual(abwasserAusNetz(haus("wc", "kanal", ["schacht"]).p).meldungen.filter((m) => m.stufe !== "info"), []);
  assert.ok(abwasserAusNetz(haus("wc", null).p).meldungen.some((m) => m.stufe !== "info")); // ohne Ziel weiter eine Meldung
  assert.deepEqual(abwasserAusNetz(haus("wc", "schacht").p).meldungen.filter((m) => m.stufe !== "info"), []); // Schacht allein reicht als Ziel
});

test("Prüfungen: WC nicht über Fettabscheider, Kellerablauf schützt sich selbst, angenommene Werte werden genannt", () => {
  const { schema } = S.schemaAusProjekt(haus("wc", "kanal", ["fettabscheider"]).p), h = S.schemaPruefen(schema);
  assert.ok(h.some((x) => x.art === "abscheider" && /WC/.test(x.text))); assert.ok(h.some((x) => x.art === "nenngroesse"));
  const kueche = S.schemaPruefen(S.schemaAusProjekt(haus("gewerbespuele", "kanal", ["fettabscheider"]).p).schema);
  assert.ok(!kueche.some((x) => x.art === "abscheider")); assert.ok(kueche.some((x) => x.art === "annahme" && /Gewerbespüle/.test(x.text)));
  const keller = (art) => { const p = haus(art, "kanal").p; p.geschosse[0].z = -2.5; return S.schemaPruefen(S.schemaAusProjekt(p).schema).map((x) => x.text).join(" "); };
  assert.match(keller("bodenablauf100"), /ohne Schutz/); assert.doesNotMatch(keller("kellerablauf"), /ohne Schutz/);
});

test("Belüftungsventil auf der Leitung zählt als Belüftung", () => {
  const f = (m) => abwasserAusNetz(haus("wc", "kanal", m).p).teile.some((t) => t.belueftet);
  assert.equal(f([]), false); assert.equal(f(["belueftungsventil"]), true);
});

test("Einbauteile stehen im Schema in Fließrichtung, egal wie herum die Leitung gezeichnet ist", () => {
  for (const drehen of [false, true]) {
    const { p } = haus("spuele", "kanal"), l = p.elemente.find((e) => e.typ === "leitung"), g = p.geschosse[0].id;
    if (drehen) l.punkte.reverse();
    for (const [art, x] of [["probenahme", 10], ["schlammfang", 3], ["fettabscheider", 6]]) p.elemente.push(neuesElement("gegenstand", { geschoss: g, art, p: [x, -3] }));
    assert.deepEqual(S.schemaAusProjekt(p).schema.teile[0].leitung.einbau, ["schlammfang", "fettabscheider", "probenahme"]);
  }
});

test("Schnitt und IFC: jeder neue Gegenstand hat eine Höhe und eine eigene IFC-Klasse", () => {
  const p = neuesProjekt("IFC"), neu = Object.keys(NEU).filter((a) => a !== "neutralisation"); // dafür gibt es in IFC keine Klasse
  for (const [i, art] of neu.entries()) { const [a, b] = HOEHEN[art]; assert.ok(Number.isFinite(a) && b > a && b < 2.3, art); p.elemente.push(neuesElement("gegenstand", { geschoss: p.geschosse[0].id, art, p: [i * 3, 0] })); }
  const { text, zahl } = projektIfc(p);
  assert.equal(zahl.gegenstaende, neu.length); assert.ok(!/BUILDINGELEMENTPROXY/.test(text)); assert.ok(!/NaN|undefined/.test(text));
});
