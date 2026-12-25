// TGA-CAD, Rechenkerne: Beispiele gegen unabhängige Quellen und Handrechnung
import test from "node:test";
import assert from "node:assert/strict";
import { teilgefuellt, rohr, dichte, zaehigkeit } from "../public/cad/rechnen/hydraulik.js";
import { abwasserRechnen } from "../public/cad/rechnen/abwasser.js";
import { WERTE_STANDARD, werteMischen, werteFehler, HERKUNFT, QUELLEN, istGeprueft } from "../public/cad/rechnen/werte.js";

const nah = (ist, soll, proz, was = "") => assert.ok(Math.abs(ist - soll) <= Math.abs(soll) * proz / 100, `${was} ${ist} statt ${soll} (±${proz} %)`);
const mit80 = werteMischen({ abwasser: { dn_auswahl: [40, 50, 70, 80, 100, 125, 150, 200] } });
const G = WERTE_STANDARD.gegenstaende;

test("Wasser: Dichte und Zähigkeit", () => {
  nah(dichte(10), 999.7, 0.05); nah(dichte(60), 983.2, 0.05);
  nah(zaehigkeit(20) * 1e6, 1.004, 2); nah(zaehigkeit(60) * 1e6, 0.474, 2);
});

test("Abwasser: Abflussvermögen wie in den Tabellen von Geberit und im SBZ-Beispiel", () => {
  const g = teilgefuellt(101, 1, 0.5); nah(g.q, 2.86, 1); nah(g.v, 0.71, 1);
  // SBZ Monteur: DN 100, halb voll: 1,8 l/s bei 0,5 cm/m und 3,0 l/s bei 1,4 cm/m
  nah(teilgefuellt(96, 0.5, 0.5).q, 1.8, 3); nah(teilgefuellt(96, 1.4, 0.5).q, 3.0, 3);
});

test("Abwasser: Fallleitung im Wohnhaus wie im SBZ-Beispiel (ΣDU 7,6 → 2,0 l/s → DN 80)", () => {
  const bad = [G.bidet, G.wc, G.waschtisch, { ...G.dusche, du: 0.8 }];
  const r = abwasserRechnen([{ id: "f", nach: null, art: "fallstrang", gegenstaende: [...bad, ...bad] }], { k: 0.5, werte: mit80 });
  nah(r.teile.f.summeDu, 7.6, 0.01); nah(r.teile.f.durchfluss, 2.0, 0.01); assert.equal(r.teile.f.dn, 80);
  assert.match(r.teile.f.rechenweg.join(), /√7,6 = 1,38 l\/s, größter Einzelwert 2,0/);
  // Mit der üblichen Auswahl DN 90 statt DN 80
  assert.equal(abwasserRechnen([{ id: "f", nach: null, art: "fallstrang", gegenstaende: [...bad, ...bad] }]).teile.f.dn, 90);
});

test("Abwasser: Einzel- und Sammelanschluss wie im SBZ-Beispiel (Bidet und Waschtisch → DN 40, DN 40, DN 50)", () => {
  const r = abwasserRechnen([
    { id: "b", nach: "s", gegenstaende: [G.bidet], laenge: 1.5, hoehe: 0.3 }, { id: "w", nach: "s", gegenstaende: [G.waschtisch], laenge: 1, boegen: 1, hoehe: 0.5 },
    { id: "s", nach: null, laenge: 2, hoehe: 0.7 }]);
  assert.deepEqual([r.teile.b.dn, r.teile.w.dn, r.teile.s.dn], [40, 40, 50]);
  assert.equal(r.teile.s.art, "sammelanschluss"); assert.deepEqual(r.meldungen, []);
});

test("Abwasser: Sammelleitung wie im SBZ-Beispiel (28,2 → 2,65 l/s, bei 0,7 cm/m DN 125, bei 2,5 cm/m DN 100)", () => {
  const t = (gefaelle) => abwasserRechnen([{ id: "a", nach: "g", art: "fallstrang", du: 24.6, wc: 6, du_max: 2.5 }, { id: "g", nach: null, du: 3.6, wc: 1, gefaelle }], { k: 0.5, werte: mit80 }).teile.g;
  nah(t(0.7).durchfluss, 2.65, 0.5); assert.equal(t(0.7).dn, 125); assert.equal(t(2.5).dn, 100); assert.equal(t(1).art, "grundleitung");
});

test("Abwasser: Fehler verständlich", () => {
  const lang = abwasserRechnen([{ id: "a", nach: null, gegenstaende: [G.waschtisch], laenge: 5.2, boegen: 4 }]);
  assert.match(lang.teile.a.warnung, /Belüftung nötig: 5,2 m lang statt höchstens 4,0 m, 4 Bögen statt höchstens 3/);
  const fest = abwasserRechnen([{ id: "a", nach: null, gegenstaende: [G.wc], laenge: 1, dnFest: 50 }]);
  assert.match(fest.teile.a.warnung, /Festgelegt ist DN 50, nötig wäre DN 90/); assert.equal(fest.teile.a.dn, 50);
  const kreis = abwasserRechnen([{ id: "a", nach: "b" }, { id: "b", nach: "a" }]);
  assert.match(kreis.meldungen[0].text, /im Kreis/);
  assert.match(abwasserRechnen([{ id: "a", nach: null, art: "fallstrang", du: 2000 }]).teile.a.warnung, /mehrere Stränge/);
  // Fünf Küchen: DN 70 reicht hydraulisch, ist aber nicht erlaubt
  assert.equal(abwasserRechnen([{ id: "a", nach: null, art: "fallstrang", gegenstaende: Array(5).fill(G.spuele) }]).teile.a.dn, 90);
});

// --- Trinkwasser -------------------------------------------------------------
import { spitzendurchfluss, einheitSpitze, maassgebend, trinkwasserRechnen } from "../public/cad/rechnen/trinkwasser.js";
import { heizungRechnen, literProStunde } from "../public/cad/rechnen/heizung.js";
import { waermeabgabe, uebertemperatur, fbhRaum, grenzleistung } from "../public/cad/rechnen/fussboden.js";
const TW = WERTE_STANDARD.trinkwasser;
const vr = (g, mehr = {}) => ({ vr: g.kalt, gruppe: g.gruppe, einheit: "Bad", ...mehr });

test("Trinkwasser: Spitzendurchfluss wie bei KSB (75 Wohnungen, 90 l/s → 2,54 l/s) und SHK Profi", () => {
  nah(spitzendurchfluss(90, TW.spitze.wohnen), 2.54, 0.3);
  nah(spitzendurchfluss(0.32, TW.spitze.wohnen), 0.25, 2); nah(spitzendurchfluss(0.38, TW.spitze.wohnen), 0.29, 2);
});
test("Trinkwasser: Nutzungseinheit Bad wie im Beispiel von SHK Profi (0,15 / 0,15 / 0,22 / 0,22 / 0,22 / 0,28)", () => {
  const l = [vr(G.wanne), vr(G.dusche), vr(G.waschtisch), vr(G.waschtisch), vr(G.bidet), vr(G.wc)];
  assert.deepEqual(l.map((_, i) => Math.round(einheitSpitze(l.slice(0, i + 1)) * 100) / 100), [0.15, 0.15, 0.22, 0.22, 0.22, 0.28]);
  // Außenzapfstelle läuft lange und zählt voll dazu
  nah(maassgebend([...l, { vr: 0.3, dauer: true }], TW, "wohnen").q, 0.28 + 0.3, 1);
});
const strang = (laenge, z) => ({ knoten: [{ id: "ha", z: 0 }, { id: "x", z }, { id: "wt", name: "Waschtisch", vr: 0.07, p: 1, z, einheit: "Bad", gruppe: "waschen" }, { id: "du", name: "Dusche", vr: 0.15, p: 1, z, einheit: "Bad", gruppe: "baden" }],
  strecken: [{ id: "s1", a: "ha", b: "x", laenge }, { id: "s2", a: "x", b: "wt", laenge: 2 }, { id: "s3", a: "x", b: "du", laenge: 1 }], wurzel: "ha" });
test("Trinkwasser: Dimension und Druck von Hand nachgerechnet", () => {
  const r = trinkwasserRechnen({ kalt: strang(10, 5) });
  // 0,22 l/s: Formel 1,48·0,22^0,19 − 0,94 = 0,170 l/s. 16x2 (12 mm): v = 0,170/0,1131 = 1,50 m/s
  nah(r.strecken.s1.durchfluss, 0.170, 1); assert.equal(r.strecken.s1.rohr, "16x2,0"); nah(r.strecken.s1.geschwindigkeit, 1.50, 1);
  // Handrechnung mit Blasius: Re = 1,50·0,012/1,31e-6 = 13750, λ = 0,3164/Re^0,25 = 0,0292 → 2740 Pa/m, mit 50 % Einzelwiderständen doppelt → 548 mbar auf 10 m
  nah(r.strecken.s1.druck, 548, 5);
  const du = r.stellen.find((s) => s.name === "Dusche");
  nah(du.hoehe, 0.49, 1); nah(du.druck, 4 - 0.85 - 0.49 - du.dp_rohr, 0.1);
  assert.deepEqual(r.meldungen, []);
});
test("Trinkwasser: zu wenig Druck vergrößert erst die Rohre, dann kommt eine klare Meldung", () => {
  const eng = trinkwasserRechnen({ kalt: strang(30, 5) }, { versorgungsdruck: 3 });
  assert.notEqual(eng.strecken.s1.rohr, "16x2,0"); assert.ok(eng.kritisch.reserve >= 0); assert.match(eng.strecken.s1.rechenweg.join(), /Größer gewählt/);
  const geht = trinkwasserRechnen({ kalt: strang(30, 25) }, { versorgungsdruck: 3 });
  assert.match(geht.meldungen.find((m) => m.stufe === "fehler").text, /Der Druck reicht nicht bis .*Druckerhöhung/);
});
test("Trinkwasser: Warmwasser läuft über den Speicher und zählt an der Hausanschlussleitung mit", () => {
  const kalt = { knoten: [{ id: "ha" }, { id: "x" }, { id: "k1", name: "Dusche", vr: 0.15, p: 1, einheit: "Bad", gruppe: "baden" }, { id: "sp", speicher: "S" }],
    strecken: [{ id: "a", a: "ha", b: "x", laenge: 2 }, { id: "b", a: "x", b: "k1", laenge: 5 }, { id: "c", a: "x", b: "sp", laenge: 1 }], wurzel: "ha" };
  const warm = [{ speicher: "S", knoten: [{ id: "w0" }, { id: "w1", name: "Dusche", vr: 0.15, p: 1, einheit: "Bad", gruppe: "baden" }], strecken: [{ id: "w", a: "w0", b: "w1", laenge: 30 }], wurzel: "w0" }];
  const r = trinkwasserRechnen({ kalt, warm });
  nah(r.strecken.a.summe, 0.3, 0.1); nah(r.strecken.c.summe, 0.15, 0.1); nah(r.strecken.w.durchfluss, 0.15, 0.1);
  assert.match(r.meldungen.map((m) => m.text).join(), /Zirkulation nötig/);
});
test("Netzfehler werden benannt: Ring, loser Gegenstand, lose Leitung", () => {
  const n = strang(5, 0); n.strecken.push({ id: "r", a: "wt", b: "du", laenge: 1 }); n.knoten.push({ id: "wc", name: "WC", vr: 0.13 }, { id: "l1" }, { id: "l2" }); n.strecken.push({ id: "lose", a: "l1", b: "l2", laenge: 1 });
  const t = trinkwasserRechnen({ kalt: n }).meldungen.map((m) => m.text).join("|");
  assert.match(t, /Ring/); assert.match(t, /WC ist nicht mit dem Netz verbunden/); assert.match(t, /hängt nicht am Netz/);
});

// --- Heizung -----------------------------------------------------------------
test("Heizung: Druckgefälle wie in den Tabellen von Geberit (C-Stahl 35/30) und SBZ (393 l/h)", () => {
  for (const [di, kgh, v, r] of [[12.6, 86, 0.19, 63], [12.6, 172, 0.38, 208], [19, 206.4, 0.2, 41]]) { const x = rohr(kgh / 3.6 / dichte(32.5), di, 0.01, 32.5); nah(x.v, v, 3); nah(x.r, r, 3); }
  // SBZ Monteur: 4570 W, 10 K; Rohr 16 mm (innen 12) 10,7 mbar/m, 17 mm (13) 7,2 mbar/m, 20 mm (16) 2,6 mbar/m
  const lh = literProStunde(4570, 10); nah(lh, 393, 0.1);
  for (const [di, mbar] of [[12, 10.7], [13, 7.2], [16, 2.6]]) nah(rohr(lh / 3600, di, 0.007, 50).r / 100, mbar, 6);
});
test("Heizung: Netz mit zwei Heizkörpern, Dimension, Pumpe und Abgleich", () => {
  const n = (v) => ({ knoten: [{ id: v + "0" }, { id: v + "x" }, { id: v + "1", name: "Wohnen", abnehmer: "A", lh: 129 }, { id: v + "2", name: "Bad", abnehmer: "B", lh: 43 }],
    strecken: [{ id: v + "a", a: v + "0", b: v + "x", laenge: 10 }, { id: v + "b", a: v + "x", b: v + "1", laenge: 5 }, { id: v + "c", a: v + "x", b: v + "2", laenge: 1 }], wurzel: v + "0" });
  const r = heizungRechnen({ vorlauf: n("v"), ruecklauf: n("r") });
  // 172 l/h: 15x1 läge bei 173 Pa/m, darum 18x1 mit 0,24 m/s; 43 l/h: 12x1 mit 0,15 m/s
  assert.equal(r.strecken.va.rohr, "18x1"); nah(r.strecken.va.geschwindigkeit, 0.238, 1); assert.equal(r.strecken.vc.rohr, "12x1");
  assert.equal(r.kritisch.name, "Wohnen"); assert.deepEqual(r.meldungen, []);
  const [a, b] = r.abnehmer; nah(a.dp_ventil, 100, 0.01); nah(b.dp_ventil - 100, a.dp - b.dp, 0.01);
  nah(a.dp_netz, r.strecken.va.druck + r.strecken.vb.druck + r.strecken.ra.druck + r.strecken.rb.druck, 0.01);
  nah(a.kv, 0.129 / Math.sqrt(0.1), 0.1); nah(r.pumpe.lh, 172, 0.01);
});

// --- Fußbodenheizung -----------------------------------------------------------
const boden = (abstand, ueberdeckung, rB, lambdaR = 0.35) => waermeabgabe({ abstand, ueberdeckung, lambdaE: 1.2, rB, da: 16, di: 12, lambdaR });
test("Fußbodenheizung: Wärmeabgabe gleich der unabhängigen Gegenrechnung (Differenzenverfahren, Python)", () => {
  for (const [T, su, rB, kh, welle] of [[150, 45, 0, 5.177, 1.062], [300, 45, 0, 3.294, 1.426], [100, 35, 0, 6.368, 1.024], [150, 45, 0.1, 3.410, 1.033]]) { nah(boden(T, su, rB).kh, kh, 0.5); nah(boden(T, su, rB).welle, welle, 0.5); }
});
test("Fußbodenheizung: höchstens 10 % unter Herstellertabellen (TECE, Uponor), nie darüber hinaus", () => {
  const dT = uebertemperatur(35, 27, 20); nah(dT, 10.5, 0.1);
  for (const [T, soll] of Object.entries({ 100: [64, 51, 40, 33], 150: [56, 45, 36, 30], 200: [48, 40, 33, 28], 250: [42, 35, 30, 25], 300: [37, 31, 27, 23] }))
    [0.01, 0.05, 0.1, 0.15].forEach((rB, i) => { const q = dT * boden(+T, 45, rB, 0.4).kh; assert.ok(q > soll[i] * 0.92 && q < soll[i] * 1.03, `T ${T}, Belag ${rB}: ${q} statt ${soll[i]}`); });
  for (const [T, q, d] of [[100, 97.7, 15.2], [150, 94.7, 17.1], [200, 90.6, 18.9], [300, 77, 21.3]]) { const k = boden(T, 45, 0); assert.ok(k.kh / (q / d) > 0.9 && k.kh / (q / d) < 1.01); assert.ok(grenzleistung(k.welle, 9) / q > 0.87 && grenzleistung(k.welle, 9) / q < 1.02); }
});
test("Fußbodenheizung: Büro aus dem TECE-Musterhaus (14,5 m², 754 W, Belag 0,10, 40 °C, 15 cm → 1 Kreis, 97 m Rohr)", () => {
  const r = fbhRaum({ name: "Büro", flaeche: 14.5, heizlast: 754, temperatur: 20, belag: 0.1, abstand: 150, anbindung: 1.5 }, { vorlauf: 40 });
  assert.ok(r.ok); assert.equal(r.kreise, 1); nah(r.laenge_kreis - 3, 97, 1); nah(r.leistung, 754, 0.1); nah(r.ruecklauf, 30, 5);
  // Wärmebilanz: Wassermenge · 1,163 · Spreizung = Wärme nach oben und unten
  nah(r.lh * 1.163 * r.spreizung, 14.5 * (r.q_ist + r.q_unten), 0.01);
});
test("Fußbodenheizung: Bad reicht nicht, die App nennt die fehlende Leistung", () => {
  const r = fbhRaum({ name: "Bad", bad: true, flaeche: 6.2, heizlast: 608, temperatur: 24 }, { vorlauf: 40 });
  assert.equal(r.ok, false); nah(r.rest, 608 - 6.2 * r.q_ist, 0.1);
  nah(uebertemperatur(40, 30, 24) * boden(100, 45, 0.01, 0.4).kh, 64, 9); // TECE: höchstens 64 W/m² bei 40/30 °C
  assert.match(r.meldungen[0].text, /Es fehlen \d+ W/);
  assert.match(fbhRaum({ name: "Flur", flaeche: 5 }).meldungen[0].text, /Heizlast fehlt/);
  assert.match(fbhRaum({ name: "Sauna", flaeche: 5, heizlast: 100, temperatur: 40 }).meldungen[0].text, /wärmer als der Raum/);
});
test("Rechenwerte: eigene Datei überschreibt gezielt, Tippfehler fallen auf", () => {
  assert.equal(werteMischen({ trinkwasser: { versorgungsdruck: 5 } }).trinkwasser.versorgungsdruck, 5);
  assert.equal(werteMischen({ trinkwasser: { versorgungsdruck: 5 } }).trinkwasser.v_max, 2);
  assert.deepEqual(werteFehler({ _geprueft: ["abwasser"], abwasser: { fall: { 100: [4, 5.2], 125: [5.8, 7.6] } }, fbh: { kh_tabelle: { 150: [5.5, 4.4, 3.6, 3.1] } }, gegenstaende: { trog: { name: "Trog", du: 1 } } }), []);
  assert.match(werteFehler({ abwassr: {} })[0], /unbekannt/); assert.match(werteFehler({ trinkwasser: { v_max: "zwei" } })[0], /falsche Form/); assert.match(werteFehler([])[0], /keine Rechenwerte/);
});

// --- Zirkulation und Regenwasser ---------------------------------------------------
import { zirkulationRechnen } from "../public/cad/rechnen/zirkulation.js";
import { regenFall } from "../public/cad/rechnen/hydraulik.js";
test("Zirkulation: Mengen wie im Beispiel aus SBZ 15/2002 (1278 W → 551 l/h), Rohrwahl von Hand", () => {
  // Kellerleitung 78 m · 11 W/m und Strang 60 m · 7 W/m = 1278 W
  const r = zirkulationRechnen({ warm: { wurzel: "s", knoten: [{ id: "s" }, { id: "x" }, { id: "e" }], strecken: [{ id: "k", a: "s", b: "x", laenge: 78, di: 26 }, { id: "v", a: "x", b: "e", laenge: 60, senkrecht: true, di: 20 }] },
    zirkulation: { wurzel: "zs", knoten: [{ id: "zs" }, { id: "ze" }], strecken: [{ id: "z", a: "zs", b: "ze", laenge: 100 }] }, verbindungen: [{ warm: "e", zirkulation: "ze" }] });
  nah(r.verlust, 1278, 0.01); nah(r.lh, 551, 0.5); nah(r.strecken.z.durchfluss, 551, 0.5);
  // 551 l/h = 0,153 l/s: 16 mm hat 0,76 m/s, 20 mm 0,49 m/s
  assert.equal(r.strecken.z.rohr, "26x3,0"); nah(r.strecken.z.geschwindigkeit, 0.487, 1);
});
test("Zirkulation: Aufteilung an vier Abzweigen wie in SBZ 15/2002", () => {
  // Wärmeverluste je Leitung in W aus dem Beispiel, als Länge bei 11 W/m eingegeben
  const L = [["t1", "0", "a", 99], ["s1", "a", "e1", 103], ["t2", "a", "b", 88], ["t13", "b", "e2", 360], ["t3", "b", "c", 143], ["s5", "c", "e3", 103], ["t4", "c", "d", 88], ["t5a", "d", "e4", 191], ["s6", "d", "e5", 103]];
  const namen = [...new Set(L.flatMap((x) => [x[1], x[2]]))].map((id) => ({ id })), n = (watt) => ({ wurzel: "0", knoten: namen, strecken: L.map(([id, a, b, w]) => ({ id, a, b, laenge: watt ? w / 11 : 5, di: 20 })) });
  const r = zirkulationRechnen({ warm: n(true), zirkulation: n(false), verbindungen: ["e1", "e2", "e3", "e4", "e5"].map((k) => ({ warm: k, zirkulation: k })) });
  for (const [id, lh] of [["t1", 551], ["t2", 503], ["s1", 48], ["t3", 320], ["t13", 183], ["t4", 252], ["t5a", 164], ["s6", 88]]) nah(r.strecken[id].durchfluss, lh, 1);
});
test("Zirkulation: zwei Stränge teilen sich nach Wärmeverlust, der kürzere wird gedrosselt", () => {
  const r = zirkulationRechnen({ warm: { wurzel: "s", knoten: ["s", "x", "a", "b"].map((id) => ({ id })), strecken: [{ id: "k", a: "s", b: "x", laenge: 10, di: 20 }, { id: "wa", a: "x", b: "a", laenge: 10, di: 16 }, { id: "wb", a: "x", b: "b", laenge: 30, di: 16 }] },
    zirkulation: { wurzel: "zs", knoten: ["zs", "zx", "za", "zb"].map((id) => ({ id })), strecken: [{ id: "z", a: "zs", b: "zx", laenge: 10 }, { id: "z1", a: "zx", b: "za", laenge: 10 }, { id: "z2", a: "zx", b: "zb", laenge: 30 }] },
    verbindungen: [{ warm: "a", zirkulation: "za" }, { warm: "b", zirkulation: "zb" }] });
  nah(r.lh, 550 / 2.326, 0.01); nah(r.strecken.z2.durchfluss / r.strecken.z1.durchfluss, 3, 0.01); nah(r.strecken.z.durchfluss, r.lh, 0.01);
  assert.ok(r.anschluesse[0].drosseln > 0); assert.equal(r.anschluesse[1].drosseln, 0); assert.deepEqual(r.meldungen, []);
  assert.match(zirkulationRechnen({ warm: {}, zirkulation: {} }).meldungen[0].text, /nicht mit der Warmwasserleitung verbunden/);
});
test("Regenwasser: Fall- und liegende Leitungen wie in den Sita-Tabellen", () => {
  for (const [di, q] of [[100, 10.7], [120, 17.4], [150, 31.6]]) nah(regenFall(di), q, 1);
  for (const [di, j, q] of [[96, 1, 4.2], [113, 1, 6.5], [146, 1, 12.8], [96, 2, 5.9], [146, 0.5, 9.0]]) nah(teilgefuellt(di, j, 0.7).q, q, 2);
});
test("Regenwasser und Mischwasser: Dach 200 m², 300 l/(s·ha) → 6,0 l/s", () => {
  const r = abwasserRechnen([{ id: "rf", nach: "g", senkrecht: true, gegenstaende: [{ regen: 6, dn: 100 }] }, { id: "sf", nach: "g", senkrecht: true, gegenstaende: [G.wc, G.waschtisch] }, { id: "g", nach: null, gefaelle: 1 }]).teile;
  assert.equal(r.rf.dn, 100); nah(r.g.durchfluss, 8, 0.1); assert.equal(r.g.dn, 150); assert.match(r.g.rechenweg.join(), /zusammen 8,00 l\/s Mischwasser/);
  assert.match(abwasserRechnen([{ id: "a", nach: null, art: "fallstrang", du: 2, regen: 3 }]).teile.a.warnung, /getrennte Fallleitungen/);
});
test("Heizung: Vor- und Rücklauf bekommen dieselbe Weite, die Speicherleitung ist eine Hauptleitung", () => {
  // 63,3 l/h: im 55er Vorlauf reicht 12x1 mit 96 Pa/m, im 45er Rücklauf läge es knapp über 100 Pa/m
  const n = (v) => ({ knoten: [{ id: v + "0" }, { id: v + "x" }, { id: v + "1", abnehmer: "A", lh: 63.28 }, { id: v + "2", abnehmer: "S", lh: 2580, haupt: true }],
    strecken: [{ id: v + "a", a: v + "0", b: v + "x", laenge: 2 }, { id: v + "b", a: v + "x", b: v + "1", laenge: 5 }, { id: v + "c", a: v + "x", b: v + "2", laenge: 1 }], wurzel: v + "0" });
  const { strecken: s } = heizungRechnen({ vorlauf: n("v"), ruecklauf: n("r") });
  for (const k of "abc") assert.equal(s["v" + k].rohr, s["r" + k].rohr);
  assert.equal(s.vb.rohr, "15x1");
  assert.match(s.vc.rechenweg.join(), /Hauptleitung/); assert.equal(s.vc.dn, 50); // mit der Grenze für Anbindungen wäre es DN 65
});
test("Abwasser: 1,04 m Höhenunterschied gilt noch als 1,0 m, 1,06 m nicht mehr", () => {
  const warn = (hoehe) => abwasserRechnen([{ id: "a", nach: null, art: "einzelanschluss", laenge: 1, hoehe, gegenstaende: [{ du: 0.8, dn: 50 }] }]).teile.a.warnung;
  assert.equal(warn(1.04), ""); assert.match(warn(1.06), /1,1 m Höhenunterschied statt höchstens 1,0 m/);
});

// --- Vier Regeln nach dem Abgleich mit freien Fachquellen (12/2026, noch nicht mit der Norm verglichen) ---
const versetzt = ({ oben = 4, versatz = 3, unten = 3, seite = {}, extra = [], ...mehr } = {}) => abwasserRechnen([
  { id: "o3", nach: "o2", art: "fallstrang", gegenstaende: [G.wc, G.dusche], laenge: oben },
  { id: "o2", nach: "o1", art: "fallstrang", gegenstaende: [G.wc], laenge: oben },
  { id: "o1", nach: "v", art: "fallstrang", laenge: oben, name: "SW 1", ...mehr.o1 },
  { id: "v", nach: "u", laenge: versatz, gefaelle: 1, ...seite }, { id: "u", nach: "g", art: "fallstrang", laenge: unten }, { id: "g", nach: null, laenge: 5, gefaelle: 2 }, ...extra], mehr.optionen);
const wt = (nach, id = "wt") => ({ id, nach, gegenstaende: [G.waschtisch], laenge: 1 });

test("Versetzte Fallleitung: kleiner Versprung bleibt frei von Anschlüssen, bis 10 m Fallleitung gelten keine Regeln", () => {
  const klein = versetzt({ versatz: 0.8 }); assert.equal(klein.teile.v.warnung, ""); assert.match(klein.teile.v.rechenweg.join(), /springt 0,8 m zur Seite/);
  assert.match(versetzt({ versatz: 0.8, extra: [wt("v")] }).teile.v.warnung, /darf nichts angeschlossen werden/);
  const kurz = versetzt({ oben: 3, extra: [wt("v")] }); assert.equal(kurz.teile.v.warnung, ""); assert.match(kurz.teile.v.rechenweg.join(), /9,0 m Fallleitung/);
});

test("Versetzte Fallleitung über 10 m: Abstand zu den Bögen, Umgehungsleitung, gleiche Nennweite", () => {
  assert.equal(versetzt().teile.v.warnung, "");
  assert.match(versetzt({ extra: [wt("v")] }).teile.v.warnung, /weniger als 1,0 m nach dem oberen Bogen/);
  // Anschluss genau in der Mitte eines 3 m langen Stücks ist erlaubt
  const mitte = abwasserRechnen([{ id: "o", nach: "v1", art: "fallstrang", gegenstaende: [G.wc], laenge: 12 }, { id: "v1", nach: "v2", laenge: 1.5 }, { id: "v2", nach: "u", laenge: 1.5 }, wt("v2"), { id: "u", nach: null, art: "fallstrang", laenge: 3 }]);
  assert.doesNotMatch(mitte.meldungen.map((m) => m.text).join(), /Bogen|Umgehung/);
  assert.match(versetzt({ versatz: 1.8, extra: [wt("v")] }).teile.v.warnung, /1,8 m zu kurz für Anschlüsse/);
  assert.match(versetzt({ oben: 8 }).teile.v.warnung, /24,0 m Fallleitung, mehr als 22 m.*Umgehungsleitung/);
  // Zu nah über dem oberen Bogen: unterstes Stück der oberen Fallleitung nur 1,5 m lang
  assert.match(versetzt({ oben: 6, o1: { laenge: 1.5 }, extra: [wt("o1")] }).teile.v.warnung, /weniger als 2,0 m vor dem oberen Bogen/);
  // Liegendes Stück braucht mehr als DN 90: obere Fallleitung bekommt dieselbe Nennweite
  const gross = versetzt({ seite: { gefaelle: 0.5, du: 20, wc: 4 } }), dn = gross.teile.v.dn;
  assert.ok(dn > 90); for (const i of ["o1", "o2", "o3"]) assert.equal(gross.teile[i].dn, dn, i);
  assert.match(versetzt({ seite: { gefaelle: 0.5, du: 20, wc: 4 }, o1: { dnFest: 90 } }).teile.o1.warnung, /wegen der versetzten Fallleitung wäre DN/);
  // Grenzen sind einstellbar
  assert.equal(versetzt({ extra: [wt("v")], optionen: { werte: werteMischen({ abwasser: { verzug: { lang: 15 } } }) } }).teile.v.warnung, "");
});

test("Versetzte Fallleitung: seitlich mündender zweiter Strang zählt nicht als Versatz", () => {
  const r = abwasserRechnen([{ id: "a2", nach: "a1", art: "fallstrang", gegenstaende: [G.wc], laenge: 12 }, { id: "a1", nach: null, art: "fallstrang", laenge: 3 },
    { id: "b", nach: "s", art: "fallstrang", gegenstaende: [G.wc], laenge: 12 }, { id: "s", nach: "a1", laenge: 3 }]);
  assert.doesNotMatch(r.teile.s.rechenweg.join(), /versetzt/);
});

test("Grundleitung außen: darf voller sein, muss aber mindestens 0,7 m/s fließen", () => {
  const r = (aussen, gefaelle) => abwasserRechnen([{ id: "g", nach: null, art: "grundleitung", du: 40, wc: 8, gefaelle, aussen }]).teile.g;
  assert.deepEqual([r(false, 1).dn, r(true, 1).dn], [125, 100]); // bei 0,7 Füllung reicht eine Nummer kleiner
  assert.match(r(true, 0.5).warnung, /Außerhalb des Gebäudes fließt es mit 0,\d+ m\/s zu langsam, nötig sind 0,7 m\/s/);
  assert.equal(r(true, 1.5).warnung, ""); assert.equal(r("teilweise", 1.5).q_max, r(false, 1.5).q_max);
});

test("Belüftete Anschlussleitung: höchstens 10 m lang und 3 m Höhenunterschied, einstellbar", () => {
  const r = (laenge, hoehe, werte) => abwasserRechnen([{ id: "a", nach: null, gegenstaende: [G.waschtisch], laenge, hoehe, belueftet: true }], { werte }).teile.a.warnung;
  assert.equal(r(9.5, 2.5), ""); assert.match(r(14, 1), /14,0 m lang statt höchstens 10,0 m/); assert.match(r(5, 4), /4,0 m Höhenunterschied statt höchstens 3,0 m/);
  assert.equal(r(14, 1, werteMischen({ abwasser: { belueftet: { laenge: 15 } } })), "");
});

test("Fußbodenheizung: Dämmung und Wärmeverlust nach unten richten sich nach der Lage", () => {
  const r = (unten, mehr = {}) => fbhRaum({ id: "r", name: "Bad", flaeche: 12, heizlast: 500, temperatur: 20, unten, ...mehr });
  const innen = r(undefined), erde = r("erdreich"), luft = r("aussenluft");
  assert.deepEqual([innen.daemmung, erde.daemmung, r("unbeheizt").daemmung, luft.daemmung], [0.75, 1.25, 1.25, 2]);
  assert.match(erde.rechenweg.join(), /über Erdreich: Dämmung unter dem Rohr 1,25 m²K\/W, darunter 10 °C/);
  assert.match(r("erdreich", { daemmung: 0.75 }).meldungen.map((m) => m.text).join(), /zu dünn \(0,75 statt mindestens 1,25 m²K\/W, über Erdreich\)/);
  assert.ok(r("erdreich", { daemmung: 0.75 }).q_unten > erde.q_unten);
});

test("Neue Grenzwerte: jeder mit Quelle, als ungeprüft gekennzeichnet, über die Werte-Datei änderbar", () => {
  for (const b of ["abwasser.aussen", "abwasser.belueftet", "abwasser.verzug", "fbh.unten"]) assert.ok(HERKUNFT.find((h) => h.block === b)?.quellen.every((q) => QUELLEN[q]), b);
  assert.equal(istGeprueft(WERTE_STANDARD), false);
  assert.deepEqual(werteFehler({ abwasser: { aussen: { v_min: 0.6 }, verzug: { frei: [2, 1, 1, 1] } }, fbh: { unten: { erdreich: { daemmung: 1.5 } } } }), []);
});
