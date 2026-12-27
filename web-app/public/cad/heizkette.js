// =====================================================================
//  TGA-CAD – Kette der Heizung: Wärmeerzeuger → Pufferspeicher → Heizkreise (ohne Oberfläche)
//    kreisVon(p, e, a)        zu welchem Kreis gehört ein Anschluss? "e" Erzeugerkreis, "v" Heizkreis, "" ohne Trennung
//    kreisAn(p, el)           dasselbe für eine Leitung oder einen Strang
//    pufferFehlt(p, gid)      steht hier eine Wärmepumpe, aber kein Pufferspeicher?
//    kettePruefen(p)          was ist grundsätzlich falsch verbunden? → [{ art, text, els, el, geschoss }]
//
//  Zwei Anschlussarten (werte.anschlussart am Pufferspeicher):
//    trenn      vier Anschlüsse, Erzeuger und Heizkreise sind getrennt (Vorgabe)
//    ruecklauf  zwei Anschlüsse, der Speicher sitzt nur im Rücklauf (Reihenspeicher)
//  Grundlage: bosy-online.de (Pufferspeicher, Wärmepumpen): Eine Wärmepumpe braucht gleichmäßigen Durchfluss und Wärme zum Abtauen.
// =====================================================================
import { KATALOG } from "./katalog.js";
import { HEIZKOERPER } from "./bauteile.js";
import { anschluesse, netz } from "./modell.js";

export const ANSCHLUSSARTEN = { trenn: "Trennspeicher, zwischen Wärmepumpe und Heizkreisen", ruecklauf: "Reihenspeicher, nur im Rücklauf" };
const VERBRAUCHER = [...HEIZKOERPER, "fbh_verteiler"], ERZEUGERSEITE = ["speicher", "hz_mag"];
const HEIZ = ["hvl", "hrl"], ding = (e, ...a) => e.typ === "gegenstand" && a.includes(e.art);
export const istErzeuger = (e) => e.typ === "gegenstand" && (KATALOG[e.art] || {}).quelle === "hvl";
export const imRuecklauf = (e) => ding(e, "pufferspeicher") && (e.werte || {}).anschlussart === "ruecklauf";

// Trennt ein Pufferspeicher dieses Medium auf dem Geschoss in zwei Kreise?
export const getrennt = (p, gid, medium) => HEIZ.includes(medium) && p.elemente.some((e) => e.geschoss === gid && ding(e, "pufferspeicher") && (medium === "hrl" || !imRuecklauf(e)));
const kreis = (e, id) => (/_e$/.test(id || "") || istErzeuger(e) || ding(e, ...ERZEUGERSEITE) ? "e" : "v");
export const kreisVon = (p, e, a) => (getrennt(p, e.geschoss, a.medium || e.medium) ? kreis(e, a.id) : "");
export const kreisAn = (p, el) => (el.typ === "leitung" ? (el.auto || {}).kreis || "" : el.typ === "strang" && getrennt(p, el.geschoss, el.medium) ? "v" : "");
export const fremderKreis = (a, b) => !!a && !!b && a !== b;

export const pufferFehlt = (p, gid) => { const hier = p.elemente.filter((e) => !gid || e.geschoss === gid); return hier.some((e) => ding(e, "waermepumpe")) && !p.elemente.some((e) => ding(e, "pufferspeicher")); };

export function kettePruefen(p) {
  const wp = p.elemente.filter((e) => ding(e, "waermepumpe")), pu = p.elemente.filter((e) => ding(e, "pufferspeicher")), aus = []; if (!wp.length && !pu.length) return aus;
  const nach = new Map(p.elemente.map((e) => [e.id, e])), N = {};
  for (const m of HEIZ) { // je Medium: Anschluss → Nummer des zusammenhängenden Netzes
    const n = netz(p, { medien: [m] }), kn = new Map(n.knoten.map((k) => [k.id, k])), nr = new Map();
    const teile = n.netze.map((t, i) => t.knoten.flatMap((k) => kn.get(k).an.map((a) => { nr.set(a.el + "|" + a.anschluss, i); return { e: nach.get(a.el), id: a.anschluss }; })));
    N[m] = { teile, von: (e, id = m) => { const i = nr.get(e.id + "|" + id); return i == null ? null : teile[i]; } };
  }
  const melde = (art, text, el, els) => aus.push({ art, text, el: el.id, els: [...new Set([el, ...els].map((e) => e.id))], geschoss: el.geschoss });
  const drin = (l, ...arten) => (l || []).filter((x) => arten.includes(x.e.art) && x.e.typ === "gegenstand").map((x) => x.e), einmal = (l) => [...new Set(l)];
  for (const e of wp) {
    const v = N.hvl.von(e), r = N.hrl.von(e), rv = r && drin(r, ...VERBRAUCHER), vv = drin(v, ...VERBRAUCHER), reihe = pu.some((x) => imRuecklauf(x) && (N.hrl.von(x, "hrl_e") || []).some((y) => y.e === e));
    const direkt = einmal([...(rv || []), ...(reihe && !(rv || []).length ? [] : vv)]);
    if (direkt.length) {
      const n = direkt.length, was = direkt.every((x) => x.art === "fbh_verteiler") ? (n > 1 ? `${n} Verteiler` : "ein Verteiler") : n > 1 ? `${n} Heizflächen` : direkt[0].art === "fbh_verteiler" ? "ein Verteiler" : "ein Heizkörper";
      melde("direkt", `An der Wärmepumpe ${n > 1 ? "hängen" : "hängt"} ${was} ohne Pufferspeicher dazwischen. Sie braucht immer genug Wasser im Umlauf und Wärme zum Abtauen. ${pu.length ? "Führe ihre Leitungen nur an die Erzeugerseite des Pufferspeichers, die Heizkreise an die andere Seite, oder verlege die Heizung neu." : "Setze einen Pufferspeicher und verlege die Heizung neu, beim automatischen Verlegen kommt er von selbst dazu."}`, e, direkt);
    }
    for (const x of pu) { const falsch = HEIZ.filter((m) => (N[m].von(x, m + "_v") || []).some((y) => y.e === e) && !(N[m].von(x, m + "_e") || []).some((y) => y.e === e)); if (falsch.length) melde("verdreht", "Die Wärmepumpe hängt an der Heizkreisseite des Pufferspeichers. Drehe den Speicher um oder tausche die Leitungen.", x, [e]); }
  }
  for (const x of pu) {
    if (imRuecklauf(x)) { // Anschlussart gewechselt: Der alte Vorlauf endet noch dort, wo der Trennspeicher seine Anschlüsse hatte
      const alt = anschluesse({ ...x, werte: { ...x.werte, anschlussart: "trenn" } }, p.massstab).filter((a) => a.medium === "hvl"), nah = (q, a) => Math.hypot(q[0] - a.p[0], q[1] - a.p[1]) < 0.01;
      const hin = p.elemente.filter((e) => e.typ === "leitung" && e.medium === "hvl" && e.geschoss === x.geschoss && [e.punkte[0], e.punkte.at(-1)].some((q) => alt.some((a) => nah(q, a))));
      if (hin.length) melde("umbau", "Der Pufferspeicher ist jetzt ein Reihenspeicher, die Leitungen sind noch für einen Trennspeicher gezeichnet. Der Vorlauf endet am Speicher. Verlege die Heizung neu.", x, hin);
    }
    if (HEIZ.some((m) => { const a = N[m].von(x, m + "_e"); return a && a.some((y) => y.e === x && y.id === m + "_v"); })) melde("kurzschluss", "Vor und hinter dem Pufferspeicher sind die Leitungen direkt verbunden. Das Wasser läuft am Speicher vorbei.", x, []);
    const ww = einmal(HEIZ.flatMap((m) => (((N[m].von(x, m + "_e") || []).some((y) => y.id === m + "_v" && y.e === x)) ? [] : drin(N[m].von(x, m + "_v"), "speicher"))));
    if (ww.length && wp.length) melde("speicher", "Der Warmwasserspeicher hängt hinter dem Pufferspeicher. Dann muss der ganze Puffer so heiß werden wie das Warmwasser, das kostet viel Strom. Schließe ihn vor dem Puffer an, über ein Umschaltventil an der Wärmepumpe.", ww[0], [x]);
  }
  return aus;
}

// Umschaltventil und Heizkreispumpe auf die verlegten Leitungen setzen → { neu: [{ geschoss, art, p, drehung }], offen: [Text] }
//    Umschaltventil: an der Stelle im Vorlauf, an der es zum Warmwasserspeicher und zum Puffer auseinandergeht
//    Pumpe: am Vorlauf hinter dem Trennspeicher. Beim Reihenspeicher reicht die Pumpe der Wärmepumpe
export function armaturenPlaetze(p) {
  const neu = [], offen = [], hat = (a, gid) => p.elemente.some((e) => ding(e, a) && e.geschoss === gid), nach = new Map(p.elemente.map((e) => [e.id, e]));
  for (const wp of p.elemente.filter((e) => ding(e, "waermepumpe"))) {
    const gid = wp.geschoss, pu = p.elemente.find((e) => ding(e, "pufferspeicher") && e.geschoss === gid); if (!pu) continue;
    const n = netz(p, { medien: ["hvl"] }), kn = new Map(n.knoten.map((k) => [k.id, k])), nb = new Map(); for (const k of n.kanten) for (const [a, b] of [[k.von, k.nach], [k.nach, k.von]]) nb.set(a, [...(nb.get(a) || []), { k, zu: b }]);
    const bei = (fn) => (n.knoten.find((k) => k.an.some((a) => fn(nach.get(a.el), a.anschluss))) || {}).id;
    const weg = (von, zu) => { const eltern = new Map([[von, null]]), offene = [von]; while (offene.length) { const k = offene.shift(); if (k === zu) break; for (const x of nb.get(k) || []) if (!eltern.has(x.zu)) { eltern.set(x.zu, { k, kante: x.k }); offene.push(x.zu); } } if (!eltern.has(zu)) return null; const l = []; for (let k = zu; k; k = (eltern.get(k) || {}).k) l.unshift({ id: k, kante: (eltern.get(k) || {}).kante }); return l; };
    const start = bei((e) => e === wp), sp = bei((e) => ding(e, "speicher") && e.geschoss === gid);
    // Richtung der Leitung am Punkt q: das waagerechte Stück, das dort ankommt
    const winkel = (kante, q) => { const e = nach.get(kante.el); let best = null; for (let i = 1; i < e.punkte.length; i++) { const a = e.punkte[i - 1], b = e.punkte[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 0.05) continue; const d = Math.min(Math.hypot(a[0] - q[0], a[1] - q[1]), Math.hypot(b[0] - q[0], b[1] - q[1])); if (!best || d < best.d) best = { d, w: (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI }; } return best ? best.w : 0; };
    if (sp && start && !hat("hz_umschalt", gid)) {
      const l = weg(start, sp), puE = bei((e, a) => e === pu && a === "hvl_e"), t = l && l.filter((x, i) => i && (x.id === sp || x.id === puE ? 1 : 2) < (nb.get(x.id) || []).length); // läuft die Leitung über den Anschluss weiter, sitzt das Ventil direkt dort
      if (t && t.length) {
        neu.push({ geschoss: gid, art: "hz_umschalt", p: kn.get(t[0].id).p.slice(0, 2), drehung: winkel(t[0].kante, kn.get(t[0].id).p) });
        if (imRuecklauf(pu) && t.length > 1) offen.push("Vor dem Abzweig zum Warmwasserspeicher gehen schon Heizkreise ab. Beim Laden des Speichers würden sie zu heiß. Lege den Abzweig direkt hinter die Wärmepumpe.");
      } else offen.push("Für das Umschaltventil zwischen Warmwasserspeicher und Pufferspeicher ist im Vorlauf keine Stelle gefunden. Bitte von Hand setzen.");
    }
    const ab = !imRuecklauf(pu) && !hat("hz_pumpe", gid) && bei((e, a) => e === pu && a === "hvl_v");
    if (ab && (nb.get(ab) || []).length) {
      // erstes gerades Stück mit genug Platz, höchstens ein paar Teilstrecken weit
      const gesehen = new Set([ab]), offene = [ab]; let best = null;
      while (offene.length && !best) { const k = offene.shift(); for (const x of nb.get(k)) { const e = nach.get(x.k.el); if (gesehen.has(x.zu) || !e || e.typ !== "leitung") continue; gesehen.add(x.zu); offene.push(x.zu);
        const pts = Math.hypot(e.punkte[0][0] - kn.get(k).p[0], e.punkte[0][1] - kn.get(k).p[1]) < 0.02 ? e.punkte : [...e.punkte].reverse();
        for (let i = 1; i < pts.length && !best; i++) { const a = pts[i - 1], b = pts[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l >= 0.25) best = { geschoss: gid, art: "hz_pumpe", p: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2].map((v) => Math.round(v * 1e4) / 1e4), drehung: (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI }; } } if ((nb.get(k) || []).length > 2 && k !== ab) break; }
      if (best) neu.push(best); else offen.push("Hinter dem Pufferspeicher gehört eine Pumpe in den Vorlauf der Heizkreise. Dafür ist keine gerade Stelle gefunden, bitte von Hand setzen.");
    }
  }
  return { neu, offen };
}

// Was ist gezeichnet? Für das Anlagenschema. null = kein Wärmeerzeuger und kein Puffer
export function anlage(p) {
  const alle = (...a) => p.elemente.filter((e) => ding(e, ...a)), erz = p.elemente.filter(istErzeuger), pu = alle("pufferspeicher"); if (!erz.length && !pu.length) return null;
  const nach = new Map(p.elemente.map((e) => [e.id, e])), N = {}, liegt = (e, m) => (N[m].netz.kanten.some((k) => { const l = nach.get(k.el); return l && l.typ === "leitung" && l.geschoss === e.geschoss && l.punkte.some((b, i) => { if (!i) return false; const a = l.punkte[i - 1], dx = b[0] - a[0], dy = b[1] - a[1], q = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((e.p[0] - a[0]) * dx + (e.p[1] - a[1]) * dy) / q)); return Math.hypot(a[0] + dx * t - e.p[0], a[1] + dy * t - e.p[1]) < 0.02; }); }));
  for (const m of HEIZ) { const n = netz(p, { medien: [m] }), kn = new Map(n.knoten.map((k) => [k.id, k])), nr = new Map(); n.netze.forEach((t, i) => t.knoten.forEach((k) => kn.get(k).an.forEach((a) => nr.set(a.el + "|" + a.anschluss, i)))); N[m] = { netz: n, nr }; }
  const x = (e, m, id) => N[m].nr.get(e.id + "|" + (id || m)), eins = (a, b) => a != null && a === b;
  const E = erz[0] || null, P = pu[0] || null, ww = alle("speicher")[0] || null, hk = alle(...HEIZKOERPER), fb = alle("fbh_verteiler"), reihe = !!P && imRuecklauf(P);
  const beide = (e, seite) => { const z = P && seite === "v" ? [reihe ? (E ? x(E, "hvl") : null) : x(P, "hvl", "hvl_v"), x(P, "hrl", "hrl_v")] : E ? [x(E, "hvl"), x(E, "hrl")] : [null, null]; return eins(z[0], x(e, "hvl")) && eins(z[1], x(e, "hrl")); };
  return { erzeuger: E, wp: !!E && E.art === "waermepumpe", puffer: P, reihe, ww, wwVorne: !!ww && !!E && beide(ww, "e"), heizkoerper: hk.length, hkDa: hk.filter((e) => beide(e, "v")).length, verteiler: fb.length, fbDa: fb.filter((e) => beide(e, "v")).length, mischer: fb.filter((e) => (e.berechnet || {}).mischer).length, kreise: p.elemente.filter((e) => e.typ === "heizkreis").length, fbVorlauf: [...new Set(fb.map((e) => (e.berechnet || {}).vorlauf).filter(Boolean))].sort((a, b) => a - b),
    pufferDa: !!P && !!E && (reihe || eins(x(E, "hvl"), x(P, "hvl", "hvl_e"))) && eins(x(E, "hrl"), x(P, "hrl", "hrl_e")), gefaess: alle("hz_mag").some((e) => N.hrl.netz.kanten.length && x(e, "hrl") != null && [E && x(E, "hrl"), P && x(P, "hrl", "hrl_v")].includes(x(e, "hrl"))),
    umschalt: alle("hz_umschalt").some((e) => liegt(e, "hvl")), pumpe: alle("hz_pumpe").some((e) => liegt(e, "hvl") || liegt(e, "hrl")), mehr: erz.length > 1 || pu.length > 1, fehler: kettePruefen(p) };
}
