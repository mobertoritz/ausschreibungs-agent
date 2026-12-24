import { test } from "node:test";
import assert from "node:assert/strict";
import { beispielProjekt } from "../public/cad/beispiel.js";
import { neuesElement, neuesProjekt, pruefen } from "../public/cad/modell.js";
import { autoBeschriften } from "../public/cad/bearbeiten.js";
import { massstabWechseln } from "../public/cad/massstab.js";
import { abgleichen, ermitteln, geplante, liste, tabelle, vonHand } from "../public/cad/durchbrueche.js";

function haus() {
  const p = neuesProjekt("Test"), g = p.geschosse[0].id;
  p.elemente.push(neuesElement("wand", { id: "w", geschoss: g, a: [0, 0], b: [10, 0], dicke: 0.24, art: "innen" }));
  const rohr = (id, x, medium, dn, mehr) => { const e = neuesElement("leitung", { id, geschoss: g, medium, layer: medium, dn, z: 0.5, punkte: [[x, -1], [x, 1]], ...mehr }); p.elemente.push(e); return e; };
  return { p, g, rohr };
}

test("Leitung durch die Wand ergibt einen Durchbruch an der richtigen Stelle", () => {
  const { p, rohr } = haus(); rohr("a", 2, "sw", 100);
  const [d, ...rest] = ermitteln(p);
  assert.equal(rest.length, 0); assert.equal(d.art, "wand"); assert.equal(d.form, "rund"); assert.equal(d.tiefe, 0.24);
  assert.deepEqual(d.p, [2, 0]); assert.ok(d.breite >= 0.16 && d.breite <= 0.2, d.breite); assert.equal(d.z, 0.5);
});
test("dicht nebeneinander wird einer, weit auseinander bleiben zwei", () => {
  const { p, rohr } = haus(); rohr("a", 2, "twk", 20); rohr("b", 2.12, "tww", 20); rohr("c", 6, "twk", 20);
  const l = ermitteln(p); assert.equal(l.length, 2);
  const eck = l.find((x) => x.form === "eckig"); assert.deepEqual(eck.els.sort(), ["a", "b"]); assert.ok(Math.abs((eck.breite * 100) % 5) < 1e-6 || Math.abs(((eck.breite * 100) % 5) - 5) < 1e-6);
});
test("durch eine Tür braucht es keinen Durchbruch", () => {
  const { p, rohr, g } = haus(); rohr("a", 2, "twk", 20); p.elemente.push(neuesElement("oeffnung", { geschoss: g, wand: "w", art: "tuer", abstand: 2, breite: 1, hoehe: 2.1 }));
  assert.equal(ermitteln(p).length, 0);
});
test("Abgleichen: Nummern, Freigaben und Handmaße bleiben, Änderungen fallen auf", () => {
  const { p, rohr } = haus(), a = rohr("a", 2, "twk", 20); rohr("b", 6, "twk", 20);
  assert.equal(abgleichen(p).neu.length, 2);
  assert.equal(abgleichen(p).gleich.length, 2, "zweimal suchen ändert nichts");
  const [d1, d2] = geplante(p), nr = d1.nr; d1.status = "frei"; d2.fest = true; d2.breite = d2.hoehe = 0.5;
  a.punkte = [[2.4, -1], [2.4, 1]];
  const vorher = JSON.stringify(p); assert.deepEqual(abgleichen(p, { probe: true }).geaendert, [nr]); assert.equal(JSON.stringify(p), vorher, "Probe ändert nichts");
  abgleichen(p); assert.equal(d1.nr, nr); assert.equal(d1.status, "pruefen"); assert.deepEqual(d1.p, [2.4, 0]); assert.equal(d2.breite, 0.5);
});
test("Leitung weg: geplante verschwinden, freigegebene bleiben als entfallen stehen", () => {
  const { p, rohr } = haus(); rohr("a", 2, "twk", 20); rohr("b", 6, "twk", 20); abgleichen(p); geplante(p)[0].status = "frei";
  p.elemente = p.elemente.filter((e) => e.typ !== "leitung"); const r = abgleichen(p);
  assert.equal(r.entfernt.length, 1); assert.equal(r.entfallen.length, 1); assert.equal(geplante(p).length, 1); assert.equal(liste(p)[0].status, "entfällt");
});
test("von Hand: auf der Wand ein Wanddurchbruch, sonst in der Decke, beim Abgleichen unberührt", () => {
  const { p, g } = haus(); vonHand(p, g, [3, 0.05], { breite: 0.3, hoehe: 0.2, uk: 1 }); vonHand(p, g, [3, 3], { breite: 0.3, hoehe: 0.2 });
  assert.deepEqual(geplante(p).map((e) => e.art), ["wand", "decke"]); assert.equal(geplante(p)[0].z, 1.1); abgleichen(p); assert.equal(geplante(p).length, 2);
});
test("Beispielhaus: Decken, Beschriftung, Excel-Liste, Speichern", () => {
  const p = beispielProjekt(); abgleichen(p); const n = geplante(p).length; assert.ok(n > 5); assert.ok(geplante(p).some((e) => e.art === "decke"));
  assert.equal(new Set(geplante(p).map((e) => e.nr)).size, n, "Nummern sind eindeutig");
  const ids = geplante(p).filter((e) => e.geschoss === "eg").map((e) => e.id); assert.equal(autoBeschriften(p, "eg", { ids }).length, ids.length);
  const [name, zeilen] = tabelle(p); assert.equal(name, "Durchbrüche"); assert.equal(zeilen.length, n + 1); assert.ok(zeilen.every((z) => z.length === zeilen[0].length));
  const q = pruefen(JSON.parse(JSON.stringify(p))); assert.deepEqual(q.projekt.elemente.filter((e) => e.typ === "durchbruch"), geplante(p));
});
test("leeres Projekt: keine Durchbrüche, kein Fehler", () => { const p = neuesProjekt("leer"); assert.deepEqual(abgleichen(p), { neu: [], geaendert: [], gleich: [], entfernt: [], entfallen: [] }); assert.deepEqual(liste(p), []); });
test("Maßstab wechseln: Beschriftung der Durchbrüche wird mit angepasst und nicht doppelt", () => {
  const p = beispielProjekt(); abgleichen(p); const ids = geplante(p).filter((e) => e.geschoss === "eg").map((e) => e.id); autoBeschriften(p, "eg", { ids });
  massstabWechseln(p, 100); const t = p.elemente.filter((e) => e.typ === "text" && ids.includes(e.bezug)); assert.equal(t.length, ids.length); assert.ok(t.every((e) => e.hoehe === 1.8));
});
