// TGA-CAD: automatisches Verlegen, Platzieren und der KI-Vorschlag (mit nachgestellten Antworten, ohne echten Aufruf)
import test from "node:test";
import assert from "node:assert/strict";
import { abstand, anschluesse, netz, neuesElement, neuesProjekt, geschossUebernehmen, pruefen, imUmriss, leitungLaenge } from "../public/cad/modell.js";
import { verlegen, verlegenMitPlan, anwenden, regelnAus, standardRegeln, medienMitBedarf, vonHandGeaendert, istAuto, schraegen } from "../public/cad/routing.js";
import { anfrageBauen, antwortPruefen, verlegenMitKi } from "../public/cad/routing-ki.js";
import { platzieren, straengeSetzen, straengeAnwenden, ausstattungFuer } from "../public/cad/platzieren.js";
import { beispielProjekt, beispielGrundriss } from "../public/cad/beispiel-routing.js";
import { beispielProjekt as beispielhaus } from "../public/cad/beispiel.js";
import { routingKi, ROUTING_SCHEMA } from "../src/cad/routing-ki.js";

const G = { geschoss: "eg" }, LEITUNG = ["sw", "tww", "twk", "hvl", "hrl"];
const klon = (x) => JSON.parse(JSON.stringify(x));
const bereich = (art, x1, y1, x2, y2, medien = []) => neuesElement("bereich", { geschoss: "eg", art, medien, umriss: [[x1, y1], [x2, y1], [x2, y2], [x1, y2]] });
const regeln = (gewerk, r) => { const s = standardRegeln(); for (const g of gewerk ? [gewerk] : Object.keys(s)) Object.assign(s[g], r); return s; };
// Jedes Medium: genau ein zusammenhängendes Netz mit allen Anschlüssen, keine losen Enden
function verbunden(p, medien = LEITUNG) {
  for (const m of medien) {
    const n = netz(p, { medien: [m] });
    assert.equal(n.offen.length, 0, m + ": lose Enden");
    assert.equal(n.netze.length, 1, m + ": ein Netz");
    assert.equal(n.knoten.filter((k) => k.art === "anschluss" && !k.grad).length, 0, m + ": Anschluss ohne Leitung");
  }
}
const strecken = (e) => e.punkte.slice(1).map((q, i) => [e.punkte[i], q]);
// Liegt eine Leitung (alle 2 cm geprüft) in einer Fläche?
const liegtIn = (l, umriss) => l.some((e) => strecken(e).some(([a, b]) => { const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.02); for (let i = 0; i <= n; i++) if (imUmriss(umriss, [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n])) return true; return false; }));

test("frei: alle drei Gewerke ergeben verbundene Netze", () => {
  const p = beispielProjekt(), e = verlegen(p, G);
  assert.deepEqual(e.fehler, []);
  assert.deepEqual(Object.keys(e.bilanz), LEITUNG);
  assert.equal(p.elemente.filter((x) => x.typ === "leitung").length, 0, "verlegen ändert das Projekt nicht");
  anwenden(p, e); verbunden(p);
  assert.deepEqual(pruefen(p).probleme, []);
  // Keine Leitung in den Außenwänden, außer dem kurzen Stück bis zum Anschluss im Schlitz (höchstens 5 cm tief)
  const amGeraet = (q) => p.elemente.some((g) => g.einbau === "wand" && anschluesse(g).some((a) => abstand(a.p, q) < 0.002));
  assert.ok(e.neu.every((l) => l.punkte.every((q) => { const t = amGeraet(q) ? 0.051 : 0.01; return q[0] > -t && q[0] < 9 + t && q[1] > -t && q[1] < 7 + t; })));
  // Abwasser: ab dem WC mindestens die Dimension des WC, davor kleiner
  const sw = e.neu.filter((l) => l.medium === "sw");
  assert.ok(sw.some((l) => l.dn >= 90) && sw.some((l) => l.dn <= 50));
  assert.ok(sw.every((l) => l.gefaelle === 1));
  const weit = e.hinweise.filter((h) => /mehr als 4 m/.test(h.text)); assert.equal(weit.length, 1, "eine Meldung statt einer je Gegenstand"); assert.match(weit[0].text, /Badewanne \(Bad\) [\d,]+ m/); assert.ok(weit[0].els.includes("g_wanne"));
});

test("Bereiche: Leitungen bleiben im Bereich, nur der Stich zum Anschluss liegt außerhalb", () => {
  const p = beispielProjekt(), B = [bereich("trasse", 0, 6, 8.9, 7), bereich("trasse", 3.12, 4.12, 5.6, 7), bereich("trasse", 0, 4.12, 1.2, 7), bereich("trasse", 4.8, 4.12, 9, 5.3)];
  p.elemente.push(...B);
  const e = verlegen(p, { ...G, modus: "bereiche" });
  assert.deepEqual(e.fehler, []);
  const alle = p.elemente.filter((x) => x.typ === "gegenstand" || x.typ === "strang");
  for (const l of e.neu) for (const [a, b] of strecken(l)) { const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; assert.ok(B.some((x) => imUmriss(x.umriss, m)) || alle.some((x) => Math.hypot(x.p[0] - m[0], x.p[1] - m[1]) < 1.7), "außerhalb: " + m); }
  anwenden(p, e); verbunden(p);
  // ohne Bereich eine klare Ansage statt Leitungen
  const ohne = verlegen(beispielProjekt(), { ...G, modus: "bereiche" });
  assert.equal(ohne.neu.length, 0); assert.match(ohne.fehler[0].text, /noch kein Bereich/);
});

test("kein Weg gefunden: Gegenstand, Grund und Abhilfe stehen in der Meldung", () => {
  const p = beispielProjekt(); p.elemente.push(bereich("sperre", 5.4, 5.2, 8.8, 7.0));
  const e = verlegen(p, { ...G, medien: ["sw"] });
  assert.ok(e.fehler.length >= 1); assert.match(e.fehler[0].text, /Für Küchenspüle \(Küche\) und Geschirrspüler \(Küche\) wurde kein Weg gefunden.*Sperrfläche/); assert.equal(e.fehler.length, 1); assert.equal(e.fehler[0].els.length, 2); assert.equal(e.fehler[0].el, "g_spuele");
  assert.ok(e.bilanz.sw.angeschlossen >= 5, "der Rest wird trotzdem verlegt");
  // Sperre nur für Heizung stört das Abwasser nicht
  const q = beispielProjekt(); q.elemente.push(bereich("sperre", 5.4, 5.2, 8.8, 7.0, ["hvl", "hrl"]));
  assert.deepEqual(verlegen(q, { ...G, medien: ["sw"] }).fehler, []);
  // Bereich reicht nicht
  const r = beispielProjekt(); r.elemente.push(bereich("trasse", 3.12, 4.12, 4.7, 7));
  assert.match(verlegen(r, { ...G, modus: "bereiche", medien: ["sw"] }).fehler[0].text, /Bereiche reichen nicht/);
  // Wärmepumpe draußen: genau einmal gerade durch die Außenwand, ohne Umschalten.
  const s = beispielProjekt(); s.elemente = s.elemente.filter((x) => x.id !== "s_hvl"); s.elemente.push(neuesElement("gegenstand", { geschoss: "eg", art: "waermepumpe", p: [11, 5], drehung: 90 }));
  const wp = verlegen(s, { ...G, medien: ["hvl"] }), hinaus = wp.neu.flatMap((l) => l.punkte.slice(1).map((b, i) => [l.punkte[i], b])).filter(([a, b]) => (a[0] < 10) !== (b[0] < 10));
  assert.deepEqual(wp.fehler, []); assert.equal(hinaus.length, 1); assert.ok(Math.abs(hinaus[0][0][1] - hinaus[0][1][1]) < 0.01, "gerade hinaus");
  // Kein Ziel auf dem Geschoss
  const t = beispielProjekt(); t.elemente = t.elemente.filter((x) => x.typ !== "strang");
  assert.match(verlegen(t, { ...G, medien: ["tww"] }).fehler[0].text, /fehlt ein Strang, Speicher/);
});

test("geänderte Regeln wirken sichtbar", () => {
  const p = beispielProjekt(), a = verlegen(p, { ...G, medien: ["sw"] }), sig = (e) => e.neu.map((l) => JSON.stringify(l.punkte)).join();
  const schraeg = (e) => e.neu.flatMap(strecken).filter(([u, v]) => Math.abs(u[0] - v[0]) > 0.001 && Math.abs(u[1] - v[1]) > 0.001).length;
  assert.ok(schraeg(a) > 3);
  assert.equal(schraeg(verlegen(p, { ...G, medien: ["sw"], regeln: regeln("abwasser", { winkel: 90 }) })), 0);
  const laenge = (e) => e.neu.reduce((s, l) => s + leitungLaenge(l), 0);
  const kurz = verlegen(p, { ...G, medien: ["twk"], regeln: regeln("trinkwasser", { wandnah: 0, bogen: 0, durchbruch: 0 }) }), wand = verlegen(p, { ...G, medien: ["twk"], regeln: regeln("trinkwasser", { wandnah: 3, durchbruch: 10 }) });
  assert.ok(laenge(kurz) < laenge(wand), "kurzer Weg ist kürzer als der Weg an der Wand"); assert.notEqual(sig(kurz), sig(wand));
  // Einzelleitungen: keine Abzweige, jede beginnt am Strang
  const einzel = verlegen(p, { ...G, medien: ["tww"], regeln: regeln("trinkwasser", { verlegeart: "einzel" }) });
  assert.deepEqual(einzel.fehler, []); assert.equal(einzel.neu.length, 3); assert.ok(einzel.neu.every((l) => Math.hypot(l.punkte[0][0] - 4.36, l.punkte[0][1] - 4.32) < 0.005));
  const q = klon(p); anwenden(q, einzel); assert.equal(netz(q, { medien: ["tww"] }).knoten.filter((k) => k.grad > 1 && k.art !== "strang").length, 0);
  // Reihe: jeder Anschluss höchstens zwei Leitungen, kein T-Stück
  const reihe = verlegen(p, { ...G, medien: ["tww"], regeln: regeln("trinkwasser", { verlegeart: "reihe" }) }), r = klon(p); anwenden(r, reihe); verbunden(r, ["tww"]);
  assert.equal(netz(r, { medien: ["tww"] }).knoten.filter((k) => k.grad > 2).length, 0);
  // Raum meiden: der Weg zum Heizkörper neben der Trennwand wechselt die Seite
  const s = beispielProjekt(), wohnen = s.elemente.find((e) => e.typ === "raum" && e.name === "Wohnen").umriss, R = { durchbruch: 0.5, bogen: 0 };
  s.elemente = s.elemente.filter((e) => e.typ !== "gegenstand"); s.elemente.push(neuesElement("gegenstand", { geschoss: "eg", art: "heizkoerper", p: [4.2, 0], drehung: 0 }));
  const drin = (r) => verlegen(s, { ...G, medien: ["hvl"], regeln: regeln("heizung", r) }).neu.flatMap(strecken).filter(([a, b]) => imUmriss(wohnen, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2])).reduce((l, [a, b]) => l + Math.hypot(a[0] - b[0], a[1] - b[1]), 0);
  assert.ok(drin(R) > 2); assert.ok(drin({ ...R, meiden: "Wohnen" }) < 0.3);
  // Unsinn in gespeicherten Regeln fällt auf die Vorgabe zurück
  const x = regelnAus({ abwasser: { bogen: "viel", winkel: 33, abstand: 99, tueren: "nie" }, quatsch: 1 }).abwasser;
  assert.equal(x.bogen, 1); assert.equal(x.winkel, 45); assert.equal(x.abstand, 0.5); assert.equal(x.tueren, "nie");
});

test("neu verlegen ersetzt automatische Leitungen, von Hand geänderte bleiben", () => {
  const p = beispielProjekt(); anwenden(p, verlegen(p, G));
  const n = p.elemente.length, zwei = verlegen(p, G); assert.equal(zwei.entfernt.length, p.elemente.filter(istAuto).length); anwenden(p, zwei); assert.equal(p.elemente.length, n); verbunden(p);
  // von Hand verschoben: ein Stück der Warmwasserleitung bekommt einen Knick
  const l = p.elemente.find((e) => e.medium === "tww" && e.typ === "leitung" && e.punkte.length > 2), a = l.punkte[0], b = l.punkte[1];
  l.punkte.splice(1, 0, [(a[0] + b[0]) / 2 + 0.05, (a[1] + b[1]) / 2 + 0.05]); assert.ok(vonHandGeaendert(l));
  const vorher = JSON.stringify(l.punkte), drei = verlegen(p, G); assert.ok(!drei.entfernt.includes(l.id)); assert.ok(drei.hinweise.some((h) => /von Hand geänderte/.test(h.text)));
  anwenden(p, drei); assert.equal(JSON.stringify(p.elemente.find((e) => e.id === l.id).punkte), vorher); verbunden(p);
  assert.ok(verlegen(p, { ...G, alles: true }).entfernt.includes(l.id));
  // alles schon verbunden und nur für gewählte Gegenstände: nichts doppelt
  assert.equal(verlegen(p, { ...G, nur: ["g_waschtisch"] }).neu.length, 0);
});

test("gewählte Gegenstände: neuer Anschluss an das vorhandene Netz", () => {
  const p = beispielProjekt(); anwenden(p, verlegen(p, G));
  p.elemente.push(neuesElement("gegenstand", { id: "neu", geschoss: "eg", art: "waschmaschine", p: [1.2, 7], drehung: 180 }));
  const e = verlegen(p, { ...G, nur: ["neu"] }); assert.deepEqual(e.fehler, []); assert.equal(e.entfernt.length, 0); assert.deepEqual(Object.keys(e.bilanz).sort(), ["hrl", "hvl", "sw", "twk", "tww"].filter((m) => e.bilanz[m]).sort());
  anwenden(p, e); verbunden(p);
});

test("45°-Abzweige: gemeinsame Ecken und kurze Stücke bleiben verbunden", () => {
  const frei = () => true, auf = (z, q) => z.some((a, i) => i && (() => { const b = z[i - 1], l = Math.hypot(a[0] - b[0], a[1] - b[1]), t = ((q[0] - b[0]) * (a[0] - b[0]) + (q[1] - b[1]) * (a[1] - b[1])) / (l * l); return t > -1e-6 && t < 1 + 1e-6 && Math.abs((q[0] - b[0]) * (a[1] - b[1]) - (q[1] - b[1]) * (a[0] - b[0])) / l < 1e-6; })());
  const f = [[[0, 0], [2, 0], [2, 3]], [[4, 0], [2, 0]], [[2, -1], [2, 0]], [[3, 1], [2, 1]], [[2.05, 2], [2, 2]], [[5, 1], [5, 1.4], [3, 1.4], [3, 1]]];
  const r = schraegen(f, 0.15, [], frei);
  for (let i = 1; i < r.length; i++) assert.ok(r.some((z, j) => j !== i && auf(z, r[i][r[i].length - 1])), "Zug " + i + " hängt in der Luft");
  assert.deepEqual(r[0].slice(0, 3), [[0, 0], [1.85, 0], [2, 0.15]]);
});

test("Zufallsprobe: gedrehte Gebäude, zufällige Regeln, alles Gemeldete stimmt mit dem Netz überein", () => {
  let z = 7; const r = () => (z = (z * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 12; i++) {
    const p = beispielProjekt(), w = r() * Math.PI, d = (q) => [q[0] * Math.cos(w) - q[1] * Math.sin(w), q[0] * Math.sin(w) + q[1] * Math.cos(w)];
    for (const e of p.elemente) { if (e.typ === "gegenstand") { if (r() < 0.3) e.p = [e.p[0] + (r() - 0.5) * 0.06, e.p[1] + (r() - 0.5) * 0.06]; } for (const k of ["a", "b", "p"]) if (e[k]) e[k] = d(e[k]); if (e.umriss) e.umriss = e.umriss.map(d); if (e.drehung != null) e.drehung += (w * 180) / Math.PI; }
    const R = standardRegeln(); for (const g of Object.values(R)) { g.wandnah = [0, 1, 3][(r() * 3) | 0]; g.winkel = r() < 0.6 ? 45 : 90; g.schraege = 0.05 + r() * 0.4; g.bogen = r() * 2; g.wandabstand = r() * 0.2; g.verlegeart = r() < 0.8 ? "baum" : "reihe"; }
    const e = verlegen(p, { ...G, regeln: R }); assert.deepEqual(e.fehler, [], "Lauf " + i); anwenden(p, e); verbunden(p);
  }
});

test("Platzieren: Ausstattung nach Raumname, ohne Überdeckung, Heizkörper unter dem Fenster", () => {
  const p = beispielProjekt(); p.elemente = p.elemente.filter((e) => e.typ !== "gegenstand");
  const e = platzieren(p, G), in_ = (name) => e.neu.filter((g) => imUmriss(p.elemente.find((x) => x.typ === "raum" && x.name === name).umriss, [g.p[0] - 0.05 * Math.sin((g.drehung * Math.PI) / 180), g.p[1] + 0.05 * Math.cos((g.drehung * Math.PI) / 180)])).map((g) => g.art).sort();
  assert.deepEqual(in_("Bad"), ["badheizkoerper", "wanne", "waschtisch", "wc"]); assert.deepEqual(in_("WC"), ["handwaschbecken", "wc"]);
  assert.deepEqual(in_("Küche"), ["geschirrspueler", "heizkoerper", "spuele"]); assert.deepEqual(in_("Wohnen"), ["heizkoerper"]); assert.deepEqual(in_("Flur"), []);
  const hk = e.neu.find((g) => g.art === "heizkoerper" && g.p[1] < 0.1 && g.p[0] > 5); assert.ok(Math.abs(hk.p[0] - 6.82) < 0.06, "Mitte Fenster");
  p.elemente.push(...e.neu); assert.equal(platzieren(p, G).neu.length, 0, "zweites Mal setzt nichts doppelt");
  const v = verlegen(p, G); assert.deepEqual(v.fehler, []); anwenden(p, v); verbunden(p);
  // Fußbodenheizung: kein Heizkörper. Winziger Raum: Meldung statt Unsinn
  const q = beispielProjekt(); q.elemente = q.elemente.filter((x) => x.typ !== "gegenstand"); const w = q.elemente.find((x) => x.name === "Wohnen"); w.heizflaeche = { art: "fbh" }; assert.equal(platzieren(q, { ...G, raeume: [w.id] }).neu.length, 0);
  const k = q.elemente.find((x) => x.name === "WC"); k.umriss = [[3.12, 4.12], [3.9, 4.12], [3.9, 4.8], [3.12, 4.8]]; assert.match(platzieren(q, { ...G, raeume: [k.id] }).hinweise[0], /WC: kein freier Platz/);
  assert.equal(ausstattungFuer({ name: "Gäste-WC" }).id, "wc"); assert.equal(ausstattungFuer({ name: "Raum 3", nutzung: "bad" }).id, "bad"); assert.equal(ausstattungFuer({ name: "Abstellraum" }), null);
});

test("Stränge: im Schacht aufreihen und aus dem Nachbargeschoss übernehmen", () => {
  const p = beispielProjekt(); p.elemente = p.elemente.filter((e) => e.typ !== "strang");
  const e = straengeSetzen(p, { ...G, medien: LEITUNG }); assert.equal(e.neu.length, 5); const s = p.elemente.find((x) => x.id === "schacht"); assert.ok(e.neu.every((x) => imUmriss(s.umriss, x.p)));
  // Neues Obergeschoss mit Waschbecken: Strang geht dort weiter, im Erdgeschoss passt sich der Pfeil an
  straengeAnwenden(p, e); p.geschosse.push({ id: "og", name: "OG", kurz: "OG", z: 2.75, hoehe: 2.75 });
  p.elemente.push(neuesElement("gegenstand", { geschoss: "og", art: "waschtisch", p: [3, 6.2], drehung: 90 }));
  const o = straengeSetzen(p, { geschoss: "og", medien: ["sw", "twk"] }), sw = o.neu.find((x) => x.medium === "sw"); assert.deepEqual(o.neu.map((x) => [x.geschoss, x.strang, x.pfeil]), [["og", "SW 1", "ab_lueftung"], ["og", "TWK 1", "ende_von_unten"]]); assert.deepEqual(sw.p, e.neu.find((x) => x.medium === "sw").p);
  straengeAnwenden(p, o); assert.equal(p.elemente.find((x) => x.typ === "strang" && x.geschoss === "eg" && x.medium === "sw").pfeil, "durch_ab");
  p.elemente = p.elemente.filter((x) => x.typ !== "strang" && x.typ !== "bereich"); const f = straengeSetzen(p, { ...G, medien: ["sw"] }); assert.match(f.hinweise[0], /fehlt ein Steigstrang/); assert.deepEqual(f.offen, [{ medium: "sw", geschosse: ["eg", "og"] }]);
});

// Zwei Geschosse, Quellen im Erdgeschoss, Kanal vor dem Haus
function zweiGeschosse(kanal) {
  const p = neuesProjekt("Zwei Geschosse"); p.einstellungen = { routing: { trinkwasser: { zirkulation: "nie" } } }; p.geschosse = [{ id: "eg", name: "Erdgeschoss", kurz: "EG", z: 0, hoehe: 2.75 }, { id: "og", name: "Obergeschoss", kurz: "OG", z: 2.75, hoehe: 2.75 }];
  for (const g of ["eg", "og"]) geschossUebernehmen(p, beispielGrundriss(), { geschoss: g });
  for (const [art, x, y, d] of [["kanal", ...kanal, 0], ["hausanschluss", 5.4, 0, 0], ["speicher", 6.6, 0, 0], ["waermeerzeuger", 7.8, 0, 0]]) p.elemente.push(neuesElement("gegenstand", { geschoss: "eg", art, p: [x, y], drehung: d }));
  p.elemente.push(neuesElement("bereich", { geschoss: "og", art: "schacht", umriss: [[4.1, 4.12], [4.7, 4.12], [4.7, 4.42], [4.1, 4.42]] }));
  for (const g of ["og", "eg"]) p.elemente.push(...platzieren(p, { geschoss: g }).neu);
  return p;
}
test("Zwei Geschosse: Stränge überall, je Medium ein Netz bis zu Quelle und Kanal draußen", () => {
  for (const kanal of [[10.6, 5], [6, 9.5], [-2, 6]]) for (const wand of [false, true]) {
    const p = zweiGeschosse(kanal), s = straengeSetzen(p, { geschoss: "og" });
    assert.deepEqual(new Set(s.neu.map((x) => x.geschoss + " " + x.strang + " " + x.pfeil)), new Set(["eg SW 1 ende_von_oben", "og SW 1 ab_lueftung", "eg TWW 1 start_auf", "og TWW 1 ende_von_unten", "eg TWK 1 start_auf", "og TWK 1 ende_von_unten", "eg HVL 1 start_auf", "og HVL 1 ende_von_unten", "eg HRL 1 ende_von_oben", "og HRL 1 start_ab"]));
    // Fehlt das Gegenstück im Erdgeschoss, wird genau das gemeldet und ergänzt
    const halb = klon(p); halb.elemente.push(...s.neu.filter((x) => x.geschoss === "og")); const r = straengeSetzen(halb, { geschoss: "eg" });
    assert.equal(r.neu.length, 5); assert.ok(r.neu.every((x) => x.geschoss === "eg" && s.neu.some((y) => y.geschoss === "eg" && y.strang === x.strang && y.pfeil === x.pfeil)));
    straengeAnwenden(p, s); const zwei = straengeSetzen(p, { geschoss: "eg" }); assert.deepEqual([zwei.neu, zwei.geaendert, zwei.offen], [[], [], []], "zweites Mal ändert nichts");
    if (wand) p.einstellungen.routing.abwasser = { aussenwand: true };
    for (const geschoss of ["eg", "og"]) { const e = verlegen(p, { geschoss }); assert.deepEqual(e.fehler, []); anwenden(p, e); }
    for (const medien of [["sw", "mw", "lu"], ["twk"], ["tww"], ["hvl"], ["hrl"]]) {
      const n = netz(p, { medien }); assert.deepEqual(n.offen, [], medien[0] + ": lose Enden"); assert.equal(n.netze.length, 1, medien[0] + ": ein Netz über beide Geschosse"); assert.equal(n.knoten.filter((k) => k.art === "anschluss" && !k.grad).length, 0);
    }
    // Außenwand: genau ein Durchgang, rechtwinklig, nie längs in der Wand (Innenmaß 9 × 7 m, Wand 36 cm)
    let quer = 0;
    for (const l of p.elemente.filter((x) => x.typ === "leitung" && x.medium === "sw" && x.geschoss === "eg")) for (const [a, b] of strecken(l)) {
      const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.02); let drin = 0;
      for (let i = 0; i <= n; i++) { const x = a[0] + ((b[0] - a[0]) * i) / n, y = a[1] + ((b[1] - a[1]) * i) / n; if (x > -0.35 && x < 9.35 && y > -0.35 && y < 7.35 && (x < -0.01 || x > 9.01 || y < -0.01 || y > 7.01)) drin++; }
      if (drin * 0.02 > 0.1) { quer += drin * 0.02; assert.ok(Math.abs(a[0] - b[0]) < 1e-3 || Math.abs(a[1] - b[1]) < 1e-3, "rechtwinklig"); }
    }
    assert.ok(quer > 0.3 && quer < 0.42, `ein Durchgang, nicht ${quer} m in der Wand (Kanal ${kanal})`);
  }
});
test("Stränge: fertiges Beispielhaus bleibt unverändert, unter dem Kanal kommt der Hinweis auf die Hebeanlage", () => {
  const h = straengeSetzen(beispielhaus(), { geschoss: "eg" }); assert.deepEqual([h.neu.map((e) => [e.medium, e.geschoss, e.pfeil]), h.geaendert, h.offen], [[["twz", "eg", "ende_von_oben"], ["twz", "og", "start_ab"]], [], []], "nur die Zirkulation kommt dazu");
  const p = zweiGeschosse([10.6, 5]); for (const e of p.elemente) if (e.art === "kanal") e.geschoss = "og";
  const s = straengeSetzen(p, { geschoss: "og", medien: ["sw"] }); assert.match(s.hinweise[0], /Erdgeschoss liegt unter dem Kanalanschluss.*Hebeanlage/); assert.equal(s.neu.length, 0);
});

// --- KI: Antworten sind nachgestellt, der echte Aufruf ist damit NICHT geprüft --------------------------
const punkte = (l) => l.map(([x, y]) => ({ x, y }));
test("KI: guter Vorschlag lenkt den Weg, das Ergebnis bleibt verbunden", async () => {
  const p = beispielProjekt(); let text;
  const gut = { medien: [{ medium: "hvl", verlegeart: "wie_regel", reihenfolge: [], wege: [punkte([[426, 432], [426, 350], [120, 350], [120, 440]])], grund: "Mittig durch den Flur." }], hinweise: ["Heizkörper in der Küche prüfen."] };
  const e = await verlegenMitKi(p, { ...G, hinweis: "Heizung mittig im Flur" }, async (t) => { text = t; return { antwort: gut, kosten: 0.02 }; });
  assert.match(text, /WUNSCH DES PLANERS\nHeizung mittig im Flur/); assert.ok(text.length < 4000, "kurz: " + text.length); assert.ok(!/Beispiel Leitungen|Bauherr/.test(text), "kein Projektname");
  assert.deepEqual(e.ki.benutzt, ["hvl"]); assert.equal(e.ki.gruende.hvl, "Mittig durch den Flur."); assert.equal(e.ki.kosten, 0.02); assert.deepEqual(e.fehler, []);
  assert.ok(e.neu.filter((l) => l.medium === "hvl").flatMap((l) => l.punkte).some((q) => q[1] > 3.4 && q[1] < 3.6), "läuft in der Flurmitte");
  anwenden(p, e); verbunden(p);
  // Reihe mit Reihenfolge
  const q = beispielProjekt(), a = anfrageBauen(q, G), k = (id) => [...a.ids].find((x) => x[1] === id)[0];
  const r = await verlegenMitKi(q, G, async () => ({ antwort: { medien: [{ medium: "twk", verlegeart: "reihe", reihenfolge: [k("g_wc2"), k("g_handwaschbecken")], wege: [], grund: "" }], hinweise: [] } }));
  assert.deepEqual(r.ki.benutzt, ["twk"]); anwenden(q, r); verbunden(q, ["twk"]);
});

test("KI: kaputte, unsinnige und fehlende Antworten fallen auf die festen Regeln zurück", async () => {
  const K = { ...G, medien: ["sw", "tww"] }, p = beispielProjekt(), basis = verlegen(p, K), sig = (e) => e.neu.map((l) => l.medium + JSON.stringify(l.punkte)).join();
  for (const antwort of [null, "Text", {}, { medien: "nein" }, { medien: [null, 5, { medium: "gas", wege: [] }], hinweise: 3 }, { medien: [{ medium: "sw", verlegeart: "quer", reihenfolge: ["G99"], wege: [punkte([[1e9, 0], [5, NaN]]), "x", [{ x: 1 }]] }], hinweise: [] }, { medien: [], hinweise: [] }]) {
    const e = await verlegenMitKi(p, K, async () => ({ antwort })); assert.equal(sig(e), sig(basis), JSON.stringify(antwort)); assert.deepEqual(e.ki.benutzt, []);
  }
  const f = await verlegenMitKi(p, K, async () => { throw new Error("Noch kein Claude-Schlüssel hinterlegt."); }); assert.equal(sig(f), sig(basis)); assert.match(f.ki.fehler, /Schlüssel/);
  assert.ok(!(await verlegenMitKi(p, K, async () => ({ antwort: { medien: [], hinweise: [] } }))).ki.fehler, "„Vorschlag ist gut“ ist kein Fehler");
  // Zickzack quer durchs Haus: wird für dieses Medium verworfen
  const wirr = { medien: [{ medium: "tww", verlegeart: "wie_regel", reihenfolge: [], wege: [punkte([[436, 432], [436, 20], [20, 20], [20, 260], [430, 260], [430, 20], [880, 20], [880, 690], [20, 690], [20, 558]])], grund: "?" }], hinweise: [] };
  const w = await verlegenMitKi(p, K, async () => ({ antwort: wirr })); assert.deepEqual(w.fehler, []); const n = (e) => e.bilanz.tww.laenge; assert.ok(n(w) <= 2 * n(basis) + 0.5); const q = klon(p); anwenden(q, w); verbunden(q, K.medien);
  // Verbotene Fläche bleibt verboten, auch wenn die KI hindurch will
  const s = beispielProjekt(), zu = bereich("sperre", 1, 2.9, 3.8, 3.9); s.elemente.push(zu);
  const v = await verlegenMitKi(s, { ...G, medien: ["hvl"] }, async () => ({ antwort: { medien: [{ medium: "hvl", verlegeart: "wie_regel", reihenfolge: [], wege: [punkte([[426, 432], [426, 350], [20, 350]])], grund: "" }], hinweise: [] } })); assert.deepEqual(v.fehler, []); assert.ok(!liegtIn(v.neu, zu.umriss));
  // Nichts zu verlegen: kein Aufruf, keine Kosten
  let gefragt = 0; const leer = beispielProjekt(); leer.elemente = leer.elemente.filter((x) => x.typ !== "gegenstand"); await verlegenMitKi(leer, K, async () => { gefragt++; }); assert.equal(gefragt, 0);
});

test("KI-Server: Anfrage, Kosten und Fehlermeldungen", async () => {
  let an; const c = (antwort) => ({ beta: { messages: { stream: (x) => { an = x; return { finalMessage: async () => { if (antwort instanceof Error) throw antwort; return antwort; } }; } } } });
  const ok = { stop_reason: "end_turn", model: "claude-opus-5-6", usage: { input_tokens: 2000, output_tokens: 1000 }, content: [{ type: "thinking", thinking: "" }, { type: "text", text: '{"medien":[],"hinweise":[]}' }] };
  const r = await routingKi({}, { text: "RÄUME" }, c(ok)); assert.deepEqual(r.antwort, { medien: [], hinweise: [] }); assert.ok(Math.abs(r.kosten - 0.028) < 1e-9);
  assert.equal(an.output_config.format.schema, ROUTING_SCHEMA); assert.equal(an.messages[0].content, "RÄUME");
  await assert.rejects(routingKi({}, { text: "x" }), /Noch kein Claude-Schlüssel/); await assert.rejects(routingKi({}, {}, c(ok)), /kein Grundriss/);
  for (const s of ["refusal", "max_tokens", "schema_enforcement_failed"]) await assert.rejects(routingKi({}, { text: "x" }, c({ ...ok, stop_reason: s })), (e) => e.status === 502 && /KI-Vorschlag|Vorschlag/.test(e.message));
  await assert.rejects(routingKi({}, { text: "x" }, c({ ...ok, content: [{ type: "text", text: "{kaputt" }] })), /nicht lesbar/); await assert.rejects(routingKi({}, { text: "x" }, c(new Error("weg"))), /keinen Vorschlag machen: weg/);
  assert.deepEqual(antwortPruefen(undefined, { medien: [], ids: new Map(), rahmen: [0, 0, 1, 1] }).plan, {});
});

test("Rechenzeit: ein Geschoss mit allen Medien bleibt flüssig", () => {
  const t = performance.now(), p = beispielProjekt(); assert.deepEqual(medienMitBedarf(p, "eg"), LEITUNG); verlegen(p, G); assert.ok(performance.now() - t < 5000);
});
