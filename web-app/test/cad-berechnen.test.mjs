// TGA-CAD: gezeichnetes Musterhaus durchrechnen (Zeichnung → Netz → Dimensionen → zurück in die Zeichnung)
import test from "node:test";
import assert from "node:assert/strict";
import { gruppiert } from "../public/cad/berechnen.js";
import { berechne, eintragen, wertVon, raeumeZuordnen, heizlastLesen, liegtAussen, lageUnten } from "../public/cad/rechnen/netz-cad.js";
import { WERTE_STANDARD, werteMischen } from "../public/cad/rechnen/werte.js";
import { netz, dnBei, neuesElement, neuesProjekt, anschluesse } from "../public/cad/modell.js";
import * as hf from "../src/heizlast/heizflaechen.js";
import { musterhaus } from "./hilfe/cad-musterhaus.mjs";

const el = (p, id) => p.elemente.find((e) => e.id === id);
const an = (erg, id, nr = 0) => { const l = erg.netze.flatMap(([n, e]) => n.kanten.filter((k) => k.el === id).map((k) => e[k.id])); return l[nr]; };
const texte = (x) => x.meldungen.map((m) => m.text).join("|");

test("Musterhaus: jede Teilstrecke bekommt Dimension und Rechenweg, ohne Fehler", () => {
  const r = berechne(musterhaus(), { hf });
  for (const g of ["abwasser", "trinkwasser", "heizung"]) {
    assert.deepEqual(r[g].meldungen.filter((m) => m.stufe === "fehler"), [], g);
    for (const [n, e] of r[g].netze) for (const k of n.kanten) if (k.medium !== "mw") { assert.ok(e[k.id] && e[k.id].dn > 0, `${g} ${k.el}`); assert.ok(e[k.id].rechenweg.length, k.el); }
  }
  // Bad: WC, Waschtisch, Dusche = 3,1 l/s; mit Küche 3,9 l/s
  assert.equal(an(r.abwasser, "sw_o").art, "fallstrang"); assert.ok(Math.abs(an(r.abwasser, "sw_o").summeDu - 3.1) < 1e-9);
  assert.equal(an(r.abwasser, "sw_wc").dn, 90); assert.ok(Math.abs(Math.max(...["sw_grund"].flatMap((i) => [an(r.abwasser, i, 0).summeDu, an(r.abwasser, i, 1).summeDu])) - 3.9) < 1e-9);
  // Hausanschluss: kalt 0,42 + warm über den Speicher 0,29 l/s
  assert.ok(Math.abs(an(r.trinkwasser, "twk_eg", 0).summe - 0.71) < 1e-9); assert.ok(r.trinkwasser.kritisch.reserve > 0);
});
test("Musterhaus: Heizung nimmt die Raumheizlast, Vorlauf und Rücklauf passen zusammen", () => {
  const r = berechne(musterhaus(), { hf }), k = r.heizung.koerper.find((x) => x.el === "hk_ku");
  assert.equal(k.phi, 700); assert.equal(k.ok, true); assert.equal(r.heizung.abnehmer.length, 4);
  assert.ok(Math.abs(an(r.heizung, "hvl_hk_ku").durchfluss - 700 / 11.63) < 0.01);
  assert.equal(an(r.heizung, "hvl_haupt").rohr, an(r.heizung, "hrl_haupt").rohr);
  const wo = r.fbh.raeume.find((x) => x.name === "Wohnen"); assert.ok(wo.ok); assert.ok(Math.abs(wo.leistung - 1100) < 1);
});
test("Eintragen: Dimensionen stehen in der Zeichnung, von Hand festgelegte bleiben", () => {
  const p = musterhaus(); el(p, "sw_wt").dnFest = true; el(p, "sw_wt").dn = 50;
  const r = berechne(p, { hf }), n = eintragen(p, r);
  assert.ok(n > 40); assert.equal(dnBei(el(p, "sw_wt"), 0.05), 50); assert.equal(dnBei(el(p, "sw_wc"), 0.05), 90);
  assert.equal(el(p, "sw_o").dnBerechnet, 90); assert.equal(el(p, "sw_u").dnBerechnet, 90);
  assert.equal(el(p, "r_wo").heizflaeche.berechnet.kreise, 2); assert.equal(netz(p, { medien: ["sw"] }).kanten.find((k) => k.el === "sw_wc").dn, 90);
  assert.doesNotThrow(() => JSON.stringify(p));
});
test("Eingabefehler: verständlich und mit Verweis auf das Element", () => {
  const p = musterhaus(); p.elemente = p.elemente.filter((e) => !["sw_wc", "twk_wt", "ha", "hvl_hk_ku"].includes(e.id));
  el(p, "r_sc").heizlast = null; el(p, "r_wo").heizlast = null;
  const r = berechne(p, { hf });
  assert.match(texte(r.abwasser), /WC ist nicht an eine Abwasserleitung angeschlossen/); assert.equal(r.abwasser.meldungen.find((m) => /WC/.test(m.text)).el, "wc");
  assert.match(texte(r.trinkwasser), /Waschtisch hat keinen Anschluss an Kaltwasser/); assert.match(texte(r.trinkwasser), /Hausanschluss/);
  assert.match(texte(r.heizung), /Heizkörper \(Küche\) hat keinen Vorlauf/); assert.match(texte(r.heizung), /Heizkörper \(Schlafen\): Die Heizlast des Raums fehlt/);
  assert.match(texte(r.fbh), /Wohnen: Heizlast fehlt/);
  assert.equal(r.heizung.meldungen.filter((m) => /Schlafen/.test(m.text)).length, 1);
});
test("Litermenge am Gegenstand: Hand vor Werte-Datei vor Katalog", () => {
  const wt = neuesElement("gegenstand", { art: "waschtisch", p: [0, 0] });
  assert.equal(wertVon(wt, "vr_k", WERTE_STANDARD), 0.07);
  assert.equal(wertVon(wt, "vr_k", werteMischen({ gegenstaende: { waschtisch: { kalt: 0.1 } } })), 0.1);
  wt.werte.vr_k = 0.2; assert.equal(wertVon(wt, "vr_k", werteMischen({ gegenstaende: { waschtisch: { kalt: 0.1 } } })), 0.2);
});
test("Leeres Projekt und zu kleiner Heizkörper", () => {
  const leer = musterhaus(); leer.elemente = []; const r = berechne(leer);
  for (const g of ["abwasser", "trinkwasser", "heizung", "fbh"]) { assert.equal(r[g].meldungen.length, 1, g); assert.equal(r[g].meldungen[0].stufe, "info"); }
  const p = musterhaus(); el(p, "hk_ku").breite = 0.5; assert.match(texte(berechne(p, { hf }).heizung), /Küche\) schafft bei 55\/45 °C nur \d+ W, gebraucht werden 700 W. Passen würde Typ/);
});
test("Räume aus dem Heizlast-Projekt zuordnen: Name und Geschoss, sonst eindeutiger Name", () => {
  const p = musterhaus(), z = raeumeZuordnen(p, [{ id: "1", name: "Bad", geschoss: "OG", heizlast: 600 }, { id: "2", name: "wohnen", geschoss: "", heizlast: 1000 }, { id: "3", name: "Kind", geschoss: "OG" }]);
  assert.deepEqual(z.zu.map((x) => x.raum.id).sort(), ["r_ba", "r_wo"]); assert.equal(z.uebrig.length, 1); assert.equal(z.offen.length, 3);
});
test("Musterhaus mit Zirkulation: Umlauf gefunden, Stichleitung zählt für die 3 Liter nur ab dem Anschluss", () => {
  const p = musterhaus(), vor = berechne(p, { hf }).trinkwasser.stellen.find((s) => s.el === "du" && s.art === "warm").liter, rein = (typ, id, geschoss, f) => p.elemente.push(neuesElement(typ, { id, geschoss, ...f }));
  // Rücklauf vom Ende der Verteilung im Bad (x = 9,6; y = 0,5) zum Speicher
  rein("leitung", "z_og", "og", { medium: "twz", punkte: [[9.6, 0.5], [9.4, 0.5], [9.4, 4]] }); rein("strang", "z_o", "og", { medium: "twz", strang: "Zirk 1", p: [9.4, 4], pfeil: "start_ab" }); rein("strang", "z_u", "eg", { medium: "twz", strang: "Zirk 1", p: [9.4, 4], pfeil: "ende_von_oben" });
  rein("leitung", "z_eg", "eg", { medium: "twz", punkte: [[9.4, 4], [9.4, 7.855], [7.6, 7.855]] });
  const t = berechne(p, { hf }).trinkwasser;
  assert.deepEqual(t.meldungen.filter((m) => m.stufe !== "info"), []);
  assert.ok(t.zirkulation.pumpe.lh > 20 && t.zirkulation.pumpe.lh < 120, String(t.zirkulation.pumpe.lh)); assert.equal(an(t, "z_eg").di, 12);
  const nach = t.stellen.find((s) => s.el === "du" && s.art === "warm").liter; assert.ok(nach < vor / 3, `${nach} statt ${vor}`);
  eintragen(p, { trinkwasser: t }, ["trinkwasser"]); assert.equal(dnBei(el(p, "z_og"), 1), 12);
  el(p, "z_og").punkte[0] = [9.45, 0.7]; assert.match(texte(berechne(p, { hf }).trinkwasser), /Zirkulation ist nicht mit der Warmwasserleitung verbunden/);
});
test("Musterhaus mit Dachablauf: Fläche nötig, dann Mischwasser im Kanal", () => {
  const p = musterhaus(), rein = (typ, id, geschoss, f) => p.elemente.push(neuesElement(typ, { id, geschoss, ...f }));
  rein("gegenstand", "da", "og", { art: "dachablauf", p: [5, -2] }); rein("strang", "ro", "og", { medium: "rw", strang: "RW 1", p: [5, -3], pfeil: "start_ab" }); rein("strang", "ru", "eg", { medium: "rw", strang: "RW 1", p: [5, -3], pfeil: "ende_von_oben" });
  rein("leitung", "r1", "og", { medium: "rw", punkte: [[5, -2], [5, -3]] }); rein("leitung", "r2", "eg", { medium: "rw", punkte: [[5, -3], [5, -4], [6.5, -4]] });
  assert.match(texte(berechne(p).abwasser), /Dachablauf: Bitte die angeschlossene Fläche/);
  assert.doesNotMatch(texte(berechne(p).abwasser), /kein Abwasser angeschlossen/);
  el(p, "da").werte.flaeche = 120; p.einstellungen.berechnung = { regen_r: 335, regen_r_not: 600 };
  const a = berechne(p).abwasser; assert.deepEqual(a.meldungen, []);
  assert.ok(Math.abs(an(a, "ro").regen - 4.02) < 1e-9); assert.equal(an(a, "ro").dn, 100); assert.equal(an(a, "r2").dn, 100);
  assert.ok(Math.abs(a.regen.not - 3.18) < 1e-9);
});
test("Fest eingetragene Leistung am Heizkörper gilt vor der Raumheizlast und wird gekennzeichnet", () => {
  const p = musterhaus(), hk = p.elemente.find((e) => e.art === "heizkoerper"), k = () => berechne(p, { hf }).heizung.koerper.find((x) => x.el === hk.id);
  assert.equal(k().hand, false); const raum = k().phi; hk.werte = { ...hk.werte, leistung: 432 };
  assert.equal(k().phi, 432); assert.equal(k().hand, true); hk.werte.leistung = null; assert.equal(k().phi, raum);
});

test("Heizlast übernehmen: unvollständig gerechnete Räume sind gesperrt, Lücken werden benannt", async () => {
  const { berechne: heizlast } = await import("../src/heizlast/rechnen.js");
  const wand = (u) => [{ typ: "aussenwand", bezeichnung: "Außenwand", laenge: 4, hoehe: 2.5, u, gegen: "aussen" }];
  const haus = (te, u) => ({ gebaeude: { theta_e: te }, raeume: [{ id: "a", name: "Wohnen", geschoss: "EG", flaeche: 19, hoehe: 2.5, theta_int: 20, bauteile: wand(u) }, { id: "b", name: "Küche", geschoss: "EG", flaeche: 10, hoehe: 2.5, theta_int: 20, bauteile: wand(0.3) }] });
  const lies = (te, u) => { const r = heizlastLesen(heizlast(haus(te, u))); return [r.raeume.map((x) => x.gesperrt), r.luecken]; };
  assert.deepEqual(lies(-10, 0.3), [[false, false], []]);
  assert.deepEqual(lies(-10, null), [[true, false], ["U-Werte fehlen für Außenwand"]]);
  assert.deepEqual(lies(null, null), [[true, true], ["Außentemperatur fehlt", "U-Werte fehlen für Außenwand"]]);
  const leer = haus(-10, 0.3); leer.raeume[1].bauteile = []; const l = heizlastLesen(heizlast(leer));
  assert.deepEqual([l.raeume.map((x) => x.gesperrt), l.luecken], [[false, true], ["Küche: Wände, Fenster und Decken fehlen"]]);
  assert.deepEqual(heizlastLesen(null), { raeume: [], luecken: [] });
});
test("Heizlast zuordnen: zwei Wohnungen je Geschoss mit gleichen Raumnamen", () => {
  const raum = (id, name) => ({ id, typ: "raum", geschoss: "eg", name }), p = { geschosse: [{ id: "eg", name: "Erdgeschoss", kurz: "EG" }], elemente: [raum("a", "Bad"), raum("b", "Küche"), raum("c", "Bad")] };
  const z = raeumeZuordnen(p, [["1", "Bad (2)"], ["2", "Bad"], ["3", "Küche"]].map(([id, name]) => ({ id, name, geschoss: "Erdgeschoss" })));
  assert.deepEqual(z.zu.map((x) => [x.raum.id, x.quelle.id]).sort(), [["a", "2"], ["b", "3"], ["c", "1"]]);
  assert.equal(z.offen.length + z.uebrig.length, 0);
});
test("Gleiche Meldung an vielen Stellen wird zusammengefasst, Fehler stehen oben", () => {
  const z = (n) => ({ stufe: "warnung", text: `Waschtisch (Bad ${n}): ${n},5 l Wasser, Zirkulation nötig.` }), g = gruppiert([z(1), z(2), z(3), { stufe: "fehler", text: "Kein Kanal." }, { stufe: "warnung", text: "WC: zu lang" }]);
  assert.deepEqual(g.map((x) => x.length), [1, 3, 1]); assert.equal(g[0][0].stufe, "fehler");
});
test("Lage aus der Zeichnung: Leitung außerhalb des Hauses erkannt", () => {
  const p = musterhaus(), raeume = p.elemente.filter((e) => e.typ === "raum"), l = (punkte) => neuesElement("leitung", { id: "x", geschoss: "eg", medium: "sw", punkte }), k = { s0: 0, s1: 99 };
  assert.equal(liegtAussen(raeume, l([[1, 1], [5, 1]]), k), false); assert.equal(liegtAussen(raeume, l([[1, -2], [5, -2]]), k), true);
  assert.equal(liegtAussen(raeume, l([[6.5, 1], [6.5, -4]]), k), "teilweise"); assert.equal(liegtAussen([], l([[1, -2], [5, -2]]), k), false);
  // Räume anderer Geschosse zählen mit: Grundleitung unter dem Haus ist innen
  assert.equal(liegtAussen(raeume.filter((r) => r.geschoss === "eg"), l([[1, 1], [5, 1]]), k), false);
});
test("Lage aus der Zeichnung: was liegt unter der Fußbodenheizung", () => {
  const p = musterhaus(), wo = el(p, "r_wo"), ba = el(p, "r_ba"), ku = el(p, "r_ku");
  assert.equal(lageUnten(p, wo).unten, "erdreich"); assert.equal(lageUnten(p, ba).unten, "beheizt");
  ku.temperatur = 12; assert.deepEqual([lageUnten(p, ba).unten, lageUnten(p, ba).temp], ["unbeheizt", 12]);
  delete ku.temperatur; ku.heizlast = null; ku.name = "Keller"; assert.equal(lageUnten(p, ba).unten, "unbeheizt");
  const r = berechne(p, { hf }).fbh.raeume; assert.equal(r.find((x) => x.name === "Bad").unten, "unbeheizt"); assert.equal(r.find((x) => x.name === "Wohnen").daemmung, 1.25);
  ba.heizflaeche.unten = "aussenluft"; assert.equal(berechne(p, { hf }).fbh.raeume.find((x) => x.name === "Bad").daemmung, 2);
  delete ba.heizflaeche.unten; p.elemente = p.elemente.filter((e) => e !== ku);
  assert.equal(lageUnten(p, ba).unten, "erdreich"); assert.match(berechne(p, { hf }).fbh.meldungen.map((m) => m.text).join(), /Im Geschoss darunter liegt hier kein Raum/);
});
test("Gezeichnete Fallleitung mit seitlichem Versatz: Meldung zeigt auf die Leitung", () => {
  const bau = (mitWt) => {
    const p = neuesProjekt("Versatz"), rein = (typ, id, geschoss, f) => { const e = neuesElement(typ, { id, geschoss, ...f }); p.elemente.push(e); return e; };
    p.geschosse = [0, 1, 2, 3, 4, 5].map((i) => ({ id: "g" + i, name: "Geschoss " + i, kurz: "G" + i, z: i * 3, hoehe: 3 }));
    const wc = rein("gegenstand", "wc", "g5", { art: "wc", p: [0.5, 1] }), q = anschluesse(wc, p.massstab).find((a) => a.id === "sw").p; rein("leitung", "an", "g5", { medium: "sw", punkte: [[q[0], q[1]], [0, 0]] });
    for (let i = 5; i >= 1; i--) rein("strang", "o" + i, "g" + i, { medium: "sw", strang: "SW 1", p: [0, 0], pfeil: i === 5 ? "ab_lueftung" : i === 1 ? "ende_von_oben" : "durch_ab" });
    rein("leitung", "vz", "g1", { medium: "sw", punkte: [[0, 0], [3, 0]] });
    rein("strang", "u1", "g1", { medium: "sw", strang: "SW 2", p: [3, 0], pfeil: "start_ab" }); rein("strang", "u0", "g0", { medium: "sw", strang: "SW 2", p: [3, 0], pfeil: "ende_von_oben" });
    const ka = rein("gegenstand", "ka", "g0", { art: "kanal", p: [3, -6] }), k = anschluesse(ka, p.massstab)[0].p; rein("leitung", "gr", "g0", { medium: "sw", gefaelle: 2, punkte: [[3, 0], [k[0], k[1]]] });
    if (mitWt) { const w = rein("gegenstand", "wt", "g1", { art: "waschtisch", p: [0.4, 1] }), a = anschluesse(w, p.massstab).find((x) => x.id === "sw").p; rein("leitung", "wa", "g1", { medium: "sw", punkte: [[a[0], a[1]], [a[0], 0]] }); }
    return berechne(p, { hf });
  };
  assert.doesNotMatch(texte(bau(false).abwasser), /Bogen|versetzt/); assert.match(an(bau(false).abwasser, "vz").rechenweg.join(), /läuft 3,0 m versetzt weiter, darüber liegen 12,0 m Fallleitung/);
  const m = bau(true).abwasser.meldungen.find((x) => /zu nah am Bogen/.test(x.text)); assert.match(m.text, /weniger als 1,0 m nach dem oberen Bogen/); assert.equal(m.el, "vz");
});
test("Senkrechte Anschlussleitung: Gegenstand genau über der Leitung wird mitgerechnet", () => {
  const gerade = berechne(musterhaus(), { hf });
  const bau = (dreh) => {
    const p = musterhaus(), ort = (id, m) => anschluesse(el(p, id), p.massstab).find((x) => x.medium === m).p, senk = (id, a, z) => { const q = [[a[0], a[1], a[2]], [a[0], a[1], z]]; el(p, id).punkte = dreh ? q.reverse() : q; };
    // Schmutzwasser: Die Sammelleitung läuft in der Decke genau unter dem Waschtisch durch
    const w = ort("wt", "sw"), [x0] = el(p, "sw_sammel").punkte[0], z = -0.2;
    el(p, "sw_sammel").punkte = [[x0, -0.1, z], [8.5, -0.1, z], [w[0], w[1], z], [7.5, -0.1, z], [6.5, -0.1, z]]; senk("sw_wt", w, z);
    // Kaltwasser: Die Leitung endet genau unter dem Anschluss des WC
    const c = ort("wc", "twk"), l = el(p, "twk_og"); l.punkte = [[9.8, 4, 0.1], [9.8, 0.3, 0.1], [c[0] + 0.3, 0.3, 0.1], [c[0], c[1], 0.1]]; senk("twk_wc", c, 0.1);
    return { p, w, c };
  };
  for (const dreh of [false, true]) {
    const { p, w, c } = bau(dreh), n = netz(p);
    for (const [id, l] of [["sw_wt", w[2] + 0.2], ["twk_wc", c[2] - 0.1]]) {
      const k = n.kanten.filter((x) => x.el === id); assert.equal(k.length, 1, id);
      assert.ok(Math.abs(k[0].laenge - l) < 0.001, `${id}: ${k[0].laenge} statt ${l}`); assert.ok(k[0].s1 > k[0].s0);
    }
    assert.deepEqual(n.offen.map((k) => k.p.slice(0, 2)), netz(musterhaus()).offen.map((k) => k.p.slice(0, 2)), "keine neuen offenen Enden");
    const r = berechne(p, { hf }); eintragen(p, r);
    for (const id of ["sw_wt", "twk_wc"]) { assert.ok(el(p, id).dn > 0 && el(p, id).abschnitte.length === 1, id); }
    assert.equal(an(r.abwasser, "sw_wt").summeDu, an(gerade.abwasser, "sw_wt").summeDu); assert.equal(an(r.abwasser, "sw_o").summeDu, an(gerade.abwasser, "sw_o").summeDu);
    assert.equal(an(r.trinkwasser, "twk_wc").summe, an(gerade.trinkwasser, "twk_wc").summe); assert.equal(an(r.trinkwasser, "twk_eg", 0).summe, an(gerade.trinkwasser, "twk_eg", 0).summe);
    const wt = r.abwasser.netze.flatMap(([g]) => g.kanten).find((k) => k.el === "sw_wt"); assert.ok(Math.abs(wt.laenge - (w[2] + 0.2)) < 0.001, "Länge zählt einmal");
  }
});
test("Senkrechte Anschlussleitung: Gegenstand genau über dem Strang", () => {
  const p = musterhaus(), a = anschluesse(el(p, "wt"), p.massstab).find((x) => x.medium === "sw").p;
  p.elemente = p.elemente.filter((e) => !["sw_du", "sw_wc", "sw_sammel", "du", "wc"].includes(e.id));
  for (const id of ["sw_o", "sw_u"]) el(p, id).p = [a[0], a[1]];
  el(p, "sw_wt").punkte = [[...a], [a[0], a[1], 0]]; el(p, "sw_grund").punkte = [[a[0], a[1]], [6.5, -1], [6.5, -4]];
  const r = berechne(p, { hf }); assert.ok(an(r.abwasser, "sw_wt").dn > 0); assert.equal(an(r.abwasser, "sw_o").summeDu, an(r.abwasser, "sw_wt").summeDu);
});
