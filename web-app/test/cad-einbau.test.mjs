// Einbau an der Wand: Schlitz in dicker Wand, Vorwand vor dünner Wand, sichtbar im Keller
import test from "node:test";
import assert from "node:assert/strict";
import { einbauFuer, einbauHinweise, einbauWaehlen, einbauen, schlitzTiefeFuer, wandHinter } from "../public/cad/einbau.js";
import { abstand, anschluesse, neuesElement, neuesProjekt, pruefen } from "../public/cad/modell.js";
import { anwenden3d, verlegen3d } from "../public/cad/routing-3d.js";
import { restwand } from "../public/cad/praxisregeln.js";
import { pruefen3d } from "../public/cad/pruefen-3d.js";
import { abgleichen, geplante, nachVerlegen, schlitze } from "../public/cad/durchbrueche.js";
import { beispielProjekt } from "../public/cad/beispiel.js";

// Eine Wand an y = 0, der Raum liegt darüber (y > 0)
function raum(dicke, name = "Erdgeschoss", art = "innen") {
  const p = neuesProjekt("Wand"), g = p.geschosse[0]; g.name = name; if (/Keller/.test(name)) g.kurz = "KG";
  p.elemente.push(neuesElement("wand", { geschoss: g.id, a: [0, -dicke / 2], b: [6, -dicke / 2], dicke, art }));
  return { p, g: g.id, dazu: (art, x, mehr = {}) => { const e = neuesElement("gegenstand", { geschoss: g.id, art, p: [x, 0], drehung: 0, ...mehr }); p.elemente.push(e); return e; }, el: (id) => p.elemente.find((e) => e.id === id) };
}

test("Dicke Wand: Schlitz. Dünne Wand und WC: Vorwand. Keller: sichtbar. Ohne Wand: nichts", () => {
  const dick = raum(0.365), w = dick.dazu("waschtisch", 2), wc = dick.dazu("wc", 4); einbauen(dick.p, dick.g);
  assert.equal(dick.el(w.id).einbau, "wand"); assert.equal(dick.el(wc.id).einbau, "vorwand"); assert.ok(dick.el(wc.id).vorwand >= 0.12);
  for (const a of anschluesse(dick.el(w.id))) assert.ok(a.p[1] < -0.03 && a.p[1] > -0.08, `${a.medium} liegt im Schlitz`);
  const duenn = raum(0.115), d = duenn.dazu("waschtisch", 2); einbauen(duenn.p, duenn.g); assert.equal(duenn.el(d.id).einbau, "vorwand");
  for (const a of anschluesse(duenn.el(d.id))) assert.ok(a.p[1] > 0.02 && a.p[1] < duenn.el(d.id).vorwand, `${a.medium} liegt in der Vorwand, nicht in der Mauer`);
  const kg = raum(0.365, "Kellergeschoss"), k = kg.dazu("ausguss", 2); einbauen(kg.p, kg.g); assert.equal(kg.el(k.id).einbau, "putz"); assert.ok(anschluesse(kg.el(k.id)).every((a) => a.p[1] > 0));
  const frei = raum(0.365), f = frei.dazu("waschtisch", 2, { p: [2, 1.5] }); assert.equal(wandHinter(frei.p, f), null); assert.deepEqual(einbauFuer(frei.p, f), {});
  assert.deepEqual(einbauHinweise(frei.p, frei.g), []); einbauWaehlen(frei.p, [f.id], "vorwand"); assert.match(einbauHinweise(frei.p, frei.g)[0].text, /„in der Vorwand“ ist eingestellt, aber direkt dahinter steht keine Wand/);
  const h = beispielProjekt(); for (const e of h.elemente.filter((x) => x.art === "wanne")) assert.ok(["wand", "vorwand"].includes(e.einbau), "Wanne im Beispielhaus steht an der Wand");
});

test("Außenwand: keine Wasserrohre im Schlitz, sondern Vorwand, in der Küche vor der Wand. Dickere Wände brauchen mehr Rest", () => {
  const a = raum(0.365, "Erdgeschoss", "aussen"), w = a.dazu("waschtisch", 2), s = a.dazu("spuele", 4); einbauen(a.p, a.g);
  assert.equal(a.el(w.id).einbau, "vorwand"); assert.equal(a.el(s.id).einbau, "putz"); for (const x of anschluesse(a.el(s.id))) assert.ok(x.p[1] > 0, `${x.medium} liegt vor der Wand`);
  einbauWaehlen(a.p, [w.id], "wand"); assert.equal(a.el(w.id).einbau, "wand", "von Hand geht es trotzdem");
  assert.deepEqual([0.115, 0.24, 0.3, 0.365].map(restwand), [0.115, 0.115, 0.175, 0.24]);
});

test("Sitzt gegenüber schon ein Schlitz und bleibt zu wenig Wand stehen, wird es eine Vorwand", () => {
  const r = raum(0.24), a = r.dazu("waschtisch", 2), b = r.dazu("waschtisch", 2, { p: [2, -0.24], drehung: 180 }); assert.ok(0.24 - 2 * schlitzTiefeFuer(r.p, a) < 0.115);
  einbauen(r.p, r.g); assert.deepEqual([r.el(a.id).einbau, r.el(b.id).einbau].sort(), ["vorwand", "wand"]);
});

test("Von Hand gewählter Schlitz in dünner Wand: verständlicher Hinweis, „automatisch“ macht es wieder richtig", () => {
  const r = raum(0.115), e = r.dazu("waschtisch", 2); einbauWaehlen(r.p, [e.id], "wand"); assert.equal(r.el(e.id).einbau, "wand");
  const h = einbauHinweise(r.p, r.g).find((x) => x.els.includes(e.id)); assert.match(h.text, /Die Wand ist nur 11,5 cm dick/); assert.match(h.text, /Vorwand/);
  einbauen(r.p, r.g); assert.equal(r.el(e.id).einbau, "wand", "die Wahl von Hand bleibt");
  einbauWaehlen(r.p, [e.id], ""); assert.equal(r.el(e.id).einbau, "vorwand"); assert.ok(!r.el(e.id).einbauWahl); assert.ok(!einbauHinweise(r.p, r.g).some((x) => /nur 11,5/.test(x.text)));
});

test("Vorhandene Leitungen wandern mit und bleiben angeschlossen", () => {
  const r = raum(0.365), e = r.dazu("waschtisch", 2), a = anschluesse(e).find((x) => x.medium === "twk"), l = neuesElement("leitung", { geschoss: r.g, medium: "twk", layer: "twk", dn: 15, punkte: [[a.p[0], 2, 0], [a.p[0], a.p[1], 0], [a.p[0], a.p[1], a.p[2]]] }); r.p.elemente.push(l);
  const vorher = JSON.stringify(l);
  for (const wahl of ["wand", "vorwand", "putz", "wand"]) {
    einbauWaehlen(r.p, [e.id], wahl); const n = r.el(l.id), an = anschluesse(r.el(e.id)).find((x) => x.medium === "twk"), q = n.punkte[n.punkte.length - 1];
    assert.ok(abstand(q, an.p) < 0.002, wahl); assert.equal(n.punkte.length, 3, "kein Knick zu viel"); assert.ok(abstand(n.punkte[1], q) < 0.002, "das Rohr kommt senkrecht hoch");
  }
  assert.equal(JSON.stringify(l), vorher, "alter Stand bleibt für Rückgängig");
});

// Im Beispielhaus stehen alle Gegenstände an Außenwänden oder dünnen Wänden: den Schlitz am Waschtisch wählt hier der Nutzer
const mitSchlitz = () => { const p = beispielProjekt(); einbauWaehlen(p, p.elemente.filter((e) => e.art === "waschtisch").map((e) => e.id), "wand"); return p; };
test("Beispielhaus: Leitungen enden im Schlitz oder in der Vorwand, Schlitze sind vorgesehen und als ungeprüft genannt, Speichern behält alles", () => {
  const p = mitSchlitz(), e = verlegen3d(p, { geschosse: p.geschosse.map((g) => g.id), ersetzen: true }); anwenden3d(p, e); assert.deepEqual(e.fehler, []);
  const geraete = p.elemente.filter((x) => x.einbau), ids = new Set(p.elemente.filter((x) => x.typ === "leitung").map((x) => x.id)), s = schlitze(p); assert.ok(geraete.length > 4);
  for (const g of geraete) for (const a of anschluesse(g)) assert.ok(p.elemente.some((l) => l.typ === "leitung" && l.geschoss === g.geschoss && l.medium === a.medium && l.punkte.some((q) => abstand(q, a.p) < 0.002)), `${g.art} ${a.medium}`);
  for (const g of geraete.filter((x) => x.einbau === "wand")) assert.ok(s.some((x) => x.geschoss === g.geschoss && x.art === "senkrecht" && abstand(x.p, g.p) < 0.7), `Schlitz für ${g.art}`);
  assert.ok(s.every((x) => x.els.every((i) => ids.has(i))), "Schlitze nennen nur Leitungen");
  const m = pruefen3d(p).meldungen.filter((x) => /Wandschlitz/.test(x.text)); assert.ok(m.length && m.every((x) => x.stufe === "hinweis" && /nicht mit der Norm abgeglichen/.test(x.text)));
  const q = pruefen(JSON.parse(JSON.stringify(p))).projekt; for (const g of geraete) { const n = q.elemente.find((x) => x.id === g.id); assert.deepEqual([n.einbau, n.vorwand], [g.einbau, g.vorwand]); }
});

test("Nach dem Verlegen sind die Schlitze eingezeichnet; geplante Durchbrüche ziehen mit, ohne Plan kommen keine dazu", () => {
  const p = mitSchlitz(); p.elemente = p.elemente.filter((e) => e.typ !== "durchbruch"); anwenden3d(p, verlegen3d(p, { geschosse: p.geschosse.map((g) => g.id), ersetzen: true })); nachVerlegen(p);
  const n = geplante(p).length; assert.equal(n, schlitze(p).length); assert.ok(n > 0 && geplante(p).every((e) => e.art === "senkrecht" || e.art === "waagerecht"));
  assert.equal(nachVerlegen(p).ids.length, 0, "zweites Mal ändert nichts"); assert.equal(geplante(p).length, n);
  abgleichen(p); const alle = geplante(p).length; assert.ok(alle > n); p.elemente = p.elemente.filter((e) => e.typ !== "leitung"); nachVerlegen(p); assert.equal(geplante(p).filter((e) => e.art === "wand").length, 0, "Durchbrüche ohne Leitung verschwinden");
});
