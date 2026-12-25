// =====================================================================
//  TGA-CAD – „Automatisch verbinden“ (Rechenkern, ohne Oberfläche)
//  Kleine Befehle für Fenster, Zeichnung und Chat. Den Weg sucht routing.js, in 3D dazu routing-3d.js.
//    verbinden(p, opt)          rechnet, ändert p nicht. Liefert { neu, entfernt, geaendert, fehler, hinweise, bilanz, text, naechstes, … }
//    loesungen(p, opt, erste)   weitere Wege zum Durchschalten, einer nach dem anderen (Generator)
//    mitKi(p, opt, erste, frage, wunsch)  ein weiterer Weg, bei dem die KI mitdenkt. Fehler der KI stehen als Text im Ergebnis
//    verbindenAnwenden(p, erg)  übernimmt das Ergebnis samt Wandschlitzen
//    festhalten(p, ids, an)     Leitungen festhalten oder loslassen
//    offen(p, { geschoss, raum?, ids? })  was ist noch nicht angeschlossen?
//  opt: { geschoss, ids?: [Gegenstände, Stränge], raum?: Id, medien?: [Medien], ziel?: Id oder [Ids] (Leitung, Strang),
//         neu?: true legt Vorhandenes neu, dreid?: true/false (sonst wie im Geschoss schon verlegt), regeln? }
//  Ohne ids und raum gilt die ganze Etage. text und naechstes sind fertige Sätze für den Nutzer.
// =====================================================================
import { MEDIEN, abstand, anschluesse, geschoss as geschossVon, imUmriss, insWelt, lot, passt, raumBei } from "./modell.js";
import { REIHENFOLGE, anschlussStand, istAuto, medienMitBedarf, nameVon, regelnAus, verlegen, vonHandGeaendert } from "./routing.js";
import { anwenden3d, verlegen3d } from "./routing-3d.js";
import { aufwand, gleich, kennText, kennwerte, offen as fehlend } from "./vorschlaege.js";
import { schlitzeDazu } from "./verlegen-3d.js";
import { anfrageBauen, antwortPruefen } from "./routing-ki.js";
import { bauAus } from "./hoehen.js";

const komma = (x, n = 1) => (Math.round(x * 10 ** n) / 10 ** n).toString().replace(".", ","), zahl = (n, eins, viele) => `${n} ${n === 1 ? eins : viele}`;
const liste = (l) => (l.length > 1 ? l.slice(0, -1).join(", ") + " und " + l[l.length - 1] : l[0] || "");
const KURZ = { sw: "Abwasser", mw: "Mischwasser", rw: "Regenwasser", lu: "Lüftung", twk: "Kaltwasser", tww: "Warmwasser", twz: "Zirkulation", hvl: "Heizung Vorlauf", hrl: "Heizung Rücklauf" };
export const mediumName = (m) => KURZ[m] || MEDIEN[m].name;

// Gegenstände und Stränge eines Raums
export function imRaum(p, raum) {
  const r = p.elemente.find((e) => e.id === raum && e.typ === "raum"); if (!r) return [];
  return p.elemente.filter((e) => e.geschoss === r.geschoss && ((e.typ === "gegenstand" && imUmriss(r.umriss, insWelt(e, [0, 0.1]))) || (e.typ === "strang" && imUmriss(r.umriss, e.p)))).map((e) => e.id);
}
const wer = (p, opt) => (opt.ids && opt.ids.length ? new Set(opt.ids) : opt.raum ? new Set(imRaum(p, opt.raum)) : null);

// Alle Anschlüsse: [{ el, name, medium, p, verbunden, ziel: gibt es hier ein Ziel? }]
export function anschlussBild(p, opt) {
  const nur = wer(p, opt), aus = [], medien = REIHENFOLGE.filter((m) => m !== "mw" && m !== "twz" && m !== "lu" && (!opt.medien || opt.medien.includes(m)));
  for (const m of medien) { const s = anschlussStand(p, opt.geschoss, m); for (const x of s.enden) if (!nur || nur.has(x.el.id)) aus.push({ el: x.el.id, name: nameVon(p, x.el), medium: m, p: x.p, verbunden: x.verbunden, ziel: s.ziele.length > 0 }); }
  return aus;
}
export const offen = (p, opt) => anschlussBild(p, opt).filter((x) => !x.verbunden);

// Welche automatischen Leitungen dienen nur den gewählten Gegenständen? Von den Anschlüssen aus werden freie Enden abgeräumt.
function loesen(p, gid, ids, medien) {
  const weg = new Set(), T = 0.012, hier = p.elemente.filter((e) => e.geschoss === gid), rohre = hier.filter((e) => e.typ === "leitung"), da = (e) => !weg.has(e.id);
  const an = hier.filter((e) => !ids.has(e.id) && (e.typ === "gegenstand" || e.typ === "strang")).flatMap((e) => anschluesse(e, p.massstab)), eigene = hier.filter((e) => ids.has(e.id)).flatMap((e) => anschluesse(e, p.massstab));
  const auf = (e, q) => e.punkte.slice(1).some((b, i) => lot(e.punkte[i], b, q).d < T), enden = (e) => [e.punkte[0], e.punkte[e.punkte.length - 1]];
  const haengt = (e, q) => an.some((a) => passt(a.medium, e.medium) && abstand(a.p, q) < T) || rohre.some((r) => r !== e && da(r) && passt(r.medium, e.medium) && auf(r, q));
  const kandidat = (e) => da(e) && istAuto(e) && !e.fest && !vonHandGeaendert(e) && medien.includes(e.medium);
  const traegt = (e) => rohre.some((r) => r !== e && da(r) && passt(r.medium, e.medium) && enden(r).some((q) => auf(e, q) && !enden(e).some((w) => abstand(w, q) < T))) || an.some((a) => passt(a.medium, e.medium) && auf(e, a.p) && !enden(e).some((w) => abstand(w, a.p) < T));
  const start = rohre.filter((e) => kandidat(e) && enden(e).some((q) => eigene.some((a) => passt(a.medium, e.medium) && abstand(a.p, q) < T)));
  for (let neu = true, erste = start; neu; erste = null) {
    neu = false;
    for (const e of erste || rohre.filter(kandidat)) if (!traegt(e) && enden(e).some((q) => !haengt(e, q)) && (erste || [...weg].some((i) => { const w = rohre.find((r) => r.id === i); return passt(w.medium, e.medium) && (enden(e).some((q) => auf(w, q)) || enden(w).some((q) => auf(e, q))); }))) { weg.add(e.id); neu = true; }
  }
  return weg;
}
export const in3d = (p, gid) => p.elemente.some((e) => e.typ === "leitung" && e.geschoss === gid && e.auto && e.auto.dreid);

// Auftrag prüfen und vorbereiten: wer, welche Medien, wohin, was vorher weg muss
function vorbereiten(p, opt) {
  const gid = opt.geschoss; if (!geschossVon(p, gid)) throw new Error("Dieses Geschoss gibt es nicht mehr.");
  const ids = wer(p, opt), raum = opt.raum && !(opt.ids && opt.ids.length) ? p.elemente.find((e) => e.id === opt.raum) : null;
  const bild = anschlussBild(p, opt), will = [...new Set(bild.filter((x) => !x.verbunden || opt.neu).map((x) => x.medium))], ziele = {}, hinweise = [];
  for (const id of [].concat(opt.ziel || [])) {
    const z = p.elemente.find((e) => e.id === id), hier = z && z.geschoss === gid && (z.typ === "leitung" || z.typ === "strang");
    const m = hier && [...new Set(bild.map((x) => x.medium))].filter((x) => passt(z.medium, x));
    if (!hier) hinweise.push({ text: "Als Ziel geht nur eine Leitung oder ein Steigstrang auf diesem Geschoss." });
    else if (!m.length) hinweise.push({ el: id, text: `${nameVon(p, z)} passt nicht: Hier wird ${liste([...new Set(bild.map((x) => mediumName(x.medium)))]) || "nichts"} angeschlossen.` });
    else for (const x of m) ziele[x] = id;
  }
  const medien = will.filter((m) => !opt.medien || opt.medien.includes(m));
  if (medien.includes("tww") && medienMitBedarf(p, gid).includes("twz") && !ids && (!opt.medien || opt.medien.includes("twz") || opt.medien.includes("tww"))) medien.push("twz");
  let q = p, weg = new Set();
  if (opt.neu && ids && medien.length) {
    weg = loesen(p, gid, ids, medien);
    if (weg.size) q = { ...p, elemente: p.elemente.filter((e) => !weg.has(e.id)) };
    const nach = anschlussBild(q, { geschoss: gid, ids: [...ids], medien: opt.medien }).filter((x) => x.verbunden);
    if (nach.length) hinweise.push({ els: [...new Set(nach.map((x) => x.el))], text: `${liste([...new Set(nach.map((x) => x.name))])}: Ein Teil bleibt liegen, weil daran noch andere hängen oder die Leitung von Hand geändert oder festgehalten ist. Verlege dafür die ganze Etage neu.` });
  }
  return { gid, ids, raum, bild, medien, ziele, hinweise, q, weg, dreid: opt.dreid ?? in3d(p, gid) };
}
function rechne(p, opt, a, regeln, mehr = {}) {
  const o = { medien: a.medien, regeln, ziele: a.ziele, ...(a.ids ? { nur: [...a.ids] } : {}), ...mehr };
  // Ohne „neu“ bleibt alles liegen, was schon da ist. Etage ohne „neu“: nur die offenen Stellen
  if (!a.ids && !opt.neu) o.nur = [...new Set(a.bild.filter((x) => !x.verbunden).map((x) => x.el))];
  const e = a.dreid ? verlegen3d(a.q, { ...o, geschosse: [a.gid] }) : verlegen(a.q, { ...o, geschoss: a.gid });
  return { ...e, geaendert: e.geaendert || [], entfernt: [...new Set([...a.weg, ...e.entfernt])], hinweise: [...a.hinweise, ...e.hinweise] };
}
const neueLeitungen = (p, e) => { const da = new Set(p.elemente.map((x) => x.id)); return e.neu.filter((x) => !da.has(x.id)); };

export function verbinden(p, opt) {
  const a = vorbereiten(p, opt), leer = (text, naechstes) => ({ neu: [], entfernt: [], geaendert: [], fehler: [], hinweise: a.hinweise, bilanz: {}, text, naechstes, angeschlossen: 0, kennwerte: null, dreid: a.dreid });
  const ort = a.raum ? `Raum „${a.raum.name || "ohne Namen"}“` : "", einzeln = a.ids && !a.raum ? liste([...a.ids].filter((i) => p.elemente.some((e) => e.id === i && (e.typ === "gegenstand" || e.typ === "strang"))).slice(0, 4).map((i) => nameVon(p, p.elemente.find((e) => e.id === i)))) + (a.ids.size > 4 ? " und weitere" : "") : "";
  if (!a.bild.length) {
    if (a.raum) return leer(`Im ${ort} steht noch nichts, was einen Anschluss braucht.`, "Setze zuerst Gegenstände oder klicke einen anderen Raum an.");
    if (a.ids) return leer(`${einzeln || "Die Auswahl"} braucht ${opt.medien ? "für das gewählte Gewerk " : ""}keinen Anschluss.`, "Klicke einen Waschtisch, ein WC, einen Heizkörper oder einen anderen Gegenstand mit Anschluss an.");
    return leer("Auf diesem Geschoss gibt es noch nichts anzuschließen.", "Setze zuerst Gegenstände, zum Beispiel in der Zeichentafel unter „Gegenstände“.");
  }
  if (!a.medien.length) return leer(a.raum ? `Im ${ort} ist alles verbunden.` : a.ids ? `${einzeln} ist schon verbunden.` : "Auf diesem Geschoss ist alles verbunden.", "Soll es anders liegen, wähle „Neu verlegen“.");
  const e = rechne(p, opt, a, opt.regeln || regelnAus((p.einstellungen || {}).routing));
  return fertig(p, opt, a, e);
}
function fertig(p, opt, a, e) {
  const neu = neueLeitungen(p, e), k = kennwerte(p, a.gid, { ...e, neu }), nach = anwenden3d({ ...p, elemente: structuredClone(p.elemente) }, e), vorher = a.bild.filter((x) => !x.verbunden).length;
  const jetzt = anschlussBild(nach, { geschoss: a.gid, medien: opt.medien, ids: opt.ids, raum: opt.raum }), bleibt = jetzt.filter((x) => !x.verbunden), n = opt.neu ? jetzt.length - bleibt.length : vorher - bleibt.length;
  const fehltZiel = [...new Set(bleibt.filter((x) => !x.ziel && a.medien.includes(x.medium)).map((x) => x.medium))], kw = kennText(k);
  const rest = offen(nach, { geschoss: a.gid }).length;
  const text = neu.length ? `${zahl(Math.max(n, 0), "Anschluss", "Anschlüsse")} verbunden: ${kw}.` : e.fehler.length ? "Das ließ sich nicht verbinden." : "Es gibt nichts zu ändern.";
  const naechstes = fehltZiel.length ? `Für ${liste(fehltZiel.map(mediumName))} fehlt hier ein Steigstrang oder eine Quelle. Setze zuerst die fehlenden Steigstränge.`
    : !neu.length && e.fehler.length ? "Lies den Grund darunter, ändere die Stelle und versuche es noch einmal." : rest ? `Auf diesem Geschoss ${rest === 1 ? "ist danach noch ein Anschluss" : `sind danach noch ${rest} Anschlüsse`} offen.` : "Danach ist auf diesem Geschoss alles verbunden.";
  return { ...e, angeschlossen: Math.max(n, 0), kennwerte: k, text, kennText: kw, naechstes, fehltZiel, offenDanach: rest, dreid: a.dreid, ziele: a.ziele };
}

// Weitere Wege, bis nichts Neues mehr kommt. Alle Gewerke zusammen, jede Lösung schließt mindestens so viel an wie die erste.
const ANDERS = [
  (R) => ({ wandnah: 0, bogen: R.bogen * 0.3, durchbruch: R.durchbruch * 0.3 }), (R) => ({ bogen: Math.max(3, R.bogen * 3) }),
  () => ({ wandnah: 6, bogen: 0.3 }), (R) => ({ durchbruch: Math.max(8, R.durchbruch * 4) }), () => ({ bevorzugen: "flur, diele, gang" }), "anders",
];
export function* loesungen(p, opt, erste, max = 4) {
  if (!erste.neu.length) return;
  const a = vorbereiten(p, opt), R = opt.regeln || regelnAus((p.einstellungen || {}).routing), neu = (e) => ({ ...e, neu: neueLeitungen(p, e) }), da = [erste];
  for (const v of ANDERS) {
    if (da.length >= max) return;
    if (v === "anders" && a.dreid) continue;
    const e = fertig(p, opt, a, rechne(p, opt, a, v === "anders" ? R : Object.fromEntries(Object.entries(R).map(([g, r]) => [g, { ...r, ...v(r) }])), { schnell: true, ...(v === "anders" ? { anders: da.flatMap((x) => x.neu) } : {}) }));
    if (!e.neu.length || fehlend(e) > fehlend(erste) || aufwand(e.kennwerte) > 1.6 * Math.min(...da.map((x) => aufwand(x.kennwerte))) + 1 || da.some((x) => Math.min(gleich(neu(e), neu(x)), gleich(neu(x), neu(e))) > 0.8)) { yield null; continue; }
    da.push(e); yield e;
  }
}
// Die KI nennt nur Wunschwege, gezeichnet und geprüft wird hier. frage(text) liefert { antwort, kosten? } oder wirft.
// Liefert { erg?: Weg wie bei verbinden(), text: was die KI dazu sagt oder warum es nicht ging, kosten }. Wirft nie wegen der KI.
export async function mitKi(p, opt, erste, frage, wunsch = "", frist = 60000) {
  const a = vorbereiten(p, opt), R = opt.regeln || regelnAus((p.einstellungen || {}).routing);
  if (!erste || !erste.neu.length || !a.medien.length) return { text: "Hier gibt es für die KI nichts zu verlegen.", kosten: null };
  const an = anfrageBauen(a.q, { geschoss: a.gid, medien: a.medien, regeln: R, hinweis: wunsch, dreid: a.dreid, bau: bauAus((p.einstellungen || {}).routing), basis: { neu: erste.neu } });
  let r, uhr;
  try { r = await Promise.race([frage(an.text), new Promise((_, nein) => { uhr = setTimeout(() => nein(new Error("Die KI hat zu lange nicht geantwortet.")), frist); })]); }
  catch (e) { return { text: `Ohne KI: ${(e && e.message) || e} Die Wege nach den festen Regeln gelten weiter.`, kosten: null }; } finally { clearTimeout(uhr); }
  const kosten = (r && r.kosten) ?? null, g = antwortPruefen(r && r.antwort, an), sagt = [...new Set(Object.values(g.gruende)), ...g.hinweise].join(" ");
  if (!r || !r.antwort || !Array.isArray(r.antwort.medien)) return { text: "Die Antwort der KI war nicht brauchbar. Die Wege nach den festen Regeln gelten weiter.", kosten };
  if (!Object.keys(g.plan).length) return { text: sagt || "Die KI hatte an diesem Weg nichts zu ändern.", kosten };
  const e = fertig(p, opt, a, rechne(p, opt, a, R, { plan: g.plan }));
  if (!e.neu.length || fehlend(e) > fehlend(erste)) return { text: "Mit dem Vorschlag der KI ließe sich weniger anschließen. Er wurde deshalb nicht übernommen.", kosten };
  return { erg: e, text: sagt || "Die KI hat den Weg geändert.", kosten };
}
// Namen nach den gemessenen Werten: nur wer allein vorn liegt, darf so heißen
export function benennen(l) {
  const vorn = (k) => { const w = l.map((x) => x.kennwerte[k]), m = Math.min(...w); return w.filter((x) => x <= m + (k === "laenge" ? 0.1 : 0)).length === 1 ? w.indexOf(m) : -1; };
  const N = [["laenge", "Kürzester Weg"], ["boegen", "Wenigste Bögen"], ["durchbrueche", "Wenigste Wanddurchbrüche"]].map(([k, n]) => [vorn(k), n]);
  return l.map((x, i) => (i ? (N.find(([j]) => l.length > 1 && j === i) || [0, "Anderer Weg"])[1] : (N.find(([j]) => l.length > 1 && j === i) || [0, "Nach deinen Einstellungen"])[1]));
}

export function verbindenAnwenden(p, erg) { anwenden3d(p, erg); schlitzeDazu(p); return p; }
export function festhalten(p, ids, an = true) {
  const w = new Set(ids); let n = 0;
  for (const e of p.elemente) if (w.has(e.id) && e.typ === "leitung" && !!e.fest !== !!an) { if (an) e.fest = true; else delete e.fest; n++; }
  return { anzahl: n, text: n ? `${zahl(n, "Leitung", "Leitungen")} ${an ? "festgehalten. Beim Neuverlegen bleibt sie liegen." : "wieder frei."}`.replace("bleibt sie", n === 1 ? "bleibt sie" : "bleiben sie") : an ? "Das ist schon festgehalten." : "Das war nicht festgehalten." };
}
// Was liegt an dieser Stelle? Raum unter einem Punkt, für Klicks in die Zeichnung
export const raumAn = (p, gid, q) => { const r = raumBei(p, gid, q); return r ? r.id : null; };
