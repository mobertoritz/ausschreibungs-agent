import { test } from "node:test";
import assert from "node:assert/strict";
import { neuesElement, neuesProjekt, pruefen } from "../public/cad/modell.js";
import { vonHand } from "../public/cad/durchbrueche.js";
import { eigeneLoeschen, eigeneSetzen, gaeb, leistungen, setze, tabelle, textSetzen, weglassen } from "../public/cad/mengen.js";

const L = (medium, dn, punkte, f = {}) => neuesElement("leitung", { geschoss: "eg", medium, layer: medium, dn, dnFest: true, material: "Kupfer", punkte, ...f });
function haus() {
  const p = neuesProjekt("Haus <A> & Söhne"); p.elemente.push(L("twk", 15, [[0, 0], [4, 0], [4, 3]]), L("tww", 15, [[0, 1], [3, 1]]), L("sw", 100, [[0, 5], [2, 5]], { material: "" }), neuesElement("gegenstand", { geschoss: "eg", art: "wc", p: [1, 1] }), neuesElement("wand", { geschoss: "eg", a: [0, 9], b: [5, 9], dicke: 0.24 }));
  vonHand(p, "eg", [1, 9], { breite: 0.2, hoehe: 0.2 }); vonHand(p, "eg", [2, 9], { breite: 0.2, hoehe: 0.2 }); vonHand(p, "eg", [3, 9.1], { schlitz: "senkrecht", breite: 0.1, hoehe: 1.5, tiefe: 0.06 });
  return p;
}
const alle = (p) => leistungen(p).titel.flatMap((t) => t.positionen), pos = (p, re) => alle(p).find((x) => re.test(x.kurz));

// Kleiner Prüfer: jedes Tag wird geschlossen. Liefert die Pfade in Reihenfolge.
function pfade(x) { const st = [], aus = []; for (const m of x.replace(/<\?.*?\?>/, "").matchAll(/<(\/?)([A-Za-z0-9]+)[^>]*?>/g)) { if (m[1]) assert.equal(st.pop(), m[2]); else { st.push(m[2]); aus.push(st.join("/")); } } assert.equal(st.length, 0); return aus; }

test("Mengen: gleiches Rohr je Gewerk zusammengefasst, Formstücke, Dämmung, Durchbrüche, Schlitze in Metern", () => {
  const p = haus(); assert.equal(pos(p, /^Rohr DN 15, .*Kupfer$/).menge, 10); assert.equal(pos(p, /^Rohrdämmung für Rohr DN 15/).menge, 10); assert.equal(pos(p, /^Bogen 90° DN 15/).menge, 1); assert.equal(pos(p, /^WC$/).menge, 1);
  assert.equal(pos(p, /^Rohrdämmung.*100/), undefined); const d = pos(p, /^Wanddurchbruch 20 × 20 cm, Wand 24 cm/); assert.deepEqual([d.menge, d.einheit], [2, "St"]); const s = pos(p, /^Schlitz senkrecht 10 × 6 cm/); assert.deepEqual([s.menge, s.einheit], [1.5, "m"]);
  assert.deepEqual(leistungen(p).titel.map((t) => [t.nr, t.name]), [["01", "Entwässerung"], ["02", "Trinkwasser"], ["03", "Sanitärgegenstände"], ["04", "Durchbrüche und Schlitze"]]);
  assert.match(leistungen(p).hinweise.join(" "), /gilt die Vorgabe: HT-Rohr/); assert.ok(alle(p).every((x) => x.kurz.length <= 70));
});
test("Zuschlag nur auf Rohr und Dämmung, abschaltbare Dämmung, weglassen, eigene Texte und Positionen überleben das Speichern", () => {
  let p = haus(); setze(p, { zuschlag: 10 }); assert.equal(pos(p, /^Rohr DN 15/).menge, 11); assert.equal(pos(p, /^Bogen/).menge, 1); setze(p, { daemmung: false }); assert.equal(pos(p, /^Rohrdämmung/), undefined);
  const k = pos(p, /^WC$/).key; textSetzen(p, k, { kurz: "Wand-WC spülrandlos", lang: "Zeile 1\nZeile 2" }); weglassen(p, [pos(p, /^Bogen/).key], true);
  const id = eigeneSetzen(p, { titel: "trinkwasser", kurz: "Druckprüfung", menge: 1, einheit: "psch" });
  p = pruefen(JSON.parse(JSON.stringify(p))).projekt; assert.equal(pos(p, /spülrandlos/).key, k); assert.equal(pos(p, /^Bogen/).oz, ""); assert.match(pos(p, /^Druckprüfung/).oz, /^02\.00\d0$/);
  assert.ok(!gaeb(p).includes("Bogen")); assert.ok(gaeb(p).includes("<p><span>Zeile 1</span></p><p><span>Zeile 2</span></p>"));
  textSetzen(p, k, null); assert.ok(pos(p, /^WC$/)); eigeneLoeschen(p, id); assert.equal(pos(p, /^Druckprüfung/), undefined);
});
test("GAEB: wohlgeformt, Reihenfolge der Felder, Sonderzeichen, beide Phasen", () => {
  const p = haus(), x = gaeb(p, { phase: 83, jetzt: new Date(2026, 11, 24, 9, 5, 7) }), l = pfade(x);
  assert.ok(x.includes('xmlns="http://www.gaeb.de/GAEB_DA_XML/DA83/3.2"') && x.includes("<DP>83</DP>") && x.includes("<Date>2026-12-24</Date><Time>09:05:07</Time>")); assert.ok(x.includes("Haus &lt;A&gt; &amp; Söhne"));
  const i = "GAEB/Award/BoQ/BoQBody/BoQCtgy/BoQBody/Itemlist/Item", n = l.indexOf(i); assert.deepEqual(l.slice(n + 1, n + 5), [i + "/Qty", i + "/QU", i + "/Description", i + "/Description/CompleteText"]);
  assert.equal(l.filter((y) => y === i).length, alle(p).length); assert.ok(x.includes("<Qty>10.000</Qty><QU>m</QU>")); const ids = [...x.matchAll(/ ID="([^"]+)"/g)].map((m) => m[1]); assert.equal(new Set(ids).size, ids.length);
  assert.ok(gaeb(p, { phase: 81 }).includes("DA81/3.2")); assert.throws(() => gaeb(p, { phase: 84 }), /gibt es hier nicht/);
});
test("Excel hat gleich lange Zeilen; leeres Projekt ergibt keine Datei, aber auch keinen Absturz", () => {
  const [name, z] = tabelle(haus()); assert.equal(name, "Mengen"); assert.ok(z.length > 8 && z.every((y) => y.length === z[0].length));
  const p = neuesProjekt("leer"); assert.deepEqual(leistungen(p).titel, []); assert.throws(() => gaeb(p), /keine Position/); assert.equal(tabelle(p)[1].length, 1);
});
test("Alle Entwässerungsgegenstände stehen im richtigen Titel, auch die für Regenwasser", () => {
  const p = neuesProjekt("Regen"); for (const art of ["dachablauf", "kanal_rw", "hebeanlage"]) p.elemente.push(neuesElement("gegenstand", { geschoss: "eg", art, p: [1, 1] }));
  assert.deepEqual(leistungen(p).titel.map((t) => [t.id, t.positionen.length]), [["abwasser", 3]]);
});
