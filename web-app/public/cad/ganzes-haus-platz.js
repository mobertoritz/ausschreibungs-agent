// =====================================================================
//  TGA-CAD – „Ganzes Haus“: Plätze für Technik, Schächte und Kanalanschluss suchen (Rechenkern, ohne Oberfläche)
//    technikraeume(p)              Räume, in denen die Technik stehen kann, bester zuerst
//    technikSetzen(p, opt)         Hausanschluss, Speicher, Wärmeerzeuger
//    schaechteSuchen(p, opt)       Lage und Größe der Schächte, durch alle Geschosse
//    kanalPlatz(p, punkte)         Kanalanschluss vor der nächsten Außenwand
//    verteilerSetzen(p)            Verteiler der Fußbodenheizung, einer je Wohnung und Geschoss
//  Nichts hier ändert p. Alle Vorgaben sind Erfahrungswerte, keine Normwerte.
// =====================================================================
import { KATALOG } from "./katalog.js";
import { abstand, flaeche, geschoss as geschossVon, geschosseSortiert, imUmriss, insWelt, lot, mitte, neuesElement, rund } from "./modell.js";
import { ausstattungFuer, deckt, drin, oeffnungenAn, querwaende, raumAusstatten } from "./platzieren.js";
import { hauptwinkel, wohnungen } from "./routing.js";
import { schachtGroesse } from "./schacht.js";
import { gelaendeHoehe, schutzStellen, zuNah } from "./schutzabstand.js";
import { istKeller } from "./einbau.js";

const LUFTIG = { waermeerzeuger: [0.4, 0.7], pufferspeicher: [0.35, 0.6], hz_mag: [0.15, 0.4], speicher: [0.4, 0.6], hausanschluss: [0.35, 0.7] };
const raeumeVon = (p, gid) => p.elemente.filter((e) => e.typ === "raum" && (!gid || e.geschoss === gid));
const name = (r) => `${r.name || ""} ${r.nutzung || ""}`;
const HAR = /hausanschluss|\bhar\b/i, TREPPE = /treppe/i, SCHACHT = /schacht|aufzug/i;
const RANG = [[/heizraum|heizungs?raum|heizung/i, 0], [/technik/i, 1], [HAR, 2], [/hauswirt|\bhwr\b/i, 3], [/waschk|waschr/i, 4], [/keller|lager|vorrat|abstell|trocken|garage/i, 5], [/bad|dusch|flur|diele|k(ü|ue)che/i, 8]];

export const wohnungszahl = (p) => Math.max(1, raeumeVon(p).filter((r) => (ausstattungFuer(r) || {}).id === "kueche").length);

export function technikraeume(p) {
  const G = geschosseSortiert(p), nr = new Map(G.map((g, i) => [g.id, i]));
  return raeumeVon(p).filter((r) => nr.has(r.geschoss) && !TREPPE.test(name(r)) && !SCHACHT.test(name(r)) && flaeche(r.umriss) > 1.5).map((r) => {
    const t = RANG.find(([w]) => w.test(name(r))), rang = t ? t[1] : istKeller(p, r.geschoss) ? 5 : 9;
    return { raum: r, rang, punkte: rang + nr.get(r.geschoss) * 1.5 - Math.min(20, flaeche(r.umriss)) * 0.02, sicher: rang <= 3 };
  }).sort((a, b) => a.punkte - b.punkte);
}

// opt: { raum: Id des Technikraums, heizung: ""|"heizkoerper"|"fbh", erzeuger: "innen"|"aussen", puffer: "trenn"|"ruecklauf", schutzabstand: Meter, gelaende: Meter über dem Fußboden im EG, lauf }
// → { neu, fehlt: [Namen], raum, sicher, draussen: Ergebnis von draussenSetzen oder null }. Was es schon gibt, bleibt und wird nicht doppelt gesetzt.
export function technikSetzen(p, opt = {}) {
  const l = technikraeume(p), wahl = l.find((x) => x.raum.id === opt.raum) || l[0]; if (!wahl) return { neu: [], fehlt: [], raum: null, sicher: false };
  const da = (...arten) => p.elemente.some((e) => e.typ === "gegenstand" && arten.includes(e.art)), neu = [], fehlt = [], wo = [];
  const setze = (arten, vorne) => {
    // Passt es im gewünschten Raum nicht, kommen die anderen Räume desselben Geschosses an die Reihe, notfalls ohne Heizraum-Namen
    const raeume = [vorne, wahl, ...l.filter((x) => x.raum.geschoss === wahl.raum.geschoss && x.rang <= 5)].filter((x, i, a) => x && a.indexOf(x) === i); let offen = arten;
    for (const platz of [LUFTIG, undefined]) for (const x of raeume) { // erst mit Platz für die Leitungen zwischen den Geräten, notfalls enger
      if (!offen.length) break;
      const e = raumAusstatten({ ...p, elemente: [...p.elemente, ...neu] }, x.raum, offen, { nochEins: true, lauf: opt.lauf, platz });
      neu.push(...e.neu); if (e.neu.length) wo.push(x.raum); offen = offen.filter((a) => !e.neu.some((n) => n.art === a));
    }
    fehlt.push(...offen.map((a) => KATALOG[a].name));
  };
  if (!da("hausanschluss") && !p.elemente.some((e) => e.typ === "strang" && e.medium === "twk" && /start/.test(e.pfeil || ""))) setze(["hausanschluss"], l.find((x) => HAR.test(name(x.raum)) && x.raum.geschoss === wahl.raum.geschoss));
  const geraete = []; let draussen = null;
  if (opt.heizung && !da("waermeerzeuger", "waermepumpe")) { if (opt.erzeuger === "aussen") { draussen = draussenSetzen({ ...p, elemente: [...p.elemente, ...neu] }, wahl.raum, "waermepumpe", opt.lauf, opt.schutzabstand, opt.gelaende); if (draussen.neu) neu.push(draussen.neu); } else geraete.push("waermeerzeuger"); }
  if (!da("speicher", "durchlauferhitzer")) geraete.push("speicher");
  const mitPuffer = draussen && draussen.neu && !da("pufferspeicher"); if (mitPuffer) geraete.push("pufferspeicher");
  if (geraete.length) setze(geraete);
  const pu = neu.find((e) => e.art === "pufferspeicher"); if (pu) pu.werte = { ...(pu.werte || {}), anschlussart: opt.puffer === "ruecklauf" ? "ruecklauf" : "trenn" };
  if (mitPuffer && !da("hz_mag")) { const vor = fehlt.length; setze(["hz_mag"]); fehlt.length = vor; } // nur, wenn noch Platz ist
  const s = neu.find((e) => e.art === "speicher"); if (s) s.werte = { ...(s.werte || {}), leistung: 6000 + 4000 * wohnungszahl(p) };
  return { neu, fehlt, raum: wahl.raum, sicher: wahl.sicher || wahl.raum.id === opt.raum, draussen, wo: [...new Set(wo)] };
}

// Pufferspeicher auf einem Geschoss nachsetzen: neben den Warmwasserspeicher, sonst in den Technikraum → { neu, raum: Name } oder { neu: null }
export function pufferSetzen(p, gid, lauf) {
  const l = technikraeume(p).filter((x) => x.raum.geschoss === gid && x.rang <= 5).map((x) => x.raum), sp = p.elemente.find((e) => e.art === "speicher" && e.geschoss === gid), bei = sp && raeumeVon(p, gid).find((r) => imUmriss(r.umriss, insWelt(sp, [0, 0.1])));
  const raeume = [bei, ...l].filter((x, i, a) => x && a.indexOf(x) === i), mehr = technikraeume(p).find((x) => x.raum.geschoss === gid); if (!raeume.length && mehr) raeume.push(mehr.raum);
  for (const platz of [LUFTIG, undefined]) for (const r of raeume) { const [e] = raumAusstatten(p, r, ["pufferspeicher"], { nochEins: true, lauf: lauf || true, platz }).neu; if (e) return { neu: e, raum: r.name || "Technikraum" }; }
  return { neu: null };
}

// Außenwände eines Raums mit der Richtung nach draußen
function aussenseiten(p, raum) {
  const alle = p.elemente.filter((e) => e.typ === "wand" && e.geschoss === raum.geschoss), r = [];
  for (const w of alle) {
    const l = abstand(w.a, w.b); if (l < 0.8) continue;
    const u = [(w.b[0] - w.a[0]) / l, (w.b[1] - w.a[1]) / l], n = [-u[1], u[0]];
    for (let s = 0.6; s <= l - 0.6 + 1e-6; s += 0.4) for (const v of [1, -1]) {
      const m = [w.a[0] + u[0] * s, w.a[1] + u[1] * s], d = w.dicke / 2, innen = [m[0] - n[0] * v * (d + 0.15), m[1] - n[1] * v * (d + 0.15)];
      if (!imUmriss(raum.umriss, innen)) continue;
      if (freierWeg(alle, m, [n[0] * v, n[1] * v], w)) r.push({ w, m, n: [n[0] * v, n[1] * v], d, s });
    }
  }
  return r;
}
// Steht in dieser Richtung keine Wand mehr?
const freierWeg = (waende, m, n, ausser) => !waende.some((w) => w !== ausser && schnitt(m, [m[0] + n[0] * 60, m[1] + n[1] * 60], w.a, w.b) != null);
function schnitt(a, b, c, d) {
  const n = (b[0] - a[0]) * (d[1] - c[1]) - (b[1] - a[1]) * (d[0] - c[0]); if (Math.abs(n) < 1e-9) return null;
  const t = ((c[0] - a[0]) * (d[1] - c[1]) - (c[1] - a[1]) * (d[0] - c[0])) / n, u = ((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / n;
  return t >= -1e-9 && t <= 1 + 1e-9 && u >= -1e-9 && u <= 1 + 1e-9 ? t : null;
}
// Platz an der Außenwand, möglichst nah am Technikraum. Mit Abstand zu Fenstern, Türen und Lichtschächten (schutzabstand.js), sonst an einem anderen Raum desselben Geschosses.
// → { neu, vor: Raum, wenn es nicht am Technikraum steht } oder { neu: null, wegen: [Namen der Öffnungen, die im Weg sind] }
function draussenSetzen(p, raum, art, lauf, abstandM, gelaende = 0) {
  // Das Gerät gehört zum Geschoss der Technik, steht aber auf dem Gelände: z = Höhe über dem Fußboden dort
  const z = rund(gelaendeHoehe(p, gelaende) - geschossVon(p, raum.geschoss).z, 3), m = mitte(raum.umriss), stellen = schutzStellen(p, raum.geschoss, z), wegen = new Map(), werte = abstandM == null ? {} : { schutzabstand: abstandM };
  const oeff = p.elemente.filter((e) => e.typ === "oeffnung" && e.geschoss === raum.geschoss), davor = (x) => oeff.some((o) => o.wand === x.w.id && Math.abs(o.abstand - x.s) < o.breite / 2 + KATALOG[art].breite / 2 + 0.1); // direkt davor steht es nie, auch bei Abstand 0
  for (const r of [raum, ...raeumeVon(p, raum.geschoss).filter((x) => x !== raum).sort((a, b) => abstand(mitte(a.umriss), m) - abstand(mitte(b.umriss), m))]) {
    for (const { m: q, n, d } of aussenseiten(p, r).filter((x) => !davor(x)).sort((a, b) => abstand(a.m, m) - abstand(b.m, m))) { // Rückseite zur Wand, 40 cm Luft
      const e = neuesElement("gegenstand", { geschoss: raum.geschoss, art, p: [rund(q[0] + n[0] * (d + 0.4)), rund(q[1] + n[1] * (d + 0.4))], drehung: rund((Math.atan2(n[1], n[0]) * 180) / Math.PI - 90, 3), werte, ...(z ? { z } : {}), auto: { platziert: lauf || true } });
      const nah = zuNah(p, e, stellen); if (!nah.length) return { neu: e, ...(r === raum ? {} : { vor: r }) };
      wegen.set(nah[0].name, nah[0].el);
    }
  }
  return { neu: null, wegen: [...wegen].map(([name, el]) => ({ name, el })) };
}

// --- Schächte ---------------------------------------------------------------------------------------
const GEWICHT = { bad: 1.6, wc: 1.4, kueche: 1, waschkueche: 0.7, hwr: 0.7 };
export const nassraeume = (p) => raeumeVon(p).map((r) => ({ raum: r, id: (ausstattungFuer(r) || {}).id })).filter((x) => GEWICHT[x.id]).map((x) => ({ ...x, w: GEWICHT[x.id], m: mitte(x.raum.umriss) }));
const rechteck = (m, u, b, t) => { const n = [-u[1], u[0]]; return [[-b / 2, -t / 2], [b / 2, -t / 2], [b / 2, t / 2], [-b / 2, t / 2]].map(([x, y]) => [rund(m[0] + u[0] * x + n[0] * y), rund(m[1] + u[1] * x + n[1] * y)]); };
const zumRaum = (umriss, q) => (imUmriss(umriss, q) ? 0 : Math.min(...umriss.map((a, i) => lot(a, umriss[(i + 1) % umriss.length], q).d)));

// rohre: [{ medium, dn }]. → { schaechte: [{ p, u, umriss, breite, tiefe, raeume }], hinweise: [{ text, … }] }
export function schaechteSuchen(p, { rohre, hoechstens = 8 }) {
  const G = geschosseSortiert(p), nass = nassraeume(p), hinweise = [], g = schachtGroesse(p, rohre), B = g.breite, T = g.tiefe;
  if (G.length < 2 || !nass.length) return { schaechte: [], hinweise, noetig: false };
  const vorhanden = []; for (const e of p.elemente) if ((e.typ === "bereich" && e.art === "schacht") || (e.typ === "raum" && SCHACHT.test(e.name || "") && !/aufzug/i.test(e.name)) || e.typ === "strang") { const q = e.typ === "strang" ? e.p : mitte(e.umriss); if (!vorhanden.some((x) => abstand(x.m, q) < 1)) vorhanden.push({ m: q, da: true, c: 0 }); }
  const etagen = G.map((x) => {
    const raeume = raeumeVon(p, x.id), waende = p.elemente.filter((e) => e.typ === "wand" && e.geschoss === x.id);
    return { id: x.id, waende, wohnung: wohnungen(p, x.id), geraete: p.elemente.filter((e) => e.typ === "gegenstand" && e.geschoss === x.id && KATALOG[e.art] && !KATALOG[e.art].papier).map((e) => { const k = KATALOG[e.art], b = (e.breite || k.breite) / 2, w = ((e.drehung || 0) * Math.PI) / 180, u = [Math.cos(w), Math.sin(w)], m = k.mittig ? e.p : [e.p[0] - u[1] * (k.tiefe / 2 + (e.vorwand || 0)), e.p[1] + u[0] * (k.tiefe / 2 + (e.vorwand || 0))]; return rechteck(m, u, b * 2, k.tiefe); }),
      raeume: raeume.map((r) => ({ r, id: (ausstattungFuer(r) || {}).id, klein: schmal(r.umriss), quer: querwaende(p, r), oeff: oeffnungenAn(p, r).map((o) => { const tuer = o.art !== "fenster", t = o.dicke / 2 + (tuer ? Math.min(1, o.breite) : 0.35), h = o.breite / 2 + 0.05, n = [-o.u[1], o.u[0]]; return { tuer, R: [[-h, -t], [h, -t], [h, t], [-h, t]].map((q) => [o.m[0] + o.u[0] * q[0] + n[0] * q[1], o.m[1] + o.u[1] * q[0] + n[1] * q[1]]) }; }) })) };
  });
  // Preis eines Platzes auf einem Geschoss, null = geht nicht
  const preis = (R, m, et) => {
    const x = et.raeume.find((y) => imUmriss(y.r.umriss, m));
    if (!x) return et.waende.some((w) => R.some((q, i) => lot(w.a, w.b, q).d < w.dicke / 2 + 0.01 || schnitt(q, R[(i + 1) % 4], w.a, w.b) != null)) ? null : 12;
    if (TREPPE.test(name(x.r)) || /aufzug/i.test(name(x.r)) || !drin(x.r.umriss, R) || x.quer.some((w) => deckt(w, R))) return null;
    if (et.geraete.some((K) => deckt(K, R))) return null;
    let c = 0;
    for (const o of x.oeff) if (deckt(o.R, R)) { if (o.tuer) return null; c += 6; }
    c += GEWICHT[x.id] ? (x.id === "kueche" ? 1 : 0) : /flur|diele|abstell|ankleide/i.test(name(x.r)) ? 1 : istKeller(p, et.id) || (RANG.find(([w]) => w.test(name(x.r))) || [0, 9])[1] < 6 ? 0.6 : 4;
    if (/flur|diele/i.test(name(x.r)) && x.klein < 0.95 + T) c += 5; // Durchgang bleibt breit genug
    const U = x.r.umriss, an = U.filter((a, i) => { const b = U[(i + 1) % U.length]; return abstand(a, b) > 0.15 && [0, 1, 2, 3].some((j) => { const s = lot(a, b, R[j]), t = lot(a, b, R[(j + 1) % 4]); return s.d < 0.04 && t.d < 0.04; }); }).length;
    return c + (an >= 2 ? 0 : an ? 0.8 : 5); // in der Ecke am besten, frei im Raum schlecht
  };
  const cand = [], gesehen = new Set();
  for (const et of etagen) for (const x of et.raeume) if (GEWICHT[x.id] || /flur|diele|abstell/i.test(name(x.r))) {
    const U = x.r.umriss, s0 = U.reduce((s, q, i) => { const n = U[(i + 1) % U.length]; return s + q[0] * n[1] - n[0] * q[1]; }, 0) > 0 ? 1 : -1;
    U.forEach((a, i) => {
      const b = U[(i + 1) % U.length], l = abstand(a, b), u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], n = [-u[1] * s0, u[0] * s0];
      for (const [br, ti] of [[B, T], [T, B]]) {
        if (l < br + 0.02) continue;
        const stellen = []; for (let s = br / 2 + 0.006; s < l - br / 2 - 0.006; s += 0.2) stellen.push(s); stellen.push(l - br / 2 - 0.006);
        for (const s of stellen) {
          const m = [a[0] + u[0] * s + n[0] * (ti / 2 + 0.006), a[1] + u[1] * s + n[1] * (ti / 2 + 0.006)], R = rechteck(m, u, br, ti), k = R.map((q) => q.map((z) => Math.round(z * 20)).join()).sort().join("|");
          if (gesehen.has(k)) continue; gesehen.add(k);
          let c = 0; const lang = br >= ti ? u : [-u[1], u[0]];
          for (const e of etagen) { const y = preis(R, m, e); if (y == null) { c = null; break; } c += y; }
          if (c != null) cand.push({ m, c, umriss: R, u: lang, raeume: etagen.map((e) => (e.raeume.find((y) => imUmriss(y.r.umriss, m)) || {}).r).filter(Boolean) });
        }
      }
    });
  }
  const etVon = new Map(etagen.map((e) => [e.id, e]));
  const weg = (o, x) => { // Entfernung zum Raum, Umweg über Treppenhaus oder fremde Wohnung zählt 10 m
    const w = etVon.get(x.raum.geschoss).wohnung; let quer = false;
    if (w) { const a = w(x.m); for (let i = 1; i <= 16 && !quer; i++) { const y = w([x.m[0] + ((o.m[0] - x.m[0]) * i) / 16, x.m[1] + ((o.m[1] - x.m[1]) * i) / 16]); quer = y === 0 || (a != null && y != null && a !== y); } }
    return x.w * (zumRaum(x.raum.umriss, o.m) + 0.25 * abstand(o.m, x.m) + (quer ? 10 : 0));
  };
  for (const o of [...cand, ...vorhanden]) o.d = nass.map((x) => weg(o, x));
  const kosten = (l) => l.reduce((s, o) => s + o.c, 0) + nass.reduce((s, _, i) => s + Math.min(...l.map((o) => o.d[i])), 0);
  let wahl = [...vorhanden], k = wahl.length ? kosten(wahl) : Infinity;
  const besser = (rest) => { let b = null, kb = Infinity; for (const o of cand) { const x = kosten([...rest, o]); if (x < kb) { kb = x; b = o; } } return [b, kb]; };
  while (cand.length && wahl.length < hoechstens) {
    const [b, kb] = besser(wahl); if (!b || kb > k - 6) break; // ein weiterer Schacht muss sich deutlich lohnen
    wahl.push(b); k = kb;
    for (let r = 0; r < 2; r++) for (const o of [...wahl]) if (!o.da) { const rest = wahl.filter((x) => x !== o), [c, kc] = besser(rest); if (c && kc < k - 1e-6) { wahl = [...rest, c]; k = kc; } }
  }
  // Passt die Einrichtung noch in die Räume mit dem Schacht? Die besten Plätze werden wirklich eingerichtet.
  for (const o of wahl.filter((x) => !x.da)) {
    const rest = wahl.filter((x) => x !== o), l = []; for (const c of cand.map((x) => ({ x, k: kosten([...rest, x]) })).sort((a, b) => a.k - b.k)) { if (c.k > k + 8 || l.length >= 8) break; if (!l.some((y) => abstand(y.x.m, c.x.m) < 0.35 && Math.abs(y.x.u[0] * c.x.u[0] + y.x.u[1] * c.x.u[1]) > 0.9)) l.push(c); }
    let best = null;
    for (const c of l) {
      const q = { ...p, elemente: [...p.elemente, ...G.map((x) => ({ typ: "bereich", art: "schacht", geschoss: x.id, umriss: c.x.umriss }))] }; let fehlt = 0;
      for (const r of new Set(c.x.raeume)) { const a = ausstattungFuer(r); if (a && GEWICHT[a.id]) fehlt += raumAusstatten(q, r, a.art).fehlt.length; }
      const w = c.k + fehlt * 7; if (!best || w < best.w) best = { x: c.x, w };
      if (best.w <= c.k + 1e-6) break; // die folgenden sind auch ohne Einrichtung schon teurer
    }
    if (best && best.x !== o) wahl = [...rest, best.x];
  }
  const neu = wahl.filter((x) => !x.da).sort((a, b) => a.m[0] - b.m[0] || a.m[1] - b.m[1]);
  if (!wahl.length) hinweise.push({ stufe: "fehlt", text: "Kein Platz für einen Schacht gefunden, der durch alle Geschosse geht. Bitte von Hand einzeichnen und ab hier weitermachen." });
  return { schaechte: neu.map((o) => ({ p: o.m, u: o.u, umriss: o.umriss, breite: B, tiefe: T, raeume: o.raeume, luecke: o.raeume.length < G.length })), hinweise, noetig: true, vorhanden: vorhanden.length };
}
const schmal = (U) => { const x = U.map((q) => q[0]), y = U.map((q) => q[1]); return Math.min(Math.max(...x) - Math.min(...x), Math.max(...y) - Math.min(...y)); };


// Kanalanschluss: vor der Außenwand, die den Fallsträngen am nächsten liegt, 1,5 m vor dem Haus
export function kanalPlatz(p, gid, punkte) {
  const waende = p.elemente.filter((e) => e.typ === "wand" && e.geschoss === gid); if (!waende.length || !punkte.length) return null;
  const w = hauptwinkel(p, gid), m = [punkte.reduce((s, q) => s + q[0], 0) / punkte.length, punkte.reduce((s, q) => s + q[1], 0) / punkte.length], start = punkte.reduce((a, b) => (abstand(b, m) < abstand(a, m) ? b : a)); let best = null;
  for (let i = 0; i < 4; i++) {
    const n = [Math.cos(w + (i * Math.PI) / 2), Math.sin(w + (i * Math.PI) / 2)]; let weit = 0;
    for (const x of waende) { const t = schnitt(start, [start[0] + n[0] * 80, start[1] + n[1] * 80], x.a, x.b); if (t != null) weit = Math.max(weit, t * 80 + x.dicke / 2); }
    const l = weit + punkte.reduce((s, q) => s + Math.abs((q[0] - start[0]) * -n[1] + (q[1] - start[1]) * n[0]) * 0.3, 0);
    if (weit && (!best || l < best.l)) best = { l, p: [rund(start[0] + n[0] * (weit + 1.5)), rund(start[1] + n[1] * (weit + 1.5))] };
  }
  return best && best.p;
}

// Ein Verteiler je Geschoss, bei mehreren Wohnungen je Wohnung. → { neu, fehlt: [Geschoss-Ids] }
export function verteilerSetzen(p, lauf) {
  const neu = [], fehlt = [];
  for (const g of geschosseSortiert(p)) {
    const w = wohnungen(p, g.id), gruppen = new Map();
    for (const r of raeumeVon(p, g.id)) { const k = w ? w(mitte(r.umriss)) || 0 : 0; if (!gruppen.has(k)) gruppen.set(k, []); gruppen.get(k).push(r); }
    for (const l of gruppen.values()) {
      const fbh = l.filter((r) => (r.heizflaeche || {}).art === "fbh"); if (!fbh.length || p.elemente.some((e) => e.art === "fbh_verteiler" && e.geschoss === g.id && l.some((r) => imUmriss(r.umriss, e.p) || imUmriss(r.umriss, insWelt(e, [0, 0.1]))))) continue;
      const m = [0, 1].map((i) => fbh.reduce((s, r) => s + mitte(r.umriss)[i], 0) / fbh.length), rang = (r) => (/abstell|technik|hauswirt|\bhwr\b|ankleide/i.test(name(r)) ? 0 : /flur|diele/i.test(name(r)) ? 1 : GEWICHT[(ausstattungFuer(r) || {}).id] ? 5 : 8) + abstand(mitte(r.umriss), m) * 0.4;
      let gut = false;
      for (const r of l.filter((x) => !TREPPE.test(name(x)) && !SCHACHT.test(name(x))).sort((a, b) => rang(a) - rang(b))) { const e = raumAusstatten({ ...p, elemente: [...p.elemente, ...neu] }, r, ["fbh_verteiler"], { nochEins: true, lauf }); if (e.neu.length) { neu.push(...e.neu); gut = true; break; } }
      if (!gut) fehlt.push(g.id);
    }
  }
  return { neu, fehlt };
}

// Neue Heizkörper so groß wählen, dass sie die Raumheizlast schaffen: erst länger, dann dickerer Typ, dann ein zweiter Heizkörper.
// auslegung: { hf: Heizflächen-Rechenkern, vorlauf, spreizung, temperatur(raum) }. Ändert p. → Räume, in denen es nicht reicht
const TYPEN = ["22", "33"], LAENGEN = [0.6, 0.8, 1, 1.2, 1.4, 1.6, 1.8, 2, 2.4];
export function heizkoerperGroesse(p, lauf, { hf, vorlauf, spreizung, temperatur }) {
  const zuKlein = [];
  for (const r of raeumeVon(p)) {
    const alle = () => p.elemente.filter((e) => e.typ === "gegenstand" && e.art === "heizkoerper" && e.geschoss === r.geschoss && imUmriss(r.umriss, insWelt(e, [0, 0.1]))), eigene = () => alle().filter((e) => (e.auto || {}).platziert === lauf && !e.haus);
    if (!eigene().length || !(r.heizlast > 0)) continue;
    const ti = temperatur(r), kann = (e) => hf.leistungBei(Number((e.werte || {}).norm) || hf.plattenLeistung((e.werte || {}).typ || "22", ((e.werte || {}).hoehe || 0.6) * 1000, (e.breite || 1) * 1000), 1.3, vorlauf, vorlauf - spreizung, ti);
    const zu = [...oeffnungenAn(p, r).filter((o) => o.art !== "fenster").map((o) => { const t = o.dicke / 2 + Math.min(1, o.breite), h = o.breite / 2 + 0.05, n = [-o.u[1], o.u[0]]; return [[-h, -t], [h, -t], [h, t], [-h, t]].map((q) => [o.m[0] + o.u[0] * q[0] + n[0] * q[1], o.m[1] + o.u[1] * q[0] + n[1] * q[1]]); }), ...querwaende(p, r),
      ...p.elemente.filter((e) => e.typ === "bereich" && e.art === "schacht" && e.geschoss === r.geschoss).map((e) => e.umriss.slice(0, 4))];
    for (let runde = 0; runde < 3; runde++) {
      const l = eigene(), fremd = alle().filter((e) => !l.includes(e)).reduce((s, e) => s + kann(e), 0), soll = Math.max(0, r.heizlast - fremd) / l.length;
      for (const e of l) {
        const andere = p.elemente.filter((x) => x !== e && x.typ === "gegenstand" && x.geschoss === r.geschoss && KATALOG[x.art] && !KATALOG[x.art].papier).map((x) => { const k = KATALOG[x.art], b = (x.breite || k.breite) / 2; return [[-b, 0], [b, 0], [b, k.tiefe], [-b, k.tiefe]].map((q) => insWelt(x, k.mittig ? [q[0], q[1] - k.tiefe / 2] : q)); });
        const passt = (b, dx) => { const s = e.spiegel ? -1 : 1, x = [-b / 2 - 0.05, b / 2 + 0.22].map((v) => v * s + dx), R = [[Math.min(...x), 0], [Math.max(...x), 0], [Math.max(...x), 0.2], [Math.min(...x), 0.2]].map((q) => insWelt({ ...e, spiegel: false }, q)); return drin(r.umriss, R) && ![...zu, ...andere].some((z) => deckt(z, R)); };
        const platz = (b) => { for (let d = 0; d <= 1.5; d += 0.1) for (const v of d ? [d, -d] : [0]) if (passt(b, v)) return v; return null; };
        let best = null;
        for (const typ of TYPEN) for (const b of LAENGEN) { const dx = platz(b); if (dx == null) break; const k = kann({ breite: b, werte: { typ, hoehe: 0.6 } }); if (!best || k > best.k) best = { typ, b, dx, k }; if (k >= soll) break; if (typ === "22" && b >= 1.6) break; }
        if (!best) continue;
        if (Math.abs(best.dx) > 0.001) e.p = insWelt({ ...e, spiegel: false, vorwand: 0 }, [best.dx, 0]);
        e.breite = best.b; e.werte = { ...(e.werte || {}), typ: best.typ, hoehe: 0.6 };
      }
      if (alle().reduce((s, e) => s + kann(e), 0) >= r.heizlast * 0.99) break;
      const mehr = runde < 2 ? raumAusstatten(p, r, ["heizkoerper"], { nochEins: true, lauf }).neu : [];
      if (!mehr.length) { zuKlein.push(r); break; } p.elemente.push(...mehr);
    }
  }
  return zuKlein;
}
