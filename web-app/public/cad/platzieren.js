// =====================================================================
//  TGA-CAD – Gegenstände und Steigstränge automatisch platzieren (Rechenkern, ohne Oberfläche)
//  Raumname → passende Ausstattung (AUSSTATTUNG). Jeder Gegenstand steht mit dem Rücken an einer Raumkante.
//  Geprüft werden: passt in den Raum, überdeckt nichts, Tür und Türschwenk frei, Platz davor frei.
//  Bewertet werden: Nähe zum Strang, gemeinsame Installationswand, Ecke, Fenster.
//  Bewegungsflächen sind übliche Planungsmaße aus frei zugänglichen Quellen, nicht mit einer Norm abgeglichen.
// =====================================================================
import { MEDIEN, neuesElement, geschoss as geschossVon, geschosseSortiert, pfeilVorschlag, abstand, imUmriss, insWelt, mitte, flaeche, rund } from "./modell.js";
import { KATALOG } from "./katalog.js";

// Wort im Raumnamen oder in der Nutzung → Gegenstände. Reihenfolge = Reihenfolge beim Setzen (große zuerst).
// ["a", "b"] = a, wenn Platz ist, sonst b. Erster Treffer gilt.
export const AUSSTATTUNG = [
  { id: "wc", name: "WC", wort: /\b(g[aä]ste)?-?wc\b|toilette/i, art: ["wc", ["handwaschbecken"]] },
  { id: "bad", name: "Bad", wort: /bad|dusch/i, art: [["wanne", "dusche"], "wc", ["waschtisch", "handwaschbecken"], "badheizkoerper"] },
  { id: "kueche", name: "Küche", wort: /k(ü|ue)che|kochen/i, art: ["spuele", "geschirrspueler", "heizkoerper"] },
  { id: "hwr", name: "Hauswirtschaft", wort: /hauswirtschaft|hwr|waschk|waschr/i, art: ["waschmaschine", "ausguss"] },
  { id: "wohnraum", name: "Wohnraum", wort: /wohn|schlaf|kind|essen|b(ü|ue)ro|arbeit|g[aä]st|diele|zimmer/i, art: ["heizkoerper"] },
];
export const ausstattungFuer = (raum) => AUSSTATTUNG.find((a) => a.wort.test(raum.name || "")) || AUSSTATTUNG.find((a) => a.wort.test(raum.nutzung || "")) || null;

// seite = freier Platz links und rechts, vorn = freie Tiefe davor (Meter)
const PLATZ = { wc: [0.2, 0.55], waschtisch: [0.15, 0.55], doppelwaschtisch: [0.15, 0.55], handwaschbecken: [0.15, 0.45], dusche: [0, 0.5], wanne: [0, 0.5], bidet: [0.2, 0.55], urinal: [0.2, 0.5],
  spuele: [0, 0.8], geschirrspueler: [0, 0.8], waschmaschine: [0.02, 0.7], ausguss: [0.1, 0.55], heizkoerper: [0.1, 0.1], badheizkoerper: [0.1, 0.3] };
const GLEICH = [["wanne", "dusche"], ["waschtisch", "doppelwaschtisch", "handwaschbecken"], ["heizkoerper", "badheizkoerper", "fbh_verteiler"]];
const familie = (art) => GLEICH.find((g) => g.includes(art)) || [art];

const ecken = (e, x1, y1, x2, y2) => [[x1, y1], [x2, y1], [x2, y2], [x1, y2]].map((q) => insWelt(e, q));
// Überlappen sich zwei Rechtecke (Trennachsen, 5 mm Spiel)?
function deckt(A, B) {
  for (const P of [A, B]) for (const i of [0, 1]) {
    const n = [P[i + 1][1] - P[i][1], P[i][0] - P[i + 1][0]], l = Math.hypot(n[0], n[1]) || 1, pr = (Q) => Q.map((q) => (q[0] * n[0] + q[1] * n[1]) / l), a = pr(A), b = pr(B);
    if (Math.max(...a) <= Math.min(...b) + 0.005 || Math.max(...b) <= Math.min(...a) + 0.005) return false;
  }
  return true;
}
const drin = (umriss, R) => {
  const m = [(R[0][0] + R[2][0]) / 2, (R[0][1] + R[2][1]) / 2], z = (q) => { const l = abstand(q, m) || 1; return [q[0] + ((m[0] - q[0]) * 0.006) / l, q[1] + ((m[1] - q[1]) * 0.006) / l]; };
  for (let i = 0; i < 4; i++) { const a = R[i], b = R[(i + 1) % 4], n = Math.max(2, Math.ceil(abstand(a, b) / 0.1)); for (let k = 0; k < n; k++) if (!imUmriss(umriss, z([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]))) return false; }
  return true;
};
const koerper = (e) => { const k = KATALOG[e.art], b = (e.breite || k.breite) / 2; return k.mittig ? ecken(e, -b, -k.tiefe / 2, b, k.tiefe / 2) : ecken(e, -b, 0, b, k.tiefe); };

// Öffnungen, die einen Raum berühren: { art, m:Mitte, breite, u:Richtung der Wand, dicke, bruestung }
function oeffnungenAn(p, raum) {
  const r = [];
  for (const o of p.elemente) {
    if (o.typ !== "oeffnung" || o.geschoss !== raum.geschoss) continue;
    const w = p.elemente.find((e) => e.id === o.wand);
    if (!w) continue;
    const l = abstand(w.a, w.b) || 1, u = [(w.b[0] - w.a[0]) / l, (w.b[1] - w.a[1]) / l], m = [w.a[0] + u[0] * o.abstand, w.a[1] + u[1] * o.abstand], d = w.dicke / 2 + 0.05;
    if ([1, -1].some((s) => imUmriss(raum.umriss, [m[0] - u[1] * d * s, m[1] + u[0] * d * s]))) r.push({ art: o.art, m, breite: o.breite, u, dicke: w.dicke, bruestung: o.bruestung || 0 });
  }
  return r;
}

// Gegenstände für einen Raum: { neu:[Elemente], fehlt:[Namen] }
export function raumAusstatten(p, raum, arten, opt = {}) {
  const f = raum.umriss, ccw = f.reduce((s, q, i) => { const n = f[(i + 1) % f.length]; return s + q[0] * n[1] - n[0] * q[1]; }, 0) > 0, umriss = ccw ? f : [...f].reverse();
  const kanten = umriss.map((a, i) => ({ a, b: umriss[(i + 1) % umriss.length] })).map((k) => ({ ...k, l: abstand(k.a, k.b) })).filter((k) => k.l > 0.3);
  const oeff = oeffnungenAn(p, raum), hier = p.elemente.filter((e) => e.geschoss === raum.geschoss);
  const straenge = hier.filter((e) => e.typ === "strang"), S = hier.find((e) => e.typ === "bereich" && e.art === "schacht"), sw = straenge.find((e) => e.medium === "sw" || e.medium === "mw") || straenge[0] || (S && { p: mitte(S.umriss) }); // ohne Strang zählt der Schacht
  const da = hier.filter((e) => e.typ === "gegenstand" && KATALOG[e.art] && !KATALOG[e.art].papier && imUmriss(raum.umriss, insWelt(e, [0, 0.1])));
  // Türen: Breite frei, Schwenk frei. Sperren und Schächte: nichts hineinstellen
  const zu = oeff.filter((o) => o.art === "tuer").map((o) => { const t = o.dicke / 2 + Math.min(1, o.breite), h = o.breite / 2 + 0.05, n = [-o.u[1], o.u[0]]; return [[-h, -t], [h, -t], [h, t], [-h, t]].map((q) => [o.m[0] + o.u[0] * q[0] + n[0] * q[1], o.m[1] + o.u[1] * q[0] + n[1] * q[1]]); });
  const schacht = hier.filter((e) => e.typ === "bereich" && e.art === "schacht").map((e) => { const x = e.umriss.map((q) => q[0]), y = e.umriss.map((q) => q[1]); return [[Math.min(...x), Math.min(...y)], [Math.max(...x), Math.min(...y)], [Math.max(...x), Math.max(...y)], [Math.min(...x), Math.max(...y)]]; });
  // Stellen, die unabhängig von anderen Gegenständen möglich sind (je Art nur einmal gerechnet)
  const merke = new Map(), stellenFuer = (art) => {
    if (merke.has(art)) return merke.get(art);
    const k = KATALOG[art], [seite, vorn] = PLATZ[art] || [0.1, 0.5], r = [];
    for (const [ki, w] of kanten.entries()) {
      const u = [(w.b[0] - w.a[0]) / w.l, (w.b[1] - w.a[1]) / w.l], drehung = rund((Math.atan2(u[1], u[0]) * 180) / Math.PI, 3);
      const stellen = new Set(); for (let s = k.breite / 2 + 0.005; s <= w.l - k.breite / 2 - 0.004; s += 0.05) stellen.add(rund(s, 3)); stellen.add(rund(w.l - k.breite / 2 - 0.005, 3));
      const fenster = oeff.filter((o) => o.art === "fenster" && Math.abs((o.m[0] - w.a[0]) * u[1] - (o.m[1] - w.a[1]) * u[0]) < o.dicke / 2 + 0.05).map((o) => ({ ...o, s: (o.m[0] - w.a[0]) * u[0] + (o.m[1] - w.a[1]) * u[1] }));
      if (art === "heizkoerper") for (const o of fenster) stellen.add(rund(o.s, 3));
      for (const s of stellen) {
        const e = { p: [rund(w.a[0] + u[0] * s), rund(w.a[1] + u[1] * s)], drehung, spiegel: false, art }, K = koerper(e), breit = ecken(e, -k.breite / 2 - seite, 0, k.breite / 2 + seite, k.tiefe), davor = ecken(e, -k.breite / 2, k.tiefe, k.breite / 2, k.tiefe + vorn);
        if (!drin(umriss, K) || !drin(umriss, davor) || [...zu, ...schacht].some((z) => deckt(z, K))) continue;
        r.push({ e, K, breit, davor, fenster, w, u, s, ki });
      }
    }
    merke.set(art, r); return r;
  };
  const kandidaten = (art, gesetzt) => {
    const k = KATALOG[art], r = [], G0 = gesetzt.map((g) => {
      const [gs, gv] = PLATZ[g.art] || [0, 0], gk = KATALOG[g.art], b = (g.breite || gk.breite) / 2;
      return { G: koerper(g), zonen: gk.mittig ? [] : [ecken(g, -b - gs, 0, b + gs, gk.tiefe), ecken(g, -b, gk.tiefe, b, gk.tiefe + gv)] };
    });
    for (const { e, K, breit, davor, fenster, w, u, s, ki } of stellenFuer(art)) {
      const drehung = e.drehung;
      if (G0.some((g) => deckt(g.G, breit) || deckt(g.G, davor) || g.zonen.some((z) => deckt(z, K)))) continue;
      // Preis: kleiner ist besser
      const amFenster = fenster.some((o) => Math.abs(o.s - s) < (o.breite + k.breite) / 2 - 0.05);
      let c = 0;
      if (/heizk/.test(art)) c += art === "heizkoerper" ? (fenster.length ? Math.min(...fenster.map((o) => Math.abs(o.s - s))) : 5) : amFenster ? 2 : 0;
      else {
        if (sw) c += abstand(e.p, sw.p) * (art === "wc" ? 1.2 : 0.5);
        if (gesetzt.some((g) => Math.abs((((g.drehung - drehung) % 360) + 360) % 360) < 1 && Math.abs((g.p[0] - w.a[0]) * u[1] - (g.p[1] - w.a[1]) * u[0]) < 0.02 && !/heizk/.test(g.art))) c -= 1.5; // gemeinsame Installationswand
        if (amFenster) c += art === "spuele" ? -1 : 1;
      }
      const rand = Math.min(s - k.breite / 2, w.l - s - k.breite / 2);
      if (art === "wanne" || art === "dusche") c += rand < 0.02 ? 0 : 3; // in die Ecke, keine Restspalten
      else if (art === "geschirrspueler") { const sp = gesetzt.find((g) => g.art === "spuele"); if (sp) c += 4 * Math.max(0, abstand(sp.p, e.p) - 0.8); }
      r.push({ e, c, ki });
    }
    r.sort((a, b) => a.c - b.c);
    // je Wand die besten behalten, damit die Suche Auswahl hat
    const n = new Map(); return r.filter((x) => { const z = n.get(x.ki) || 0; n.set(x.ki, z + 1); return z < 8; }).slice(0, 20);
  };
  const will = arten.map((a) => (Array.isArray(a) ? a : [a])).filter((a) => !da.some((e) => familie(a[0]).includes(e.art)));
  let best = { n: -1, c: Infinity, l: [] }, schritte = 0;
  const geh = (i, l, c) => {
    if (schritte++ > 1500) return;
    if (i === will.length) { if (l.length > best.n || (l.length === best.n && c < best.c)) best = { n: l.length, c, l: [...l] }; return; }
    if (l.length + will.length - i < best.n) return;
    const alle = will[i].flatMap((art, j) => kandidaten(art, [...da, ...l]).map((x) => ({ ...x, c: x.c + j * 1.5 }))).sort((a, b) => a.c - b.c).slice(0, 10);
    for (const x of alle) geh(i + 1, [...l, x.e], c + x.c);
    if (!alle.length || best.n < 0) geh(i + 1, l, c + 20);
  };
  geh(0, [], 0);
  const neu = best.l.map((e) => neuesElement("gegenstand", { geschoss: raum.geschoss, art: e.art, p: e.p, drehung: e.drehung, auto: { platziert: opt.lauf || true } }));
  const fehlt = will.filter((a) => !neu.some((e) => a.includes(e.art))).map((a) => KATALOG[a[0]].name.replace(/ \d.*$/, ""));
  return { neu, fehlt };
}

// Alle (oder gewählte) Räume eines Geschosses. opt: { geschoss, raeume?:[Ids], heizkoerper?:false lässt Heizkörper weg }
// Räume mit Fußbodenheizung bekommen keine Heizkörper. Ändert p nicht.
export function platzieren(p, opt) {
  const erg = { neu: [], hinweise: [] }, wahl = opt.raeume && new Set(opt.raeume);
  if (!geschossVon(p, opt.geschoss)) throw new Error("Geschoss nicht gefunden.");
  const raeume = p.elemente.filter((e) => e.typ === "raum" && e.geschoss === opt.geschoss && (!wahl || wahl.has(e.id)));
  if (!raeume.length) { erg.hinweise.push("Auf diesem Geschoss gibt es noch keine Räume. Lies zuerst einen Grundriss ein."); return erg; }
  const ohne = [];
  for (const r of raeume) {
    const a = ausstattungFuer(r);
    if (!a) { ohne.push(r.name || "ohne Namen"); continue; }
    const hz = opt.heizkoerper !== false && r.beheizt !== false && (r.heizflaeche || {}).art !== "fbh";
    const x = raumAusstatten({ ...p, elemente: [...p.elemente, ...erg.neu] }, r, a.art.filter((b) => hz || !/heizk/.test(String(b))), opt);
    erg.neu.push(...x.neu);
    if (x.fehlt.length) erg.hinweise.push(`${r.name || a.name}: kein freier Platz für ${x.fehlt.join(" und ")}. Bitte von Hand setzen.`);
  }
  if (ohne.length) erg.hinweise.push(`Nichts gesetzt in: ${ohne.join(", ")}. Für diese Raumnamen ist keine Ausstattung hinterlegt.`);
  return erg;
}

// Steigstränge setzen: Stränge aus anderen Geschossen an derselben Stelle weiterführen, sonst neue im Schacht aufreihen.
// opt: { geschoss, medien:[…] }
export function straengeSetzen(p, opt) {
  const erg = { neu: [], hinweise: [] }, gid = opt.geschoss, hier = p.elemente.filter((e) => e.geschoss === gid), z = (geschossVon(p, gid) || {}).z, offen = [];
  for (const m of opt.medien) {
    if (hier.some((e) => e.typ === "strang" && e.medium === m)) continue;
    const g = geschosseSortiert(p).filter((x) => x.id !== gid).sort((a, b) => Math.abs(a.z - z) - Math.abs(b.z - z));
    let von = null;
    for (const x of g) { von = p.elemente.find((e) => e.typ === "strang" && e.geschoss === x.id && e.medium === m); if (von) break; }
    if (von) erg.neu.push(neuesElement("strang", { geschoss: gid, medium: m, p: [...von.p], dn: von.dn, strang: von.strang, pfeil: pfeilVorschlag(von.pfeil, geschossVon(p, von.geschoss).z < z ? "oben" : "unten") }));
    else offen.push(m);
  }
  if (!offen.length) return erg;
  const s = hier.find((e) => e.typ === "bereich" && e.art === "schacht") || hier.find((e) => e.typ === "raum" && /schacht/i.test(e.name || ""));
  if (!s) { erg.hinweise.push(`Für ${offen.map((m) => MEDIEN[m].name).join(", ")} fehlt ein Steigstrang. Zeichne einen Schacht ein oder setze die Stränge von Hand.`); return erg; }
  const x = s.umriss.map((q) => q[0]), y = s.umriss.map((q) => q[1]), b = [Math.max(...x) - Math.min(...x), Math.max(...y) - Math.min(...y)], i = b[0] >= b[1] ? 0 : 1;
  const breite = (m) => (MEDIEN[m].gewerk === "abwasser" ? 0.16 : 0.08), ges = offen.reduce((a, m) => a + breite(m), 0), f = Math.min(1, (b[i] - 0.04) / ges);
  const u = flaeche(s.umriss) ? s.umriss : null, M = u ? mitte(u) : [(Math.min(...x) + Math.max(...x)) / 2, (Math.min(...y) + Math.max(...y)) / 2];
  let l = -(ges * f) / 2;
  for (const m of offen) {
    const q = [...M]; q[i] += l + (breite(m) * f) / 2; l += breite(m) * f;
    let n = 1; while (p.elemente.some((e) => e.typ === "strang" && e.strang === `${MEDIEN[m].kurz} ${n}`)) n++;
    erg.neu.push(neuesElement("strang", { geschoss: gid, medium: m, p: [rund(q[0]), rund(q[1])], strang: `${MEDIEN[m].kurz} ${n}`, pfeil: MEDIEN[m].gewerk === "abwasser" ? "ab_lueftung" : m === "hrl" || m === "twz" ? "start_ab" : "ende_von_unten" }));
  }
  if (f < 0.999) erg.hinweise.push("Der Schacht ist schmal, die Stränge stehen eng. Bitte Abstände prüfen.");
  return erg;
}
