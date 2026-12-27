// =====================================================================
//  TGA-CAD – Verbindung zur Heizlast im Auftragsmanager (Rechenkern, ohne Oberfläche)
//
//  Gerechnet wird die Heizlast nur im Auftragsmanager. Das CAD schickt ihm das Gebäude und holt je Raum den Wärmebedarf.
//    erfassungAusProjekt(p)      → Gebäude in der Form, die POST /heizlast/:id/cad erwartet
//    gesendetMerken(p, …)        → merkt sich Projekt und Stand der Räume beim Senden
//    abgleich(p, antwort)        → { zeilen, luecken, uebrig } aus GET /heizlast/:id/cad, ändert nichts
//    merken(p, antwort, zeit)    → vermerkt an den Räumen, was im Auftragsmanager inzwischen anders ist
//    uebernehmen(p, antwort, ids, zeit)  → trägt Heizlast und Temperatur in die Räume ein
//    raumStaende(p)              → je Raum, was gerade gilt (für Farben, Stempel und Fenster)
//
//  Herkunft am Raum: heizlastQuelle = { el, projekt, raum, wert, temperatur, zeit, form, neu?: { wert, temperatur } }
//    el   eigene Kennung des Raums. Ein kopierter Raum trägt eine fremde und verliert damit die Herkunft
//    form Fingerabdruck des Raums (Wände, Fenster, Nachbarn), zu dem der Wert gehört
//  Projekt: einstellungen.heizlast = { projekt, name, nord, gesendet: { zeit, raeume: { Raum: form } } }
// =====================================================================
import { erfassungAusGebaeude } from "./einlesen/heizlast.js";
import { beheiztAusName } from "./einlesen/erkennen.js";
import { bauAus } from "./hoehen.js";
import { quelle, verbindung } from "./heizlast-quelle.js";
import { geschosseSortiert } from "./modell.js";
import { heizlastLesen, raeumeZuordnen } from "./rechnen/netz-cad.js";

const zahl = (x) => (x == null || x === "" || !Number.isFinite(Number(x)) ? null : Number(x));
const raeumeVon = (p) => p.elemente.filter((e) => e.typ === "raum");
export { quelle, verbindung };
const setzen = (p, f) => { p.einstellungen = p.einstellungen || {}; p.einstellungen.heizlast = { ...(p.einstellungen.heizlast || {}), ...f }; };
export const NORDEN = [["", "unbekannt"], [0, "oben"], [-45, "oben rechts"], [-90, "rechts"], [-135, "unten rechts"], [180, "unten"], [135, "unten links"], [90, "links"], [45, "oben links"]];
export const nordSetzen = (p, nord) => setzen(p, { nord: zahl(nord) });

// Beheizt: was am Raum eingestellt ist, sonst was Heizlast, Temperatur und Name sagen
export const istBeheizt = (r) => (typeof r.beheizt === "boolean" ? r.beheizt : zahl(r.heizlast) > 0 ? true : zahl(r.temperatur) != null ? zahl(r.temperatur) > 15 : beheiztAusName(`${r.nutzung || ""} ${r.name || ""}`));
const hatForm = (r) => Array.isArray(r.umriss) && r.umriss.length > 2;

export function erfassungAusProjekt(p) {
  const { nord } = verbindung(p), bau = bauAus((p.einstellungen || {}).routing);
  const geschosse = geschosseSortiert(p).map((g) => {
    const von = (typ) => p.elemente.filter((e) => e.typ === typ && e.geschoss === g.id);
    // Lichte Höhe: Die Geschosshöhe reicht von Fußboden zu Fußboden, Aufbau und Decke gehören nicht zum Raum
    const licht = Math.round((g.hoehe - bau.aufbau - bau.decke) * 1000) / 1000;
    return { name: g.name || g.kurz, z: g.z, hoehe: licht > 1.8 ? licht : g.hoehe, waende: von("wand"), oeffnungen: von("oeffnung"), raeume: von("raum").filter(hatForm).map((r) => {
      const q = quelle(p, r), t = zahl(r.temperatur);
      // Die Temperatur geht nur mit, wenn sie im CAD eingetragen wurde. Eine geholte gehört weiter dem Auftragsmanager
      return { ...r, cad_id: r.id, name: r.name || "Raum", beheizt: istBeheizt(r), temperatur: t != null && !(q && q.temperatur === t) ? t : null };
    }) };
  }).filter((g) => g.raeume.length);
  return erfassungAusGebaeude(geschosse, { nord, massstab: p.massstab ? "1:" + p.massstab : null });
}

// Fingerabdruck je Raum: ändert sich mit Wänden, Fenstern, Höhe und Nachbarn, nicht mit Namen oder Temperatur
function pruefsumme(t) { let a = 5381, b = 52711; for (let i = 0; i < t.length; i++) { const c = t.charCodeAt(i); a = (a * 33 + c) >>> 0; b = (b * 31 + c) >>> 0; } return a.toString(36) + b.toString(36); }
export function formen(p, erfassung = erfassungAusProjekt(p)) {
  return Object.fromEntries(erfassung.geschosse.flatMap((g) => g.raeume.map(({ name, nummer, nutzung, temperatur, unsicher, nachbarn, ...r }) =>
    [r.cad_id, pruefsumme(JSON.stringify([g.raumhoehe, r, nachbarn.map(({ raum_name, ...n }) => n)]))])));
}

export const verknuepfen = (p, { projekt, name }) => { const alt = verbindung(p); setzen(p, { projekt, name: name || "", nord: alt.nord, ...(alt.projekt === projekt ? {} : { gesendet: null }) }); };
export const gesendetMerken = (p, { projekt, name, zeit, formen: f }) => { verknuepfen(p, { projekt, name }); setzen(p, { gesendet: { zeit, raeume: f } }); };
export function loesen(p) { if (p.einstellungen) { const { nord } = verbindung(p); p.einstellungen.heizlast = { nord }; } }

// Was hindert am Senden? Leer = alles da
export function sendenPruefen(p) {
  const r = raeumeVon(p).filter(hatForm), fehler = [], hinweise = [];
  if (!r.length) fehler.push("Es gibt noch keine Räume. Lies zuerst einen Grundriss oder eine IFC-Datei ein.");
  else {
    const ohneWand = geschosseSortiert(p).filter((g) => r.some((x) => x.geschoss === g.id) && !p.elemente.some((e) => e.typ === "wand" && e.geschoss === g.id)), ohneName = r.filter((x) => !(x.name || "").trim()).length;
    if (!r.some(istBeheizt)) fehler.push("Kein Raum ist als beheizt eingestellt.");
    if (ohneWand.length) hinweise.push(`Ohne Wände fehlen Fenster und Türen: ${ohneWand.map((g) => g.name).join(", ")}.`);
    if (ohneName) hinweise.push(`${ohneName === 1 ? "Ein Raum hat" : ohneName + " Räume haben"} keinen Namen und ${ohneName === 1 ? "heißt" : "heißen"} im Auftragsmanager „Raum“.`);
    if (verbindung(p).nord == null) hinweise.push("Die Nordrichtung ist unbekannt. Die Himmelsrichtungen der Außenwände bleiben deshalb offen.");
  }
  return { fehler, hinweise };
}

// --- Antwort lesen ------------------------------------------------------------------
// antwort = GET /heizlast/:id/cad
export function abgleich(p, antwort) {
  const { raeume: werte, luecken } = heizlastLesen(antwort.ergebnis), cad = new Map((antwort.raeume || []).map((r) => [r.id, r.cad_id]));
  const liste = werte.map((x) => ({ ...x, cad: cad.get(x.id) || null })), frei = new Set(liste), zu = new Map(), raeume = raeumeVon(p).filter(hatForm);
  const nimm = (r, w) => { if (w) { zu.set(r.id, w); frei.delete(w); } };
  for (const r of raeume) nimm(r, [...frei].find((w) => w.cad === r.id));
  for (const r of raeume) if (!zu.has(r.id)) { const q = quelle({ ...p, einstellungen: { heizlast: { projekt: antwort.id } } }, r); if (q) nimm(r, [...frei].find((w) => !w.cad && w.id === q.raum)); }
  // Projekte, die nicht aus diesem CAD stammen: über Namen und Geschoss
  const rest = { ...p, elemente: raeume.filter((r) => !zu.has(r.id) && istBeheizt(r)) };
  for (const x of raeumeZuordnen(rest, [...frei].filter((w) => !w.cad)).zu) nimm(x.raum, x.quelle);
  const zeilen = raeume.map((r) => {
    const w = zu.get(r.id) || null, q = r.heizlastQuelle && r.heizlastQuelle.el === r.id && r.heizlastQuelle.projekt === antwort.id ? r.heizlastQuelle : null, alt = zahl(r.heizlast), tAlt = zahl(r.temperatur);
    const gleich = !!w && alt === w.heizlast && (tAlt === w.temperatur || w.temperatur == null), angenommen = alt > 0 && r.heizlastAngenommen === alt;
    const hand = alt > 0 && !angenommen && !(q && q.wert === alt);
    return { id: r.id, name: r.name || "Raum", geschoss: r.geschoss, beheizt: istBeheizt(r), alt, tAlt, wert: w ? w.heizlast : null, temperatur: w ? w.temperatur : null, server: w ? w.id : null, gesperrt: !!(w && w.gesperrt), gleich, angenommen, hand,
      art: !w ? (istBeheizt(r) ? "fehlt" : "kalt") : w.gesperrt ? "gesperrt" : gleich ? "gleich" : !alt ? "neu" : "anders" };
  });
  return { zeilen, luecken, uebrig: [...frei].map((w) => [w.name, w.geschoss].filter(Boolean).join(", ")) };
}
const raumVon = (p, id) => p.elemente.find((e) => e.id === id && e.typ === "raum");
const form = (p, F, id) => (((p.einstellungen || {}).heizlast || {}).gesendet || { raeume: {} }).raeume[id] ?? F[id];

// Nach dem Nachsehen: Räume mit übernommenem Wert merken sich, was jetzt im Auftragsmanager steht. → true, wenn sich am Projekt etwas geändert hat
export function merken(p, antwort, zeit) {
  const F = formen(p); let anders = false;
  for (const z of abgleich(p, antwort).zeilen) {
    const r = raumVon(p, z.id), q = quelle(p, r); if (!q || z.wert == null || z.gesperrt) continue;
    const neu = z.wert !== q.wert || (z.temperatur != null && z.temperatur !== q.temperatur) ? { wert: z.wert, temperatur: z.temperatur } : null, soll = { ...q, raum: z.server };
    delete soll.neu;
    if (z.gleich) Object.assign(soll, { wert: z.wert, temperatur: z.temperatur ?? q.temperatur }, q.form !== form(p, F, z.id) || neu ? { form: form(p, F, z.id), zeit } : {}); // im CAD schon genauso eingetragen
    else if (neu) soll.neu = neu; else if (q.form !== form(p, F, z.id)) { soll.form = form(p, F, z.id); soll.zeit = zeit; }
    if (JSON.stringify(soll) !== JSON.stringify(q)) { r.heizlastQuelle = soll; anders = true; }
  }
  return anders;
}
// Würde merken() etwas ändern? Damit das Nachsehen keinen leeren Schritt in „Rückgängig“ hinterlässt
export const merkenNoetig = (p, antwort) => { const q = { ...p, elemente: p.elemente.map((e) => (e.typ === "raum" ? { ...e } : e)) }; return merken(q, antwort, ""); };

export function uebernehmen(p, antwort, ids, zeit) {
  const F = formen(p), wahl = new Set(ids), fertig = [];
  verknuepfen(p, { projekt: antwort.id, name: antwort.name });
  for (const z of abgleich(p, antwort).zeilen) if (wahl.has(z.id) && z.wert != null && !z.gesperrt) {
    const r = raumVon(p, z.id), t = z.temperatur ?? z.tAlt;
    r.heizlast = z.wert; if (t != null) r.temperatur = t; delete r.heizlastAngenommen;
    r.heizlastQuelle = { el: r.id, projekt: antwort.id, raum: z.server, wert: z.wert, temperatur: t, zeit, form: form(p, F, z.id) };
    fertig.push(r.id);
  }
  return fertig;
}

// --- Stand der Räume ----------------------------------------------------------------
export const STAND = {
  aktuell: "aus dem Auftragsmanager, aktuell", neu: "im Auftragsmanager geändert", gebaeude: "Raum danach im CAD geändert", hand: "von Hand eingetragen", angenommen: "nur angenommen", fehlt: "Heizlast fehlt", kalt: "unbeheizt",
};
export function raumStand(p, r, F) {
  const q = quelle(p, r), w = zahl(r.heizlast), t = zahl(r.temperatur);
  if (!(w > 0) && !istBeheizt(r)) return "kalt";
  if (q && q.neu && q.wert === w) return "neu";
  if (q && q.wert === w) return (q.temperatur != null && t !== q.temperatur) || (F && q.form && F[r.id] !== q.form) ? "gebaeude" : "aktuell";
  if (w == null || (w <= 0 && !q)) return "fehlt";
  return r.heizlastAngenommen === w ? "angenommen" : "hand";
}
export function raumStaende(p) { const F = raeumeVon(p).some((r) => quelle(p, r)) ? formen(p) : null; return new Map(raeumeVon(p).map((r) => [r.id, raumStand(p, r, F)])); }
