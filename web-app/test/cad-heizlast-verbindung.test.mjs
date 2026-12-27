// CAD und Auftragsmanager: Gebäude senden, Heizlast holen, Änderungen erkennen, Räume einfärben, Heizkörper auslegen, Heizkreisliste
import test from "node:test";
import assert from "node:assert/strict";
import { d1 } from "./hilfe/d1.mjs";
import { musterhaus } from "./hilfe/cad-musterhaus.mjs";
import { HEIZLAST_SCHEMA, heizlastApi, kennungenBehalten } from "../src/heizlast/api.js";
import { Pdf } from "../src/pdf.js";
import { beispielProjekt } from "../public/cad/beispiel.js";
import { anschluesse, neuesElement, neuesProjekt } from "../public/cad/modell.js";
import { szene } from "../public/cad/szene.js";
import { NACH, faerbung } from "../public/cad/faerbung.js";
import { auslegen, handLeistungen } from "../public/cad/heizkoerper-auslegen.js";
import { heizkreisBlaetter, heizkreisPdf, heizkreisliste } from "../public/cad/heizkreisliste.js";
import { raumHeizung } from "../public/cad/raumfarben.js";
import * as H from "../public/cad/heizlast-verbindung.js";
import { verstehen } from "../public/cad/chat.js";
import { ausfuehren } from "../public/cad/chat-befehle.js";

const EINSTELLUNGEN = "CREATE TABLE IF NOT EXISTS einstellungen (schluessel TEXT PRIMARY KEY, wert TEXT)", ZEIT = "2026-12-27T12:00:00.000Z";
const raum = (p, name) => p.elemente.find((e) => e.typ === "raum" && e.name === name), klon = (x) => JSON.parse(JSON.stringify(x));
async function am() {
  const env = d1([EINSTELLUNGEN, ...HEIZLAST_SCHEMA]), ruf = (pfad, m = "GET", b = {}) => heizlastApi(env, pfad, m, b);
  const senden = async (p, id) => { const e = H.erfassungAusProjekt(p), F = H.formen(p, e), r = await ruf(`/heizlast/${id}/cad`, "POST", { erfassung: e }); H.gesendetMerken(p, { projekt: id, name: r.name, zeit: ZEIT, formen: F }); return r; };
  const holen = (id) => ruf(`/heizlast/${id}/cad`);
  // Was der Anwender im Auftragsmanager ergänzt
  const ergaenzen = async (id, u = 0.5) => { const q = await ruf("/heizlast/" + id); for (const x of Object.values(q.daten.gebaeude.katalog)) x.u = u; Object.assign(q.daten.gebaeude, { theta_e: -10, theta_m_e: 10, baujahr: 1995 }); await ruf("/heizlast/" + id, "PUT", { daten: q.daten }); };
  return { ruf, senden, holen, ergaenzen };
}
async function verbunden() {
  const A = await am(), p = beispielProjekt(), { id } = await A.ruf("/heizlast", "POST", { name: "Beispielhaus" }); H.nordSetzen(p, 0);
  await A.senden(p, id); await A.ergaenzen(id); const a = await A.holen(id), ids = H.abgleich(p, a).zeilen.filter((z) => z.art === "neu").map((z) => z.id); H.uebernehmen(p, a, ids, ZEIT);
  return { ...A, p, id, ids };
}

test("Senden, rechnen, holen: jeder beheizte Raum bekommt seinen Wert und merkt sich die Herkunft", async () => {
  const A = await am(), p = beispielProjekt(), { id } = await A.ruf("/heizlast", "POST", { name: "Beispielhaus" }); H.nordSetzen(p, 0);
  const e = H.erfassungAusProjekt(p); assert.equal(e.geschosse[0].raumhoehe, Math.round((p.geschosse[0].hoehe - 0.36) * 1000) / 1000, "lichte Höhe ohne Aufbau und Decke"); assert.ok(e.nordpfeil_vorhanden);
  const r = await A.senden(p, id); assert.equal(r.cad.neu.length, 8);
  // Ohne U-Werte: Lücken nennen, nichts anbieten
  let a = H.abgleich(p, await A.holen(id)); assert.ok(a.luecken.some((t) => /U-Werte/.test(t))); assert.ok(a.zeilen.every((z) => ["gesperrt", "kalt"].includes(z.art))); assert.deepEqual(H.uebernehmen(klon(p), await A.holen(id), a.zeilen.map((z) => z.id), ZEIT), []);
  await A.ergaenzen(id); const antwort = await A.holen(id); a = H.abgleich(p, antwort); assert.deepEqual(a.luecken, []); assert.deepEqual(a.uebrig, []);
  assert.deepEqual(a.zeilen.map((z) => z.art).sort(), [...Array(1).fill("kalt"), ...Array(7).fill("neu")]); assert.equal(H.uebernehmen(p, antwort, a.zeilen.map((z) => z.id), ZEIT).length, 7);
  const bad = raum(p, "Bad"); assert.ok(bad.heizlast > 100); assert.equal(bad.temperatur, 24); assert.equal(bad.heizlastQuelle.projekt, id); assert.equal(H.raumStaende(p).get(bad.id), "aktuell");
  assert.ok(H.abgleich(p, antwort).zeilen.every((z) => ["gleich", "kalt"].includes(z.art))); assert.equal(H.merkenNoetig(p, antwort), false);
  assert.equal((await A.ruf("/heizlast/" + id)).ergebnis, null, "Holen speichert nichts");
});

test("Geänderte Heizlast im Auftragsmanager: am Raum, im Stempel und in den Farben sichtbar, erst nach dem Übernehmen eingetragen", async () => {
  const { p, id, ruf, holen } = await verbunden(), bad = raum(p, "Bad"), alt = bad.heizlast, q = await ruf("/heizlast/" + id);
  q.daten.raeume.find((r) => r.name === "Bad").bauteile.find((b) => b.gegen === "aussen").laenge += 3; await ruf("/heizlast/" + id, "PUT", { daten: q.daten });
  const a = await holen(id); assert.equal(H.merkenNoetig(p, a), true); H.merken(p, a, ZEIT); assert.equal(bad.heizlast, alt); assert.ok(bad.heizlastQuelle.neu.wert > alt); assert.equal(H.raumStaende(p).get(bad.id), "neu");
  assert.ok(szene(p, bad.geschoss).some((t) => t.e === bad.id && t.t && t.t.includes(`(neu ${bad.heizlastQuelle.neu.wert} W)`)));
  assert.equal(faerbung(p, "raum_stand").legende.find((x) => /geändert/.test(x.text) && /Auftragsmanager/.test(x.text)).anzahl, 1);
  assert.equal(H.merkenNoetig(p, a), false, "zweites Nachsehen ändert nichts"); H.uebernehmen(p, a, [bad.id], ZEIT); assert.ok(bad.heizlast > alt); assert.equal(H.raumStaende(p).get(bad.id), "aktuell");
});

test("Raum im CAD geändert: Stand sagt es, neues Senden baut nur ihn neu auf", async () => {
  const { p, id, ruf, senden, holen } = await verbunden(), bad = raum(p, "Bad"), wohnen = raum(p, "Wohnen");
  const q = await ruf("/heizlast/" + id); for (const r of q.daten.raeume) { r.geprueft = true; r.n_min = 0.7; } q.daten.raeume.push({ id: "hand1", name: "Anbau", geschoss: "Erdgeschoss", nutzung: "wohnen", beheizt: false, bauteile: [] }); await ruf("/heizlast/" + id, "PUT", { daten: q.daten });
  const alteId = q.daten.raeume.find((r) => r.cad_id === bad.id).id;
  assert.ok([...(await senden(klon(p), id)).cad.geaendert].length === 0, "ohne Änderung bleibt alles");
  const fenster = p.elemente.find((e) => e.typ === "oeffnung" && e.art === "fenster" && H.erfassungAusProjekt({ ...p, elemente: p.elemente.filter((x) => x !== e) }).geschosse.flatMap((g) => g.raeume).find((r) => r.cad_id === bad.id).aussenwaende.flatMap((w) => w.fenster).length < H.erfassungAusProjekt(p).geschosse.flatMap((g) => g.raeume).find((r) => r.cad_id === bad.id).aussenwaende.flatMap((w) => w.fenster).length);
  fenster.breite += 0.5; bad.name = "Wellnessbad"; wohnen.name = "Stube";
  assert.equal(H.raumStaende(p).get(bad.id), "gebaeude"); assert.equal(H.raumStaende(p).get(wohnen.id), "aktuell", "Umbenennen ändert die Heizlast nicht");
  const r = await senden(p, id); assert.deepEqual(r.cad.geaendert, ["Wellnessbad"]); assert.deepEqual(r.cad.entfallen, []); assert.equal(r.ergebnis, null);
  const B = (n) => r.daten.raeume.find((x) => x.name === n); assert.equal(B("Wellnessbad").id, alteId); assert.ok(!B("Wellnessbad").geprueft); assert.equal(B("Wellnessbad").n_min, 0.7); assert.ok(B("Stube").geprueft); assert.ok(B("Anbau"), "von Hand ergänzter Raum bleibt");
  H.merken(p, await holen(id), ZEIT); assert.equal(H.raumStaende(p).get(bad.id), "neu");
});

test("Temperatur: im CAD eingetragene geht mit, geholte gehört dem Auftragsmanager", async () => {
  const { p, id, ruf, senden, holen } = await verbunden(), k = raum(p, "Kind"); const t = (e) => e.geschosse.flatMap((g) => g.raeume).find((r) => r.cad_id === k.id).temperatur;
  assert.equal(t(H.erfassungAusProjekt(p)), undefined); k.temperatur = 22; assert.equal(t(H.erfassungAusProjekt(p)), 22); assert.equal(H.raumStaende(p).get(k.id), "gebaeude");
  assert.deepEqual((await senden(p, id)).cad.geaendert, ["Kind"]); const a = await holen(id); assert.equal(H.abgleich(p, a).zeilen.find((z) => z.id === k.id).temperatur, 22); H.uebernehmen(p, a, [k.id], ZEIT); assert.equal(H.raumStaende(p).get(k.id), "aktuell");
  const q = await ruf("/heizlast/" + id); q.daten.raeume.find((r) => r.cad_id === k.id).theta_int = 21; await ruf("/heizlast/" + id, "PUT", { daten: q.daten });
  assert.deepEqual((await senden(p, id)).cad.geaendert, [], "die 22 aus dem CAD überschreibt die 21 nicht"); assert.equal(H.abgleich(p, await holen(id)).zeilen.find((z) => z.id === k.id).temperatur, 21);
});

test("Von Hand, angenommen, kopiert, gelöscht und fremdes Projekt", async () => {
  const { p, id, holen, senden } = await verbunden(), a = await holen(id), bad = raum(p, "Bad"), flur = raum(p, "Flur");
  bad.heizlast = 999; assert.equal(H.raumStaende(p).get(bad.id), "hand"); assert.equal(H.abgleich(p, a).zeilen.find((z) => z.id === bad.id).hand, true);
  flur.heizlast = flur.heizlastAngenommen = 500; assert.equal(H.raumStaende(p).get(flur.id), "angenommen"); assert.equal(H.abgleich(p, a).zeilen.find((z) => z.id === flur.id).hand, false); H.uebernehmen(p, a, [flur.id], ZEIT); assert.ok(!("heizlastAngenommen" in flur));
  const kopie = { ...klon(raum(p, "Kind")), id: "kopie" }; p.elemente.push(kopie); assert.equal(H.quelle(p, kopie), null); assert.equal(H.raumStaende(p).get("kopie"), "hand"); p.elemente.pop();
  p.elemente = p.elemente.filter((e) => e !== raum(p, "Kind")); assert.ok((await senden(p, id)).cad.entfallen.includes("Kind"));
  H.loesen(p); assert.equal(H.verbindung(p).projekt, ""); assert.equal(H.verbindung(p).nord, 0); assert.equal(H.quelle(p, bad), null);
});

test("Projekt ohne CAD-Kennungen: Räume über Namen, leere Zustände ohne Absturz", async () => {
  const A = await am(), p = beispielProjekt(), { id } = await A.ruf("/heizlast", "POST", { name: "Alt" }), e = H.erfassungAusProjekt(p);
  for (const g of e.geschosse) for (const r of g.raeume) { delete r.cad_id; for (const n of r.nachbarn) delete n.cad_id; }
  const r = await A.ruf(`/heizlast/${id}/cad`, "POST", { erfassung: e }); assert.equal(r.cad, undefined); await A.ergaenzen(id); const a = await A.holen(id);
  assert.equal(H.abgleich(p, a).zeilen.filter((z) => z.art === "neu").length, 7); H.uebernehmen(p, a, [raum(p, "Bad").id], ZEIT); raum(p, "Bad").name = "Umbenannt"; assert.equal(H.abgleich(p, a).zeilen.find((z) => z.name === "Umbenannt").art, "gleich");
  const leer = neuesProjekt("x"); assert.match(H.sendenPruefen(leer).fehler[0], /keine Räume/); assert.equal(H.raumStaende(leer).size, 0); assert.deepEqual(H.abgleich(leer, { id: "h", ergebnis: null, raeume: [] }), { zeilen: [], luecken: [], uebrig: [] });
  const { id: nix } = await A.ruf("/heizlast", "POST", { name: "Leer" }); assert.equal((await A.holen(nix)).ergebnis, null); await assert.rejects(A.holen("weg"), /nicht gefunden/);
});

test("Kennungen: neuer Raum mit altem Namen nimmt einem umbenannten nichts weg", () => {
  const alt = [{ id: "h1", cad_id: "a", name: "Bad", geschoss: "EG" }], neu = kennungenBehalten([{ id: "n1", cad_id: "b", name: "Bad", geschoss: "EG", bauteile: [{ raum: "n2" }] }, { id: "n2", cad_id: "a", name: "Dusche", geschoss: "EG", bauteile: [] }], alt);
  assert.deepEqual(neu.map((r) => r.id), ["n1", "h1"]); assert.equal(neu[0].bauteile[0].raum, "h1");
});

test("Räume einfärben: Stufen, Legende mit Anzahl, nichts am Projekt geändert", async () => {
  const { p } = await verbunden(), vorher = JSON.stringify(p), raeume = p.elemente.filter((e) => e.typ === "raum").length;
  for (const n of Object.keys(NACH).filter((x) => x.startsWith("raum_"))) { const f = faerbung(p, n); assert.equal(f.legende.reduce((s, x) => s + x.anzahl, 0), raeume, n); assert.equal(Object.keys(f.teile).length, raeume); assert.ok(Object.values(f.teile).every((l) => l.some((t) => t.zu && /^#/.test(t.fuell)))); }
  assert.equal(JSON.stringify(p), vorher); assert.match(faerbung(neuesProjekt("x"), "raum_heizlast").hinweis, /keine Räume/);
  const q = neuesProjekt("x"), R = (id, x, f) => q.elemente.push(neuesElement("raum", { id, geschoss: q.geschosse[0].id, name: id, umriss: [[x, 0], [x + 5, 0], [x + 5, 2], [x, 2]], ...f })), text = (n, id) => { const f = faerbung(q, n), farbe = f.teile[id].find((t) => t.zu).fuell; return f.legende.find((x) => x.farbe === farbe).text; };
  R("a", 0, { heizlast: 300, temperatur: 19 }); R("b", 6, { heizlast: 301, temperatur: 24 }); R("c", 12, {}); R("Keller", 18, {});
  assert.equal(text("raum_heizlast", "a"), "bis 30 W/m²"); assert.equal(text("raum_heizlast", "b"), "über 30 bis 50 W/m²"); assert.equal(text("raum_heizlast", "c"), "Heizlast fehlt"); assert.equal(text("raum_heizlast", "Keller"), "unbeheizt"); assert.equal(text("raum_temperatur", "a"), "über 17 bis 19 °C"); assert.equal(text("raum_temperatur", "b"), "über 23 °C"); assert.equal(text("raum_heizung", "a"), "keine Heizfläche im Raum");
});

test("Heizkörper auslegen: neue setzen, zu kleine vergrößern, Rohre bleiben dran", async () => {
  const { p } = await verbunden(); for (const r of p.elemente) if (r.typ === "raum" && r.heizlast) r.heizlast = 1400; assert.ok(handLeistungen(p).length);
  const an = () => p.elemente.filter((e) => e.art === "heizkoerper").flatMap((e) => anschluesse(e, p.massstab)).filter((x) => p.elemente.some((l) => l.typ === "leitung" && l.punkte.some((q) => Math.hypot(q[0] - x.p[0], q[1] - x.p[1]) < 0.01))).length, dran = an(); assert.ok(dran > 4);
  const vor = raumHeizung(p), a = auslegen(p); assert.equal(an(), dran, "alle Rohre weiter angeschlossen"); assert.equal(handLeistungen(p).length, 0); assert.ok(a.geaendert.length && a.neu.length); assert.equal(vor.get(raum(p, "Flur").id).art, "keine");
  const nach = raumHeizung(p); for (const r of p.elemente) if (r.typ === "raum" && r.heizlast) assert.equal(nach.get(r.id).art, "reicht", r.name);
  assert.equal(a.zeilen.find((z) => z.raum === "Flur").art, "neu"); assert.equal(raum(p, "Flur").heizflaeche.art, "heizkoerper"); const b = auslegen(p); assert.deepEqual([b.neu, b.geaendert], [[], []], "zweimal auslegen ändert nichts");
  const klein = beispielProjekt(); raum(klein, "Flur").heizlast = 388; assert.match(auslegen(klein).zeilen.find((z) => z.raum === "Flur").text, /Typ 22/, "nicht dicker als nötig");
  const q = musterhaus(), c = auslegen(q); assert.equal(c.zeilen.find((z) => z.raum === "Wohnen").art, "boden"); assert.match(c.zeilen.find((z) => z.raum === "Bad").text, /nur 509 von 550 W/);
});

test("Heizkreisliste: gerechnet, gezeichnet, ohne Verteiler, ohne Heizlast", () => {
  const p = musterhaus(), L = heizkreisliste(p); assert.deepEqual(L.verteiler.map((v) => v.name), ["Verteiler EG", "Verteiler OG"]); assert.deepEqual(L.verteiler[0].kreise.map((z) => z.nr), [1, 2]); assert.ok(Math.abs(L.verteiler[0].kreise.reduce((s, z) => s + z.lh, 0) - L.verteiler[0].lh) < 1e-6); assert.match(L.hinweise.join(), /noch nicht gezeichnet/);
  // Zwei gezeichnete Kreise, 30 m und 60 m: Der Durchfluss teilt sich nach der Länge
  for (const [nr, l] of [[2, 60], [1, 30]]) p.elemente.push(neuesElement("heizkreis", { id: "k" + nr, geschoss: "eg", raum: "r_wo", verteiler: "vt", nr, abstand: 0.15, flaeche: l * 0.15, punkte: [[0, 0], [l, 0]] }));
  const [a, b] = heizkreisliste(p).verteiler[0].kreise; assert.deepEqual([a.nr, a.laenge, a.abstand, a.gezeichnet], [1, 30, 15, true]); assert.ok(Math.abs(b.lh / a.lh - 2) < 1e-9); assert.ok(b.dp > a.dp);
  p.elemente.find((e) => e.id === "k2").nr = 1; assert.match(heizkreisliste(p).hinweise.join(), /Nummer 1 kommt mehrfach/); p.elemente.find((e) => e.id === "k2").nr = 2;
  const blaetter = heizkreisBlaetter(p); assert.deepEqual(blaetter.map((x) => x[0]), ["Verteiler EG", "Verteiler OG"]); assert.ok(blaetter.every(([, z]) => z.every((x) => x.length === z[0].length)));
  const pdf = Buffer.from(heizkreisPdf(Pdf, p)).toString("latin1"); assert.match(pdf, /\/Count 2/); assert.doesNotMatch(pdf, /NaN|undefined/);
  p.elemente.find((e) => e.id === "r_wo").heizlast = null; const c = heizkreisliste(p).verteiler[0].kreise[0]; assert.equal(c.lmin, null); assert.equal(c.laenge, 30); assert.doesNotMatch(Buffer.from(heizkreisPdf(Pdf, p)).toString("latin1"), /NaN|undefined/);
  p.elemente = p.elemente.filter((e) => e.id !== "vt" && e.id !== "vo"); const o = heizkreisliste(p); assert.equal(o.verteiler.length, 0); assert.ok(o.ohne.length); assert.match(o.hinweise.join(), /Ohne Verteiler/); assert.deepEqual(heizkreisliste(beispielProjekt()), { verteiler: [], ohne: [], hinweise: [] });
});

test("Chat: einfärben, Heizlast holen, Heizkreisliste", () => {
  const p = beispielProjekt(), V = (t) => verstehen(t, p, { geschoss: "eg", ki: true }).befehle;
  for (const [t, n] of [["Färbe die Räume nach Heizlast", "raum_heizlast"], ["Räume nach Temperatur einfärben", "raum_temperatur"], ["Färbe ein, wo die Heizung reicht", "raum_heizung"], ["Färb die Leitungen nach Nennweite", "dn"], ["Farben wieder aus", ""]]) assert.deepEqual(V(t), [{ tun: "einfaerben", nach: n }], t);
  for (const [t, id] of [["Hol die Heizlast aus dem Auftragsmanager", "heizlast"], ["Zeig mir die Heizkreisliste", "heizkreise"]]) assert.deepEqual(V(t), [{ tun: "fenster", id }], t);
  assert.deepEqual(ausfuehren(p, [{ tun: "einfaerben", nach: "raum_heizlast" }], { geschoss: "eg" }).aktionen, [{ art: "einfaerben", nach: "raum_heizlast" }]);
});
