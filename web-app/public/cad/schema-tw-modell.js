// =====================================================================
//  TGA-CAD – Strangschema Trinkwasser: Daten, Ableitung aus dem Grundriss, Bearbeiten, Berechnen
//  Läuft im Browser und in den Tests. Beschreibung: web-app/CAD.md („Schema Trinkwasser“)
//
//  Das Schema behält das echte Leitungsnetz, je Medium (twk kalt, tww warm, twz Zirkulation) als Baum von der Quelle nach außen:
//    knoten       { id, m, geschoss, z, g?: Gegenstand, s?: Strang, q?: "ja" | "fehlt" }      q = hier beginnt das Netz
//    strecken     { id, m, von, nach, laenge, rohr?, dnFest?, einbau:[Arten aus EINBAU_TW], els:[Ids im Grundriss], angenommen? }
//    verbindungen { warm, zirk }                                                              hier geht Warmwasser in die Zirkulation
//  Dazu die Reihenfolge auf dem Blatt:
//    gegenstaende { id, art, geschoss, an: Strang | null, seite:"l"|"r", el?, name?, raum?, einheit?, werte:{ vr_k, vr_w }, ohneScheiben?, ohne?:[Medien], nach?: Strang }
//                 auch Hausanschluss, Speicher und Durchlauferhitzer; an = null: direkt an der Verteilung (steht links oder hinter dem Strang nach)
//    straenge     { id, name, namen:{ twk, tww, twz }, els }                                  kalt, warm und Zirkulation nebeneinander
// =====================================================================
import { KATALOG } from "./katalog.js";
import { geschosseSortiert, neueId, abstand, lot, punktZ, rund } from "./modell.js";
import { trinkwasserAusNetz, trinkwasserLoesen, trinkwasserVorgaben, einstellung, wertVon } from "./rechnen/netz-cad.js";
import { zirkulationRechnen } from "./rechnen/zirkulation.js";
import { WERTE_STANDARD } from "./rechnen/werte.js";
import { zahl } from "./rechnen/netz.js";

export const TW_VERSION = 1;
export const MEDIEN_TW = ["twk", "tww", "twz"];
export const MEDIUM_NAME = { twk: "Kaltwasser", tww: "Warmwasser", twz: "Zirkulation" };
const KURZ_M = { twk: "TWK", tww: "TWW", twz: "TWZ" };
export const EINBAU_TW = Object.fromEntries(Object.values(KATALOG).filter((k) => k.inLeitung && k.gruppe === "trinkwasser").map((k) => [k.art, k.name]));
// Angenommene Längen in m, solange keine aus dem Grundriss kommen
const ANNAHME = { strang: 4, gegenstand: 1.5, stich: 0.5 };
const FELD = { twk: "vr_k", tww: "vr_w" };

const kat = (art) => KATALOG[art] || { werte: {}, anschluesse: [] };
export const istErwaermer = (art) => art === "speicher" || art === "durchlauferhitzer";
const hat = (art, m) => kat(art).anschluesse.some((a) => a.medium === m);
export const mitScheibe = (g, m) => !g.ohneScheiben && kat(g.art).anschluesse.some((a) => a.medium === m && a.scheibe);
// Was sich im Schema setzen lässt: Entnahmestellen und Durchlauferhitzer
export const twArten = () => Object.values(KATALOG).filter((k) => k.art === "durchlauferhitzer" || (k.werte.vr_k > 0 && hat(k.art, "twk")));
export const nameVon = (g) => g.name || kat(g.art).name || "Gegenstand";
const id = () => neueId("w");
const klon = (x) => JSON.parse(JSON.stringify(x));
const kn = (s, i) => s.knoten.find((k) => k.id === i);
export const hinein = (s, k) => s.strecken.find((e) => e.nach === k);
export const hinaus = (s, k) => s.strecken.filter((e) => e.von === k);
export const steigt = (s, e) => kn(s, e.von).geschoss !== kn(s, e.nach).geschoss;
export const gegenstandVon = (s, i) => s.gegenstaende.find((g) => g.id === i) || null;
export const strangVon = (s, i) => s.straenge.find((b) => b.id === i) || null;
export const streckeVon = (s, i) => s.strecken.find((e) => e.id === i) || null;
export const knotenVon = (s, g, m) => s.knoten.find((k) => k.g === g.id && k.m === m);
const geschossVon = (s, i) => s.geschosse.find((g) => g.id === i);

function leer(projekt, mehr) {
  return { version: TW_VERSION, quelle: "frei", titel: "Strangschema Trinkwasser", geschosse: geschosseSortiert(projekt).map(({ id, name, kurz, z, hoehe }) => ({ id, name, kurz, z, hoehe })),
    gegenstaende: [], straenge: [], knoten: [], strecken: [], verbindungen: [], ...mehr };
}

// Gespeichertes Schema prüfen. Unbrauchbares wird zu null, dann beginnt das Fenster von vorn.
export function twLesen(roh) {
  if (!roh || roh.version !== TW_VERSION || !["geschosse", "gegenstaende", "straenge", "knoten", "strecken", "verbindungen"].every((k) => Array.isArray(roh[k])) || !roh.geschosse.length) return null;
  const s = klon(roh), da = new Set(s.knoten.map((k) => k.id)), ge = new Set(s.geschosse.map((g) => g.id)), geg = new Set(s.gegenstaende.map((g) => g.id)), st = new Set(s.straenge.map((b) => b.id));
  const gut = s.knoten.every((k) => ge.has(k.geschoss) && MEDIEN_TW.includes(k.m) && (!k.g || geg.has(k.g)) && (!k.s || st.has(k.s))) && s.strecken.every((e) => da.has(e.von) && da.has(e.nach))
    && s.gegenstaende.every((g) => KATALOG[g.art] && ge.has(g.geschoss) && (!g.an || st.has(g.an))) && s.verbindungen.every((v) => da.has(v.warm) && da.has(v.zirk));
  if (!gut) return null;
  for (const e of s.strecken) { e.einbau = (e.einbau || []).filter((a) => EINBAU_TW[a]); e.els = e.els || []; }
  return s;
}

// =====================================================================
//  Aus dem Grundriss
// =====================================================================
const istTrinkwasser = (e) => (e.typ === "gegenstand" && (kat(e.art).gruppe === "trinkwasser" || kat(e.art).anschluesse.some((a) => MEDIEN_TW.includes(a.medium)))) || MEDIEN_TW.includes(e.medium);
// Ändert sich dieser Stempel, ist das Schema nicht mehr aktuell
export function twStempel(p) {
  const t = JSON.stringify([p.geschosse.map((g) => [g.id, g.name, g.kurz, g.z, g.hoehe]), p.elemente.filter(istTrinkwasser)
    .map((e) => [e.id, e.geschoss, e.medium, e.punkte, e.p, e.drehung, e.spiegel, e.art, e.strang, e.pfeil, e.rohrart, e.dnFest ? e.dn : 0, e.ohneScheiben, e.name, e.werte && [e.werte.vr_k, e.werte.vr_w, e.werte.einheit]])]);
  let h = 5381; for (let i = 0; i < t.length; i++) h = ((h * 33) ^ t.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

// Liefert { schema, hinweise:[{ stufe, text, els }] }; schema = null, wenn es nichts zu zeigen gibt
export function twAusProjekt(p, W = WERTE_STANDARD) {
  const N = trinkwasserAusNetz(p, W, true), s = leer(p, { quelle: "grundriss", stempel: twStempel(p) }), el = new Map(p.elemente.map((e) => [e.id, e]));
  const hinweise = N.meldungen.map((m) => ({ stufe: m.stufe, text: m.text, els: m.el ? [m.el] : [] }));
  const gVon = new Map(), strangRoh = new Map(); let ring = false;
  const gegenstand = (e, k) => {
    if (gVon.has(e.id)) return gVon.get(e.id);
    const w = istErwaermer(e.art) || e.art === "hausanschluss" ? {} : { vr_k: wertVon(e, "vr_k", W), vr_w: wertVon(e, "vr_w", W) };
    const g = { id: id(), art: e.art, geschoss: e.geschoss, an: null, seite: "r", el: e.id, werte: w, ...(e.name ? { name: e.name } : {}), ...(e.ohneScheiben ? { ohneScheiben: true } : {}) };
    if (k && k.einheit) g.einheit = k.einheit; const raum = k && /\(([^()]*)\)$/.exec(k.name || ""); if (raum) g.raum = raum[1];
    gVon.set(e.id, g); s.gegenstaende.push(g); return g;
  };
  // Einbauteile, die in der Zeichnung auf einer Leitung sitzen
  const sitzt = [];
  for (const e of p.elemente) if (e.typ === "gegenstand" && EINBAU_TW[e.art]) {
    let best = null;
    for (const l of p.elemente) if (l.typ === "leitung" && l.geschoss === e.geschoss && MEDIEN_TW.includes(l.medium)) {
      let weit = 0;
      for (let i = 1; i < l.punkte.length; i++) {
        const a = l.punkte[i - 1], b = l.punkte[i], q = lot(a, b, e.p), len = Math.hypot(abstand(a, b), punktZ(l, b) - punktZ(l, a));
        if (q.d < 0.1 && (!best || q.d < best.d)) best = { d: q.d, el: l.id, st: weit + q.t * len, art: e.art }; weit += len;
      }
    }
    if (best) sitzt.push(best); else hinweise.push({ stufe: "warnung", text: `${kat(e.art).name} sitzt auf keiner Trinkwasserleitung und fehlt deshalb im Schema.`, els: [e.id] });
  }
  const einbauAuf = (elId, s0, s1) => sitzt.filter((x) => x.el === elId && x.st >= s0 - 0.01 && x.st <= s1 + 0.01 && !x.weg).sort((a, b) => a.st - b.st).map((x) => { x.weg = true; return x.art; });

  // Ein Netz übernehmen und von der Wurzel nach außen ausrichten
  const teilnetz = (A, m, nz, rohKante) => {
    const nid = (i) => m + "|" + i, nb = new Map(), info = new Map(nz.knoten.map((k) => [k.id, k]));
    for (const st of nz.strecken) for (const [a, b] of [[st.a, st.b], [st.b, st.a]]) { if (!nb.has(a)) nb.set(a, []); nb.get(a).push([st, b]); }
    const roh = (i) => A.kn.get(i) || N.Z.A.kn.get(i.replace(/^z\|/, ""));
    let wurzel = nz.wurzel; const fehlt = !!nz.ohneQuelle || !A.an(roh(wurzel)).some((a) => kat(a.e.art).quelle === m || (m === "twz" && a.e.art === "speicher"));
    if (!wurzel) { const l = [...nb.keys()].map(roh).sort((a, b) => a.p[2] - b.p[2]); wurzel = (l.find((k) => A.n.offen.includes(k.id) && k.p[2] < l[0].p[2] + 1.5) || l.find((k) => k.art === "strang") || l[0]).id; }
    const setze = (i) => {
      const k = roh(i), o = { id: nid(i), m, geschoss: k.geschoss, z: rund(k.p[2], 3) };
      for (const a of i.startsWith("z|") ? [] : A.an(k)) if (a.m === m) o.g = gegenstand(a.e, info.get(i)).id;
      const st = k.an.map((a) => el.get(a.el)).filter((e) => e && e.typ === "strang" && e.medium === m);
      if (st.length && !i.startsWith("z|")) { const n = m + "|" + (st[0].strang || "?"); if (!strangRoh.has(n)) strangRoh.set(n, { m, name: st[0].strang || KURZ_M[m], orte: [], els: [], knoten: [] }); const x = strangRoh.get(n); x.orte.push([k.geschoss, st[0].p]); x.els.push(...st.map((e) => e.id)); x.knoten.push(o); }
      if (i === wurzel) o.q = fehlt ? "fehlt" : "ja";
      s.knoten.push(o);
    };
    const fertig = new Set([wurzel]), genutzt = new Set(), reihe = [wurzel]; setze(wurzel);
    while (reihe.length) {
      const a = reihe.shift();
      for (const [st, b] of nb.get(a) || []) {
        if (genutzt.has(st.id)) continue; genutzt.add(st.id);
        if (fertig.has(b)) { ring = true; continue; }
        fertig.add(b); reihe.push(b); setze(b);
        const k = rohKante(st), dreh = st.a !== a, e = el.get(k.el), ein = einbauAuf(k.el, k.s0, k.s1); if (dreh) ein.reverse();
        s.strecken.push({ id: id(), m, von: nid(a), nach: nid(b), laenge: rund(st.laenge, 3), rohr: st.rohr, ...(e && e.typ === "leitung" && e.dnFest ? { dnFest: st.fest ? st.fest.dn : e.dn } : {}), einbau: ein, els: k.el ? [k.el] : [] });
      }
    }
  };
  const zw = N.zirk && N.zirk.warm;
  for (const nz of N.kalt) teilnetz(N.K, "twk", nz, (st) => N.K.kante.get(st.id));
  for (const nz of N.warm) {
    const mitZ = zw && zw.wurzel === nz.wurzel, fest = new Map(nz.strecken.map((st) => [st.id, st]));
    teilnetz(N.H, "tww", mitZ ? { ...nz, strecken: zw.strecken.map((st) => ({ ...st, fest: (fest.get(st.kante) || {}).fest })) } : nz, (st) => (mitZ ? { el: st.el, s0: st.s0, s1: st.s1 } : N.H.kante.get(st.id)));
  }
  if (N.zirk) { teilnetz(N.Z.A, "twz", N.zirk.zirkulation, (st) => N.Z.A.kante.get(st.id)); const da = new Set(s.knoten.map((k) => k.id)); s.verbindungen = N.zirk.verbindungen.map((v) => ({ warm: "tww|" + v.warm, zirk: "twz|" + v.zirkulation })).filter((v) => da.has(v.warm) && da.has(v.zirk)); }
  if (ring) hinweise.push({ stufe: "warnung", text: "Leitungen bilden einen Ring. Im Schema ist er an einer Stelle aufgetrennt.", els: [] });

  // Kalt-, Warm- und Zirkulationsstrang nebeneinander gehören zusammen
  for (const m of MEDIEN_TW) for (const r of [...strangRoh.values()].filter((x) => x.m === m)) {
    const weit = (b) => Math.min(...b.orte.flatMap(([g, q]) => r.orte.filter((o) => o[0] === g).map((o) => abstand(o[1], q))), Infinity);
    let b = s.straenge.filter((x) => !x.namen[m] && weit(x) < 1.5).sort((x, y) => weit(x) - weit(y))[0];
    if (!b) { b = { id: id(), name: "", namen: {}, els: [], orte: [] }; s.straenge.push(b); }
    b.namen[m] = r.name; b.els.push(...r.els); b.orte.push(...r.orte); for (const k of r.knoten) k.s = b.id;
  }
  const lose = saubern(s); if (lose) hinweise.push({ stufe: "warnung", text: `${lose} ${lose === 1 ? "Leitungsende hängt" : "Leitungsenden hängen"} im Grundriss frei und ${lose === 1 ? "fehlt" : "fehlen"} im Schema.`, els: [] });
  ordnen(s, el);
  s.straenge.forEach((b, i) => { b.name = "Strang " + (i + 1); delete b.orte; });
  if (!s.gegenstaende.some((g) => g.art !== "hausanschluss" && g.art !== "speicher")) return { schema: null, hinweise };
  for (const g of s.gegenstaende) { const o = MEDIEN_TW.slice(0, 2).filter((m) => braucht(g, m) && !knotenVon(s, g, m)); if (o.length) g.ohne = o; }
  s.meldungen = hinweise;
  return { schema: s, hinweise };
}
const braucht = (g, m) => (istErwaermer(g.art) ? m === "twk" : g.art !== "hausanschluss" && hat(g.art, m) && (g.werte[FELD[m]] ?? 0) > 0);

// Reihenfolge und Seite auf dem Blatt aus dem Netz ableiten: erst, was näher an der Quelle hängt
function ordnen(s, el) {
  const folge = [], strangFolge = [], heim = new Map(), nachher = new Map(), kinder = (k) => hinaus(s, k.id).map((e) => kn(s, e.nach));
  const blaetter = new Map(), zaehl = (k) => { if (!blaetter.has(k.id)) { blaetter.set(k.id, 0); blaetter.set(k.id, (k.g ? 1 : 0) + (k.s ? 3 : 0) + kinder(k).reduce((a, x) => a + zaehl(x), 0)); } return blaetter.get(k.id); };
  const lauf = (k, wo) => {
    if (k.s) { wo = { s: k.s, x: el ? ortVon(s, k, el) : 0 }; if (!strangFolge.includes(k.s)) strangFolge.push(k.s); }
    if (k.g && !folge.includes(k.g)) { folge.push(k.g); heim.set(k.g, wo ? { ...wo, ast: wo.ast || k.id } : null); if (!wo && strangFolge.length) nachher.set(k.g, strangFolge[strangFolge.length - 1]); }
    for (const x of kinder(k).sort((a, b) => zaehl(a) - zaehl(b))) lauf(x, x.geschoss !== k.geschoss ? null : wo && k.s ? { ...wo, ast: x.id } : wo);
  };
  for (const m of MEDIEN_TW) for (const k of s.knoten.filter((x) => x.m === m && x.q).sort((a, b) => (a.q === "ja" ? 0 : 1) - (b.q === "ja" ? 0 : 1) || zaehl(b) - zaehl(a))) lauf(k, null);
  const nr = (l, i) => { const n = l.indexOf(i); return n < 0 ? 1e6 : n; };
  s.straenge.sort((a, b) => nr(strangFolge, a.id) - nr(strangFolge, b.id));
  // Alles an einem Ast steht auf einer Seite, dort, wo es im Grundriss liegt
  const ast = new Map();
  for (const g of s.gegenstaende) { const h = heim.get(g.id); if (!h) { if (nachher.has(g.id) && g.art !== "speicher" && g.art !== "hausanschluss") g.nach = nachher.get(g.id); continue; } g.an = h.s; const k = h.ast; if (!ast.has(k)) ast.set(k, { l: [], x: h.x }); ast.get(k).l.push(g); }
  for (const { l, x } of ast.values()) { const m = l.reduce((a, g) => a + ((el && el.get(g.el) || { p: [x + 1] }).p[0]), 0) / l.length; for (const g of l) g.seite = m < x ? "l" : "r"; }
  const rang = (g) => (g.art === "hausanschluss" ? 0 : g.art === "speicher" ? 1 : g.art === "durchlauferhitzer" ? 2 : 3);
  s.gegenstaende.sort((a, b) => rang(a) - rang(b) || nr(folge, a.id) - nr(folge, b.id));
}
const ortVon = (s, k, el) => { const b = strangVon(s, k.s), e = b.els.map((i) => el.get(i)).find((x) => x && x.medium === k.m && x.geschoss === k.geschoss); return e ? e.p[0] : 0; };

// Tote Enden entfernen und Knoten ohne Bedeutung auflösen. Liefert die Zahl der toten Enden.
function saubern(s) {
  let tot = 0;
  for (let weiter = true; weiter;) {
    weiter = false;
    s.verbindungen = s.verbindungen.filter((v) => kn(s, v.warm) && kn(s, v.zirk));
    for (const k of [...s.knoten]) {
      const ein = hinein(s, k.id), ab = hinaus(s, k.id), v = s.verbindungen.some((x) => x.warm === k.id || x.zirk === k.id);
      if (k.g || k.q || v) continue;
      if (!ab.length) { // ein Strang behält seinen Fuß, auch wenn noch nichts daran hängt
        if (k.s && k.m !== "twz" && !(ein && steigt(s, ein)) && !s.knoten.some((x) => x !== k && x.s === k.s && x.m === k.m)) continue;
        if (!k.s) tot++;
        s.strecken = s.strecken.filter((e) => e !== ein); s.knoten = s.knoten.filter((x) => x !== k); weiter = true; continue;
      }
      if (!ein || ab.length !== 1 || (k.s && !(steigt(s, ein) && steigt(s, ab[0])))) continue;
      const b = ab[0]; if (ein.rohr !== b.rohr || ein.dnFest !== b.dnFest) continue;
      Object.assign(ein, { nach: b.nach, laenge: rund(ein.laenge + b.laenge, 3), einbau: [...ein.einbau, ...b.einbau], els: [...new Set([...ein.els, ...b.els])], ...(ein.angenommen || b.angenommen ? { angenommen: true } : {}) });
      s.strecken = s.strecken.filter((e) => e !== b); s.knoten = s.knoten.filter((x) => x !== k); weiter = true;
    }
  }
  const da = new Set(s.knoten.map((k) => k.s + "|" + k.m));
  for (const b of s.straenge) for (const m of MEDIEN_TW) if (b.namen[m] && !da.has(b.id + "|" + m)) delete b.namen[m];
  s.straenge = s.straenge.filter((b) => Object.keys(b.namen).length);
  for (const g of s.gegenstaende) { if (g.an && !strangVon(s, g.an)) g.an = null; if (g.nach && !strangVon(s, g.nach)) delete g.nach; }
  return tot;
}

// =====================================================================
//  Berechnen: gleicher Kern wie im Grundriss (rechnen/netz-cad.js)
// =====================================================================
// Liefert { strecken: { id → Ergebnis }, meldungen:[{ stufe, text, ziel? }], stellen, kritisch, pumpe, druck, druckAngenommen }
export function twRechnen(s, p, W = WERTE_STANDARD) {
  const opt = trinkwasserVorgaben(p, W), reihe = (r) => (W.rohre[r] || W.rohre[opt.rohr] || W.rohre[W.trinkwasser.rohr] || W.rohre.verbund).reihe;
  const fest = (e) => { if (!e.dnFest) return null; const r = reihe(e.rohr).find((x) => x[0] === e.dnFest); return { dn: e.dnFest, name: r ? r[1] : "DN " + e.dnFest, di: r ? r[2] : e.dnFest }; };
  const strecke = (e) => ({ id: e.id, kante: e.id, a: e.von, b: e.nach, laenge: e.laenge || 0, rohr: e.rohr || opt.rohr || undefined, fest: fest(e), senkrecht: steigt(s, e) });
  const netzAb = (w) => { const k = [], st = [], l = [w]; while (l.length) { const x = l.pop(); k.push(x); for (const e of hinaus(s, x.id)) { st.push(e); l.push(kn(s, e.nach)); } } return { wurzel: w.id, k, st }; };
  const wurzeln = (m) => s.knoten.filter((k) => k.m === m && k.q === "ja" || (k.m === m && k.q === "fehlt" && hinaus(s, k.id).length));
  const bauen = (w) => { const n = netzAb(w); return { wurzel: w.id, strecken: n.st.map(strecke), knoten: n.k.map((k) => {
    const g = k.g && gegenstandVon(s, k.g); if (!g || (k.q && !(g.werte || {})[FELD[k.m]])) return { id: k.id, z: k.z };
    if (istErwaermer(g.art)) return { id: k.id, z: k.z, speicher: k.m === "twk" ? g.id : undefined };
    const T = W.gegenstaende[g.art] || {};
    return { id: k.id, z: k.z, name: nameVon(g) + (g.raum ? ` (${g.raum})` : ""), vr: zahl(g.werte[FELD[k.m]]) || undefined, p: T.p, dauer: !!T.dauer, gruppe: T.gruppe, einheit: g.einheit || [g.an, g.geschoss, g.seite].join("|") };
  }) }; };
  const kalt = wurzeln("twk").map(bauen), warmW = wurzeln("tww"), warm = warmW.map((w) => { const g = w.g && gegenstandVon(s, w.g); return { ...bauen(w), speicher: g ? g.id : null, dp_geraet: g && g.art === "durchlauferhitzer" ? W.trinkwasser.dp_durchlauferhitzer : undefined }; });
  const zw = s.knoten.find((k) => k.m === "twz" && k.q); let zirk = null;
  if (zw && s.verbindungen.length && warm.length) {
    const i = Math.max(0, warm.findIndex((w) => w.knoten.some((k) => k.id === s.verbindungen[0].warm))), z = netzAb(zw);
    const N = { warm: { wurzel: warm[i].wurzel, knoten: warm[i].knoten.map((k) => ({ id: k.id })), strecken: warm[i].strecken.map((x) => ({ ...x })) }, zirkulation: { wurzel: zw.id, knoten: z.k.map((k) => ({ id: k.id })), strecken: z.st.map(strecke) }, verbindungen: s.verbindungen.map((v) => ({ warm: v.warm, zirkulation: v.zirk })) };
    const um = new Map(zirkulationRechnen(N, opt).zirkuliert.map((x) => [x.id, x.laenge])); for (const x of warm[i].strecken) x.umlauf = um.get(x.id) || 0;
    zirk = N;
  }
  const r = trinkwasserLoesen({ kalt: kalt.filter((n) => n.strecken.length), warm: warm.filter((n) => n.strecken.length), zirk }, opt);
  const ziel = (m) => { const k = m.knoten && kn(s, m.knoten); return m.strecke || (k && (k.g || k.s)) || undefined; };
  // Viele gleiche Warnungen zu langen Warmwasserwegen werden eine
  const lang = r.meldungen.filter((m) => /eine Zirkulation nötig/.test(m.text)), rest = r.meldungen.filter((m) => !lang.includes(m) && !/Am Ende dieser Leitung/.test(m.text)).map((m) => ({ stufe: m.stufe, text: m.text, ziel: ziel(m) }));
  if (lang.length === 1) rest.push({ stufe: "warnung", text: lang[0].text, ziel: ziel(lang[0]) });
  else if (lang.length) rest.push({ stufe: "warnung", text: `${lang.length} Entnahmestellen haben mehr als ${W.trinkwasser.liter_warm_max} l Wasser in der Warmwasserleitung. Dafür ist eine Zirkulation nötig.`, ziel: ziel(lang[0]) });
  return { strecken: { ...r.twk, ...r.tww, ...r.twz }, meldungen: rest, stellen: r.stellen, kritisch: r.kritisch, pumpe: r.zirkulation && r.zirkulation.pumpe, druck: zahl(opt.versorgungsdruck) ?? W.trinkwasser.versorgungsdruck, druckAngenommen: zahl(einstellung(p).versorgungsdruck) == null };
}

// Was am Schema selbst fehlt: [{ stufe, text, ziel? }]
export function twPruefen(s) {
  const l = [], zapf = s.gegenstaende.filter((g) => FELD.twk in (g.werte || {}));
  for (const k of s.knoten) if (k.q === "fehlt") l.push({ stufe: "fehler", text: k.m === "twk" ? "Der Hausanschluss fehlt." : k.m === "tww" ? "Diesem Warmwassernetz fehlt der Speicher oder Durchlauferhitzer." : "Die Zirkulation hängt nicht am Speicher.", ziel: k.s || (hinaus(s, k.id)[0] || {}).id });
  for (const m of ["twk", "tww"]) { const o = zapf.filter((g) => braucht(g, m) && !knotenVon(s, g, m)); if (o.length) l.push({ stufe: "fehler", text: `Ohne ${MEDIUM_NAME[m]}: ${aufzaehlen(o)}.`, ziel: o[0].id }); }
  if (s.strecken.some((e) => e.angenommen)) l.push({ stufe: "info", text: "Längen neuer Leitungen sind angenommen. Bitte an der Leitung eintragen, sie zählen für den Druck." });
  return l;
}
const aufzaehlen = (l) => { const n = new Map(); for (const g of l) n.set(nameVon(g), (n.get(nameVon(g)) || 0) + 1); return [...n].map(([t, k]) => (k > 1 ? `${k} × ${t}` : t)).join(", "); };

// =====================================================================
//  Bearbeiten
// =====================================================================
export const quelleVon = (s, m) => s.knoten.find((k) => k.m === m && k.q === "ja" && k.g && (m === "twk" ? gegenstandVon(s, k.g).art === "hausanschluss" : gegenstandVon(s, k.g).art === "speicher")) || null;
const neuerKnoten = (s, m, geschoss, mehr) => { const k = { id: id(), m, geschoss, z: (geschossVon(s, geschoss) || { z: 0 }).z + 1, ...mehr }; s.knoten.push(k); return k; };
const neueStrecke = (s, von, nach, laenge) => { const e = { id: id(), m: von.m, von: von.id, nach: nach.id, laenge: rund(laenge, 2), einbau: [], els: [], angenommen: true }; s.strecken.push(e); return e; };
// Leitung teilen: Was vorher galt, bleibt am Stück zur Quelle hin
function teilen(s, e, laenge = ANNAHME.stich) { const k = neuerKnoten(s, e.m, kn(s, e.von).geschoss), ziel = kn(s, e.nach); e.nach = k.id; const b = neueStrecke(s, k, ziel, laenge); if (e.rohr) b.rohr = e.rohr; if (e.dnFest) b.dnFest = e.dnFest; return k; }
// Neues Ende in die Reihe hängen. reihe = Knoten in der Reihenfolge auf dem Blatt, darin steht neu.
function einreihen(s, start, reihe, neu, laenge) {
  const i = reihe.indexOf(neu), dran = (k) => k && k !== start && hinein(s, k.id), vor = reihe.slice(0, i).reverse().find(dran), nach = reihe.slice(i + 1).find(dran);
  let e = null;
  if (vor) {
    // Geht es hinter dem Vorgänger schon weiter, kommt der Neue dort dazwischen, sonst zweigt er vor dem Vorgänger ab
    const innen = new Set(reihe.slice(0, i).map((k) => k.id)), nachAussen = (x) => !steigt(s, x) && !innen.has(x.nach) && hinaus(s, x.nach).filter((y) => !steigt(s, y)).every(nachAussen);
    const p = hinein(s, vor.id), hinter = hinaus(s, vor.id).find((x) => !steigt(s, x)), neben = p.von !== start.id && hinaus(s, p.von).find((x) => x !== p && nachAussen(x));
    e = hinter || neben || p;
    if (vor.s && !hinter) { neueStrecke(s, vor, neu, laenge); return; }
  } else if (nach) { e = hinein(s, nach.id); while (e.von !== start.id && hinein(s, e.von)) e = hinein(s, e.von); }
  neueStrecke(s, e ? teilen(s, e) : start, neu, laenge);
}
// Knoten eines Strangs in einem Geschoss, bei Bedarf wird der Strang dorthin verlängert
function strangKnoten(s, b, m, geschoss) {
  const da = s.knoten.filter((k) => k.s === b.id && k.m === m), hier = da.find((k) => k.geschoss === geschoss); if (hier) return hier;
  if (!da.length) return null;
  const z = (i) => geschossVon(s, i).z, neu = neuerKnoten(s, m, geschoss, { s: b.id });
  const zwischen = s.strecken.find((e) => { const a = kn(s, e.von), c = kn(s, e.nach); return a.s === b.id && c.s === b.id && e.m === m && (z(a.geschoss) - z(geschoss)) * (z(c.geschoss) - z(geschoss)) < 0; });
  if (zwischen) {
    const ziel = kn(s, zwischen.nach), ganz = Math.abs(z(ziel.geschoss) - z(kn(s, zwischen.von).geschoss)) || 1, teil = Math.abs(z(ziel.geschoss) - z(geschoss)) / ganz, l = zwischen.laenge;
    zwischen.nach = neu.id; zwischen.laenge = rund(l * (1 - teil), 2); const n = neueStrecke(s, neu, ziel, l * teil); Object.assign(n, { rohr: zwischen.rohr, dnFest: zwischen.dnFest, els: [...zwischen.els] }); if (!zwischen.angenommen) delete n.angenommen;
  } else { const nah = da.reduce((x, y) => (Math.abs(z(y.geschoss) - z(geschoss)) < Math.abs(z(x.geschoss) - z(geschoss)) ? y : x)); neueStrecke(s, nah, neu, Math.abs(z(nah.geschoss) - z(geschoss))); }
  return neu;
}
const gruppe = (s, g) => s.gegenstaende.filter((x) => x.an === g.an && x.geschoss === g.geschoss && (g.an ? x.seite === g.seite : x.nach === g.nach));
export const direkte = (s, geschoss, nach) => s.gegenstaende.filter((x) => !x.an && x.geschoss === geschoss && (x.nach || undefined) === nach);
// Verteilung im Geschoss der Quelle: erst die Gegenstände direkt daran, dann die Stränge
const verteilung = (s, m, geschoss) => [...direkte(s, geschoss).map((x) => knotenVon(s, x, m)), ...s.straenge.flatMap((b) => [s.knoten.find((k) => k.s === b.id && k.m === m && k.geschoss === geschoss), ...direkte(s, geschoss, b.id).map((x) => knotenVon(s, x, m))])].filter(Boolean);
function strangMedium(s, b, m) {
  if (b.namen[m]) return true;
  const q = quelleVon(s, m); if (!q) return false;
  // Name wie die Nachbarn: „TWK 1“ bekommt „TWZ 1“, „Kalt 1“ bekommt „Zirk 1“
  const eigen = Object.values(b.namen)[0], kurz = eigen && !/^TW/i.test(eigen) ? { twk: "Kalt", tww: "Warm", twz: "Zirk" }[m] : KURZ_M[m], nr = eigen && /\d+$/.exec(eigen);
  const frei = (x) => !s.straenge.some((y) => y.namen[m] === `${kurz} ${x}`); let n = 1; while (!frei(n)) n++;
  b.namen[m] = `${kurz} ${nr && frei(nr[0]) ? nr[0] : n}`;
  const k = neuerKnoten(s, m, q.geschoss, { s: b.id }); einreihen(s, q, verteilung(s, m, q.geschoss), k, ANNAHME.strang);
  return true;
}
// Gegenstand an alles anschließen, was er braucht und was erreichbar ist
function anschliessen(s, g) {
  const b = g.an && strangVon(s, g.an);
  for (const m of ["twk", "tww"]) {
    if (!braucht(g, m) || knotenVon(s, g, m) || (g.ohne || []).includes(m)) continue;
    const dle = m === "tww" && gruppe(s, g).find((x) => x.art === "durchlauferhitzer");
    let start = null;
    if (dle) start = knotenVon(s, dle, "tww"); else if (b) { if (strangMedium(s, b, m)) start = strangKnoten(s, b, m, g.geschoss); } else { const q = quelleVon(s, m); if (q && q.geschoss === g.geschoss) start = q; }
    if (!start) continue;
    const neu = neuerKnoten(s, m, g.geschoss, { g: g.id }), reihe = g.an ? gruppe(s, g).map((x) => knotenVon(s, x, m)).filter(Boolean) : verteilung(s, m, g.geschoss);
    einreihen(s, start, reihe, neu, ANNAHME.gegenstand);
  }
  if (g.art === "durchlauferhitzer" && !knotenVon(s, g, "tww")) { neuerKnoten(s, "tww", g.geschoss, { g: g.id, q: "ja" }); for (const x of gruppe(s, g)) if (x !== g) anschliessen(s, x); }
}
// Zirkulation endet dort, wo der Warmwasserstrang aufhört. Selbst angelegte ziehen nach, die aus dem Grundriss bleiben.
export function zirkulationSetzen(s, strangId, an) {
  const b = strangVon(s, strangId), weg = () => { const z = new Set(s.knoten.filter((k) => k.s === b.id && k.m === "twz").map((k) => k.id)); s.verbindungen = s.verbindungen.filter((v) => !z.has(v.zirk) && !haengtAn(s, v.zirk, z)); saubern(s); };
  if (!an) return weg();
  const q = quelleVon(s, "tww"), sp = q && gegenstandVon(s, q.g); if (!sp) throw new Error("Für eine Zirkulation fehlt der Warmwasserspeicher.");
  const oben = s.knoten.filter((k) => k.s === b.id && k.m === "tww").sort((x, y) => geschossVon(s, y.geschoss).z - geschossVon(s, x.geschoss).z)[0];
  if (!oben || oben.geschoss === q.geschoss) throw new Error("Der Warmwasserstrang geht noch in kein anderes Geschoss. Setze dort zuerst einen Gegenstand.");
  if (b.namen.twz) weg();
  if (!knotenVon(s, sp, "twz")) neuerKnoten(s, "twz", sp.geschoss, { g: sp.id, q: "ja" });
  strangMedium(s, b, "twz"); const k = strangKnoten(s, b, "twz", oben.geschoss);
  s.verbindungen.push({ warm: oben.id, zirk: k.id });
}
const haengtAn = (s, k, menge) => { for (let e = hinein(s, k); e; e = hinein(s, e.von)) if (menge.has(e.von)) return true; return false; };
function zirkulationNachziehen(s) {
  // Pumpe und Armaturen am Speicher überstehen das Neuverlegen
  const erste = () => s.knoten.filter((k) => k.m === "twz" && k.q).flatMap((k) => hinaus(s, k.id))[0], teile = (erste() || {}).einbau || [];
  for (const b of s.straenge) {
    if (!b.namen.twz || !s.strecken.some((e) => e.angenommen && e.m === "twz" && kn(s, e.von).s === b.id && steigt(s, e))) continue;
    const name = b.namen.twz; zirkulationSetzen(s, b.id, false); // erst lösen, damit leere Enden des Warmwassers wegfallen
    try { zirkulationSetzen(s, b.id, true); b.namen.twz = name; } catch { /* oben kein Warmwasser mehr */ }
  }
  const e = erste(); if (e && !e.einbau.length) e.einbau = [...teile];
}

// Neues Schema ohne Grundriss: Hausanschluss im untersten Geschoss, dazu der Warmwasserspeicher
export function twNeu(projekt, opt = {}) {
  const s = leer(projekt), g0 = s.geschosse[0].id;
  const ha = { id: id(), art: "hausanschluss", geschoss: g0, an: null, seite: "r", werte: {} }; s.gegenstaende.push(ha); neuerKnoten(s, "twk", g0, { g: ha.id, q: "ja" });
  if (opt.speicher !== false) { const sp = { id: id(), art: "speicher", geschoss: g0, an: null, seite: "r", werte: {} }; s.gegenstaende.push(sp); neuerKnoten(s, "tww", g0, { g: sp.id, q: "ja" }); neuerKnoten(s, "twz", g0, { g: sp.id, q: "ja" }); anschliessen(s, sp); }
  return s;
}
export function twStrangSetzen(s, i = s.straenge.length) {
  const q = quelleVon(s, "twk"); if (!q) throw new Error("Der Hausanschluss fehlt. Bitte im Grundriss setzen und das Schema neu erzeugen.");
  let n = 1; while (s.straenge.some((b) => b.name === "Strang " + n)) n++;
  const b = { id: id(), name: "Strang " + n, namen: {}, els: [] }; s.straenge.splice(i, 0, b);
  strangMedium(s, b, "twk"); strangMedium(s, b, "tww");
  return b;
}
// ziel = { strang: Id | null, geschoss, seite, nach?, i }; i = Platz vom Strang nach außen
export function twSetzen(s, ziel, art, alt = null) {
  const q = quelleVon(s, "twk");
  if (!ziel.strang && !(q && q.geschoss === ziel.geschoss)) throw new Error(s.straenge.length ? "Bitte neben einen Strang klicken." : "Zuerst einen Strang setzen.");
  const w = kat(art).werte, g = { ...(alt || { id: id(), art, werte: istErwaermer(art) ? {} : { vr_k: w.vr_k || 0, vr_w: w.vr_w || 0 } }), geschoss: ziel.geschoss, an: ziel.strang || null, seite: ziel.seite || "r" };
  if (!g.an && ziel.nach) g.nach = ziel.nach; else delete g.nach;
  delete g.ohne; if (!alt || alt.geschoss !== g.geschoss || alt.an !== g.an) { delete g.einheit; if (alt) delete g.raum; }
  const l = gruppe(s, g), vor = l[ziel.i ?? l.length]; s.gegenstaende.splice(vor ? s.gegenstaende.indexOf(vor) : l.length ? s.gegenstaende.indexOf(l[l.length - 1]) + 1 : s.gegenstaende.length, 0, g);
  anschliessen(s, g); zirkulationNachziehen(s); saubern(s);
  return g;
}
export function twEntfernen(s, i) {
  const g = gegenstandVon(s, i), b = strangVon(s, i);
  if (g) {
    if (g.art === "hausanschluss" || g.art === "speicher") throw new Error(`${kat(g.art).name} gehört zum Schema und lässt sich hier nicht löschen.`);
    s.gegenstaende = s.gegenstaende.filter((x) => x !== g);
    for (const k of s.knoten.filter((x) => x.g === g.id)) { delete k.g; if (k.q) baumWeg(s, k); }
  } else if (b) {
    if (s.strecken.some((e) => kn(s, e.von).s === b.id && !steigt(s, e) && nachStrang(s, e, b.id))) throw new Error("An diesem Strang hängt ein weiterer Strang. Lösche zuerst den.");
    const weg = new Set(s.gegenstaende.filter((x) => x.an === b.id).map((x) => x.id)); s.gegenstaende = s.gegenstaende.filter((x) => !weg.has(x.id)); s.straenge = s.straenge.filter((x) => x !== b);
    for (const k of s.knoten) { if (k.s === b.id) delete k.s; if (k.g && weg.has(k.g)) { delete k.g; delete k.q; } }
    s.verbindungen = s.verbindungen.filter((v) => kn(s, v.zirk) && (kn(s, v.zirk).geschoss === undefined || ueberStrang(s, v)));
  }
  zirkulationNachziehen(s); saubern(s);
}
const nachStrang = (s, e, ausser) => { const k = kn(s, e.nach); return (k.s && k.s !== ausser) || hinaus(s, k.id).some((x) => !steigt(s, x) && nachStrang(s, x, ausser)); };
// Gibt es zum Anschluss der Zirkulation noch einen Strang auf dem Weg?
const ueberStrang = (s, v) => { for (let k = kn(s, v.zirk); k; ) { if (k.s) return true; const e = hinein(s, k.id); k = e && kn(s, e.von); } return kn(s, v.zirk).geschoss === (quelleVon(s, "tww") || {}).geschoss; };
// Durchlauferhitzer weg: Was daran hing, hat kein Warmwasser mehr
function baumWeg(s, k) { delete k.q; const l = [k]; while (l.length) { const x = l.pop(); for (const e of hinaus(s, x.id)) l.push(kn(s, e.nach)); s.strecken = s.strecken.filter((e) => e.von !== x.id && e.nach !== x.id); s.knoten = s.knoten.filter((q) => q !== x); } }
export function twVerschieben(s, i, ziel) {
  const g = gegenstandVon(s, i); if (g.art === "hausanschluss" || g.art === "speicher") throw new Error(`${kat(g.art).name} bleibt im Schema an seinem Platz.`);
  const l = gruppe(s, g), stand = l.indexOf(g), gleich = (ziel.strang || null) === g.an && ziel.geschoss === g.geschoss && (g.an ? (ziel.seite || "r") === g.seite : ziel.nach === g.nach);
  if (gleich && (ziel.i === stand || ziel.i === stand + 1)) return g;
  twEntfernen(s, i); return twSetzen(s, { ...ziel, i: gleich && ziel.i > stand ? ziel.i - 1 : ziel.i }, g.art, g);
}
export function twStrangSchieben(s, i, platz) { // andere Stelle auf dem Blatt, das Netz bleibt
  const n = s.straenge.findIndex((b) => b.id === i), [b] = s.straenge.splice(n, 1); s.straenge.splice(platz > n ? platz - 1 : platz, 0, b);
}
export function nachholen(s, i, m) { const g = gegenstandVon(s, i); g.ohne = (g.ohne || []).filter((x) => x !== m); if (!g.ohne.length) delete g.ohne; anschliessen(s, g); if (!knotenVon(s, g, m)) throw new Error(m === "tww" ? "Hier gibt es kein Warmwasser. Setze einen Durchlauferhitzer in dieses Geschoss." : "Der Hausanschluss fehlt."); }
export function twArtAendern(s, i, art) {
  const g = gegenstandVon(s, i), l = gruppe(s, g), platz = l.indexOf(g), { name, ohneScheiben } = g, ziel = { strang: g.an, geschoss: g.geschoss, seite: g.seite, nach: g.nach, i: platz };
  twEntfernen(s, i); const n = twSetzen(s, ziel, art); if (name) n.name = name; if (ohneScheiben) n.ohneScheiben = true; if (g.einheit) n.einheit = g.einheit; if (g.raum) n.raum = g.raum;
  return n;
}
export function twGeschossKopieren(s, strangId, von, nach) {
  let n = 0;
  for (const z of nach) for (const g of s.gegenstaende.filter((x) => x.an === strangId && x.geschoss === von)) { const k = twSetzen(s, { strang: strangId, geschoss: z, seite: g.seite }, g.art); Object.assign(k, { werte: { ...g.werte }, ...(g.name ? { name: g.name } : {}), ...(g.ohneScheiben ? { ohneScheiben: true } : {}) }); n++; }
  return n;
}
export function twGeschossWeg(s, i) {
  if (s.gegenstaende.some((g) => g.geschoss === i && (g.art === "hausanschluss" || g.art === "speicher"))) throw new Error("Hier stehen Hausanschluss oder Speicher. Dieses Geschoss muss bleiben.");
  for (const g of s.gegenstaende.filter((x) => x.geschoss === i)) twEntfernen(s, g.id);
  // Endet hier nur noch die Zirkulation eines Strangs, rückt sie ein Geschoss tiefer (oder entfällt, wenn oben kein Warmwasser mehr ist)
  const zirk = s.straenge.filter((b) => b.namen.twz && s.knoten.some((k) => k.geschoss === i && k.s === b.id && k.m === "twz")).map((b) => [b.id, b.namen.twz]);
  for (const [b] of zirk) zirkulationSetzen(s, b, false);
  for (const [b, name] of zirk) if (strangVon(s, b) && !s.knoten.some((k) => k.geschoss === i)) try { zirkulationSetzen(s, b, true); strangVon(s, b).namen.twz = name; } catch { /* oben kein Warmwasser mehr: ohne Zirkulation weiter */ }
  if (s.knoten.some((k) => k.geschoss === i)) throw new Error("In diesem Geschoss verzweigen sich Leitungen. Lösche zuerst die Stränge.");
  s.geschosse = s.geschosse.filter((g) => g.id !== i);
}
// Übliche Armaturen dort ergänzen, wo noch keine sitzen. Liefert die Zahl der neuen.
export function armaturenErgaenzen(s) {
  let n = 0; const dazu = (e, arten) => { for (const a of arten) if (e && !e.einbau.includes(a)) { e.einbau.push(a); n++; } };
  for (const k of s.knoten.filter((x) => x.q === "ja")) for (const e of hinaus(s, k.id)) if (k.m === "twk") dazu(e, ["tw_absperr", "tw_rv", "tw_filter"]); else if (k.m === "twz") dazu(e, ["tw_absperr", "tw_pumpe", "tw_rv"]);
  for (const g of s.gegenstaende) if (g.art === "speicher") { const k = knotenVon(s, g, "twk"); if (k) dazu(hinein(s, k.id), ["tw_absperr", "tw_rv"]); }
  for (const e of s.strecken) { const a = kn(s, e.von); if (a.s && e.m !== "twz" && !steigt(s, e) && !nachStrang(s, e, a.s)) dazu(e, ["tw_absperr"]); }
  return n;
}
