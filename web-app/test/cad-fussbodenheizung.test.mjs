// Fußbodenheizung statt Heizkörpern: Sätze ohne KI, Umbau hin und genau zurück, Rohrschlangen, eigener Heizkreis, Mengen.
import test from "node:test";
import assert from "node:assert/strict";
import { beispielProjekt } from "../public/cad/beispiel.js";
import { heizflaechenKern, rechnen, verstehen } from "../public/cad/chat.js";
import { antwortPruefen } from "../public/cad/chat-ki.js";
import { raeumeDafuer, umbauen } from "../public/cad/fussboden-umbau.js";
import { imUmriss, netz, pruefen } from "../public/cad/modell.js";
import { leistungen } from "../public/cad/mengen.js";
import { anlage } from "../public/cad/heizkette.js";
import { kettenText } from "../public/cad/heizschema.js";
import { rohrkoerper } from "../public/cad/rohre.js";
import * as HF from "../src/heizlast/heizflaechen.js";

heizflaechenKern(HF);
const klon = (x) => JSON.parse(JSON.stringify(x));
const ctx = (geschoss = "og") => ({ geschoss, auswahl: [], vorlieben: [] });
const befehl = (satz, p, g) => { const r = verstehen(satz, p, ctx(g)); return r && r.befehle ? r.befehle.map(({ tun, ...b }) => (tun === "heizflaeche" ? b : { tun, ...b })) : r; };
const sag = (p, satz, g = "og") => { const r = rechnen(p, verstehen(satz, p, ctx(g)).befehle, ctx(g)); return { ...r, text: r.zeilen.map((z) => z.text).join(" ") }; };
const typ = (p, t, g) => p.elemente.filter((e) => e.typ === t && (!g || e.geschoss === g));
const heizkoerper = (p, g) => typ(p, "gegenstand", g).filter((e) => /heizkoerper$/.test(e.art));
// Rohrgrößen rechnet jeder Umbau neu, sie zählen beim Vergleich nicht
const RECHNUNG = ["abschnitte", "berechnet", "dnBerechnet", "warnung"];
const bild = (p) => p.elemente.map((e) => Object.fromEntries(Object.entries(klon(e)).filter(([k]) => !RECHNUNG.includes(k)))).sort((a, b) => (a.id < b.id ? -1 : 1));
const SATZ = "Ich möchte Fußbodenheizung statt Heizkörpern in der Etage und dafür einen separaten Heizkreis";
const offen = (p) => ["hvl", "hrl"].flatMap((m) => netz(p, m).offen);
const laenge = (l) => l.reduce((s, q, i) => s + (i ? Math.hypot(q[0] - l[i - 1][0], q[1] - l[i - 1][1]) : 0), 0);

const abstandStrecke = (q, a, b) => { const d = [b[0] - a[0], b[1] - a[1]], t = Math.max(0, Math.min(1, ((q[0] - a[0]) * d[0] + (q[1] - a[1]) * d[1]) / (d[0] ** 2 + d[1] ** 2))); return Math.hypot(q[0] - a[0] - d[0] * t, q[1] - a[1] - d[1] * t); };

const anfang = beispielProjekt(), umgebaut = sag(anfang, SATZ), fbh = umgebaut.projekt;

test("Sätze mit Heizkörpern im Haus gehen ohne KI", () => {
  for (const [satz, soll] of [
    [SATZ, { ziel: "fbh" }],
    ["Fußbodenheizung statt Heizkörpern in der Etage", { ziel: "fbh" }],
    ["Ich hätte gerne im Obergeschoss anstelle der Heizkörper eine Fußbodenheizung, bitte mit eigenem Heizkreis", { ziel: "fbh", geschoss: "og" }],
    ["Ersetze die Heizkörper durch Fußbodenheizung", { ziel: "fbh" }],
    ["Heizkörper raus, Fußbodenheizung rein", { ziel: "fbh" }],
    ["Tausch im Bad den Heizkörper gegen Fußbodenheizung mit 38 Grad", { ziel: "fbh", raeume: ["Bad"], vorlauf: 38 }],
    ["Mach überall Fußbodenheizung außer im Bad", { ziel: "fbh", geschoss: "alle", ausser: ["Bad"] }],
    ["Fussbodenheizung in Schlafen, Kind und Bad", { ziel: "fbh", raeume: ["Schlafen", "Kind", "Bad"] }],
    ["Fußbodnheizung statt Heitzkörper im Obergeschoß", { ziel: "fbh", geschoss: "og" }],
    ["Fußbodenheizung mit 10 cm Abstand im Bad", { ziel: "fbh", raeume: ["Bad"], abstand: 0.1 }],
    ["Bitte einen separaten Heizkreis für die Etage", { ziel: "kreis" }],
  ]) assert.deepEqual(befehl(satz, anfang), [soll], satz);
});

test("Rückweg-Sätze, und andere Heizungssätze bleiben, was sie waren", () => {
  for (const [satz, soll] of [
    ["Heizkörper statt Fußbodenheizung", { ziel: "heizkoerper" }], ["Im OG wieder Heizkörper", { ziel: "heizkoerper", geschoss: "og" }], ["Doch keine Fußbodenheizung", { ziel: "heizkoerper" }],
    ["Nimm die Fußbodenheizung im Bad wieder weg", { ziel: "heizkoerper", raeume: ["Bad"] }], ["Zeichne die Rohrschlangen neu", { ziel: "neu" }], ["Fußbodenheizung auf 35 Grad", { ziel: "neu", vorlauf: 35 }],
  ]) assert.deepEqual(befehl(satz, fbh), [soll], satz);
  for (const [satz, tun] of [["Setz einen Heizkörper ins Bad", "setzen"], ["Lösch die Heizkörper im Bad", "loeschen"], ["Blende die Fußbodenheizung aus", "layer"], ["Berechne die Fußbodenheizung", "fenster"]]) assert.equal(befehl(satz, anfang)[0].tun, tun, satz);
});

test("Mos Satz: Heizkörper weg, Verteiler angeschlossen, eigener Heizkreis mit Mischer und Pumpe", () => {
  assert.ok(heizkoerper(anfang, "og").length > 0); assert.equal(heizkoerper(fbh, "og").length, 0);
  assert.equal(heizkoerper(fbh, "eg").length, heizkoerper(anfang, "eg").length, "andere Geschosse bleiben");
  const v = typ(fbh, "gegenstand", "og").filter((e) => e.art === "fbh_verteiler"); assert.equal(v.length, 1);
  assert.equal(v[0].berechnet.mischer, true); assert.ok(v[0].berechnet.vorlauf < 55); assert.match(umgebaut.text, /Mischer und Pumpe sitzen am Verteiler/);
  assert.deepEqual(offen(fbh), []); assert.deepEqual(pruefen(klon(fbh)).probleme, []);
  assert.ok(umgebaut.bild.teile.length > 0, "Vorschau-Bild"); assert.equal(heizkoerper(anfang, "og").length, 3, "die Vorschau ändert das Projekt nicht");
});

test("Rohrschlangen: höchstens 100 m, im Raum oder auf dem Weg dorthin", () => {
  const kreise = typ(fbh, "heizkreis"); assert.ok(kreise.length >= 4);
  for (const k of kreise) {
    const r = fbh.elemente.find((e) => e.id === k.raum); assert.ok(k.laenge <= 100 && Math.abs(laenge(k.punkte) - k.laenge) < 1, `${r.name}: ${k.laenge} m`);
    assert.ok(k.punkte.filter((q) => imUmriss(r.umriss, q)).length > k.punkte.length / 2, r.name);
    const inWand = (q) => typ(fbh, "wand", "og").some((w) => abstandStrecke(q, w.a, w.b) <= w.dicke / 2 + 0.02);
    assert.ok(k.punkte.every((q) => typ(fbh, "raum", "og").some((x) => imUmriss(x.umriss, q)) || inWand(q)), r.name);
  }
  for (const r of typ(fbh, "raum", "og").filter((r) => (r.heizflaeche || {}).art === "fbh")) assert.ok(kreise.some((k) => k.raum === r.id), `${r.name} hat eine Schlange`);
  // 3D: beide Hälften zusammen so lang wie die Schlange, der Rücklauf ist gekennzeichnet
  const k = rohrkoerper(fbh)[kreise[0].id]; assert.ok(k.ruecklauf[0] > 0 && k.ruecklauf[0] < k.zylinder.length && k.ruecklauf[1] <= k.bogen.length);
});

test("Zurück zu Heizkörpern: alles genau wie vorher", () => {
  const r = sag(fbh, "Doch wieder Heizkörper statt Fußbodenheizung"); assert.match(r.text, /Die 3 alten Heizkörper stehen mit ihren Leitungen wieder an ihrem Platz/);
  assert.deepEqual(bild(r.projekt), bild(anfang)); assert.equal((r.projekt.einstellungen || {}).fbhUmbau, undefined);
});

test("Zu wenig Leistung: wird gesagt, ein Heizkörper bleibt, auf Wunsch trotzdem ohne", () => {
  const r = sag(fbh, "Fußbodenheizung auf 35 Grad"); assert.match(r.text, /Der Boden allein reicht nicht in .*es fehlen \d+ W/); assert.ok(heizkoerper(r.projekt, "og").length > 0); assert.deepEqual(offen(r.projekt), []);
  const n = r.naechstes.find((x) => x.name === "Trotzdem ohne Heizkörper"); assert.ok(n);
  const o = rechnen(r.projekt, n.befehle, ctx()); assert.equal(heizkoerper(o.projekt, "og").length, 0);
  assert.deepEqual(bild(sag(o.projekt, "Doch wieder Heizkörper").projekt), bild(anfang), "auch nach drei Schritten genau zurück");
});

test("Einzelner Raum und von Hand Geändertes", () => {
  const r = sag(anfang, "Fußbodenheizung im Bad"); assert.deepEqual([...new Set(typ(r.projekt, "heizkreis").map((k) => r.projekt.elemente.find((e) => e.id === k.raum).name))], ["Bad"]); assert.equal(heizkoerper(r.projekt, "og").length, 2);
  // Danach verschiebt jemand den Verteiler: kein genauer Rückweg mehr, aber trotzdem ein Heizkörper im Bad
  const p = klon(r.projekt), v = p.elemente.find((e) => e.art === "fbh_verteiler"); v.p = [v.p[0] + 0.05, v.p[1]];
  const z = sag(p, "Im Bad wieder Heizkörper"); assert.equal(heizkoerper(z.projekt, "og").length, 3); assert.equal(typ(z.projekt, "heizkreis").length, 0);
});

test("Ganzes Haus: jedes Geschoss, gleiche Hinweise nur einmal, Keller und Technik bleiben", () => {
  const r = sag(anfang, "Fußbodenheizung im ganzen Haus"); assert.deepEqual([...new Set(typ(r.projekt, "heizkreis").map((k) => k.geschoss))].sort(), ["eg", "og"]);
  assert.match(r.text, /Erdgeschoss und Obergeschoss: Fußbodenaufbau prüfen/); assert.equal(r.text.match(/Fußbodenaufbau prüfen/g).length, 1);
  assert.ok(typ(r.projekt, "raum").filter((x) => /technik/i.test(x.name)).every((x) => (x.heizflaeche || {}).art !== "fbh")); assert.deepEqual(offen(r.projekt), []);
  assert.deepEqual(bild(sag(r.projekt, "Im ganzen Haus wieder Heizkörper statt Fußbodenheizung").projekt), bild(anfang));
  const p = klon(anfang); typ(p, "raum", "og")[0].name = "Waschküche"; p.elemente = p.elemente.filter((e) => !heizkoerper(p, "og").includes(e));
  assert.ok(!raeumeDafuer(p, "og", "fbh").some((x) => x.name === "Waschküche"), "Waschküche ohne Heizkörper wird nicht von allein umgebaut");
});

test("Raum zu klein für eine Rohrschlange: klare Meldung statt leerem Verteiler", () => {
  const p = klon(anfang), r = typ(p, "raum", "og").find((x) => x.name === "Bad"), [x, y] = r.umriss[0], q = { ...klon(r), id: "winzig", name: "Nische", umriss: [[x, y], [x + 0.15, y], [x + 0.15, y + 0.15], [x, y + 0.15]] }; p.elemente.push(q);
  assert.match(umbauen(p, { ziel: "fbh", raeume: ["winzig"] }).fehler || "", /passen dort nicht hinein/);
});

test("Mengenliste und Schema kennen Rohr, Heizkreise, Mischer und Pumpe", () => {
  const pos = leistungen(fbh).titel.find((t) => t.id === "heizung").positionen, m = (re) => (pos.find((x) => re.test(x.kurz)) || {}).menge, kreise = typ(fbh, "heizkreis");
  assert.ok(Math.abs(m(/^Fußbodenheizungsrohr/) - kreise.reduce((s, k) => s + k.laenge, 0)) < 2); assert.equal(m(/^Heizkreis am Verteiler/), kreise.length); assert.equal(m(/^Mischer mit Pumpe/), 1);
  assert.ok(kettenText(anlage(fbh)).some((x) => /Eigener Heizkreis für die Fußbodenheizung/.test(x.text)));
});

test("Antwort der KI: Befehl wird geprüft", () => {
  const gut = antwortPruefen({ befehle: [{ tun: "heizflaeche", heizflaeche: "fbh", geschoss: "og", grad: 38 }] }, anfang, ctx()), schlecht = antwortPruefen({ befehle: [{ tun: "heizflaeche", heizflaeche: "quatsch" }] }, anfang, ctx());
  assert.equal(gut.befehle[0].ziel, "fbh"); assert.equal(gut.befehle[0].vorlauf, 38); assert.equal(schlecht, null);
});
