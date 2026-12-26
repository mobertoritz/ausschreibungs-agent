// =====================================================================
//  TGA-CAD – Gedächtnis: wie dieser Anwender gern arbeitet (reines JS, ohne Oberfläche)
//  Eine Vorliebe ist ein fester Datensatz, der Satz dazu entsteht daraus (satz). So passt immer zusammen, was da steht und was wirkt.
//    { id, art: "routing",     gewerk|"", regel, wert, raum|"", dazu? }   gilt beim automatischen Verlegen (routing.js, regelnAus)
//    { id, art: "rohrart",     gewerk, wert }                             gilt für neue Projekte
//    { id, art: "ausstattung", raum, wert }                               gilt beim Einrichten von Räumen (Dusche oder Wanne …)
//    { id, art: "notiz",       text }                                     geht nur mit, wenn die KI gefragt wird
//    dazu immer: quelle "gesagt" | "gelernt", seit "2026-12-25", aktiv
//  Gespeichert wird auf diesem PC im FreeCAD-Benutzerprofil, nie im Projekt und nie auf einem Server. Projektnamen, Adressen
//  und Kunden stehen nicht darin, Räume nur nach ihrer Art (RAUMWORTE).
// =====================================================================
import { MEDIEN, abstand, imUmriss, lot, neueId, rund } from "./modell.js";
import { REGELN, istAuto, regelWert, regelnAus } from "./routing.js";
import { rohrIds, rohrVorgabe, rohrVorgabeSetzen, rohrarten } from "./rohre.js";
import { KATALOG } from "./katalog.js";

export const GEWERKNAMEN = { abwasser: "Entwässerung", trinkwasser: "Trinkwasser", heizung: "Heizung" };
// Raumarten statt Raumnamen: „Flur Whg. Müller“ wird zu „Flur“. [Wortteil, Anzeige, „im …“]
export const RAUMWORTE = [["kellerflur", "Kellerflur", "im Kellerflur"], ["treppe", "Treppenhaus", "im Treppenhaus"], ["flur", "Flur", "im Flur"], ["diele", "Diele", "in der Diele"], ["gäste-wc", "Gäste-WC", "im Gäste-WC"], ["wc", "WC", "im WC"], ["dusch", "Duschbad", "im Duschbad"],
  ["badezimmer", "Bad", "im Bad"], ["bad", "Bad", "im Bad"], ["küche", "Küche", "in der Küche"], ["wasch", "Waschküche", "in der Waschküche"], ["trocken", "Trockenraum", "im Trockenraum"], ["wohn", "Wohnzimmer", "im Wohnzimmer"], ["schlaf", "Schlafzimmer", "im Schlafzimmer"], ["kind", "Kinderzimmer", "im Kinderzimmer"],
  ["ess", "Esszimmer", "im Esszimmer"], ["büro", "Büro", "im Büro"], ["arbeit", "Arbeitszimmer", "im Arbeitszimmer"], ["hausanschluss", "Hausanschlussraum", "im Hausanschlussraum"], ["technik", "Technikraum", "im Technikraum"], ["heiz", "Heizraum", "im Heizraum"], ["hwr", "Hauswirtschaftsraum", "im Hauswirtschaftsraum"], ["hauswirtschaft", "Hauswirtschaftsraum", "im Hauswirtschaftsraum"],
  ["keller", "Keller", "im Keller"], ["abstell", "Abstellraum", "im Abstellraum"], ["garage", "Garage", "in der Garage"], ["gast", "Gästezimmer", "im Gästezimmer"], ["gäste", "Gästezimmer", "im Gästezimmer"], ["zimmer", "Zimmer", "in Zimmern"]];
const nameAus = (t) => { const n = " " + String(t || "").toLowerCase(); return RAUMWORTE.find(([w]) => (w === "wc" ? /[^a-zäöü]wc/.test(n) : n.includes(w))); };
/** Raumname aus der Zeichnung oder einem Satz → Wortteil der Raumart oder "" */
export const raumart = (name) => { const r = nameAus(name); return !r ? "" : r[0] === "badezimmer" ? "bad" : r[0]; };
const wo = (raum) => (RAUMWORTE.find(([w]) => w === raum) || [0, 0, `in Räumen mit „${raum}“ im Namen`])[2];
const cm = (m) => String(rund(m * 100, 1)).replace(".", ",") + " cm";
const gross = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const LEITUNG = { abwasser: "Abwasserleitungen", trinkwasser: "Trinkwasserleitungen", heizung: "Heizungsleitungen", "": "Leitungen" };

/** Die Vorliebe als einfacher Satz */
export function satz(v) {
  if (v.art === "notiz") return v.text;
  if (v.art === "rohrart") return `${GEWERKNAMEN[v.gewerk]} immer mit ${(rohrarten(v.gewerk).find((r) => r.id === v.wert) || {}).name || v.wert}.`;
  if (v.art === "ausstattung") return `${gross(wo(v.raum))} immer ${((KATALOG[v.wert] || {}).name || v.wert).replace(/ \d.*$/, "")}.`;
  const l = LEITUNG[v.gewerk || ""], ort = v.raum ? " " + wo(v.raum) : "", r = REGELN.find((x) => x.id === v.regel) || {};
  const z = { // [Bedingung, Satz]
    wandnah: () => (v.wert >= 3 ? `${l}${ort} möglichst immer an der Wand entlang.` : v.wert ? `${l}${ort} lieber an der Wand entlang.` : `${l}${ort} auf dem kürzesten Weg, auch quer durch den Raum.`),
    wandabstand: () => `${l}${ort} mit ${cm(v.wert)} Abstand zur Wand.`,
    abstand: () => `${l} mit ${cm(v.wert)} Abstand zueinander.`,
    winkel: () => `${l} mit ${v.wert}°-Bögen.`,
    verlegeart: () => `${l} ${{ baum: "mit Abzweigen", reihe: "von Gegenstand zu Gegenstand durchgeschleift", einzel: "einzeln zu jedem Gegenstand" }[v.wert]} verlegen.`,
    tueren: () => `${l} ${{ gern: "gern durch Türöffnungen", wand: "an Türöffnungen wie durch eine Wand", nie: "nie durch Türöffnungen" }[v.wert]} führen.`,
    aussenwand: () => `${l} ${v.wert ? "dürfen" : "nie"} durch Außenwände.`,
    zirkulation: () => `Zirkulation ${{ auto: "anlegen, wenn sinnvoll", immer: "immer anlegen", nie: "nie anlegen" }[v.wert]}.`,
    meiden: () => `${gross(v.wert.split(",").map((x) => wo(raumart(x) || x.trim().toLowerCase())).join(" und "))} möglichst keine ${l}.`,
    bevorzugen: () => `${l} am liebsten durch: ${v.wert.split(",").map((x) => (nameAus(x) || [0, x.trim()])[1]).join(", ")}.`,
    lage: () => `${l} ${{ auto: "auf der Höhe, die von selbst passt", boden: "im Fußbodenaufbau", vorwand: "in der Vorwand", decke: "unter der Decke", darunter: "unter der Decke darunter" }[v.wert]}.`,
    hoehe: () => `${l} ${v.wert < 0 ? cm(-v.wert) + " unter dem fertigen Fußboden" : cm(v.wert) + " über dem Fußboden"}.`,
    gefaelle: () => `Abwasser mit ${String(v.wert).replace(".", ",")} % Gefälle.`,
  }[v.regel];
  return z ? z() : `${l}: ${r.name || v.regel} ${r.art === "zahl" ? String(rund(v.wert * (r.faktor || 1), 2)).replace(".", ",") + " " + r.einheit : v.wert === true ? "ja" : v.wert === false ? "nein" : v.wert}.`;
}

/** Unbekanntes oder Unsinn weglassen, damit eine kaputte Datei nie das Zeichnen stört. → Vorliebe oder null */
export function vorliebePruefen(v) {
  if (!v || typeof v !== "object") return null;
  const g = Object.hasOwn(GEWERKNAMEN, v.gewerk || "") ? v.gewerk : "", raum = String(v.raum || "").toLowerCase().slice(0, 40);
  const x = { id: String(v.id || neueId("v")), art: v.art, quelle: v.quelle === "gelernt" ? "gelernt" : "gesagt", seit: /^\d{4}-\d\d-\d\d$/.test(v.seit) ? v.seit : "", aktiv: v.aktiv !== false };
  if (v.art === "routing") {
    const w = regelWert(g || "trinkwasser", v.regel, v.wert), r = REGELN.find((y) => y.id === v.regel); if (w === undefined || (r.gewerke && g && !r.gewerke.includes(g))) return null;
    if (typeof w === "string" && !w.trim()) return null;
    return { ...x, gewerk: r.gewerke ? r.gewerke[0] : g, regel: v.regel, wert: w, raum: v.regel === "wandnah" || v.regel === "wandabstand" ? raum : "", ...(v.dazu ? { dazu: true } : {}) };
  }
  if (v.art === "rohrart") return g && rohrIds(g).includes(v.wert) ? { ...x, gewerk: g, wert: v.wert } : null;
  if (v.art === "ausstattung") return raum && Object.hasOwn(KATALOG, v.wert || "") ? { ...x, raum, wert: v.wert } : null;
  if (v.art === "notiz") { const t = String(v.text || "").replace(/\s+/g, " ").trim().slice(0, 200); return t ? { ...x, text: t } : null; }
  return null;
}
export const schluessel = (v) => (v.art === "notiz" ? "notiz|" + v.text.toLowerCase() : [v.art, v.gewerk || "", v.regel || "", v.raum || "", v.dazu ? v.wert : "", v.art === "ausstattung" ? GLEICH.findIndex((l) => l.includes(v.wert)) : ""].join("|"));
const GLEICH = [["wanne", "wanne_eck", "wanne_frei", "dusche", "dusche_rinne", "dusche_stoepsel"], ["wc", "wc_stand", "wc_barrierefrei", "wc45", "wc9"], ["waschtisch", "doppelwaschtisch", "handwaschbecken", "waschtisch_barrierefrei"], ["heizkoerper", "badheizkoerper", "roehrenheizkoerper"], ["spuele", "spuele_gs"]];
export const gleicheArt = (a, b) => a === b || GLEICH.some((l) => l.includes(a) && l.includes(b));
/** Neue Vorlieben aufnehmen. Was dasselbe regelt, wird ersetzt. → neue Liste */
export function merken(liste, neu, tag = "") {
  let l = (liste || []).map(vorliebePruefen).filter(Boolean);
  for (const roh of neu) {
    const v = vorliebePruefen({ ...roh, seit: roh.seit || tag, id: neueId("v") }); if (!v) continue;
    l = l.filter((x) => schluessel(x) !== schluessel(v)); l.push(v);
  }
  return l.slice(-100);
}
/** Zweimal gelernt, einmal gesagt: Welche Vorlieben gelten für neue Projekte? Ändert p. */
export function projektVorbelegen(p, liste) {
  for (const v of liste || []) if (v.art === "rohrart" && v.aktiv !== false && rohrVorgabe(p, v.gewerk) !== v.wert) rohrVorgabeSetzen(p, v.gewerk, v.wert);
  return p;
}
/** Liste mit Sätzen für die Anzeige. imProjekt: Satz, wenn das Projekt etwas anderes festlegt und die Vorliebe deshalb hier nicht wirkt. */
export function anzeige(p, liste) {
  const gespeichert = ((p || {}).einstellungen || {}).routing || {};
  return (liste || []).map(vorliebePruefen).filter(Boolean).map((v) => {
    const eigen = v.art === "routing" && !v.raum && (v.gewerk ? [v.gewerk] : Object.keys(GEWERKNAMEN)).some((g) => gespeichert[g] && gespeichert[g][v.regel] != null && gespeichert[g][v.regel] !== v.wert);
    return { ...v, satz: satz(v), hinweis: eigen ? "In diesem Projekt ist unter „Leitungen verlegen“ etwas anderes eingestellt, das geht vor." : v.art === "notiz" ? "Wirkt nur, wenn die KI den Satz auswertet." : "" };
  });
}

// --- Aus Korrekturen lernen -----------------------------------------------------------------------
// Verglichen wird, was das Programm von selbst gezeichnet hat (element.auto.spur), mit dem, was der Anwender daraus macht.
// Zählt erst nach ZWEIMAL: gleiche Korrektur an zwei verschiedenen Leitungen, gleiche Einstellung in zwei Projekten.
const ZWEIMAL = 2;
const spurPunkte = (s) => String(s || "").split(";").map((q) => q.split(",").map(Number)).filter((q) => q.length > 1 && q.every(Number.isFinite));
// Lange gerade Stücke in einem Raum mit ihrem Abstand zur nächsten Wand (gewichtet nach Länge)
function anWand(raum, punkte) {
  let l = 0, nah = [], weit = 0;
  for (let i = 1; i < punkte.length; i++) {
    const a = punkte[i - 1], b = punkte[i], s = abstand(a, b); if (s < 0.4) continue;
    const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; if (!imUmriss(raum.umriss, m)) continue;
    const u = [(b[0] - a[0]) / s, (b[1] - a[1]) / s]; let d = Infinity;
    raum.umriss.forEach((q, k) => { const r = raum.umriss[(k + 1) % raum.umriss.length], w = abstand(q, r) || 1; if (Math.abs((u[0] * (r[1] - q[1]) - u[1] * (r[0] - q[0])) / w) < 0.05) d = Math.min(d, lot(q, r, m).d); });
    if (d === Infinity) continue;
    l += s; nah.push([d, s]); weit += d * s;
  }
  return l ? { l, d: weit / l, haupt: nah.sort((x, y) => y[1] - x[1])[0][0] } : null;
}
/** Was hat der Anwender an automatisch verlegten Leitungen geändert? → [{ kennung, v }] */
export function korrekturen(alt, neu) {
  const vor = new Map(alt.elemente.map((e) => [e.id, e])), aus = [], R = regelnAus((neu.einstellungen || {}).routing);
  for (const e of neu.elemente) {
    if (!istAuto(e) || !e.auto.spur) continue;
    const war = vor.get(e.id); if (!war || JSON.stringify(war.punkte) === JSON.stringify(e.punkte)) continue;
    const g = MEDIEN[e.medium].gewerk, spur = spurPunkte(e.auto.spur);
    for (const raum of neu.elemente) {
      if (raum.typ !== "raum" || raum.geschoss !== e.geschoss) continue;
      const art = raumart(raum.name); if (!art) continue;
      const a = anWand(raum, spur), b = anWand(raum, e.punkte); if (!a || !b) continue;
      const x = { gewerk: g, raum: art, art: "routing", quelle: "gelernt" }, eigen = (R[g].raeume || []).find((y) => art === y.raum), soll = (eigen && eigen.wandabstand) ?? R[g].wandabstand;
      if (a.haupt > soll + 0.2 && b.haupt <= 0.2 && b.d < a.d - 0.1) aus.push({ kennung: e.id, v: { ...x, regel: "wandnah", wert: 3 }, mit: Math.abs(b.haupt - soll) > 0.02 ? { ...x, regel: "wandabstand", wert: rund(Math.max(0.02, b.haupt), 2) } : null });
      else if (a.haupt <= soll + 0.2 && b.haupt <= 0.4 && Math.abs(b.haupt - a.haupt) >= 0.02) aus.push({ kennung: e.id, v: { ...x, regel: "wandabstand", wert: rund(b.haupt, 2) } });
    }
  }
  return aus;
}
// Kurze Prüfzahl statt des Projektnamens, damit kein Name gespeichert wird
const pruefzahl = (t) => { let h = 5381; for (const c of String(t)) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0; return "p" + h.toString(36); };
/** Im Projekt geänderte Verlege-Regeln und Rohrarten → [{ kennung, v }] */
export function einstellungen(alt, neu, name = neu.name) {
  const aus = [], kennung = pruefzahl(name), a = ((alt.einstellungen || {}).routing) || {}, b = ((neu.einstellungen || {}).routing) || {};
  for (const g of Object.keys(GEWERKNAMEN)) {
    for (const r of REGELN) { const w = (b[g] || {})[r.id]; if (w == null || w === (a[g] || {})[r.id] || w === "" || (r.gewerke && !r.gewerke.includes(g))) continue; aus.push({ kennung, v: { art: "routing", gewerk: g, regel: r.id, wert: w, raum: "", quelle: "gelernt" } }); }
    const v = rohrVorgabe(neu, g); if (v !== rohrVorgabe(alt, g)) aus.push({ kennung, v: { art: "rohrart", gewerk: g, wert: v, quelle: "gelernt" } });
  }
  return aus;
}
/**
 * Nach jeder Änderung aufrufen. zaehler = gespeicherter Zwischenstand { [Schlüssel]: { wert, wo: [Kennungen] } }.
 * → { zaehler, neu: [Vorlieben], die jetzt gelten sollen }. Was der Anwender verworfen hat (nie: [Schlüssel]), wird nicht noch einmal gelernt.
 */
export function lernen(liste, zaehler, alt, neu, nie = []) {
  const z = { ...(zaehler || {}) }, fertig = [];
  for (const { kennung, v, mit } of [...korrekturen(alt, neu), ...einstellungen(alt, neu)]) for (const x of [v, mit]) {
    if (!x) continue;
    const k = schluessel(x), da = (liste || []).find((y) => schluessel(y) === k); if (nie.includes(k) || (da && da.wert === x.wert)) continue;
    const nah = z[k] && (typeof x.wert === "number" && x.regel !== "wandnah" ? Math.abs(z[k].wert - x.wert) <= 0.015 : z[k].wert === x.wert);
    z[k] = nah ? { wert: x.wert, wo: [...new Set([...z[k].wo, kennung])].slice(-5) } : { wert: x.wert, wo: [kennung] };
    if (z[k].wo.length >= ZWEIMAL) { delete z[k]; if (vorliebePruefen(x)) fertig.push({ ...x, quelle: "gelernt" }); }
  }
  return { zaehler: Object.fromEntries(Object.entries(z).slice(-200)), neu: fertig };
}
