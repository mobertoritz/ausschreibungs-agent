// Leitungen in 3D: Höhen, Gefälle, Zusammenstöße, Lösungen zum Vergleichen
import { test } from "node:test";
import assert from "node:assert/strict";
import { beispielProjekt } from "../public/cad/beispiel.js";
import { beispielProjekt as engeWohnung } from "../public/cad/beispiel-routing.js";
import { mehrfamilienhaus } from "./hilfe/grundrisse.mjs";
import { MEDIEN, abstand, anschluesse, geschoss, netz, neuesElement, passt, pruefen, punktZ } from "../public/cad/modell.js";
import { berechne, eintragen } from "../public/cad/rechnen/netz-cad.js";
import { schemaAusProjekt } from "../public/cad/schema-modell.js";
import { hoeheAendern, punktSetzen, verschieben } from "../public/cad/bearbeiten.js";
import { szene } from "../public/cad/szene.js";
import { bauAus } from "../public/cad/hoehen.js";
import { pruefen3d } from "../public/cad/pruefen-3d.js";
import { anwenden, regelnAus, verlegen } from "../public/cad/routing.js";
import { anwenden3d, hoehenNeu, unterschied3d, verlegen3d, vorschlaege3d } from "../public/cad/routing-3d.js";
import { anfrageBauen, verlegen3dMitKi } from "../public/cad/routing-ki.js";

const HAUS = ["eg", "og"], klon = (x) => JSON.parse(JSON.stringify(x)), schwer = (p) => pruefen3d(p).meldungen.filter((m) => m.stufe === "fehler");
const fertig = (() => { const p = beispielProjekt(), erg = verlegen3d(p, { geschosse: HAUS, ersetzen: true }); return { p: anwenden3d(p, erg), erg }; })();
const haus = () => klon(fertig.p), rohre = (p, f = () => true) => p.elemente.filter((e) => e.typ === "leitung" && f(e));

// Eigene, einfache Gegenprobe: alle 2 cm ein Punkt je Leitung, Abstand Punkt zu Punkt
const abtasten = (p, e) => { const z0 = geschoss(p, e.geschoss).z, aus = []; for (let i = 1; i < e.punkte.length; i++) { const a = e.punkte[i - 1], b = e.punkte[i], d = [0, 1].map((k) => b[k] - a[k]).concat(punktZ(e, b) - punktZ(e, a)), n = Math.max(1, Math.ceil(Math.hypot(...d) / 0.02)); for (let k = 0; k <= n; k++) aus.push([a[0] + (d[0] * k) / n, a[1] + (d[1] * k) / n, z0 + punktZ(e, a) + (d[2] * k) / n]); } return aus; };

test("3D: beide Geschosse, alle drei Gewerke, ohne Mängel und alles angeschlossen", () => {
  const { p, erg } = fertig; assert.deepEqual(erg.fehler, []); assert.deepEqual(schwer(p), []); assert.deepEqual(pruefen(p).probleme, []);
  assert.deepEqual(new Set(erg.neu.map((e) => e.geschoss)), new Set(HAUS)); assert.deepEqual(new Set(erg.neu.map((e) => MEDIEN[e.medium].gewerk)), new Set(["abwasser", "trinkwasser", "heizung"]));
  assert.ok(erg.neu.every((e) => e.punkte.every((q) => q.length === 3 && q.every(Number.isFinite))), "jeder Punkt hat eine Höhe");
  for (const medien of [["sw", "mw", "lu"], ["twk"], ["tww"], ["hvl"], ["hrl"]]) { const n = netz(p, { medien }); assert.deepEqual(n.offen, [], medien[0]); assert.equal(n.knoten.filter((k) => k.art === "anschluss" && !k.grad).length, 0, medien[0]); }
  // Jede Leitung endet wirklich auf der Höhe des Anschlusses. Läuft sie darunter weiter, muss eine andere Leitung von dort hinaufführen
  const hinauf = (e, a, q) => p.elemente.some((l) => l.typ === "leitung" && l.geschoss === e.geschoss && l.medium === e.medium && l.punkte.some((o, i) => { // senkrechtes Stück am Anschluss, auf dem q liegt
    const u = l.punkte[i - 1]; if (!u || abstand(u, a.p) > 0.01 || abstand(o, a.p) > 0.01) return false;
    const unten = Math.min(u[2], o[2]), oben = Math.max(u[2], o[2]); return q[2] > unten - 0.02 && q[2] < oben + 0.02 && Math.abs(oben - a.p[2]) < 0.02;
  }));
  for (const e of erg.neu) for (const q of [e.punkte[0], e.punkte.at(-1)]) for (const g of p.elemente) if (g.typ === "gegenstand" && g.geschoss === e.geschoss) for (const a of anschluesse(g, p.massstab)) if (passt(a.medium, e.medium) && abstand(a.p, q) < 0.01 && (e.medium !== "sw" || g.art !== "kanal")) assert.ok(Math.abs((a.p[2] || 0) - q[2]) < 0.02 || hinauf(e, a, q), `${g.art} ${e.medium}: ${a.p[2]} statt ${q[2]}`);
});

test("3D: Gegenprobe Punkt für Punkt, fremde Rohre berühren sich nirgends", () => {
  const { p } = fertig, l = rohre(p).map((e) => ({ e, q: abtasten(p, e), box: null })), AD = { 10: 12, 12: 15, 15: 18, 20: 22, 25: 28, 32: 35 };
  const r = (e) => (MEDIEN[e.medium].gewerk === "abwasser" ? (e.dn === 100 ? 110 : e.dn) : AD[e.dn] || e.dn) / 2000;
  for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) {
    const a = l[i], b = l[j]; if (passt(a.e.medium, b.e.medium)) continue; let d = Infinity;
    for (const x of a.q) for (const y of b.q) { const h = (x[0] - y[0]) ** 2 + (x[1] - y[1]) ** 2 + (x[2] - y[2]) ** 2; if (h < d) d = h; }
    assert.ok(Math.sqrt(d) > r(a.e) + r(b.e) - 0.002, `${a.e.medium} und ${b.e.medium} im ${a.e.geschoss}: ${Math.sqrt(d)}`);
  }
});

test("3D: Abwasser fällt überall, Grundriss bleibt sauber", () => {
  const { p } = fertig;
  for (const e of rohre(p, (x) => x.medium === "sw")) for (let i = 1, s = null; i < e.punkte.length; i++) {
    const l = abstand(e.punkte[i - 1], e.punkte[i]), dz = e.punkte[i][2] - e.punkte[i - 1][2]; if (l < 0.05) continue;
    assert.ok(Math.abs(dz) / l > 0.009, `Gefälle ${dz / l}`); if (s == null) s = Math.sign(dz); assert.equal(Math.sign(dz), s, "eine Richtung");
  }
  for (const gid of HAUS) for (const t of szene(p, gid)) if (t.p && rohre(p).some((e) => e.id === t.e)) for (let i = 1; i < t.p.length; i++) assert.ok(abstand(t.p[i - 1], t.p[i]) > 1e-4, "kein doppelter Punkt im Plan");
});

test("3D: 2D-Verlegen bleibt ohne Höhen, 3D hebt nur seine eigenen Leitungen", () => {
  const p = beispielProjekt(); p.elemente = p.elemente.filter((e) => e.typ !== "leitung");
  const e = verlegen(p, { geschoss: "og" }); assert.ok(e.neu.length && e.neu.every((x) => x.punkte.every((q) => q.length === 2) && !x.auto.dreid));
  // Von Hand Gezeichnetes bleibt ohne „ersetzen“ stehen
  const h = beispielProjekt(), vorher = JSON.stringify(rohre(h)), r = verlegen3d(h, { geschosse: HAUS }); assert.deepEqual(r.entfernt, []); anwenden3d(h, r); assert.equal(JSON.stringify(rohre(h).filter((x) => !r.neu.some((n) => n.id === x.id))), vorher);
  assert.ok(schwer(h).some((m) => m.art === "gefaelle" && /waagerecht/.test(m.text)), "flache Abwasserleitungen werden gemeldet");
});

test("3D: Prüfung findet eingebaute Fehler", () => {
  const p = haus(), k = rohre(p, (e) => e.medium === "twk").sort((a, b) => b.punkte.length - a.punkte.length)[0], i = k.punkte.findIndex((q, n) => n && abstand(q, k.punkte[n - 1]) > 0.3), a = k.punkte[i - 1], b = k.punkte[i], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], quer = Math.abs(a[0] - b[0]) > Math.abs(a[1] - b[1]) ? [0, 0.2] : [0.2, 0];
  p.elemente.push(neuesElement("leitung", { geschoss: k.geschoss, medium: "hvl", layer: "hvl", dn: 15, punkte: [[m[0] - quer[0], m[1] - quer[1], m[2]], [m[0] + quer[0], m[1] + quer[1], m[2]]] }));
  const s = schwer(p).filter((x) => x.art === "stoss" && x.els.includes(k.id) && x.els.includes(p.elemente.at(-1).id)); assert.equal(s.length, 1); assert.match(s[0].text, /stoßen zusammen/); assert.ok(abstand(s[0].p, m) < 0.05, "Stelle stimmt");
  const g = haus(), sw = rohre(g, (e) => e.medium === "sw" && e.punkte.some((q, n) => n && abstand(q, e.punkte[n - 1]) > 0.5))[0]; sw.punkte = sw.punkte.map((q) => [q[0], q[1], sw.punkte[0][2]]);
  assert.ok(schwer(g).some((x) => x.art === "gefaelle" && x.els.includes(sw.id)), "Leitung ohne Gefälle");
});

test("3D: geänderte Höhenregeln wirken, unmögliche werden erklärt", () => {
  const lege = (routing, opt, frei) => { const p = beispielProjekt(); p.einstellungen = { ...p.einstellungen, routing }; if (frei) p.elemente.find((e) => e.art === "wanne").p = [9.44, 6.6]; const erg = verlegen3d(p, { geschosse: HAUS, ersetzen: true, ...opt }); return { p: anwenden3d(p, erg), erg }; };
  const d = lege({ heizung: { lage: "decke" } }, { medien: ["hvl", "hrl"] }); assert.deepEqual(d.erg.fehler, []);
  for (const gid of HAUS) assert.ok(d.erg.neu.filter((e) => e.geschoss === gid).some((e) => e.punkte.some((q) => q[2] > 1.9)), "Heizung hängt unter der Decke");
  const w = lege({ abwasser: { lage: "vorwand" } }, { medien: ["sw"] }, true /* Wanne steht frei im Raum */); assert.ok(w.erg.fehler.some((f) => /kein Weg gefunden.*Wähle in den Einstellungen eine andere Höhenlage/s.test(f.text) && f.el || f.els));
  const u = lege({ heizung: { lage: "darunter" } }, { medien: ["hvl"], geschosse: ["og"] }); assert.match(u.erg.fehler[0].text, /Decke außerhalb des Schachts durchbohrt werden darf/);
  const e = lege({ bau: { aufbau: 0.06, estrich: 0.05 }, trinkwasser: { lage: "boden" } }, { medien: ["twk"] }); assert.ok(schwer(e.p).some((m) => /passt nicht unter den Estrich.*1 cm Platz/.test(m.text)));
  assert.deepEqual([bauAus({ bau: { aufbau: 99, decke: "x" } }).aufbau, bauAus({ bau: { aufbau: 99, decke: "x" } }).decke], [0.6, 0.2]); assert.equal(regelnAus({ abwasser: { lage: "decke" } }).abwasser.lage, "auto", "Abwasser nie unter die eigene Decke");
});

test("3D: Berechnen und danach Höhen neu ordnen", () => {
  const p = haus(); const r = berechne(p, {});
  for (const g of ["abwasser", "trinkwasser", "heizung"]) assert.deepEqual(r[g].meldungen.filter((m) => m.stufe === "fehler"), [], g);
  eintragen(p, r); const geraete = (x) => JSON.stringify(schemaAusProjekt(x).schema).match(/"typ":"gegenstand"/g).length; assert.equal(geraete(p), geraete(beispielProjekt()), "Schema enthält dieselben Gegenstände");
  const wege = (x) => rohre(x).map((e) => e.id + JSON.stringify(e.punkte.filter((q, i) => !i || abstand(q, e.punkte[i - 1]) > 1e-4).map((q) => q.slice(0, 2)))).sort();
  const vor = rohre(p).length, erg = hoehenNeu(p); anwenden3d(p, erg); assert.equal(rohre(p).length, vor); assert.deepEqual(schwer(p), []); assert.ok(wege(p).length);
  assert.deepEqual(new Set(rohre(p).map((e) => e.id)), new Set(rohre(fertig.p).map((e) => e.id)), "gleiche Leitungen");
});

test("3D: mehrere Lösungen je Gewerk, beste zuerst", () => {
  const p = beispielProjekt(), l = vorschlaege3d(p, { geschosse: HAUS, ersetzen: true });
  for (const g of ["abwasser", "trinkwasser", "heizung"]) { assert.ok(l[g].length >= 2, g); assert.equal(l[g][0].kennwerte.maengel, 0, g); assert.equal(new Set(l[g].map((x) => x.id)).size, l[g].length); assert.ok(l[g].every((x) => x.text && x.erg.neu.length && x.kennwerte.laenge > 0)); }
  for (const g of ["abwasser", "trinkwasser", "heizung"]) anwenden3d(p, l[g][0].erg); assert.deepEqual(schwer(p), []);
});

test("3D: Gewerk für Gewerk wählen, am Ende ein Ergebnis zum Übernehmen", () => {
  const vor = beispielProjekt(), p = klon(vor), alt = JSON.stringify(vor);
  for (const [g, i] of [["abwasser", 0], ["trinkwasser", 1], ["heizung", 0]]) { const l = vorschlaege3d(p, { geschosse: HAUS, ersetzen: true, fuer: g }); assert.deepEqual(Object.keys(l), [g]); assert.ok(l[g].length > i); anwenden(p, l[g][i].erg); }
  const u = unterschied3d(vor, p); assert.equal(new Set(u.neu.map((e) => e.id)).size, u.neu.length, "nichts doppelt"); assert.equal(JSON.stringify(vor), alt, "bis dahin unverändert");
  const q = anwenden3d(klon(vor), u), sig = (x) => rohre(x).map((e) => e.id + JSON.stringify(e.punkte)).sort(); assert.deepEqual(sig(q), sig(p)); assert.deepEqual(schwer(q), []);
  assert.ok(q.elemente.find((e) => e.art === "kanal").z < 0, "Kanaltiefe geht mit");
});

test("3D: Mehrfamilienhaus mit Zirkulation und enge Wohnung ohne zu enge Stellen", () => {
  const p = mehrfamilienhaus(), gids = p.geschosse.map((g) => g.id), erg = verlegen3d(p, { geschosse: gids }); assert.deepEqual(erg.fehler, []); assert.ok(erg.neu.some((e) => e.medium === "twz"), "Zirkulation dabei");
  anwenden3d(p, erg); assert.deepEqual(schwer(p).map((m) => m.text), []); assert.deepEqual(pruefen(p).probleme, []);
  for (const medien of [["sw", "mw", "lu"], ["twk"], ["tww"], ["hvl"], ["hrl"]]) { const n = netz(p, { medien }); assert.deepEqual(n.offen, [], medien[0]); assert.equal(n.knoten.filter((k) => k.art === "anschluss" && !k.grad).length, 0, medien[0]); }
  assert.ok(rohre(p, (e) => e.geschoss === "kg" && e.medium === "hvl").some((e) => e.punkte.some((q) => q[2] > 1.5)), "im Keller unter der Decke");
  assert.ok(rohre(p, (e) => e.geschoss === "og" && MEDIEN[e.medium].gewerk !== "abwasser").every((e) => e.punkte.every((q) => q[2] < 1.3)), "in der Wohnung nicht");
  const w = engeWohnung(); anwenden3d(w, verlegen3d(w, { geschosse: ["eg"] })); assert.deepEqual(schwer(w).map((m) => m.text), []);
});

test("3D: wirklich zu wenig Platz wird verständlich gemeldet", () => {
  const p = beispielProjekt(); p.einstellungen = { ...p.einstellungen, routing: { bau: { aufbau: 0.09, estrich: 0.05 }, trinkwasser: { lage: "boden" }, heizung: { lage: "boden" } } };
  const m = verlegen3d(p, { geschosse: ["og"], ersetzen: true }).pruefung.meldungen.filter((x) => x.stufe === "fehler"); assert.ok(m.length); assert.ok(m.every((x) => x.els.length && x.text.length > 20)); assert.ok(m.some((x) => /Zum Kreuzen brauchen sie [\d,]+ cm, im Fußboden sind nur 4 cm Platz\. Andere Höhenlage wählen/.test(x.text)));
});

test("3D: Beschriftungen gehen mit, Bearbeiten hält senkrechte Stücke zusammen", () => {
  const p = haus(), ids = new Set(p.elemente.map((e) => e.id)), t = p.elemente.filter((e) => e.typ === "text" && e.bezug); assert.ok(t.length > 5 && t.every((e) => ids.has(e.bezug)));
  assert.ok(t.some((x) => rohre(p).some((e) => e.id === x.bezug)), "neue Leitungen sind beschriftet");
  const e = rohre(p, (x) => x.punkte.some((q, i) => i && i < x.punkte.length - 1 && abstand(q, x.punkte[i - 1]) < 1e-4))[0], i = e.punkte.findIndex((q, n) => n && abstand(q, e.punkte[n - 1]) < 1e-4), alt = klon(e.punkte);
  punktSetzen(p, e.id, "punkte", i, [alt[i][0] + 0.1, alt[i][1]]); const neu = p.elemente.find((x) => x.id === e.id).punkte; assert.ok(abstand(neu[i], neu[i - 1]) < 1e-4); assert.equal(neu[i][2], alt[i][2]); assert.equal(neu[i - 1][2], alt[i - 1][2]);
  const q = haus(); verschieben(q, q.elemente.map((x) => x.id), 1, 0); for (const x of rohre(q)) { const v = fertig.p.elemente.find((y) => y.id === x.id); assert.deepEqual(x.punkte.map((k) => k[2]), v.punkte.map((k) => k[2])); }
  const h = haus(), f = rohre(h, (x) => x.punkte.length === 2)[0] || rohre(h)[0], z = f.punkte.map((k) => k[2]); hoeheAendern(h, f.id, 0.1); assert.ok(h.elemente.find((x) => x.id === f.id).punkte.some((k, n) => Math.abs(k[2] - z[n] - 0.1) < 1e-6));
});

// Antworten sind nachgestellt, der echte Claude-Aufruf ist damit NICHT geprüft
test("3D mit KI: Höhenlage wird übernommen, Schlechtes und Fehler fallen zurück", async () => {
  const O = { geschosse: HAUS, medien: ["hvl", "hrl"], ersetzen: true }, basis = verlegen3d(beispielProjekt(), O), sig = (e) => e.neu.map((l) => l.medium + JSON.stringify(l.punkte)).sort().join();
  const texte = [], gut = await verlegen3dMitKi(beispielProjekt(), O, async (t) => { texte.push(t); return { antwort: { medien: ["hvl", "hrl"].map((medium) => ({ medium, verlegeart: "wie_regel", reihenfolge: [], wege: [], lage: "decke", grund: "Estrich bleibt frei." })), hinweise: [] }, kosten: 0.01 }; });
  assert.equal(texte.length, 2, "eine Anfrage je Geschoss"); assert.match(texte[0], /HÖHEN \(3D\)\nGeschosshöhe/); assert.ok(!/Beispielhaus|Bauherr/.test(texte.join())); assert.ok(Math.abs(gut.ki.kosten - 0.02) < 1e-9);
  assert.deepEqual(gut.fehler, []); assert.ok(gut.ki.benutzt.includes("hvl")); assert.ok(gut.neu.some((e) => e.medium === "hvl" && e.punkte.some((q) => q[2] > 1.9)));
  for (const antwort of [null, { medien: [{ medium: "hvl", lage: "weltraum", wege: [] }], hinweise: [] }]) assert.equal(sig(await verlegen3dMitKi(beispielProjekt(), O, async () => ({ antwort }))), sig(basis));
  const f = await verlegen3dMitKi(beispielProjekt(), O, async () => { throw new Error("Noch kein Claude-Schlüssel hinterlegt."); }); assert.equal(sig(f), sig(basis)); assert.match(f.ki.fehler, /Schlüssel/);
  assert.ok(!/HÖHEN/.test(anfrageBauen(beispielProjekt(), { geschoss: "eg" }).text), "2D fragt wie bisher");
});

test("Eine Leitung ragt an zwei Stellen aus dem Fußboden: eine Meldung, beide Stellen, damit das Verlegen beiden ausweicht", () => {
  const p = beispielProjekt(); p.elemente = p.elemente.filter((e) => e.typ !== "leitung"); p.elemente.push(neuesElement("leitung", { geschoss: "eg", medium: "twk", dn: 15, punkte: [[1, 2, -0.08], [2, 2, -0.08], [2, 2, 0], [2.1, 2, 0], [2.1, 2, -0.08], [3, 2, -0.08], [3, 2, 0], [3.1, 2, 0], [3.1, 2, -0.08], [3.2, 2, -0.08]] }));
  const m = pruefen3d(p).meldungen.filter((x) => x.art === "lage"); assert.equal(m.length, 1); assert.match(m[0].text, /passt nicht unter den Estrich/); assert.deepEqual(m[0].stellen.map((q) => Math.round(q[0])), [2, 3]);
});
