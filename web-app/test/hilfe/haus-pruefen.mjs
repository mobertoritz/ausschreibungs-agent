// Prüfungen an einem fertig gerechneten „Ganzen Haus“. Rechnen dauert Minuten, deshalb teilen sich mehrere Prüfungen dasselbe Haus.
import assert from "node:assert/strict";
import { KATALOG } from "../../public/cad/katalog.js";
import { pruefliste } from "../../public/cad/ganzes-haus.js";
import { durchGeraete, imUmriss, insWelt } from "../../public/cad/modell.js";
import { deckt, drin, seitenabstand } from "../../public/cad/platzieren.js";
import { pruefen3d } from "../../public/cad/pruefen-3d.js";
import { berechne } from "../../public/cad/rechnen/netz-cad.js";
import { gebaut } from "../../public/cad/abwasser-boegen.js";
import { steileEcken } from "./bogen-pruefen.mjs";
import * as hf from "../../src/heizlast/heizflaechen.js";

// Abwasser überall mit 45°. Wo es nicht passt, steht die Stelle in der Meldeliste
export function abwasser45(p) { const eng = gebaut(p).eng; assert.deepEqual(steileEcken(p).filter((x) => !eng.some((y) => y.geschoss === x.geschoss && Math.hypot(...y.p.map((v, i) => v - x.p[i])) < 0.05)), []); assert.ok(eng.length <= 1, JSON.stringify(eng)); }
// Kein Zusammenstoß, kein Rohr durch ein Gerät, nichts fehlt
export function nichtsOffen(p) {
  abwasser45(p);
  assert.deepEqual(pruefen3d(p).meldungen.filter((m) => m.stufe === "fehler").map((m) => m.text), []);
  for (const g of p.geschosse) assert.equal(durchGeraete(p, g.id).length, 0);
  assert.deepEqual(pruefliste(p).filter((x) => x.stufe === "fehlt").map((x) => x.text), []);
}
// Steht der Gegenstand samt seinem Seitenabstand frei im Raum? 1 cm Spiel
export function frei(p, e) {
  const k = KATALOG[e.art], s = Math.max(0, seitenabstand(p, e.art) - 0.01), R = [[-k.breite / 2 - s, 0], [k.breite / 2 + s, 0], [k.breite / 2 + s, k.tiefe], [-k.breite / 2 - s, k.tiefe]].map((q) => insWelt(e, q));
  const raum = p.elemente.find((x) => x.typ === "raum" && x.geschoss === e.geschoss && imUmriss(x.umriss, insWelt(e, [0, k.tiefe / 2]))), schacht = p.elemente.filter((x) => x.typ === "bereich" && x.art === "schacht" && x.geschoss === e.geschoss);
  return drin(raum.umriss, R) && !schacht.some((x) => deckt(x.umriss, R));
}
export const mitAbstand = (p) => p.elemente.filter((e) => e.typ === "gegenstand" && e.auto && seitenabstand(p, e.art));
export function einrichtungFrei(p) {
  const l = mitAbstand(p); assert.ok(l.length >= 4); for (const e of l) assert.ok(frei(p, e), `${e.art} bei ${e.p}`);
}
// Speicher und Gefäß gerechnet, Wärmedehnung geprüft
export function speicherUndDehnung(p, wohnungen) {
  const { trinkwasser: t, heizung: h } = berechne(p, { hf }); assert.equal(t.speicher.wohnungen.length, wohnungen); assert.ok(!t.speicher.wohnungen.some((w) => w.angenommen)); assert.ok(t.gefaess.liter > 0); assert.equal(p.elemente.find((e) => e.art === "speicher").werte.inhalt, t.speicher.liter);
  assert.ok(t.dehnung.zeilen.length && h.dehnung.zeilen.length); for (const x of [t, h]) { assert.deepEqual(x.meldungen.filter((m) => m.stufe === "fehler"), []); for (const z of x.dehnung.zeilen) assert.equal(z.zuLang > 0, z.laenge >= 10 - 1e-6, z.name); }
  assert.ok(pruefliste(p).some((x) => x.stufe === "angenommen" && /Warmwasserspeicher mit \d+ l/.test(x.text)));
}
