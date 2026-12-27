import { test } from "node:test";
import assert from "node:assert/strict";
import { KATALOG } from "../public/cad/katalog.js";
import { ANSCHLUSSARTEN, HEIZKOERPER, PLATTEN, bauteilText, eintrag, hoeheVon, leistungBei, lieferbar, normleistung } from "../public/cad/bauteile.js";
import { eigenschaften, heizkoerperStand, setzen, typAendern, typAnlegen, typAnwenden, typLoeschen, typVorlage, typen, typenUebernehmen, vorschlagUebernehmen } from "../public/cad/eigenschaften.js";
import { anschluesse, hindernis, neuesElement, neuesProjekt, netz, pruefen } from "../public/cad/modell.js";
import { beispielProjekt } from "../public/cad/beispiel.js";
import { berechne } from "../public/cad/rechnen/netz-cad.js";
import { leistungen } from "../public/cad/mengen.js";
import { materialliste } from "../public/cad/material.js";
import { projektIfc } from "../public/cad/ifc-tga.js";
import { dxfProjekt } from "../public/cad/ausgabe.js";
import { szene } from "../public/cad/szene.js";

const hk = (f = {}) => neuesElement("gegenstand", { id: "hk", geschoss: "eg", art: "heizkoerper", p: [2, 0], ...f });
const haus = (...l) => { const p = neuesProjekt("Test"); p.elemente.push(neuesElement("raum", { id: "r", geschoss: "eg", name: "Wohnen", temperatur: 20, heizlast: 900, umriss: [[0, 0], [5, 0], [5, 4], [0, 4]] }), ...l); return p; };
const el = (p, id) => p.elemente.find((e) => e.id === id), wert = (x, key) => x.gruppen.flatMap((g) => g.felder).find((f) => f.key === key);

test("Leistung: Tabellenwert je Typ und Höhe, dazwischen gerechnet und als ungeprüft gekennzeichnet", () => {
  const w = (typ, hoehe, breite) => normleistung(hk({ breite, werte: { typ, hoehe } }));
  assert.deepEqual([w("22", 0.6, 1).watt, w("22", 0.6, 1).n, w("22", 0.6, 1).geprueft], [1688, 1.3112, true]);
  assert.equal(w("10", 0.3, 1).watt, 340); assert.equal(w("33", 0.9, 2).watt, 6644); assert.equal(w("11", 0.5, 0.4).watt, 341);
  const zw = w("22", 0.55, 1); assert.equal(zw.watt, Math.round((1456 + 1688) / 2)); assert.equal(zw.geprueft, false); assert.match(zw.hinweis, /zwischen zwei/);
  assert.equal(w("20", 0.6, 1).geprueft, false); assert.match(w("20", 0.6, 1).hinweis, /keine Herstellertabelle/); assert.equal(w("22", 0.2, 1).geprueft, false);
  const vonHand = normleistung(hk({ werte: { norm: 1234, exponent: 1.25 } })); assert.deepEqual([vonHand.watt, vonHand.n, vonHand.hand], [1234, 1.25, true]);
  const r = normleistung(neuesElement("gegenstand", { art: "roehrenheizkoerper", breite: 0.9, werte: { hoehe: 0.6, saeulen: 3 } })); assert.deepEqual([r.watt, r.n], [20 * 63, 1.36]);
  const b = normleistung(neuesElement("gegenstand", { art: "badheizkoerper", breite: 0.6, werte: { hoehe: 1.807 } })); assert.deepEqual([b.watt, b.geprueft], [1032, true]);
  assert.equal(normleistung(neuesElement("gegenstand", { art: "wc" })), null);
  assert.ok(Math.abs(leistungBei({ watt: 1000, n: 1.3 }, 75, 65, 20) - 1000) < 1e-9); assert.ok(Math.abs(leistungBei({ watt: 1000, n: 1.3 }, 55, 45, 20) - 509) < 2); assert.equal(leistungBei({ watt: 1000, n: 1.3 }, 20, 18, 20), 0);
});
test("Jeder Heizkörper in jeder Größe und Anschlussart: Maße stimmen, zwei Anschlüsse außerhalb des Geräts", () => {
  for (const art of HEIZKOERPER) { const L = lieferbar(art);
    for (const typ of L.typen || L.saeulen || [""]) for (const hoehe of L.hoehen) for (const breite of L.breiten.filter((_, i) => i % 5 === 0)) for (const anschlussart of Object.keys(ANSCHLUSSARTEN)) for (const spiegel of [false, true]) {
      const e = neuesElement("gegenstand", { art, geschoss: "eg", p: [0, 0], breite, spiegel, werte: { typ, saeulen: typ, hoehe, anschlussart } }), k = eintrag(e), an = anschluesse(e), [z0, z1] = hoeheVon(e), H = hindernis(e), x = H.map((q) => q[0]), y = H.map((q) => q[1]), wo = `${art} ${typ} ${hoehe} ${breite} ${anschlussart}`;
      assert.ok(Math.abs(k.breite - breite) < 1e-6 && Math.abs(z1 - z0 - hoehe) < 1e-6, wo); assert.ok(k.ab >= 0.029, wo + " Wandabstand");
      assert.deepEqual(an.map((a) => a.medium).sort(), ["hrl", "hvl"], wo);
      for (const a of an) { assert.equal(a.stutzen.length, 1, wo); assert.ok(!(a.p[0] > Math.min(...x) && a.p[0] < Math.max(...x) && a.p[1] > Math.min(...y) && a.p[1] < Math.max(...y)), wo); assert.ok(a.p[2] > z0 && a.p[2] < z1, wo + " Höhe"); }
      assert.ok(Math.hypot(an[0].p[0] - an[1].p[0], an[0].p[1] - an[1].p[1]) > 0.07, wo);
      for (const q of k.koerper) assert.ok(q.slice(1).every(Number.isFinite), wo);
    } }
  assert.equal(new Set(Object.keys(PLATTEN).map((typ) => JSON.stringify([eintrag(hk({ werte: { typ } })).zeichen, eintrag(hk({ werte: { typ } })).koerper]))).size, 6, "jeder Typ sieht anders aus");
});
test("Alte Zeichnungen: Anschlüsse eines unveränderten Heizkörpers bleiben genau an ihrer Stelle", () => {
  for (const [art, b] of [["heizkoerper", 1.4], ["badheizkoerper", 0.6]]) { const an = anschluesse(neuesElement("gegenstand", { art, p: [0, 0], breite: b })); assert.deepEqual(an.map((a) => a.p), [[Math.round((b / 2 + 0.08) * 1e4) / 1e4, 0.18, 0.15], [Math.round((b / 2 + 0.16) * 1e4) / 1e4, 0.1, 0.15]]); }
  assert.equal(eintrag({ art: "wc" }), KATALOG.wc); assert.equal(eintrag({ art: "spuele", breite: 1.2 }).breite, eintrag({ art: "spuele", breite: 1.2 }).streckbar ? KATALOG.spuele.breite : 1.2);
});
test("Eigenschaften: Heizkörper zeigt Typ, Maße, Leistung und Bedarf; zu klein wird gemeldet und lässt sich mit einem Klick beheben", () => {
  const p = haus(hk({ breite: 0.6 })), x = eigenschaften(p, ["hk"]);
  assert.equal(x.titel, "Heizkörper"); assert.match(x.unter, /Typ 22, 600 × 600 mm/); assert.equal(wert(x, "werte.typ").wert, "22"); assert.equal(wert(x, "werte.norm").wert, 1013);
  assert.match(x.hinweise[0].text, /Zu klein: Es fehlen/); assert.match(wert(x, "bedarf").wert, /^900 W/);
  const text = vorschlagUebernehmen(p, "hk"); assert.match(text, /Typ/); assert.equal(eigenschaften(p, ["hk"]).hinweise.length, 0); assert.ok(heizkoerperStand(p, el(p, "hk")).ok);
  assert.equal(eigenschaften(p, []), null); assert.equal(eigenschaften(p, ["weg"]), null);
});
test("Ändern: Rohre bleiben am Heizkörper, auch bei anderer Länge, Tiefe und Anschlussart", () => {
  const a = anschluesse(hk()), L = (id, medium, q, y) => neuesElement("leitung", { id, geschoss: "eg", medium, punkte: [[q[0], 3 - y], [q[0], q[1]]] }), p = haus(hk(), L("v", "hvl", a[0].p, 0), L("rl", "hrl", a[1].p, 0.1));
  const dran = () => netz(p).knoten.filter((k) => k.an.some((x) => x.el === "hk") && k.grad > 0).length; assert.equal(dran(), 2);
  for (const [k, w] of [["breite", 1.6], ["werte.typ", "33"], ["werte.hoehe", 0.9], ["werte.anschlussart", "wechselseitig"], ["werte.wandabstand", 0.04], ["werte.anschlussart", "mitte"], ["spiegel", true], ["werte.anschlussart", "ventil"], ["art", "roehrenheizkoerper"], ["glieder", 10], ["art", "badheizkoerper"], ["art", "heizkoerper"]]) { const r = setzen(p, ["hk"], k, w); assert.equal(dran(), 2, `${k} = ${w}`); assert.ok(r.geaendert === 1 || k === "spiegel", k); }
  const q = pruefen(JSON.parse(JSON.stringify(p))); assert.deepEqual(q.probleme, []); assert.equal(el(q.projekt, "hk").art, "heizkoerper");
});
test("Falsche Eingaben werden verständlich abgelehnt und ändern nichts", () => {
  const p = haus(hk()), vor = JSON.stringify(p);
  assert.throws(() => setzen(p, ["hk"], "breite", 60), /Baulänge: Erlaubt sind 200 bis 6000 mm/); assert.throws(() => setzen(p, ["hk"], "breite", "breit"), /Bitte eine Zahl/); assert.throws(() => setzen(p, ["hk"], "werte.typ", "44"), /gibt es hier nicht/); assert.throws(() => setzen(p, ["hk"], "kann", 5), /berechnet/); assert.throws(() => setzen(p, ["weg"], "breite", 1), /gibt es nicht mehr/);
  assert.equal(JSON.stringify(p), vor);
});
test("Mehrere auf einmal: gemeinsame Felder, unterschiedliche Werte gekennzeichnet, Änderung gilt für alle", () => {
  const p = haus(hk(), hk({ id: "h2", p: [4, 0], breite: 0.6 })), x = eigenschaften(p, ["hk", "h2"]);
  assert.equal(x.titel, "2 × Heizkörper"); assert.equal(wert(x, "breite").verschieden, true); assert.equal(wert(x, "werte.typ").wert, "22"); assert.equal(wert(x, "kann"), undefined);
  assert.equal(setzen(p, ["hk", "h2"], "werte.typ", "11").geaendert, 2); assert.equal(el(p, "h2").werte.typ, "11");
  const gemischt = eigenschaften(haus(hk(), neuesElement("leitung", { id: "l", geschoss: "eg", medium: "twk", punkte: [[0, 0], [1, 0]] })), ["hk", "l"]); assert.equal(gemischt.titel, "2 Teile"); assert.ok(wert(gemischt, "merkmal:Hersteller"));
});
test("Rohr: Nennweite von Hand und zurück, Rohrart, Höhe an Punkten, freie Angaben", () => {
  const p = haus(neuesElement("leitung", { id: "l", geschoss: "eg", medium: "twk", punkte: [[1, 1, 0.3], [3, 1, 0.3], [3, 1, 1.1]] })), g = () => eigenschaften(p, ["l"]);
  assert.equal(g().titel, "Trinkwasser kalt"); assert.equal(wert(g(), "laenge").wert, "2,80 m"); assert.equal(wert(g(), "z").wert, 0.3); assert.match(wert(g(), "erg").wert, /Noch nicht berechnet/);
  setzen(p, ["l"], "dn", 25); assert.deepEqual([el(p, "l").dn, el(p, "l").dnFest], [25, true]); setzen(p, ["l"], "dn", 0); assert.equal(el(p, "l").dnFest, undefined);
  setzen(p, ["l"], "z", 0.5); assert.deepEqual(el(p, "l").punkte.map((q) => q[2]), [0.5, 0.5, 1.1]); setzen(p, ["l"], "rohrart", "edelstahl"); assert.equal(el(p, "l").rohrart, "edelstahl");
  setzen(p, ["l"], "merkmal:Druckstufe", "PN 10"); setzen(p, ["l"], "merkmal:Farbe", "blau"); assert.deepEqual(el(p, "l").merkmale, [{ name: "Druckstufe", wert: "PN 10" }, { name: "Farbe", wert: "blau" }]); assert.equal(wert(g(), "merkmal:Farbe").eigen, true);
  setzen(p, ["l"], "merkmal:Farbe", ""); setzen(p, ["l"], "merkmal:Druckstufe", ""); assert.equal(el(p, "l").merkmale, undefined);
});
test("Beispielhaus: zu jedem Teil gibt es Eigenschaften, jedes Feld ist benannt", () => {
  const p = beispielProjekt(); for (const e of p.elemente) { const x = eigenschaften(p, [e.id]); assert.ok(x.titel && x.gruppen.length, e.typ); for (const f of x.gruppen.flatMap((g) => g.felder)) { assert.ok(f.key && f.name != null && f.art, e.typ); if (f.art === "wahl" && !f.frei) assert.ok(f.optionen.some(([v]) => v === f.wert), `${e.typ} ${f.key} = ${f.wert}`); } }
});
test("Eigener Typ: anlegen, anwenden, ändern wirkt überall, löschen, in ein anderes Projekt mitnehmen", () => {
  const p = haus(hk(), hk({ id: "h2", p: [4, 0], breite: 0.6, werte: { leistung: 300 } })); setzen(p, ["hk"], "merkmal:Hersteller", "Muster GmbH"); setzen(p, ["hk"], "werte.norm", 1500);
  const id = typAnlegen(p, { name: "Büro groß", von: "hk" }); assert.equal(eigenschaften(p, ["hk"]).bauteil, id); assert.throws(() => typAnlegen(p, { name: "büro groß", von: "hk" }), /gibt es schon/); assert.throws(() => typAnlegen(p, { name: " ", von: "hk" }), /Namen/);
  typAnwenden(p, ["h2"], id); const h2 = el(p, "h2"); assert.deepEqual([h2.breite, h2.werte.norm, h2.werte.leistung, h2.merkmale[0].wert], [undefined, 1500, 300, "Muster GmbH"]);
  assert.deepEqual(typAendern(p, id, { breite: 1.4, werte: { typ: "33", hoehe: 0.5 } }).teile, 2); assert.equal(el(p, "h2").breite, 1.4); assert.equal(el(p, "h2").werte.typ, "33"); assert.equal(el(p, "h2").werte.leistung, 300);
  assert.match(setzen(p, ["h2"], "breite", 1).hinweise[0], /nicht mehr zum Typ/); assert.equal(el(p, "h2").bauteil, undefined);
  const q = neuesProjekt("Zweites"); assert.equal(typenUebernehmen(q, typen(p)), 1); assert.equal(typenUebernehmen(q, typen(p)), 0); const v = neuesElement("gegenstand", { ...typVorlage(typen(q)[0]), geschoss: "eg", p: [0, 0] }); assert.equal(v.typName, "Büro groß"); assert.equal(eintrag(v).breite, 1.4);
  assert.equal(typLoeschen(p, id), 1); assert.equal(typen(p).length, 0); assert.equal(el(p, "hk").breite, 1.4);
});
test("Eigenes Bauteil mit Anschlüssen: Größe, Netz, Prüfen, Listen", () => {
  const p = haus(); const daten = { art: "eigenes", breite: 0.5, tiefe: 0.4, hoehe: 1.2, werte: { kurz: "ENT", anschluesse: [{ medium: "twk", dn: 25, seite: "links", hoehe: 0.9 }, { medium: "twk", dn: 25, seite: "rechts", hoehe: 0.9 }, { medium: "sw", dn: 50, seite: "hinten", hoehe: 0.3, lage: 0.1 }] }, merkmale: [{ name: "Hersteller", wert: "Muster" }, { name: "", wert: "x" }] };
  const id = typAnlegen(p, { name: "Enthärtungsanlage", daten }), e = neuesElement("gegenstand", { ...typVorlage(typen(p)[0]), id: "x", geschoss: "eg", p: [2, 0] }); p.elemente.push(e);
  assert.equal(e.layer, "tw_geraete"); assert.deepEqual(anschluesse(e).map((a) => [a.id, a.p, a.richtung]), [["twk", [1.67, 0.2, 0.9], 180], ["twk_2", [2.33, 0.2, 0.9], 0], ["sw", [2.1, 0, 0.3], 90]]);
  p.elemente.push(neuesElement("leitung", { id: "l", geschoss: "eg", medium: "twk", punkte: [[0.5, 0.2], [1.67, 0.2]] })); assert.ok(netz(p).knoten.some((k) => k.grad && k.an.some((a) => a.el === "x"))); assert.deepEqual(pruefen(JSON.parse(JSON.stringify(p))).probleme, []);
  const r = typAendern(p, id, { breite: 0.8 }); assert.deepEqual(r, { teile: 1, rohre: 1 }); assert.deepEqual(el(p, "l").punkte.at(-1).slice(0, 2), [1.52, 0.2]);
  assert.ok(materialliste(p).gegenstaende.some((g) => /^Enthärtungsanlage, 800 × 400 × 1200 mm, Muster/.test(g.name)));
  assert.throws(() => typAnlegen(p, { name: "A", daten: { art: "eigenes" } }), /Breite/); assert.throws(() => typAnlegen(p, { name: "A", daten: { ...daten, breite: 50 } }), /Erlaubt/); assert.throws(() => typAnlegen(p, { name: "A", daten: { ...daten, werte: { anschluesse: [{ medium: "xx", dn: 15 }] } } }), /Medium/);
  assert.match(setzen(p, ["x"], "hoehe", 1.5).hinweise[0] || "", /Typ/); assert.deepEqual(hoeheVon(el(p, "x")), [0, 1.5]);
});
test("Andere Geräte in anderer Größe: Zeichen, Körper und Anschlüsse wachsen mit", () => {
  const e = { typ: "gegenstand", art: "pufferspeicher", p: [0, 0], werte: {}, breite: 1.4, hoehe: 2.1 }, k = eintrag(e); assert.deepEqual(k.zeichen[0], ["k", 0, 0.7, 0.7]); assert.equal(anschluesse(e)[2].p[0], 0.7); assert.deepEqual(hoeheVon(e), [0, 2.1]);
  for (const art of Object.keys(KATALOG)) { const g = { typ: "gegenstand", art, p: [0, 0], werte: {}, breite: 1.1, tiefe: 0.7, hoehe: 0.9 }, x = eintrag(g); for (const z of x.zeichen) assert.ok(z.flat().every((v) => typeof v !== "number" || Number.isFinite(v)), art); assert.equal(anschluesse(g).length, (KATALOG[art].anschluesse || []).length, art); }
});
test("Berechnung, Mengenliste, IFC und DXF nehmen die gewählten Größen", () => {
  const p = haus(hk({ breite: 0.6 }), hk({ id: "h2", p: [4, 0], breite: 0.6, werte: { typ: "33" }, merkmale: [{ name: "Hersteller", wert: "Muster" }] }));
  const k = berechne(p).heizung.koerper; assert.deepEqual(k.map((x) => x.norm), [1013, 1446]); assert.ok(Math.abs(k[0].phi + k[1].phi - 900) < 1e-6); assert.ok(k[1].phi > k[0].phi);
  const m = JSON.stringify(leistungen(p)); assert.match(m, /Heizkörper, Typ 22, 600 × 600 mm/); assert.match(m, /Heizkörper, Typ 33, 600 × 600 mm, Muster/);
  const ifc = projektIfc(p).text; assert.match(ifc, /Normleistung_W/); assert.match(ifc, /'Hersteller'/); assert.match(ifc, /IFCSPACEHEATER/);
  const dxf = dxfProjekt(p); assert.match(dxf, /TGA_heizkoerper_Typ_22_600x600/); assert.match(dxf, /TGA_heizkoerper_Typ_33_600x600/);
  const t = neuesElement("text", { id: "t", geschoss: "eg", p: [2, 1], bezug: "hk", vorlage: "{name} {typ}" }); p.elemente.push(t); assert.ok(szene(p, "eg").some((x) => x.t === "Heizkörper Typ 22, 600 × 600 mm")); assert.equal(bauteilText(el(p, "h2")), "Heizkörper, Typ 33, 600 × 600 mm, Muster");
});
test("Fenster für Typ und Setzen: nur was dort einen Sinn ergibt; Katalog kennt Alltagswörter", async () => {
  const p = haus(hk()), k = (fuer) => eigenschaften(p, ["hk"], { fuer }).gruppen.flatMap((g) => g.felder.map((f) => f.key)); assert.ok(k("typ").includes("werte.norm")); for (const x of ["bedarf", "spiegel", "name", "drehung"]) assert.ok(!k("typ").includes(x), x); assert.ok(k("setzen").includes("name")); assert.ok(!k("setzen").includes("raum")); assert.deepEqual(eigenschaften(p, ["hk"], { fuer: "typ" }).hinweise, []);
  const { HAEUFIG, SUCHWORTE } = await import("../public/cad/katalog.js"); for (const a of [...HAEUFIG, ...Object.keys(SUCHWORTE)]) assert.ok(KATALOG[a], a); assert.match(SUCHWORTE.waermeerzeuger, /Therme/);
});
