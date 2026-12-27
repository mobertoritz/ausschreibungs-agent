// TGA-CAD: Größe, Typ und andere Eigenschaften per Chat ändern, tauschen, kopieren. Auch an vielen Teilen auf einmal.
import test from "node:test";
import assert from "node:assert/strict";
import { beispielProjekt } from "../public/cad/beispiel.js";
import { pruefen, raumVon } from "../public/cad/modell.js";
import { lieferbar, normleistung, typVon } from "../public/cad/bauteile.js";
import { rechnen, verstehen } from "../public/cad/chat.js";
import { antwortPruefen } from "../public/cad/chat-ki.js";

const klon = (x) => JSON.parse(JSON.stringify(x)), C = (mehr) => ({ geschoss: "eg", auswahl: [], vorlieben: [], tag: "2026-12-27", ...mehr });
const alle = (p, art, gid) => p.elemente.filter((e) => e.typ === "gegenstand" && e.art === art && (!gid || e.geschoss === gid)), raum = (p, e) => (raumVon(p, e) || {}).name || null;
function sag(p, t, ctx = C()) {
  const v = verstehen(t, p, ctx); assert.ok(v, "nicht verstanden: " + t); if (!v.befehle) return v;
  const vor = JSON.stringify(p), r = rechnen(p, v.befehle, ctx); assert.equal(JSON.stringify(p), vor, "Vorschau ändert das Projekt nicht"); if (r.projekt) assert.deepEqual(pruefen(klon(r.projekt)).probleme, [], t);
  return { ...r, befehle: v.befehle, text: (r.zeilen || []).map((z) => z.text).join(" ") };
}

test("„Mach alle Heizkörper 20 % größer“: ganzes Haus, nur lieferbare Größen, Vorschau nennt alt und neu", () => {
  const p = beispielProjekt(), L = lieferbar("heizkoerper").breiten;
  for (const t of ["Mach alle Heizkörper 20 % größer", "mach alle heizkörper 20% größer", "Vergrößere alle Heizkörper um 20 Prozent", "Alle Heizkörper zwanzig Prozent größer bitte"]) {
    const r = sag(p, t), vor = alle(p, "heizkoerper"), nach = alle(r.projekt, "heizkoerper"); assert.equal(nach.length, vor.length); assert.match(r.text, /Im ganzen Haus/); assert.match(r.text, /1000 mm → Typ 22, 600 × 1200 mm/);
    for (const e of nach) { const a = vor.find((x) => x.id === e.id); assert.ok(L.includes(e.breite), String(e.breite)); assert.ok(normleistung(e).watt >= normleistung(a).watt * 1.18, raum(p, a)); }
  }
  const r = sag(p, "Alle Heizkörper im Erdgeschoss 20 % kleiner"); assert.deepEqual(alle(r.projekt, "heizkoerper", "og").map((e) => e.breite), alle(p, "heizkoerper", "og").map((e) => e.breite)); for (const e of alle(r.projekt, "heizkoerper", "eg")) assert.ok(e.breite < alle(p, "heizkoerper").find((x) => x.id === e.id).breite);
});

test("Kein Platz in der Länge: stärkerer Typ statt durch die Wand oder vor die Tür", () => {
  const p = beispielProjekt(), e = alle(p, "heizkoerper", "og").find((x) => raum(p, x) === "Bad"), R = raumVon(p, e), xs = R.umriss.map((q) => q[0]), breit = Math.max(...xs) - Math.min(...xs); e.breite = lieferbar("heizkoerper").breiten.filter((b) => b <= breit).pop();
  const r = sag(p, "Mach den Heizkörper im Bad 40 % größer", C({ geschoss: "og" })), n = r.projekt && alle(r.projekt, "heizkoerper").find((x) => x.id === e.id);
  if (n) { assert.ok(n.breite <= breit + 0.001); assert.ok(typVon(n) !== "22" || (n.werte || {}).hoehe > 0.6, r.text); } else assert.match(r.text, /kein Platz/);
});

test("Feste Maße, Typ, Leistung, Räume, Fenster, Leitungen", () => {
  const p = beispielProjekt(), hk = (q, n) => alle(q, "heizkoerper").find((e) => raum(q, e) === n), R = (q, n) => q.elemente.find((e) => e.typ === "raum" && e.name === n);
  assert.equal(hk(sag(p, "Heizkörper im Wohnzimmer auf 1,20 m").projekt, "Wohnen").breite, 1.2); assert.equal(hk(sag(p, "Mach den Heizkörper im Bad 10 cm breiter").projekt, "Bad").breite, 1.1);
  assert.equal(hk(sag(p, "Heizkörper im Wohnzimmer doppelt so groß").projekt, "Wohnen").breite, 3); assert.ok(alle(sag(p, "Alle Heizkörper Typ 33").projekt, "heizkoerper").every((e) => typVon(e) === "33"));
  assert.match(sag(p, "Alle Heizkörper Typ 44").text, /gibt es nicht/); assert.match(sag(p, "Der Heizkörper in der Küche soll 1200 Watt haben").text, /rund 1\.\d+ W/);
  assert.equal(R(sag(p, "Mach das Wohnzimmer 2 Grad wärmer").projekt, "Wohnen").temperatur, 22); assert.ok(R(sag(p, "Benenne die Küche in Wohnküche um").projekt, "Wohnküche"));
  assert.match(sag(p, "Brüstung vom Fenster in der Küche 1,10 m").text, /90 cm → 1,1 m/); assert.match(sag(p, "Mach die Heizungsleitungen eine Nummer größer").text, /DN 15 → DN 20/); assert.match(sag(p, "Speicher 300 Liter").text, /300 l/);
  assert.match(sag(p, "Häng den Heizkörper im Bad 10 cm höher").text, /12 cm → 22 cm/); assert.equal(sag(p, "mach größer").optionen[0], "alle Heizkörper");
  const id = hk(p, "Küche").id, r = sag(p, "mach den eine Nummer größer", C({ auswahl: [id] })); assert.equal(hk(r.projekt, "Küche").breite, 1.1); assert.equal(hk(r.projekt, "Wohnen").breite, hk(p, "Wohnen").breite);
  // Andere Sätze bleiben, was sie waren
  assert.equal(verstehen("Leg die Heizungsleitung im Flur 10 cm tiefer", p, C()).befehle[0].tun, "hoehe"); assert.equal(verstehen("Schieb das WC im Bad 10 cm nach links", p, C()).befehle[0].tun, "verschieben"); assert.equal(verstehen("Wie groß ist das Wohnzimmer?", p, C()).befehle[0].tun, "auskunft"); assert.equal(verstehen("Setz einen Heizkörper in den Flur", p, C()).befehle[0].tun, "setzen");
});

test("Tauschen und kopieren", () => {
  const p = beispielProjekt();
  for (const t of ["Tausch die Badewanne gegen eine Dusche", "Mach aus der Badewanne eine Dusche", "Ersetze die Badewanne im Bad durch eine Dusche"]) { const r = sag(p, t, C({ geschoss: "og" })); assert.equal(alle(r.projekt, "wanne").length, 0, t); assert.equal(alle(r.projekt, "dusche").length, alle(p, "dusche").length + 1, t); }
  const w = alle(p, "wc", "og")[0], b = alle(p, "waschtisch", "og")[0], r = sag(p, "Tausch das WC und das Waschbecken", C({ geschoss: "og" })), dreh = (e, a) => Math.abs((((e.drehung || 0) - (a.drehung || 0) + 540) % 360) - 180) < 0.1; assert.ok(Math.hypot(alle(r.projekt, "wc", "og")[0].p[0] - b.p[0], alle(r.projekt, "wc", "og")[0].p[1] - b.p[1]) < 0.01); assert.ok(dreh(alle(r.projekt, "waschtisch", "og")[0], w));
  const k = sag(p, "Kopier den Heizkörper aus dem Wohnzimmer in den Flur"); assert.equal(alle(k.projekt, "heizkoerper").filter((e) => raum(k.projekt, e) === "Flur").length, 1); assert.equal(alle(k.projekt, "heizkoerper").length, alle(p, "heizkoerper").length + 1);
  assert.match(sag(p, "Kopier das Erdgeschoss ins Obergeschoss").text, /übertragen nach: Obergeschoss/); assert.match(sag(p, "Tausch die Badewanne", C({ geschoss: "og" })).frage, /Wogegen/);
});

test("Antwort der KI: Eigenschaft, Tauschen, Kopieren", () => {
  const p = beispielProjekt(), A = (a) => antwortPruefen({ befehle: [a], frage: "", antwort: "" }, p, C());
  assert.deepEqual(A({ tun: "eigenschaft", art: "heizkoerper", geschoss: "alle", feld: "groesse", wert: 20, aenderung: "prozent" }).befehle, [{ tun: "eigenschaft", wahl: { geschoss: "alle", art: "heizkoerper", was: "gegenstand" }, feld: "groesse", prozent: 20 }]);
  assert.equal(A({ tun: "eigenschaft", art: "heizkoerper", feld: "typ", wert: 33, aenderung: "auf" }).befehle[0].wert, "33"); assert.equal(A({ tun: "eigenschaft", raum: "Bad", feld: "temperatur", wert: 24, aenderung: "auf" }).befehle[0].von, "raum");
  assert.equal(A({ tun: "tauschen", art: "wanne", gegen: "dusche" }).befehle[0].art, "dusche"); assert.ok(A({ tun: "tauschen", art: "wanne", gegen: "rakete" }).frage); assert.deepEqual(A({ tun: "kopieren", geschoss: "EG", nach_geschoss: "OG" }).befehle[0].zu, { geschoss: "og" }); assert.equal(A({ tun: "eigenschaft", art: "heizkoerper", feld: "quatsch", wert: 1 }), null);
});
