// TGA-CAD: Chat (Sätze verstehen und ausführen), Gedächtnis und der KI-Teil mit nachgestellten Antworten, ohne echten Aufruf
import test from "node:test";
import assert from "node:assert/strict";
import { beispielProjekt } from "../public/cad/beispiel.js";
import { beispielProjekt as leerhaus } from "../public/cad/beispiel-routing.js";
import { abstand, geschosseSortiert, netz, neuesElement, neuesProjekt, pruefen } from "../public/cad/modell.js";
import { anwenden, regelnAus, verlegen, vorliebenSetzen } from "../public/cad/routing.js";
import { streckeSchieben } from "../public/cad/bearbeiten.js";
import { rohrVorgabe } from "../public/cad/rohre.js";
import { brauchtGebaeude, kiAnfrage, kiAntwort, ladeWunsch, rechnen, verstehen } from "../public/cad/chat.js";
import { BEFEHLE, BEISPIELE } from "../public/cad/chat-befehle.js";
import { anzeige, lernen, merken, projektVorbelegen, satz, vorliebePruefen } from "../public/cad/gedaechtnis.js";
import { vorliebeAus } from "../public/cad/chat-verstehen.js";
import { CHAT_ANWEISUNG, CHAT_SCHEMA, chatKi } from "../src/cad/chat-ki.js";

const klon = (x) => JSON.parse(JSON.stringify(x)), C = (mehr) => ({ geschoss: "og", auswahl: [], vorlieben: [], tag: "2026-12-25", ...mehr });
const finde = (p, gid, typ, m = {}) => p.elemente.filter((e) => e.geschoss === gid && e.typ === typ && Object.entries(m).every(([k, v]) => e[k] === v));
/** Satz verstehen und ausrechnen, das Ausgangsprojekt bleibt immer unverändert */
function sag(p, t, ctx = C()) {
  const vor = JSON.stringify(p), v = verstehen(t, p, ctx); assert.ok(v, "nicht verstanden: " + t); if (!v.befehle) return v;
  const r = rechnen(p, v.befehle, ctx); assert.equal(JSON.stringify(p), vor, "Projekt bleibt bis zum Übernehmen unverändert"); if (r.projekt) assert.deepEqual(pruefen(klon(r.projekt)).probleme, []);
  return { ...r, befehle: v.befehle, text: r.zeilen.map((z) => z.text).join(" ") };
}
const offene = (p) => ["sw", "twk", "tww", "hvl", "hrl"].map((m) => netz(p, { medien: [m] }).offen.length).join();

test("Gebäude laden und ganzes Haus zeichnen, auch ohne Projekt", () => {
  const L = { "Lade den Grundriss": "einlesen", "Kannst du bitte mal den Grundriss laden?": "einlesen", "Lies das PDF ein": "einlesen", "Öffne die DWG": "einlesen", "Lade die IFC-Datei vom Architekten": "ifc_einlesen", "Zeichne das ganze Haus": "ganzes_haus", "Mach bitte das komplette Haus fertig": "ganzes_haus",
    "Mach im ganzen Haus die Leitungen an den Rand": "", "Zeig mir den Grundriss": "", "Zeig das ganze Haus in 3D": "", "Verleg im ganzen Haus alles neu": "", "Setz ein Waschbecken ins Bad": "" };
  for (const [t, id] of Object.entries(L)) { assert.equal(ladeWunsch(t), id, t); if (id) assert.deepEqual(verstehen(t, beispielProjekt(), C()).befehle, [{ tun: "fenster", id }], t); }
  const leer = neuesProjekt("Leer"), braucht = (t) => { const v = verstehen(t, leer, C({ geschoss: leer.geschosse[0].id })); return brauchtGebaeude(v.befehle || v.offen.befehle); };
  for (const t of ["Setz ein Waschbecken ins Bad", "Zeichne das ganze Haus", "Mach im Flur die Leitungen an den Rand", "Wie viele Meter Trinkwasser gibt es?"]) assert.equal(braucht(t), true, t);
  for (const t of ["Lade den Grundriss", "Nimm Edelstahl für Trinkwasser", "Heizung immer 5 cm von der Wand", "Hilfe"]) assert.equal(braucht(t), false, t);
});

test("Sätze werden zu den richtigen Befehlen", () => {
  const p = beispielProjekt(), b = (t, ctx) => (verstehen(t, p, C(ctx)) || {}).befehle, H = ["hvl", "hrl"];
  const L = [
    ["ja, mach im Flur die Leitung an Rand oder sowas", { tun: "rand", wahl: { raum: "Flur", was: "leitung" } }],
    ["Mach die Heizung im Schlafen an die linke Wand, 8 cm Abstand", { tun: "rand", wahl: { medien: H, raum: "Schlafen", was: "leitung" }, abstand: 0.08, seite: "links" }],
    ["Heizung im linken Bad an den Rand", { tun: "rand", wahl: { medien: H, raum: "Bad", welcher: "links", was: "leitung" } }],
    ["Schiebt die Warmwasserleitung im Bad 10 cm nach links.", { tun: "verschieben", wahl: { medien: ["tww"], raum: "Bad", was: "leitung" }, richtung: "links", weg: 0.1 }],
    ["Er liegt das Abwasser in Erdgeschoss neu.", { tun: "verlegen", wahl: { medien: ["sw", "mw", "rw", "lu"], geschoss: "eg", was: "leitung" }, neu: true }], // Hörfehler
    ["Setz ein zweites Waschbecken ins Bad", { tun: "setzen", art: "waschtisch", raum: "Bad", nochEins: true }],
    ["Dreh das WC im Bad um 90 Grad", { tun: "drehen", wahl: { raum: "Bad", art: "wc", was: "gegenstand" }, grad: 90 }],
    ["nur Trinkwasser zeigen", { tun: "layer", layer: ["twk", "tww", "twz"], sichtbar: true, nur: true }],
    ["Zeig mir das Obergeschoss in 3D", { tun: "ansicht", dreid: true, geschoss: "og" }],
    ["Lösch alle Leitungen im Obergeschoss", { tun: "loeschen", wahl: { geschoss: "og", was: "leitung" } }],
    ["Öffne Berechnen", { tun: "fenster", id: "berechnen" }], ["rückgängig", { tun: "rueckgaengig" }],
  ];
  for (const [t, soll] of L) assert.deepEqual(b(t), [soll], t);
  for (const [t, soll, ctx] of [
    ["Verbinde das Waschbecken im Bad mit dem Schacht", { tun: "verlegen", wahl: { raum: "Bad", art: "waschtisch", was: "gegenstand" }, neu: false, ziel: "strang" }],
    ["Schließ das WC an die markierte Leitung an", { tun: "verlegen", wahl: { art: "wc", was: "leitung" }, neu: false, ziel: "markiert" }, { auswahl: ["x"] }],
    ["Schließ im Bad alles an", { tun: "verlegen", wahl: { raum: "Bad", was: "leitung" }, neu: false }],
    ["Automatisch verbinden", { tun: "verlegen", wahl: { was: "leitung" }, neu: false }],
    ["Halt die Heizungsleitungen im Flur fest", { tun: "festhalten", wahl: { medien: H, raum: "Flur", was: "leitung" }, an: true }],
    ["Lass die Heizung im Flur wieder los", { tun: "festhalten", wahl: { medien: H, raum: "Flur", was: "leitung" }, an: false }],
    ["Zeig einen anderen Weg", { tun: "verlegen", wahl: { raum: "Bad" }, weg: 2 }, { letzter: { tun: "verlegen", wahl: { raum: "Bad" }, weg: 1 } }],
  ]) assert.deepEqual(b(t, ctx), [soll], t);
  assert.equal(verstehen("Verbinde das", p, C()).offen.fehlt, "wahl"); assert.notEqual((b("Verleg die Heizung im Bad auf einem anderen Weg") || [])[0]?.tun, "loeschen");
  assert.deepEqual(b("schieb das WC im Bad 20 cm nach rechts und dreh es um 90 grad").map((x) => [x.tun, x.wahl.art]), [["verschieben", "wc"], ["drehen", "wc"]]);
  assert.deepEqual(b("noch mal", { letzter: { tun: "verschieben", richtung: "links", weg: 0.1, wahl: { auswahl: true } } }), [{ tun: "verschieben", richtung: "links", weg: 0.1, wahl: { auswahl: true } }]);
  for (const t of ["Der Raum gefällt mir nicht", "Man stolpert ja fast über die Wasserrohre vor den Zimmern, räum das mal auf", "", "???"]) assert.equal(verstehen(t, p, C()), null, t);
  for (const t of BEISPIELE) assert.ok(b(t), "Beispiel im Chat wird verstanden: " + t);
});

test("Tippfehler-Hilfe macht aus häufigen Wörtern keinen Raumnamen", () => {
  const raeume = ["Diele", "Halle", "Küche", "Flur", "Keller", "Kinder", "Garage", "Ankleide", "Abstellraum", "Wohnen", "Essen", "Büro", "Lager", "Speis", "Studio", "Galerie", "Technik", "Waschküche", "Eltern"], p = beispielProjekt(), q = klon(p);
  q.elemente.push(...raeume.map((name, i) => ({ ...finde(p, "og", "raum")[0], id: "r" + i, name })));
  const texte = [...BEISPIELE, "Wie viele Meter Trinkwasser gibt es?", "Halte die Heizung im Flur fest", "Automatisch verbinden", "Schließ im Bad alles an", "Blende die Heizung aus", "Zeig mir das Obergeschoss in 3D", "Lösch alle Leitungen im Obergeschoss", "Heizung im Bad 10 cm höher"];
  for (const t of texte) assert.deepEqual(verstehen(t, q, C()), verstehen(t, p, C()), t);
  assert.equal(verstehen("Mach in der Dielle die Heizung an den Rand", q, C()).befehle[0].wahl.raum, "Diele", "echte Tippfehler werden weiter ausgeglichen");
});

test("Rückfragen: Antwort wird eingesetzt, ein neuer Befehl ist keine Antwort", () => {
  const p = beispielProjekt(), f = verstehen("Verschieb das Waschbecken im Bad", p, C()); assert.equal(f.offen.fehlt, "richtung");
  const f2 = verstehen("nach links", p, C({ offen: f.offen })); assert.equal(f2.offen.fehlt, "laenge");
  assert.deepEqual(verstehen("12", p, C({ offen: f2.offen })).befehle, [{ tun: "verschieben", wahl: { raum: "Bad", art: "waschtisch", was: "gegenstand" }, richtung: "links", weg: 0.12 }]);
  const l = verstehen("Lösch das", p, C()); assert.equal(l.offen.fehlt, "wahl");
  const wc = finde(p, "og", "gegenstand", { art: "wc" })[0].id;
  assert.equal(verstehen("Verleg im Obergeschoss alles neu", p, C({ offen: l.offen, auswahl: [wc] })).befehle[0].tun, "verlegen", "löscht nicht das Markierte");
});

test("An den Rand: Leitungen im Flur liegen danach an der Wand, alles bleibt angeschlossen", () => {
  const p = beispielProjekt(), r = sag(p, "Mach im Flur die Leitung an den Rand"); assert.match(r.text, /2 Strecken in „Flur“ an die Wand geschoben/);
  const f = finde(p, "og", "raum", { name: "Flur" })[0].umriss, x1 = Math.max(...f.map((q) => q[0])), y0 = Math.min(...f.map((q) => q[1]));
  const nah = (q) => finde(q, "og", "leitung").filter((e) => e.punkte.some((a, i) => { const b = e.punkte[i + 1]; return b && a[0] === b[0] && Math.abs(a[1] - b[1]) > 0.5 && Math.max(a[1], b[1]) > y0 + 0.5 && a[0] < x1 && x1 - a[0] < 0.3; })).length;
  assert.ok(nah(r.projekt) >= 2 && nah(r.projekt) > nah(p), `${nah(p)} → ${nah(r.projekt)}`); assert.equal(offene(r.projekt), offene(p));
  assert.ok(r.bild.teile.length && r.bild.weg.length && r.bild.geschoss === "og"); assert.equal(r.sofort, false);
  assert.match(sag(r.projekt, "Mach im Flur die Leitung an den Rand").text, /schon am Rand/); // zweites Mal ändert nichts
});

test("Schieben, setzen, löschen, Nennweite, Rohrart, Layer, zählen", () => {
  const p = beispielProjekt(), wc = finde(p, "og", "gegenstand", { art: "wc" })[0], in_ = (r) => r.projekt.elemente.find((e) => e.id === wc.id);
  assert.ok(abstand(in_(sag(p, "Schieb das WC im Bad 10 cm nach links")).p, [wc.p[0] - 0.1, wc.p[1]]) < 1e-6);
  assert.ok(abstand(in_(sag(p, "Schieb das 5 cm nach rechts", C({ auswahl: [wc.id] }))).p, [wc.p[0] + 0.05, wc.p[1]]) < 1e-6);
  assert.match(sag(p, "Setz ein WC ins Bad").text, /gibt es in „Bad“ schon/); assert.equal(finde(sag(p, "Setz noch ein WC ins Bad").projekt, "og", "gegenstand", { art: "wc" }).length, 2);
  const l = sag(p, "Lösch die Heizung im Schlafen"); assert.match(l.text, /2 Leitungen gelöscht.*hauptsächlich durch andere Räume/); assert.equal(l.projekt.elemente.filter((e) => ["hvl", "hrl"].includes(e.medium) && e.typ === "leitung").length, p.elemente.filter((e) => ["hvl", "hrl"].includes(e.medium) && e.typ === "leitung").length - 2);
  const n = sag(p, "Kaltwasser im Bad DN 20"); assert.ok(n.projekt.elemente.filter((e) => e.dnFest && e.dn === 20 && e.medium === "twk").length >= 3); assert.ok(n.bild, "auch ohne neue Lage sieht man, welche Leitungen gemeint sind");
  assert.equal(rohrVorgabe(sag(p, "Trinkwasser aus Edelstahl").projekt, "trinkwasser"), "edelstahl");
  const h = sag(p, "Blende die Heizung aus"); assert.ok(h.sofort && !h.projekt.layer.find((x) => x.id === "hvl").sichtbar); assert.ok(sag(h.projekt, "Zeig alles").projekt.layer.every((x) => x.sichtbar));
  assert.match(sag(p, "Wie viele Meter Trinkwasser gibt es?").text, /13 Leitungen, zusammen \d+,\d m/); assert.match(sag(p, "Mach in der Garage die Leitungen an den Rand").text, /finde ich nicht\. Hier gibt es: .*Flur/i);
  assert.match(sag(p, "Verleg im Obergeschoss alles neu").text, /von Hand gezeichnet/);
});

test("Verbinden: nur das Offene, an ein Ziel, anderer Weg, Festgehaltenes bleibt", () => {
  const p = beispielProjekt(); p.elemente = p.elemente.filter((e) => !(e.geschoss === "og" && e.typ === "leitung")); const wt = finde(p, "og", "gegenstand", { art: "waschtisch" })[0], strang = finde(p, "og", "strang", { medium: "twk" })[0];
  const a = sag(p, "Verbinde das Waschbecken im Bad mit dem Schacht"); assert.match(a.text, /verlegt: \d+ Leitungen/); assert.ok(!/passt nicht/.test(a.text), a.text); assert.match(sag(p, "Verleg das Regenwasser").text, /braucht nichts einen Anschluss für Regenwasser/); assert.ok(a.bild && a.anders.weg === 1); assert.deepEqual([...new Set(finde(a.projekt, "og", "leitung").map((e) => e.medium))].sort(), ["sw", "twk", "tww"]);
  const s = sag(a.projekt, "Verbinde das Waschbecken im Bad"); assert.match(s.text, /schon alles angeschlossen/); assert.equal(s.projekt, undefined); assert.equal(s.naechstes[0].name, "Neu verlegen");
  const m = sag(p, "Verbinde das", C({ auswahl: [wt.id, strang.id] })); assert.ok(finde(m.projekt, "og", "leitung", { medium: "twk" }).length, "Gegenstand und Ziel zusammen markiert");
  assert.match(sag(p, "Verbinde das", C({ auswahl: [strang.id] })).text, /Klick den Gegenstand dazu/); assert.match(sag(p, "Schließ das WC an die markierte Leitung an").text, /keine Leitung und kein Steigstrang markiert/);
  const alles = sag(p, "Verleg die Heizung im Obergeschoss").projekt, lage = (q) => JSON.stringify(finde(q, "og", "leitung").map((e) => e.punkte)), weg = rechnen(p, [{ tun: "verlegen", wahl: { medien: ["hvl", "hrl"] }, weg: 1 }], C()); assert.ok(weg.projekt && (lage(weg.projekt) !== lage(alles) || /weiteren Weg finde ich nicht/.test(weg.zeilen[1].text)));
  const f = sag(alles, "Halt die Heizung im Obergeschoss fest"); assert.ok(f.sofort && finde(f.projekt, "og", "leitung").every((e) => e.fest)); assert.equal(lage(sag(f.projekt, "Verleg die Heizung im Obergeschoss neu").projekt || f.projekt), lage(f.projekt));
  const ohne = klon(p); ohne.elemente = ohne.elemente.filter((e) => e.typ !== "strang"); assert.ok(sag(ohne, "Verbinde das Waschbecken im Bad mit dem Schacht").text.includes("keinen Steigstrang"));
});

test("Gleiche Räume in einem Geschoss: Rückfrage links oder rechts", () => {
  const p = beispielProjekt(), bad = finde(p, "og", "raum", { name: "Bad" })[0], kind = finde(p, "og", "raum", { name: "Kind" })[0]; kind.name = "Bad";
  const r = sag(p, "Setz eine Dusche ins Bad"); assert.match(r.frage, /„Bad“ 2-mal/);
  const v = verstehen(r.optionen.at(-2), p, C({ offen: r.offen })); assert.ok(["rechts", "unten"].includes(v.befehle[0].welcher), JSON.stringify(v)); assert.equal(rechnen(p, v.befehle, C()).projekt.elemente.length, p.elemente.length + 1); assert.ok(bad);
});

test("Gedächtnis: Sätze lassen sich lesen, zurückverwandeln und ändern", () => {
  const p = beispielProjekt(), aus = (t) => vorliebeAus(t, p);
  for (const [t, soll] of [["Heizungsleitungen im Flur immer mit 5 cm Abstand zur Wand", "Heizungsleitungen im Flur mit 5 cm Abstand zur Wand."], ["im bad immer dusche statt wanne", "Im Bad immer Dusche."], ["Nimm für Trinkwasser immer Edelstahl", "Trinkwasser immer mit Edelstahlrohr."], ["Im Schlafzimmer nie Leitungen", "Im Schlafzimmer möglichst keine Leitungen."]]) {
    const v = aus(t).map(vorliebePruefen); assert.deepEqual(v.map(satz), [soll]);
    assert.deepEqual(aus(satz(v[0])).map(satz), [soll], "der angezeigte Satz wird wieder verstanden");
  }
  let l = merken([], aus("Heizungsleitungen immer mit 5 cm Abstand zur Wand"), "2026-12-25"); assert.equal(l[0].seit, "2026-12-25");
  l = merken(l, aus("Heizungsleitungen immer mit 8 cm Abstand zur Wand"), "2026-12-26"); assert.deepEqual(l.map((v) => v.wert), [0.08], "neue Ansage ersetzt die alte");
  for (const x of [null, {}, { art: "routing", regel: "gibtsnicht", wert: 1 }, { art: "rohrart", gewerk: "heizung", wert: "x" }, { art: "ausstattung", raum: "bad", wert: "constructor" }]) assert.equal(vorliebePruefen(x), null);
  const q = projektVorbelegen(beispielProjekt(), merken([], aus("Nimm für Trinkwasser immer Edelstahl"))); assert.equal(rohrVorgabe(q, "trinkwasser"), "edelstahl");
  assert.equal(anzeige({ einstellungen: { routing: { heizung: { wandabstand: 0.2 } } } }, l)[0].hinweis.includes("etwas anderes eingestellt"), true);
});

test("Gemerkte Vorliebe wirkt beim nächsten Verlegen, abgeschaltet nicht mehr", (t) => {
  t.after(() => vorliebenSetzen([]));
  const G = { geschoss: "eg", medien: ["hvl", "hrl"] }, legen = () => { const p = leerhaus(); anwenden(p, verlegen(p, G)); return p; }, ohne = legen();
  const v = merken([], vorliebeAus("Heizungsleitungen immer mit 20 cm Abstand zur Wand", ohne)); vorliebenSetzen(v); assert.equal(regelnAus({}).heizung.wandabstand, 0.2); assert.equal(regelnAus({ heizung: { wandabstand: 0.06 } }).heizung.wandabstand, 0.06, "Einstellung im Projekt geht vor");
  const mit = legen(), lage = (p) => JSON.stringify(finde(p, "eg", "leitung").map((e) => e.punkte)); assert.notEqual(lage(mit), lage(ohne)); assert.equal(netz(mit, { medien: ["hvl"] }).offen.length, 0);
  vorliebenSetzen(v.map((x) => ({ ...x, aktiv: false }))); assert.equal(lage(legen()), lage(ohne));
  // derselbe Weg über den Chat: Befehl „verlegen“ mit Vorliebe im Aufruf
  const p = leerhaus(), a = rechnen(p, [{ tun: "verlegen", wahl: { medien: ["hvl", "hrl"] } }], C({ geschoss: "eg", vorlieben: v })); assert.equal(lage(a.projekt), lage(mit));
});

test("Lernen: erst nach zwei gleichen Verbesserungen, und nie, was verworfen wurde", () => {
  const p0 = beispielProjekt(); p0.elemente = p0.elemente.filter((e) => !(e.geschoss === "og" && e.typ === "leitung")); anwenden(p0, verlegen(p0, { geschoss: "og", medien: ["hvl", "hrl"] }));
  const f = finde(p0, "og", "raum", { name: "Flur" })[0].umriss, x1 = Math.max(...f.map((q) => q[0])), y0 = Math.min(...f.map((q) => q[1]));
  const schieb = (p, m) => { const q = klon(p), e = finde(q, "og", "leitung", { medium: m }).find((l) => l.punkte.some((a, i) => { const b = l.punkte[i + 1]; return b && a[0] === b[0] && Math.abs(a[1] - b[1]) > 0.8 && (a[1] + b[1]) / 2 > y0; })), i = e.punkte.findIndex((a, k) => { const b = e.punkte[k + 1]; return b && a[0] === b[0] && Math.abs(a[1] - b[1]) > 0.8 && (a[1] + b[1]) / 2 > y0; }); streckeSchieben(q, e.id, i, x1 - 0.15 - e.punkte[i][0], 0); return q; };
  const p1 = schieb(p0, "hvl"), e1 = lernen([], {}, p0, p1); assert.deepEqual(e1.neu, []); assert.ok(Object.keys(e1.zaehler).length);
  assert.deepEqual(lernen([], e1.zaehler, p0, p1).neu, [], "dieselbe Leitung zählt nur einmal");
  const p2 = schieb(p1, "hrl"), e2 = lernen([], e1.zaehler, p1, p2); const abst = e2.neu.find((v) => v.regel === "wandabstand"); assert.ok(abst && abst.raum === "flur" && Math.abs(abst.wert - 0.15) < 0.02, JSON.stringify(e2));
  assert.ok(!JSON.stringify(e2).includes(p0.name), "kein Projektname im Gedächtnis");
  const nie = e2.neu.map((v) => ["routing", v.gewerk, v.regel, v.raum, "", ""].join("|")); assert.deepEqual(lernen([], e1.zaehler, p1, p2, nie).neu, []);
});

test("KI: Text ohne Projektname, Antwort wird streng geprüft", () => {
  const p = beispielProjekt(); p.name = "Bauherr Geheim"; const wc = finde(p, "og", "gegenstand", { art: "wc" })[0], t = kiAnfrage(p, "Räum den Flur auf", C({ auswahl: [wc.id], vorlieben: merken([], [{ art: "notiz", text: "WC an die Außenwand" }]), verlauf: [{ wer: "ich", text: "hallo" }] }));
  assert.ok(!t.includes("Geheim")); for (const w of ["Obergeschoss (gerade offen)", "- Flur", "MARKIERT: 1× wc", "WC an die Außenwand", "Anwender: hallo", "SATZ DES ANWENDERS:\nRäum den Flur auf"]) assert.ok(t.includes(w), w); assert.ok(t.length < 2500, t.length);
  const a = (x) => kiAntwort({ befehle: [], frage: "", antwort: "", ...x }, p, C()), b = (...x) => a({ befehle: x });
  assert.deepEqual(b({ tun: "rand", raum: "Flur", medien: ["hvl"], cm: 5 }).befehle, [{ tun: "rand", wahl: { medien: ["hvl"], raum: "Flur" }, abstand: 0.05 }]);
  assert.deepEqual(b({ tun: "hoehe", raum: "Bad", cm: -10, bezug: "relativ" }).befehle[0].um, -0.1);
  assert.equal(b({ tun: "merken", satz: "Heizungsleitungen immer mit 5 cm Abstand zur Wand" }).befehle[0].vorlieben[0].regel, "wandabstand");
  assert.ok(b({ tun: "loeschen" }).frage, "nie alles löschen, ohne dass etwas genannt ist"); assert.ok(b({ tun: "verschieben", raum: "Bad" }).frage);
  for (const x of [{ tun: "constructor" }, { tun: "rand", raum: "Ballsaal" }, { tun: "setzen", art: "__proto__", raum: "Bad" }, { tun: "nennweite", raum: "Bad", dn: 5000 }, { tun: "ansicht", geschoss: "9. OG" }, { tun: "fenster", fenster: "x" }]) assert.equal(b(x), null, JSON.stringify(x));
  for (const x of [null, "x", {}, { befehle: "x" }]) assert.equal(kiAntwort(x, p, C()), null);
  assert.deepEqual(a({ frage: "Welcher Raum?" }), { frage: "Welcher Raum?" }); assert.deepEqual(a({ antwort: "Geht nicht." }), { antwort: "Geht nicht." });
  assert.ok(geschosseSortiert(p).length && neuesElement);
});

test("KI-Aufruf auf dem Server: sparsam, mit festem Schema, Fehler verständlich", async () => {
  let gesehen; const client = (x) => ({ beta: { messages: { stream: (q) => { gesehen = q; return { finalMessage: async () => { if (x instanceof Error) throw x; return { model: q.model, usage: { input_tokens: 3000, output_tokens: 200 }, stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ befehle: [{ tun: "hilfe" }], frage: "", antwort: "" }) }], ...x }; } }; } } } });
  const r = await chatKi({}, { text: "Satz" }, client({})); assert.deepEqual(r.antwort.befehle, [{ tun: "hilfe" }]); assert.ok(r.kosten > 0 && r.kosten < 0.03, r.kosten);
  assert.deepEqual(gesehen.system, [{ type: "text", text: CHAT_ANWEISUNG, cache_control: { type: "ephemeral" } }], "feste Anweisung wird zwischengespeichert"); assert.ok(!gesehen.messages[0].content.includes(CHAT_ANWEISUNG));
  assert.equal(gesehen.output_config.effort, "low"); assert.deepEqual(gesehen.output_config.format.schema, CHAT_SCHEMA); assert.ok(gesehen.max_tokens <= 4000);
  assert.deepEqual(CHAT_SCHEMA.properties.befehle.items.properties.tun.enum, BEFEHLE); for (const b of BEFEHLE) assert.ok(CHAT_ANWEISUNG.includes(b), "Anweisung nennt " + b);
  await assert.rejects(chatKi({}, { text: " " }, client({})), { status: 400 }); await assert.rejects(chatKi({}, { text: "x" }), /Schlüssel/); await assert.rejects(chatKi({}, { text: "x".repeat(20001) }, client({})), { status: 400 });
  await assert.rejects(chatKi({}, { text: "x" }, client({ stop_reason: "refusal" })), (e) => e.status === 502 && e.kosten > 0); await assert.rejects(chatKi({}, { text: "x" }, client({ content: [{ type: "text", text: "{" }] })), (e) => e.status === 502 && e.kosten > 0);
  await assert.rejects(chatKi({}, { text: "x" }, client(new Error("weg"))), { status: 502 });
});

test("Zwei Sätze aus dem ersten echten Test: nicht den falschen Gegenstand, nicht das Falsche merken", () => {
  const p = beispielProjekt(), t = "Neben der Wanne hätte ich gern noch ein zweites Waschbecken im Bad";
  assert.equal(verstehen(t, p, C()).befehle[0].art, "waschtisch"); assert.equal(verstehen(t, p, C({ ki: true })), null, "mit KI: die versteht die Lage besser");
  assert.equal(verstehen("Setz neben dem Waschbecken im Bad ein WC", p, C()).befehle[0].art, "wc");
  assert.deepEqual(verstehen("Die Heizung im Flur hätt ich künftig gern immer ganz dicht an der Mauer", p, C()).befehle[0].vorlieben.map((v) => [v.gewerk, v.regel, v.wert, v.raum]), [["heizung", "wandnah", 3, "flur"]]);
});

// FreeCAD rechnet mit einer eigenen, älteren Maschine. Suchmuster mit „(?<“ kennt sie nicht, dann startet dort gar nichts mehr
test("Alles, was in FreeCAD läuft, kommt ohne Suchmuster aus, die es dort nicht gibt", async () => {
  const { readFileSync, existsSync } = await import("node:fs"), gesehen = new Set(), offen = [new URL("../../freecad-tga/kern/eingang.js", import.meta.url).href];
  while (offen.length) {
    const u = offen.pop(); if (gesehen.has(u) || !existsSync(new URL(u))) continue; gesehen.add(u);
    const s = readFileSync(new URL(u), "utf8"); assert.doesNotMatch(s, /\(\?<|\\p\{/, u);
    for (const m of s.matchAll(/^(?:import|export)\b[^;]*?from "(\.[^"]+)"/gm)) offen.push(new URL(m[1], u).href);
  }
  assert.ok(gesehen.size > 30, String(gesehen.size));
});
