// =====================================================================
//  TGA-CAD – Heizkörper gegen Fußbodenheizung tauschen und zurück (Rechenkern, ohne Oberfläche)
//    raeumeDafuer(p, gid, ziel)   welche Räume eines Geschosses gemeint sind, wenn keiner genannt ist
//    umbauen(p, { ziel: "fbh" | "heizkoerper" | "neu", raeume: [Ids eines Geschosses], vorlauf?, abstand? (m), ohneZusatz? })
//       neu = Heizflächen bleiben, nur die Rohrschlangen entstehen neu
//       ändert p. → { fehler } oder { zeilen: [{ text, art }], zeigen: [Ids], zusatz: [Räume, in denen ein Heizkörper bleibt], fehltStrang }
//    schlangenFuerHaus(p, opt)    „Ganzes Haus“: Schlangen in allen Räumen mit Fußbodenheizung, die noch keine haben → [{ geschoss, text }] Hinweise
//    heizflaechenKern(hf)         Leistung der Heizkörper (heizlast/heizflaechen.js), setzt der Aufrufer
//
//  Eigener Heizkreis: Der Verteiler der Fußbodenheizung bekommt eigene Leitungen vom Steigstrang. Ist das Netz wärmer als die
//  Fußbodenheizung, sitzen Mischer und Pumpe am Verteiler (steht nach dem Rechnen in verteiler.berechnet.mischer).
//  Zurück geht es genau: Was entfernt wurde, steht in einstellungen.fbhUmbau und wird wieder eingesetzt, solange niemand dort weitergezeichnet hat.
// =====================================================================
import { KATALOG } from "./katalog.js";
import { abstand, anschluesse, flaeche, geschoss as geschossVon, imUmriss, insWelt, leitungLaenge, lot, neueId, passt, rund } from "./modell.js";
import { loeschen } from "./bearbeiten.js";
import { heizkoerperGroesse, verteilerSetzen } from "./ganzes-haus-platz.js";
import { ausstattungFuer, deckt, drin, oeffnungenAn, raumAusstatten } from "./platzieren.js";
import { schlangenVerlegen, verteilerFuer } from "./fbh-schlangen.js";
import { verbinden, verbindenAnwenden } from "./verbinden.js";
import { WERTE_STANDARD } from "./rechnen/werte.js";
import { berechne, eintragen, einstellung, istBad, lageUnten, raumTemperatur } from "./rechnen/netz-cad.js";
import { fbhRaum } from "./rechnen/fussboden.js";
import { bauAus } from "./hoehen.js";

let HF = null;
export const heizflaechenKern = (hf) => { HF = hf || null; };
const klon = (x) => JSON.parse(JSON.stringify(x)), kz = (x, n = 0) => String(rund(x, n)).replace(".", ","), HEIZ = ["hvl", "hrl"];
const liste = (l) => (l.length < 2 ? l.join("") : l.slice(0, -1).join(", ") + " und " + l[l.length - 1]), zahl = (n, e, m) => `${n} ${n === 1 ? e : m}`;
export const VORLAUF = [35, 38, 40, 42, 45], WATT = 60; // °C zur Auswahl; W/m² als Annahme, wenn die Heizlast fehlt
const UNBEHEIZT = /keller|treppe|schacht|aufzug|garage|balkon|terrasse|loggia|lager|abstell|trocken|waschk|waschr|heizraum|technik|hausanschluss/i;
const istHk = (e) => e.typ === "gegenstand" && /heizkoerper$/.test(e.art || "");
export const imRaum = (r, e) => e.geschoss === r.geschoss && !!e.p && (imUmriss(r.umriss, insWelt(e, [0, 0.1])) || imUmriss(r.umriss, e.p));
export const heizkoerperIn = (p, r) => p.elemente.filter((e) => istHk(e) && imRaum(r, e));
const namen = (l) => liste([...new Set(l.map(name))].map((n) => { const z = l.filter((r) => name(r) === n).length; return z > 1 ? `${n} (${z}-mal)` : n; }));
const zitat = (l) => liste([...new Set(l.map(name))].map((n) => { const z = l.filter((r) => name(r) === n).length; return `„${n}“${z > 1 ? ` (${z}-mal)` : ""}`; }));
const fbh = (r) => (r.heizflaeche || {}).art === "fbh", name = (r) => r.name || "Raum ohne Namen", H = (text) => ({ text, art: "hinweis" });

export function raeumeDafuer(p, gid, ziel) {
  const l = p.elemente.filter((e) => e.typ === "raum" && e.geschoss === gid); if (ziel === "heizkoerper") return l.filter(fbh);
  return l.filter((r) => fbh(r) || heizkoerperIn(p, r).length || (r.beheizt !== false && !UNBEHEIZT.test(`${r.name || ""} ${r.nutzung || ""}`) && (ausstattungFuer(r) || /flur|diele/i.test(r.name || ""))));
}

// --- Leitungen abräumen, die nur noch ins Leere führen -------------------------------------------------
// Von den Anschlüssen der entfernten Geräte aus: Jede Heizungsleitung wird bis zum nächsten Abzweig, Gerät oder Strang gekürzt oder ganz entfernt.
function abraeumen(p, gid, punkte) {
  const T = 0.012, rohre = () => p.elemente.filter((e) => e.typ === "leitung" && e.geschoss === gid && HEIZ.includes(e.medium)), weg = [], geaendert = new Map();
  const station = (e, q) => { let s = 0; for (let i = 1; i < e.punkte.length; i++) { const a = e.punkte[i - 1], b = e.punkte[i], f = lot(a, b, q); if (f.d < T) return s + f.t * abstand(a, b); s += abstand(a, b); } return null; };
  const lang = (e) => e.punkte.reduce((s, q, i) => s + (i ? abstand(e.punkte[i - 1], q) : 0), 0), enden = (e) => [e.punkte[0], e.punkte[e.punkte.length - 1]], kante = (e, s) => { let l = 0; for (let i = 1; i < e.punkte.length; i++) { const a = e.punkte[i - 1], b = e.punkte[i], d = abstand(a, b); if (s <= l + d + 1e-9) { const t = d ? (s - l) / d : 0; return a.map((v, k) => rund(v + ((b[k] ?? v) - v) * t)); } l += d; } return e.punkte[e.punkte.length - 1]; };
  let offen = rohre().filter((e) => punkte.some((x) => passt(x.medium, e.medium) && station(e, x.p) != null)).map((e) => e.id);
  for (let runde = 0; offen.length && runde < 500; runde++) {
    const id = offen.shift(), e = p.elemente.find((x) => x.id === id); if (!e) continue;
    const traegt = [];
    for (const g of p.elemente) if (g.geschoss === gid && (g.typ === "strang" || (g.typ === "gegenstand" && !(KATALOG[g.art] || {}).inLeitung))) for (const a of anschluesse(g, p.massstab)) if (passt(a.medium, e.medium)) { const s = station(e, a.p); if (s != null) traegt.push(s); }
    const andere = rohre().filter((r) => r !== e && passt(r.medium, e.medium));
    for (const r of andere) { for (const q of enden(r)) { const s = station(e, q); if (s != null) traegt.push(s); } for (const [i, q] of enden(e).entries()) if (station(r, q) != null) traegt.push(i ? lang(e) : 0); }
    const von = Math.min(...traegt), bis = Math.max(...traegt), L = lang(e);
    if (traegt.length && von < T && bis > L - T) continue; // beide Enden werden gebraucht
    const nachbarn = andere.filter((r) => enden(e).some((q) => station(r, q) != null) || enden(r).some((q) => station(e, q) != null)).map((r) => r.id), alt = geaendert.get(e.id) || klon(e);
    if (!traegt.length || bis - von < T) { weg.push(alt); geaendert.delete(e.id); loeschen_(p, e.id); }
    else { geaendert.set(e.id, alt); const m = []; let s = 0; e.punkte.forEach((q, i) => { if (i) s += abstand(e.punkte[i - 1], q); if (s > von + 1e-6 && s < bis - 1e-6) m.push(q); }); e.punkte = [kante(e, von), ...m, kante(e, bis)]; delete e.abschnitte; }
    offen.push(...nachbarn.filter((i) => !offen.includes(i)));
  }
  return { weg, geaendert: [...geaendert.values()] };
}
const loeschen_ = (p, id) => { p.elemente = p.elemente.filter((e) => e.id !== id); };
// Entfernt Gegenstände samt ihren Leitungen, Einbauteilen darin und Beschriftungen → alles, was fehlt oder sich geändert hat (Stand vorher)
function entfernen(p, gid, dinge) {
  const vor = klon(p.elemente), punkte = dinge.flatMap((e) => anschluesse(e, p.massstab)).filter((a) => HEIZ.includes(a.medium));
  loeschen(p, dinge.map((e) => e.id)); const r = abraeumen(p, gid, punkte);
  const heiz = p.elemente.filter((e) => e.typ === "leitung" && e.geschoss === gid && HEIZ.includes(e.medium)), auf = (l, q) => l.punkte.some((b, i) => i && lot(l.punkte[i - 1], b, q).d < 0.02), weg = new Set(r.weg.map((e) => e.id));
  loeschen(p, p.elemente.filter((e) => e.typ === "gegenstand" && e.geschoss === gid && (KATALOG[e.art] || {}).inLeitung && [...r.weg, ...r.geaendert].some((l) => auf(l, e.p)) && !heiz.some((l) => auf(l, e.p))).map((e) => e.id));
  p.elemente = p.elemente.filter((e) => !(e.bezug && weg.has(e.bezug)));
  const da = new Set(p.elemente.map((e) => e.id)); return { weg: vor.filter((e) => !da.has(e.id)), geaendert: r.geaendert };
}

// --- Auslegen ------------------------------------------------------------------------------------------
const eingabe = (p, r, W, T) => { const h = r.heizflaeche || {}, l = lageUnten(p, r); return { id: r.id, name: name(r), flaeche: Number(h.flaeche) || flaeche(r.umriss) * W.fbh.belegt, heizlast: Number(r.heizlast), temperatur: raumTemperatur(r), bad: istBad(r), belag: h.belag, unten: l.unten, temp_unten: l.temp, abstand: T, anbindung: 5 }; };
// Kleinster Vorlauf, mit dem alle Räume warm werden. Räume, denen nur die Bodentemperatur im Weg steht, zählen dabei nicht
function vorlaufWaehlen(p, raeume, W, rohr, netz, wunsch) {
  if (wunsch) return wunsch; const l = VORLAUF.filter((v) => v <= netz + 0.5); if (!l.length) return Math.max(25, netz);
  const rechne = (v) => raeume.map((r) => fbhRaum(eingabe(p, r, W), { werte: W, vorlauf: v, rohr })), fehlt = (x) => x.reduce((s, r) => s + (r.rest || 0), 0), erg = l.map((v) => ({ v, x: rechne(v) })), min = Math.min(...erg.map((e) => fehlt(e.x)));
  const reicht = erg.filter((e) => fehlt(e.x) <= min + 5); return (reicht.find((e) => e.x.every((r) => r.abstand >= 150 || r.rest > 0.5 || (/bad|dusch/i.test(r.name) && r.abstand >= 100))) || reicht[0]).v; // lieber etwas wärmer als sehr enge Rohre
}
// Verteiler so breit wie die Zahl seiner Kreise, wenn daneben Platz ist (10 cm je Kreis)
function verteilerBreite(p, v, n) {
  const k = KATALOG.fbh_verteiler, soll = Math.max(k.breite, rund(n * 0.1 + 0.1, 2)); if ((v.breite || k.breite) >= soll - 0.001) return true;
  const r = p.elemente.find((e) => e.typ === "raum" && imRaum(e, v)); if (!r) return false;
  const ecken = (e, b, t0, t1) => [[-b, t0], [b, t0], [b, t1], [-b, t1]].map((q) => insWelt(e, q)), zu = [...oeffnungenAn(p, r).filter((o) => o.art !== "fenster").map((o) => { const n0 = [-o.u[1], o.u[0]], h = o.breite / 2, t = o.dicke / 2 + Math.min(1, o.breite); return [[-h, -t], [h, -t], [h, t], [-h, t]].map((q) => [o.m[0] + o.u[0] * q[0] + n0[0] * q[1], o.m[1] + o.u[1] * q[0] + n0[1] * q[1]]); }),
    ...p.elemente.filter((e) => e !== v && e.typ === "gegenstand" && e.geschoss === v.geschoss && KATALOG[e.art] && !KATALOG[e.art].papier && !KATALOG[e.art].inLeitung).map((e) => ecken(e, (e.breite || KATALOG[e.art].breite) / 2, 0, KATALOG[e.art].tiefe))];
  for (let d = 0; d <= 1.2; d += 0.1) for (const s of d ? [d, -d] : [0]) { const p0 = insWelt({ ...v, spiegel: false }, [s, 0]), R = ecken({ ...v, p: p0, spiegel: false }, soll / 2 + 0.2, 0, k.tiefe); if (drin(r.umriss, R) && !zu.some((z) => deckt(z, R))) { v.p = p0; v.breite = soll; return true; } }
  return false;
}
// Schlangen eines Verteilers zeichnen und nachrechnen. Reicht der gezeichnete Abstand nicht, wird der Raum enger verlegt.
function zeichnen(p, gid, raeume, W, E, lauf) {
  const T = new Map(); let hinweise = [], erg = null;
  const alt = new Set(raeume.map((r) => r.id)); p.elemente = p.elemente.filter((e) => !(e.typ === "heizkreis" && alt.has(e.raum)));
  for (const r of raeume) T.set(r.id, fbhRaum(eingabe(p, r, W, Number(r.heizflaeche.abstand) || undefined), { werte: W, vorlauf: r.heizflaeche.vorlauf || E.fbh_vorlauf, rohr: E.fbh_rohr || undefined }).abstand || 150);
  for (let runde = 0; runde < 4; runde++) {
    const s = schlangenVerlegen(p, gid, { raeume: [...alt], abstand: (r) => T.get(r.id) / 1000, lauf });
    p.elemente = p.elemente.filter((e) => !(e.typ === "heizkreis" && alt.has(e.raum))); p.elemente.push(...s.neu); hinweise = s.hinweise; erg = berechne(p, { hf: HF, werte: W }).fbh;
    let enger = false; const stufen = [...W.fbh.abstaende].sort((a, b) => b - a);
    for (const r of raeume) { const x = erg.raeume.find((y) => y.id === r.id), t = T.get(r.id), n = stufen.find((a) => a < t - 1); if (x && x.rest > Math.max(10, 0.02 * x.heizlast) && x.q_ist < x.q_grenz - 0.5 && n && !Number(r.heizflaeche.abstand)) { T.set(r.id, n); enger = true; } }
    if (!enger) break;
  }
  return { hinweise, erg };
}
const strangDa = (p, gid) => HEIZ.every((m) => p.elemente.some((e) => e.geschoss === gid && ((e.typ === "strang" && e.medium === m) || (e.typ === "gegenstand" && (KATALOG[e.art] || {}).quelle === "hvl"))));
function anschliessen(p, gid, ids, zeilen) {
  if (!ids.length) return true; if (!strangDa(p, gid)) { zeilen.push(H(`Im ${geschossVon(p, gid).name} gibt es keinen Steigstrang für die Heizung. Vorlauf und Rücklauf sind deshalb noch nicht angeschlossen.`)); return false; }
  const e = verbinden(p, { geschoss: gid, ids, medien: HEIZ }); verbindenAnwenden(p, e); for (const f of e.fehler) zeilen.push({ text: f.text, art: "fehler" }); return true;
}
const rechneEin = (p, W) => { const e = berechne(p, { hf: HF, werte: W }); eintragen(p, e, ["heizung", "fbh"]); return e; };
const merken = (p, x) => { p.einstellungen = p.einstellungen || {}; p.einstellungen.fbhUmbau = [...(p.einstellungen.fbhUmbau || []), x]; };
const spur = (e) => JSON.stringify([e.typ, e.p, e.punkte, e.drehung, e.breite, e.spiegel]); // Lage, an der sich zeigt, ob jemand weitergezeichnet hat

const heizStand = (p, gid) => Object.fromEntries(p.elemente.filter((e) => e.geschoss === gid && ((e.typ === "leitung" && HEIZ.includes(e.medium)) || istHk(e) || e.art === "fbh_verteiler")).map((e) => [e.id, spur(e)]));
// Der letzte Umbau in diesem Geschoss, wenn dort seitdem niemand an der Heizung gezeichnet hat
function letzterUmbau(p, gid) {
  const u = [...((p.einstellungen || {}).fbhUmbau || [])].reverse().find((x) => x.geschoss === gid); if (!u) return null;
  const jetzt = heizStand(p, gid); return Object.keys(jetzt).length === Object.keys(u.stand).length && Object.entries(u.stand).every(([i, s]) => jetzt[i] === s) ? u : null;
}

export function umbauen(p, opt) {
  const raeume = opt.raeume.map((i) => p.elemente.find((e) => e.id === i && e.typ === "raum")).filter(Boolean); if (!raeume.length) return { fehler: "Dafür finde ich keinen Raum." };
  return opt.ziel === "heizkoerper" ? zurueck(p, raeume, opt) : hin(p, raeume, opt);
}

// --- Heizkörper → Fußbodenheizung ------------------------------------------------------------------------
function hin(p, raeume, opt) {
  const W = opt.werte || WERTE_STANDARD, E = einstellung(p), gid = raeume[0].geschoss, zeilen = [], vorR = raeume.map((r) => ({ id: r.id, heizflaeche: klon(r.heizflaeche || { art: "" }), heizlast: r.heizlast ?? null, angenommen: r.heizlastAngenommen ?? null })), vorIds = new Set(p.elemente.map((e) => e.id)), nur = opt.ziel === "neu", vorUmbau = letzterUmbau(p, gid), netz = Number(E.vorlauf) || W.heizung.vorlauf;
  const neuR = raeume.filter((r) => !fbh(r)), lauf = "fbh" + neueId("").slice(-5);
  if (opt.vorlauf && opt.vorlauf > netz + 0.5) return { fehler: `Das Heizungsnetz läuft mit ${kz(netz)} °C. Wärmer als das Netz kann die Fußbodenheizung nicht werden.` };
  // 1. Heizlast: ohne sie lässt sich nichts auslegen. Erst die Leistung der bisherigen Heizkörper, sonst eine grobe Annahme
  const ausHk = [], grob = [];
  for (const r of raeume) if (!(Number(r.heizlast) > 0)) {
    const w = heizkoerperIn(p, r).reduce((s, e) => s + (Number((e.werte || {}).leistung) || 0), 0); (w ? ausHk : grob).push(r);
    r.heizlast = w || Math.round((flaeche(r.umriss) * WATT * (raumTemperatur(r) > 21 ? 1.2 : 1)) / 10) * 10; r.heizlastAngenommen = r.heizlast;
  }
  // 2. Heizfläche umstellen, Vorlauf wählen. Hängen hier schon Räume an einem Verteiler, gilt dessen Temperatur für alle
  for (const r of raeume) { r.heizflaeche = { ...(r.heizflaeche || {}), art: "fbh" }; if (opt.abstand) r.heizflaeche.abstand = Math.round(opt.abstand * 1000); }
  const mit = p.elemente.filter((e) => e.typ === "raum" && e.geschoss === gid && fbh(e)), schon = mit.filter((r) => nur || !raeume.includes(r)), v0 = schon.map((r) => Number(r.heizflaeche.vorlauf) || Number(E.fbh_vorlauf) || W.fbh.vorlauf);
  const vorlauf = v0.length && !opt.vorlauf ? Math.max(...v0) : vorlaufWaehlen(p, raeume, W, E.fbh_rohr || undefined, netz, opt.vorlauf);
  for (const r of opt.vorlauf ? mit : raeume) { r.heizflaeche.vorlauf = vorlauf; delete r.heizflaeche.berechnet; }
  // 3. Heizkörper und ihre Leitungen weg, Verteiler hin
  const hk = nur ? [] : raeume.flatMap((r) => heizkoerperIn(p, r)), fort = entfernen(p, gid, hk);
  let vert = p.elemente.filter((e) => e.art === "fbh_verteiler" && e.geschoss === gid); const V = verteilerSetzen(p, lauf); V.neu = V.neu.filter((e) => e.geschoss === gid);
  if (V.fehlt.includes(gid) && !vert.length) return { fehler: `Im ${geschossVon(p, gid).name} ist kein freier Platz für den Verteiler der Fußbodenheizung. Setz ihn von Hand (Zeichentafel „Gegenstände“, Heizung) und schreib den Satz noch einmal.` };
  p.elemente.push(...V.neu); vert.push(...V.neu);
  for (const r of mit) { delete r.heizflaeche.verteiler; const v = verteilerFuer(p, r); if (v) r.heizflaeche.verteiler = v.id; }
  // 4. Rohrschlangen. Mehr als acht Kreise brauchen einen breiteren Verteiler, dann noch einmal
  const nutzt = new Set(mit.map((r) => r.heizflaeche.verteiler)); vert = vert.filter((v) => nutzt.has(v.id));
  let Z = zeichnen(p, gid, mit, W, E, lauf); const kreise = (v) => p.elemente.filter((e) => e.typ === "heizkreis" && e.verteiler === v.id).length, schmal = [];
  let breiter = false; for (const v of vert) if (V.neu.includes(v) && kreise(v) > 8) { if (verteilerBreite(p, v, kreise(v))) breiter = true; else schmal.push(v); }
  if (breiter) Z = zeichnen(p, gid, mit, W, E, lauf);
  if (!p.elemente.some((e) => e.typ === "heizkreis" && nutzt.has(e.verteiler))) return { fehler: `Rohrschlangen passen dort nicht hinein. ${liste(Z.hinweise.map((h) => h.text.replace(/\.$/, "")))}.`.replace("hinein. .", "hinein.") };
  // 5. Wo der Boden allein nicht reicht, bleibt ein Heizkörper
  const zusatz = [], kalt = [];
  for (const r of mit) {
    const x = Z.erg.raeume.find((y) => y.id === r.id); if (!x || !(x.rest > Math.max(10, 0.02 * x.heizlast))) continue;
    if (opt.ohneZusatz || heizkoerperIn(p, r).length) { if (opt.ohneZusatz) kalt.push([r, x]); else zusatz.push({ r, x, da: true }); continue; }
    const alte = fort.weg.filter((e) => istHk(e) && imRaum(r, e)).sort((a, b) => /^bad/.test(b.art) - /^bad/.test(a.art) || (Number((a.werte || {}).leistung) || 0) - (Number((b.werte || {}).leistung) || 0)), alt = alte[0];
    if (alt) { const e = klon(alt); if (e.werte) delete e.werte.leistung; p.elemente.push(e); zusatz.push({ r, x, da: true }); }
    else { const n = raumAusstatten(p, r, [istBad(r) ? "badheizkoerper" : "heizkoerper"], { lauf }).neu; if (n.length) { p.elemente.push(...n); zusatz.push({ r, x }); } else kalt.push([r, x]); }
  }
  // 6. Anschließen, rechnen
  const anzu = [...vert.map((v) => v.id), ...p.elemente.filter((e) => istHk(e) && zusatz.some((z) => imRaum(z.r, e))).map((e) => e.id)], ok = anschliessen(p, gid, anzu, zeilen);
  // Netz nur für diese Fußbodenheizung da? Dann braucht es keinen Mischer, das ganze Netz läuft kühler
  const andere = p.elemente.some((e) => istHk(e)) || p.elemente.some((e) => ["speicher"].includes(e.art)), netzAlt = klon((p.einstellungen || {}).berechnung || null);
  if (!andere && netz > vorlauf + 0.5) p.einstellungen = { ...p.einstellungen, berechnung: { ...((p.einstellungen || {}).berechnung || {}), vorlauf } };
  const erg = rechneEin(p, W), misch = vert.some((v) => (v.berechnet || {}).mischer);
  // 7. Was ist passiert?
  const ks = p.elemente.filter((e) => e.typ === "heizkreis" && nutzt.has(e.verteiler) && e.geschoss === gid), m = ks.reduce((s, e) => s + leitungLaenge(e), 0), weg = hk.length - zusatz.filter((z) => z.da && fort.weg.some((e) => istHk(e) && imRaum(z.r, e))).length;
  const wo = raeume.length > 3 ? `im ${geschossVon(p, gid).name}` : `in ${zitat(raeume)}`;
  zeilen.unshift({ text: `${nur ? "Rohrschlangen neu gezeichnet" : "Fußbodenheizung"} ${wo}: ${weg ? `${zahl(weg, "Heizkörper", "Heizkörper")} entfernt, ` : ""}${zahl(ks.length, "Heizkreis", "Heizkreise")} mit zusammen ${kz(m)} m Rohr${nur ? "" : " gezeichnet"}, ${kz(vorlauf)} °C Vorlauf.`, art: "" },
    { text: `${ok ? `${vert.length > 1 ? "Die Verteiler haben eigene Leitungen" : "Der Verteiler hat eigene Leitungen"} vom Steigstrang` : "Eigener Heizkreis am Verteiler"}. ${misch ? `Mischer und Pumpe sitzen am Verteiler: Das Netz bleibt bei ${kz(netz)} °C, in den Boden gehen ${kz(vorlauf)} °C.` : !andere && netz > vorlauf + 0.5 ? `Heizkörper gibt es keine mehr, deshalb läuft jetzt das ganze Netz mit ${kz(vorlauf)} °C, ohne Mischer.` : ok ? "Ein Mischer ist nicht nötig, das Netz ist nicht wärmer." : ""}`.trim(), art: "" });
  if (zusatz.length) zeilen.push(H(`Der Boden allein reicht nicht in ${liste(zusatz.map((z) => `„${name(z.r)}“ (es fehlen ${kz(z.x.rest)} W)`))}. ${zusatz.length > 1 ? "Dort steht jeweils zusätzlich ein Heizkörper" : zusatz[0].da ? "Dort bleibt ein Heizkörper" : "Dort kommt ein Heizkörper dazu"}, er hängt am warmen Netz.`));
  for (const [r, x] of kalt) zeilen.push(H(`„${name(r)}“${kalt.filter(([o]) => name(o) === name(r)).length > 1 ? ` (${kz(flaeche(r.umriss), 1)} m²)` : ""} wird so nicht warm genug, es fehlen ${kz(x.rest)} W.${x.q_ist >= x.q_grenz - 0.5 ? " Der Boden darf nicht wärmer werden, hier hilft nur eine zusätzliche Heizfläche." : ` Nötig wären etwa ${Math.ceil(x.vorlauf_noetig)} °C Vorlauf.`}`));
  if (ausHk.length) zeilen.push(H(`Heizlast fehlte in ${namen(ausHk)}: Ich habe die Leistung der bisherigen Heizkörper genommen. Bitte prüfen.`));
  if (grob.length) zeilen.push(H(`Heizlast fehlte in ${namen(grob)}: grob mit ${WATT} W/m² gerechnet. Bitte durch eine Heizlastberechnung ersetzen.`));
  const auf = bauAus((p.einstellungen || {}).routing), braucht = (W.fbh.ueberdeckung + 16) / 1000; if (auf.estrich < braucht - 0.001) zeilen.push(H(`Fußbodenaufbau prüfen: Eingestellt sind ${kz(auf.estrich * 100, 1)} cm für Estrich und Belag. Die Fußbodenheizung ist mit ${kz(W.fbh.ueberdeckung / 10, 1)} cm Estrich über dem Rohr gerechnet, das sind mindestens ${kz(braucht * 100, 1)} cm und dazu der Belag.`));
  for (const h of Z.hinweise) zeilen.push(H(h.text)); for (const v of schmal) zeilen.push(H(`Für ${kreise(v)} Heizkreise ist der Verteiler zu schmal, daneben ist kein Platz. Bitte versetzen oder einen zweiten setzen.`));
  if (vert.some((v) => kreise(v) > 12)) zeilen.push(H("Mehr als 12 Heizkreise an einem Verteiler sind unüblich. Besser zwei Verteiler setzen."));
  for (const x of erg.fbh.raeume) if (mit.some((r) => r.id === x.id) && x.kreise && ks.every((k) => k.raum !== x.id)) zeilen.push(H(`„${x.name}“ ist gerechnet, hat aber keine gezeichnete Rohrschlange.`));
  // Fürs Zurückbauen
  const stand = heizStand(p, gid), neuIds = p.elemente.filter((e) => !vorIds.has(e.id) && e.typ !== "heizkreis").map((e) => e.id);
  if (!neuR.length && vorUmbau) { // Nachbessern am selben Umbau: Zurück führt weiter zum Stand davor
    const u = vorUmbau, da = new Set(p.elemente.map((e) => e.id)), eigen = new Set([...u.neu, ...u.weg.map((e) => e.id), ...u.geaendert.map((e) => e.id)]);
    u.weg.push(...fort.weg.filter((e) => !eigen.has(e.id) && e.typ !== "heizkreis")); u.geaendert.push(...fort.geaendert.filter((e) => !eigen.has(e.id))); u.neu = [...new Set([...u.neu, ...neuIds])].filter((i) => da.has(i)); u.stand = stand;
  }
  if (neuR.length) merken(p, { geschoss: gid, raeume: vorR.filter((v) => neuR.some((r) => r.id === v.id)), weg: fort.weg, geaendert: fort.geaendert, neu: neuIds, stand, berechnung: netzAlt });
  return { zeilen, zeigen: [...ks.map((e) => e.id), ...vert.map((v) => v.id)], zusatz: zusatz.map((z) => z.r.id), fehltStrang: !ok, vorlauf, mischer: misch };
}

// --- Fußbodenheizung → Heizkörper ---------------------------------------------------------------------------
function zurueck(p, raeume, opt) {
  const W = opt.werte || WERTE_STANDARD, gid = raeume[0].geschoss, E = einstellung(p), l = raeume.filter(fbh), zeilen = [], ort = geschossVon(p, gid).name;
  if (!l.length) return { fehler: raeume.length === 1 ? `In „${name(raeume[0])}“ gibt es keine Fußbodenheizung.` : `Im ${ort} gibt es keine Fußbodenheizung.` };
  const ids = new Set(l.map((r) => r.id)), kr = p.elemente.filter((e) => e.typ === "heizkreis" && ids.has(e.raum)).length, liste_ = (p.einstellungen || {}).fbhUmbau || [], letzte = [...liste_].reverse().find((u) => u.geschoss === gid);
  // Genau zurück: Umbau für Umbau rückwärts, solange alle seine Räume gemeint sind und seitdem dort niemand an der Heizung gezeichnet hat
  const probe = klon({ elemente: p.elemente, einstellungen: p.einstellungen || {} }), q = { ...p, ...probe }, offen = new Set(ids), zeigen = []; let alteHk = 0;
  const da = new Set(p.elemente.map((e) => e.id));
  for (let u; offen.size && (u = letzterUmbau(q, gid)) && u.raeume.every((r) => offen.has(r.id)); ) {
    const fort = new Set([...u.neu, ...q.elemente.filter((e) => e.typ === "heizkreis" && u.raeume.some((r) => r.id === e.raum)).map((e) => e.id)]), wieder = [...u.weg, ...u.geaendert], neuIds = new Set(wieder.map((e) => e.id));
    q.elemente = [...q.elemente.filter((e) => !fort.has(e.id) && !(e.bezug && fort.has(e.bezug)) && !neuIds.has(e.id)), ...klon(wieder)]; zeigen.push(...neuIds); alteHk += u.weg.filter((e) => istHk(e) && !da.has(e.id)).length;
    for (const v of u.raeume) { const r = q.elemente.find((e) => e.id === v.id); offen.delete(v.id); r.heizflaeche = klon(v.heizflaeche); if (r.heizlastAngenommen === r.heizlast) { r.heizlast = v.heizlast; if (v.angenommen == null) delete r.heizlastAngenommen; else r.heizlastAngenommen = v.angenommen; } }
    q.einstellungen.fbhUmbau = q.einstellungen.fbhUmbau.filter((x) => x !== u); if (!q.einstellungen.fbhUmbau.length) delete q.einstellungen.fbhUmbau;
    if (u.berechnung) q.einstellungen.berechnung = klon(u.berechnung); else delete q.einstellungen.berechnung;
  }
  if (!offen.size) {
    p.elemente = q.elemente; p.einstellungen = q.einstellungen; rechneEin(p, W);
    zeilen.push({ text: `Fußbodenheizung ${l.length > 3 ? `im ${ort}` : `in ${zitat(l)}`} entfernt (${zahl(kr, "Heizkreis", "Heizkreise")}). ${alteHk ? `${alteHk === 1 ? "Der alte Heizkörper steht" : `Die ${alteHk} alten Heizkörper stehen`} mit ihren Leitungen wieder an ihrem Platz.` : "Heizkörper gab es dort vorher keine."}`, art: "" });
    return { zeilen, zeigen: zeigen.filter((i) => p.elemente.some((e) => e.id === i)) };
  }
  // Sonst neu: Schlangen weg, Verteiler nur, wenn er niemanden mehr versorgt, neue Heizkörper setzen und auslegen
  const lauf = "hk" + neueId("").slice(-5), alt = liste_.filter((u) => u.geschoss === gid), altHk = alt.flatMap((u) => u.weg.filter(istHk)); p.elemente = p.elemente.filter((e) => !(e.typ === "heizkreis" && ids.has(e.raum)));
  for (const r of l) { const { vorlauf, verteiler, berechnet, ...rest } = r.heizflaeche; r.heizflaeche = { ...rest, art: "heizkoerper" }; }
  if (p.einstellungen && p.einstellungen.fbhUmbau) { p.einstellungen.fbhUmbau = liste_.filter((u) => u.geschoss !== gid); if (!p.einstellungen.fbhUmbau.length) delete p.einstellungen.fbhUmbau; }
  const bleibt = p.elemente.filter((e) => e.typ === "raum" && e.geschoss === gid && fbh(e)), nutzt = new Set(bleibt.map((r) => (verteilerFuer(p, r) || {}).id)), leer = p.elemente.filter((e) => e.art === "fbh_verteiler" && e.geschoss === gid && !nutzt.has(e.id)); if (leer.length) entfernen(p, gid, leer);
  if (letzte && letzte.berechnung !== undefined && ((p.einstellungen || {}).berechnung || {}).vorlauf < (Number((letzte.berechnung || {}).vorlauf) || W.heizung.vorlauf)) { p.einstellungen.berechnung = { ...p.einstellungen.berechnung, vorlauf: (letzte.berechnung || {}).vorlauf ?? null }; }
  const neu = [], ohne = [], kein = []; let wieder = 0;
  for (const r of l) {
    const da = heizkoerperIn(p, r); if (da.length) { neu.push(...da); continue; }
    const a = altHk.filter((e) => imRaum(r, e) && !p.elemente.some((x) => x.id === e.id)); if (a.length) { const k = klon(a); p.elemente.push(...k); neu.push(...k); wieder += k.length; continue; }
    const art = istBad(r) ? "badheizkoerper" : "heizkoerper"; if (raeume.length > 1 && !(((ausstattungFuer(r) || {}).art) || []).flat().some((x) => /heizk/.test(x))) { kein.push(r); continue; }
    const x = raumAusstatten(p, r, [art], { nochEins: true, lauf }); if (!x.neu.length) { ohne.push(r); continue; } p.elemente.push(...x.neu); neu.push(...x.neu);
  }
  const E2 = einstellung(p), vl = Number(E2.vorlauf) || W.heizung.vorlauf, sp = Number(E2.spreizung) || W.heizung.spreizung; let klein = [];
  if (HF) { const vorher = new Set(p.elemente.map((e) => e.id)); klein = heizkoerperGroesse(p, lauf, { hf: HF, vorlauf: vl, spreizung: sp, temperatur: raumTemperatur }); neu.push(...p.elemente.filter((e) => !vorher.has(e.id))); }
  const ok = anschliessen(p, gid, neu.map((e) => e.id), zeilen); if (bleibt.length) for (const h of zeichnen(p, gid, bleibt, W, E, lauf).hinweise) zeilen.push(H(h.text));
  rechneEin(p, W);
  zeilen.unshift({ text: `Fußbodenheizung ${l.length > 3 ? `im ${ort}` : `in ${zitat(l)}`} entfernt (${zahl(kr, "Heizkreis", "Heizkreise")}). ${neu.length ? `${zahl(neu.length, "Heizkörper steht", "Heizkörper stehen")} jetzt dort${wieder ? `, ${wieder === neu.length ? "wie" : `${wieder} davon wie`} vor dem Umbau` : ""}${ok ? ", Leitungen sind verlegt" : ""}.` : ""}`.trim(), art: "" });
  if (neu.length > wieder) zeilen.push(H(HF ? `Neue Heizkörper sind für ${kz(vl)}/${kz(vl - sp)} °C ausgelegt.` : "Die Größe der neuen Heizkörper bitte prüfen."));
  if (klein.length) zeilen.push(H(`In ${liste(klein.map((r) => `„${name(r)}“`))} finden ausreichend große Heizkörper keinen Platz.`));
  if (kein.length) zeilen.push(H(`${liste(kein.map((r) => `„${name(r)}“`))}: Dort ist üblicherweise kein Heizkörper vorgesehen, ich habe keinen gesetzt.`));
  if (ohne.length) zeilen.push(H(`In ${liste(ohne.map((r) => `„${name(r)}“`))} ist kein freier Platz für einen Heizkörper, bitte von Hand setzen.`));
  return { zeilen, zeigen: neu.map((e) => e.id), fehltStrang: !ok };
}


export function schlangenFuerHaus(p, { werte, hf, lauf = "haus" } = {}) {
  const W = werte || WERTE_STANDARD, aus = []; if (hf) HF = hf;
  for (const g of p.geschosse) {
    const l = p.elemente.filter((e) => e.typ === "raum" && e.geschoss === g.id && fbh(e) && Number(e.heizlast) > 0 && verteilerFuer(p, e) && !p.elemente.some((x) => x.typ === "heizkreis" && x.raum === e.id)); if (!l.length) continue;
    const vert = [...new Set(l.map((r) => verteilerFuer(p, r)))]; let Z = zeichnen(p, g.id, l, W, einstellung(p), lauf), breiter = false;
    for (const v of vert) { const n = p.elemente.filter((e) => e.typ === "heizkreis" && e.verteiler === v.id).length; if (n > 8 && !p.elemente.some((e) => e.typ === "leitung" && HEIZ.includes(e.medium) && anschluesse(v, p.massstab).some((a) => e.punkte.some((q) => abstand(q, a.p) < 0.02))) && verteilerBreite(p, v, n)) breiter = true; }
    if (breiter) Z = zeichnen(p, g.id, l, W, einstellung(p), lauf);
    aus.push(...Z.hinweise.map((h) => ({ geschoss: g.id, ...h })));
  }
  return aus;
}
