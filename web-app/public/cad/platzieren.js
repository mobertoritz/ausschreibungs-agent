// =====================================================================
//  TGA-CAD – Gegenstände und Steigstränge automatisch platzieren (Rechenkern, ohne Oberfläche)
//  Raumname → passende Ausstattung (AUSSTATTUNG). Jeder Gegenstand steht mit dem Rücken an einer Raumkante.
//  Geprüft werden: passt in den Raum, überdeckt nichts, Tür und Türschwenk frei, Platz davor frei.
//  Bewertet werden: Nähe zum Strang, gemeinsame Installationswand, Ecke, Fenster.
//  Bewegungsflächen sind übliche Planungsmaße aus frei zugänglichen Quellen, nicht mit einer Norm abgeglichen.
// =====================================================================
import { einbauFuer } from "./einbau.js";
import { MEDIEN, PFEILE, neuesElement, geschoss as geschossVon, geschosseSortiert, abstand, imUmriss, insWelt, lot, mitte, flaeche, rund } from "./modell.js";
import { KATALOG } from "./katalog.js";
import { eintrag } from "./bauteile.js";
import { REIHENFOLGE, anschlussListe, regelnAus, vorliebenVon, wohnungen } from "./routing.js";
import { gleicheArt } from "./gedaechtnis.js";
import { zirkulationNoetig } from "./zirkulation.js";
import { daemmungVon } from "./daemmung.js";
import { bauAus, radius } from "./hoehen.js";

// Wort im Raumnamen oder in der Nutzung → Gegenstände. Reihenfolge = Reihenfolge beim Setzen (große zuerst).
// ["a", "b"] = a, wenn Platz ist, sonst b. Erster Treffer gilt.
export const AUSSTATTUNG = [
  { id: "wc", name: "WC", wort: /\b(g[aä]ste)?-?wc\b|toilette/i, art: ["wc", ["handwaschbecken"]] },
  { id: "bad", name: "Bad", wort: /bad|dusch/i, art: [["wanne", "dusche"], "wc", ["waschtisch", "handwaschbecken"], "badheizkoerper"] },
  { id: "waschkueche", name: "Waschküche", wort: /waschk|waschr/i, art: ["waschmaschine", "ausguss", "bodenablauf"] },
  { id: "kueche", name: "Küche", wort: /k(ü|ue)che|kochen/i, art: ["spuele", "geschirrspueler", "heizkoerper"] },
  { id: "hwr", name: "Hauswirtschaft", wort: /hauswirtschaft|hwr/i, art: ["waschmaschine", "ausguss"] },
  { id: "wohnraum", name: "Wohnraum", wort: /wohn|schlaf|kind|essen|b(ü|ue)ro|arbeit|g[aä]st|diele|zimmer/i, art: ["heizkoerper"] },
];
export const ausstattungFuer = (raum) => AUSSTATTUNG.find((a) => a.wort.test(raum.name || "")) || AUSSTATTUNG.find((a) => a.wort.test(raum.nutzung || "")) || null;

// Was der Anwender in diesem Raum lieber setzt (Gedächtnis), kommt zuerst dran: ["wanne", "dusche"] → ["dusche", "wanne"]
const nachVorliebe = (raum, arten) => arten.map((a) => {
  const l = [a].flat(), v = vorliebenVon("ausstattung").find((x) => String(raum.name || "").toLowerCase().includes(x.raum) && l.some((b) => gleicheArt(b, x.wert)));
  return v ? [v.wert, ...l.filter((b) => b !== v.wert)] : a;
});
// seite = freier Platz links und rechts, vorn = freie Tiefe davor (Meter)
const PLATZ = { wc: [0.2, 0.55], waschtisch: [0.15, 0.55], doppelwaschtisch: [0.15, 0.55], handwaschbecken: [0.15, 0.45], dusche: [0, 0.5], wanne: [0, 0.5], bidet: [0.2, 0.55], urinal: [0.2, 0.5],
  spuele: [0, 0.8], geschirrspueler: [0, 0.8], waschmaschine: [0.02, 0.7], ausguss: [0.1, 0.55], heizkoerper: [0.1, 0.1], badheizkoerper: [0.1, 0.3] };
// Diese Seitenabstände gelten auch zur Wand und lassen sich je Projekt ändern: einstellungen.seitenabstand = { wc: 0.25 } (Meter).
// UNGEPRÜFT: übliche Planungsmaße aus frei zugänglichen Quellen, nicht mit einer Norm (VDI 6000) abgeglichen.
export const SEITENABSTAND = [
  { id: "wc", name: "WC" }, { id: "waschtisch", name: "Waschtisch" }, { id: "handwaschbecken", name: "Handwaschbecken" }, { id: "bidet", name: "Bidet" }, { id: "urinal", name: "Urinal" }, { id: "ausguss", name: "Ausgussbecken" },
].map((x) => ({ ...x, vorgabe: PLATZ[x.id][0], max: 1 }));
// Zu welcher Zeile gehört ein Gegenstand? „WC barrierefrei“ zählt als WC. Dusche, Wanne und Küche dürfen an der Wand stehen.
const abstandsArt = (art) => (art === "doppelwaschtisch" ? "waschtisch" : art === "urinalrinne" ? "urinal" : (SEITENABSTAND.find((x) => art === x.id || art.startsWith(x.id + "_")) || {}).id);
export function seitenabstand(p, art) {
  const z = SEITENABSTAND.find((x) => x.id === abstandsArt(art)); if (!z) return null;
  const v = ((p.einstellungen || {}).seitenabstand || {})[z.id];
  return Number.isFinite(v) && v >= 0 && v <= z.max ? v : z.vorgabe;
}
// [Seite, davor] in Metern
const platzFuer = (p, art, eigen) => { const l = (eigen || {})[art] || PLATZ[art] || PLATZ[abstandsArt(art)], s = seitenabstand(p, art); return l && s !== null && !(eigen || {})[art] ? [s, l[1]] : l; };
const GLEICH = [["wanne", "dusche"], ["waschtisch", "doppelwaschtisch", "handwaschbecken"], ["heizkoerper", "badheizkoerper", "roehrenheizkoerper", "fbh_verteiler"]];
const familie = (art) => GLEICH.find((g) => g.includes(art)) || [art];

const ecken = (e, x1, y1, x2, y2) => [[x1, y1], [x2, y1], [x2, y2], [x1, y2]].map((q) => insWelt(e, q));
// Überlappen sich zwei Rechtecke (Trennachsen, 5 mm Spiel)?
export function deckt(A, B) {
  for (const P of [A, B]) for (const i of [0, 1]) {
    const n = [P[i + 1][1] - P[i][1], P[i][0] - P[i + 1][0]], l = Math.hypot(n[0], n[1]) || 1, pr = (Q) => Q.map((q) => (q[0] * n[0] + q[1] * n[1]) / l), a = pr(A), b = pr(B);
    if (Math.max(...a) <= Math.min(...b) + 0.005 || Math.max(...b) <= Math.min(...a) + 0.005) return false;
  }
  return true;
}
export const drin = (umriss, R) => {
  const m = [(R[0][0] + R[2][0]) / 2, (R[0][1] + R[2][1]) / 2], z = (q) => { const l = abstand(q, m) || 1; return [q[0] + ((m[0] - q[0]) * 0.006) / l, q[1] + ((m[1] - q[1]) * 0.006) / l]; };
  for (let i = 0; i < 4; i++) { const a = R[i], b = R[(i + 1) % 4], n = Math.max(2, Math.ceil(abstand(a, b) / 0.1)); for (let k = 0; k < n; k++) if (!imUmriss(umriss, z([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]))) return false; }
  return true;
};
const koerper = (e) => { const k = eintrag(e), b = (e.breite || k.breite) / 2; return k.mittig ? ecken(e, -b, -k.tiefe / 2, b, k.tiefe / 2) : ecken(e, -b, 0, b, k.tiefe); };

// Öffnungen, die einen Raum berühren: { art, m:Mitte, breite, u:Richtung der Wand, dicke, bruestung }
export function oeffnungenAn(p, raum) {
  const r = [];
  for (const o of p.elemente) {
    if (o.typ !== "oeffnung" || o.geschoss !== raum.geschoss) continue;
    const w = p.elemente.find((e) => e.id === o.wand);
    if (!w) continue;
    const l = abstand(w.a, w.b) || 1, u = [(w.b[0] - w.a[0]) / l, (w.b[1] - w.a[1]) / l], m = [w.a[0] + u[0] * o.abstand, w.a[1] + u[1] * o.abstand], d = w.dicke / 2 + 0.05;
    if ([1, -1].some((s) => imUmriss(raum.umriss, [m[0] - u[1] * d * s, m[1] + u[0] * d * s]))) r.push({ id: o.id, art: o.art, m, breite: o.breite, u, dicke: w.dicke, bruestung: o.bruestung || 0 });
  }
  return r;
}

// Wände, die mitten durch den Raum laufen (kommt bei IFC-Dateien vor, wenn Raum und Wand nicht zusammenpassen): als Rechtecke
export function querwaende(p, raum) {
  const U = raum.umriss, innen = (q) => imUmriss(U, q) && U.every((a, i) => lot(a, U[(i + 1) % U.length], q).d > 0.3);
  return p.elemente.filter((e) => e.typ === "wand" && e.geschoss === raum.geschoss).flatMap((w) => {
    const l = abstand(w.a, w.b), n = Math.max(2, Math.ceil(l / 0.2)); if (l < 0.3) return [];
    const u = [(w.b[0] - w.a[0]) / l, (w.b[1] - w.a[1]) / l], h = Math.max(0.01, w.dicke / 2 - 0.02); let drin = 0; for (let i = 0; i <= n; i++) if (innen([w.a[0] + (u[0] * l * i) / n, w.a[1] + (u[1] * l * i) / n])) drin++;
    return drin > 2 ? [[[0, -h], [l, -h], [l, h], [0, h]].map(([x, y]) => [w.a[0] + u[0] * x - u[1] * y, w.a[1] + u[1] * x + u[0] * y])] : [];
  });
}

// Gegenstände für einen Raum, opt.platz: { art: [seite, vorn] } statt PLATZ, opt.nochEins: auch wenn es so etwas dort schon gibt.
// { neu:[Elemente], fehlt:[Namen], eng:[{ id, name, luft, soll }] = steht näher an der Seitenwand als vorgesehen, weil sonst kein Platz ist }
export function raumAusstatten(p, raum, arten, opt = {}) {
  const f = raum.umriss, ccw = f.reduce((s, q, i) => { const n = f[(i + 1) % f.length]; return s + q[0] * n[1] - n[0] * q[1]; }, 0) > 0, umriss = ccw ? f : [...f].reverse();
  const kanten = umriss.map((a, i) => ({ a, b: umriss[(i + 1) % umriss.length] })).map((k) => ({ ...k, l: abstand(k.a, k.b) })).filter((k) => k.l > 0.3);
  const oeff = oeffnungenAn(p, raum), hier = p.elemente.filter((e) => e.geschoss === raum.geschoss);
  const rm = mitte(raum.umriss), nah = (l, ort) => [...l].sort((a, b) => abstand(ort(a), rm) - abstand(ort(b), rm)); // bei mehreren Schächten zählt der nächste
  const straenge = nah(hier.filter((e) => e.typ === "strang"), (e) => e.p), S = nah(hier.filter((e) => e.typ === "bereich" && e.art === "schacht"), (e) => mitte(e.umriss))[0], sw = straenge.find((e) => e.medium === "sw" || e.medium === "mw") || straenge[0] || (S && { p: mitte(S.umriss) }); // ohne Strang zählt der Schacht
  const da = hier.filter((e) => e.typ === "gegenstand" && KATALOG[e.art] && !KATALOG[e.art].papier && imUmriss(raum.umriss, insWelt(e, [0, 0.1])));
  // Türen: Breite frei, Schwenk frei. Sperren und Schächte: nichts hineinstellen
  const zu = oeff.filter((o) => o.art === "tuer").map((o) => { const t = o.dicke / 2 + Math.min(1, o.breite), h = o.breite / 2 + 0.05, n = [-o.u[1], o.u[0]]; return [[-h, -t], [h, -t], [h, t], [-h, t]].map((q) => [o.m[0] + o.u[0] * q[0] + n[0] * q[1], o.m[1] + o.u[1] * q[0] + n[1] * q[1]]); });
  const quer = querwaende(p, raum); zu.push(...quer);
  const schacht = hier.filter((e) => e.typ === "bereich" && e.art === "schacht").map((e) => { const x = e.umriss.map((q) => q[0]), y = e.umriss.map((q) => q[1]); return [[Math.min(...x), Math.min(...y)], [Math.max(...x), Math.min(...y)], [Math.max(...x), Math.max(...y)], [Math.min(...x), Math.max(...y)]]; });
  const waende = [...quer, ...schacht];
  // Stellen, die unabhängig von anderen Gegenständen möglich sind (je Art nur einmal gerechnet)
  const merke = new Map(), stellenFuer = (art) => {
    if (merke.has(art)) return merke.get(art);
    const k = KATALOG[art], [seite, vorn] = platzFuer(p, art, opt.platz) || [0.1, 0.5], soll = k.mittig ? 0 : seitenabstand(p, art) || 0, r = [];
    for (const [ki, w] of kanten.entries()) {
      const u = [(w.b[0] - w.a[0]) / w.l, (w.b[1] - w.a[1]) / w.l], drehung = rund((Math.atan2(u[1], u[0]) * 180) / Math.PI, 3);
      const stellen = new Set(); for (let s = k.breite / 2 + 0.005; s <= w.l - k.breite / 2 - 0.004; s += 0.05) stellen.add(rund(s, 3)); stellen.add(rund(w.l - k.breite / 2 - 0.005, 3));
      if (soll) for (const s of [k.breite / 2 + soll + 0.005, w.l / 2, w.l - k.breite / 2 - soll - 0.005]) if (s >= k.breite / 2 + 0.005 && s <= w.l - k.breite / 2 - 0.004) stellen.add(rund(s, 3)); // genau auf Abstand, sonst in die Mitte
      const fenster = oeff.filter((o) => o.art === "fenster" && Math.abs((o.m[0] - w.a[0]) * u[1] - (o.m[1] - w.a[1]) * u[0]) < o.dicke / 2 + 0.05).map((o) => ({ ...o, s: (o.m[0] - w.a[0]) * u[0] + (o.m[1] - w.a[1]) * u[1] }));
      if (art === "heizkoerper") for (const o of fenster) stellen.add(rund(o.s, 3));
      for (const s of stellen) {
        const v = k.mittig ? k.tiefe / 2 + 0.3 : 0, e = mitEinbau({ typ: "gegenstand", geschoss: raum.geschoss, p: [rund(w.a[0] + u[0] * s - u[1] * v), rund(w.a[1] + u[1] * s + u[0] * v)], drehung, spiegel: false, art }), K = koerper(e), davor = ecken(e, -k.breite / 2, k.tiefe, k.breite / 2, k.tiefe + vorn);
        let breit = ecken(e, -k.breite / 2 - seite, 0, k.breite / 2 + seite, k.tiefe);
        if (!drin(umriss, K) || !drin(umriss, davor) || [...zu, ...schacht].some((z) => deckt(z, K))) continue;
        if (k.hindernis && k.streckbar) { // Platz für die Anschlüsse neben dem Heizkörper, lieber auf der Seite zum Strang
          const frei = (sp) => { const x = [-1, 1].map((v) => (v * k.breite) / 2), y = (sp ? -1 : 1) * (k.breite / 2 + 0.2), R = ecken(e, Math.min(...x, y), 0, Math.max(...x, y), k.tiefe); return drin(umriss, R) && ![...zu, ...schacht].some((z) => deckt(z, R)); };
          const an = (sp) => insWelt({ ...e, spiegel: sp }, [k.breite / 2, 0]), lieber = !!sw && abstand(an(true), sw.p) < abstand(an(false), sw.p) - 0.01;
          e.spiegel = frei(lieber) ? lieber : frei(!lieber) ? !lieber : false;
          if (!frei(e.spiegel)) e.eng = true;
          const y = (e.spiegel ? -1 : 1) * (k.breite / 2 + 0.2); breit = ecken({ ...e, spiegel: false }, Math.min(-k.breite / 2 - seite, y), 0, Math.max(k.breite / 2 + seite, y), k.tiefe);
        }
        r.push({ e, K, breit, davor, fenster, w, u, s, ki, soll, luft: wandLuft(e, k, soll) });
      }
    }
    merke.set(art, r); return r;
  };
  // Freier Platz bis zur Seitenwand (auch Schacht und Wände mitten im Raum), höchstens soll
  const wandLuft = (e, k, soll) => {
    for (let l = soll; l > 0; l = rund(l - 0.01, 3)) { const R = ecken(e, -k.breite / 2 - l, 0, k.breite / 2 + l, k.tiefe); if (drin(umriss, R) && !waende.some((z) => deckt(z, R))) return l; }
    return 0;
  };
  const mitEinbau = (e) => Object.assign(e, einbauFuer(p, e)); // in der Vorwand rückt der Gegenstand vor, das zählt beim Platz mit
  const kandidaten = (art, gesetzt, streng) => {
    const k = KATALOG[art], r = [], G0 = gesetzt.map((g) => {
      const [gs, gv] = platzFuer(p, g.art, opt.platz) || [0, 0], gk = eintrag(g), b = (g.breite || gk.breite) / 2;
      return { G: koerper(g), zonen: gk.mittig ? [] : [ecken(g, -b - gs, 0, b + gs, gk.tiefe), ecken(g, -b, gk.tiefe, b, gk.tiefe + gv)] };
    });
    for (const { e, K, breit, davor, fenster, w, u, s, ki, soll, luft } of stellenFuer(art)) {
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
      if (e.eng) c += 6;
      const knapp = soll - luft; if (knapp > 1e-6) { if (streng) continue; c += 15 + 40 * knapp; }
      const rand = Math.min(s - k.breite / 2, w.l - s - k.breite / 2);
      if (art === "wanne" || art === "dusche") c += rand < 0.02 ? 0 : 3; // in die Ecke, keine Restspalten
      else if (art === "geschirrspueler") { const sp = gesetzt.find((g) => g.art === "spuele"); if (sp) c += 4 * Math.max(0, abstand(sp.p, e.p) - 0.8); }
      r.push({ e, c, ki, knapp: knapp > 1e-6 ? { luft, soll } : null });
    }
    r.sort((a, b) => a.c - b.c);
    // je Wand die besten behalten, damit die Suche Auswahl hat
    const n = new Map(); return r.filter((x) => { const z = n.get(x.ki) || 0; n.set(x.ki, z + 1); return z < 8; }).slice(0, 20);
  };
  const will = arten.map((a) => (Array.isArray(a) ? a : [a])).filter((a) => opt.nochEins || !da.some((e) => familie(a[0]).includes(e.art)));
  const suche = (streng) => {
    let best = { n: -1, c: Infinity, l: [] }, schritte = 0;
    const geh = (i, l, c) => {
      if (schritte++ > 1500) return;
      if (i === will.length) { if (l.length > best.n || (l.length === best.n && c < best.c)) best = { n: l.length, c, l: [...l] }; return; }
      if (l.length + will.length - i < best.n) return;
      const alle = will[i].flatMap((art, j) => kandidaten(art, [...da, ...l.map((x) => x.e)], streng).map((x) => ({ ...x, c: x.c + j * 1.5 }))).sort((a, b) => a.c - b.c).slice(0, 10);
      for (const x of alle) geh(i + 1, [...l, x], c + x.c);
      if (!alle.length || best.n < 0) geh(i + 1, l, c + 20);
    };
    geh(0, [], 0); return best;
  };
  // Erst mit vollem Abstand zur Seitenwand. Passt so nicht alles hinein, darf es enger werden und wird gemeldet
  let best = suche(true); if (best.n < will.length) { const x = suche(false); if (x.n > best.n) best = x; }
  const neu = best.l.map(({ e }) => neuesElement("gegenstand", { geschoss: raum.geschoss, art: e.art, p: e.p, drehung: e.drehung, ...(e.spiegel ? { spiegel: true } : {}), ...(e.einbau ? { einbau: e.einbau } : {}), ...(e.vorwand ? { vorwand: e.vorwand } : {}), auto: { platziert: opt.lauf || true } }));
  const fehlt = will.filter((a) => !neu.some((e) => a.includes(e.art))).map((a) => KATALOG[a[0]].name.replace(/ \d+ ×.*$/, ""));
  const eng = best.l.flatMap((x, i) => (x.knapp ? [{ id: neu[i].id, name: KATALOG[x.e.art].name, ...x.knapp }] : []));
  return { neu, fehlt, eng };
}

const cm = (x) => String(rund(x * 100, 1)).replace(".", ",");
export const engText = (x) => `${x.name} steht nur ${cm(x.luft)} cm von der Seitenwand oder vom Schacht entfernt, vorgesehen sind ${cm(x.soll)} cm (ungeprüfter Richtwert). Mehr Platz war hier nicht frei. Bitte prüfen.`;

// Alle (oder gewählte) Räume eines Geschosses. opt: { geschoss, raeume?:[Ids], heizkoerper?:false lässt Heizkörper weg }
// Räume mit Fußbodenheizung bekommen keine Heizkörper. Ändert p nicht.
// { neu, hinweise:[Text], eng:[{ text, id, raum }] = welche der Hinweise einen zu kleinen Abstand zur Wand melden }
export function platzieren(p, opt) {
  const erg = { neu: [], hinweise: [], eng: [] }, wahl = opt.raeume && new Set(opt.raeume);
  if (!geschossVon(p, opt.geschoss)) throw new Error("Geschoss nicht gefunden.");
  const raeume = p.elemente.filter((e) => e.typ === "raum" && e.geschoss === opt.geschoss && (!wahl || wahl.has(e.id)));
  if (!raeume.length) { erg.hinweise.push("Auf diesem Geschoss gibt es noch keine Räume. Lies zuerst einen Grundriss ein."); return erg; }
  const ohne = [];
  for (const r of raeume) {
    const a = ausstattungFuer(r);
    if (!a) { ohne.push(r.name || "ohne Namen"); continue; }
    const hz = opt.heizkoerper !== false && r.beheizt !== false && (r.heizflaeche || {}).art !== "fbh";
    const x = raumAusstatten({ ...p, elemente: [...p.elemente, ...erg.neu] }, r, nachVorliebe(r, a.art).filter((b) => hz || !/heizk/.test(String(b))), opt);
    erg.neu.push(...x.neu);
    if (x.fehlt.length) erg.hinweise.push(`${r.name || a.name}: kein freier Platz für ${x.fehlt.join(" und ")}. Bitte von Hand setzen.`);
    for (const y of x.eng) { const text = `Raum „${r.name || a.name}“: ${engText(y)}`; erg.hinweise.push(text); erg.eng.push({ text, id: y.id, raum: r.id }); }
  }
  if (ohne.length) erg.hinweise.push(`Nichts gesetzt in: ${ohne.join(", ")}. Für diese Raumnamen ist keine Ausstattung hinterlegt.`);
  return erg;
}

// Steigstränge planen und setzen, immer für das ganze Haus: Jeder Strang läuft von der Quelle (Hausanschluss, Speicher,
// Wärmeerzeuger) bzw. bis zum Kanal durch alle Geschosse, die ihn brauchen. Ohne Quelle kommt er von ganz unten.
// Vorhandene Stränge werden an derselben Stelle weitergeführt, neue im Schacht aufgereiht.
// Gibt es mehrere Schächte, bekommt jeder einen eigenen Strangsatz, wenn der nächste Strang sonst zu weit weg wäre
// oder jenseits des Treppenhauses liegt (zwei Wohnungen je Geschoss).
// opt: { geschoss: hier wird der Schacht zuerst gesucht, medien?:[…] }. Ändert p nicht. Liefert
// Zirkulation: ein Strang neben jedem Warmwasserstrang, wenn zirkulationNoetig() ja sagt; `zirkulation` nennt dann den Grund.
// { zirkulation:Text, neu:[Stränge], geaendert:[{ id, pfeil }], offen:[{ medium, geschosse:[Ids] }] = kein Schacht gefunden, hinweise:[Text] }
const WEIT = { abwasser: 4, trinkwasser: 6, heizung: 9 }; // ab dieser Entfernung (m) lohnt ein zweiter Strang im näheren Schacht
export function straengeSetzen(p, opt = {}) {
  const erg = { neu: [], geaendert: [], offen: [], hinweise: [] }, G = geschosseSortiert(p), nr = new Map(G.map((g, i) => [g.id, i]));
  const reihe = [];
  // Schächte des Hauses: übereinanderliegende zählen als einer. Das gewählte Geschoss gibt den genauen Platz vor.
  const schaechte = [];
  for (const e of [...p.elemente].sort((a, b) => (b.geschoss === opt.geschoss) - (a.geschoss === opt.geschoss))) {
    if (!nr.has(e.geschoss) || !((e.typ === "bereich" && e.art === "schacht") || (e.typ === "raum" && /schacht/i.test(e.name || "")))) continue;
    const q = flaeche(e.umriss) ? mitte(e.umriss) : e.umriss[0];
    if (!schaechte.some((x) => abstand(x.p, q) < 1 || imUmriss(x.umriss, q))) schaechte.push({ p: q, umriss: e.umriss });
  }
  const setzen = (m, q, neu) => {
    let n = 1; while ([...p.elemente, ...erg.neu].some((e) => e.typ === "strang" && e.strang === `${MEDIEN[m].kurz} ${n}`)) n++;
    for (const t of neu) erg.neu.push(neuesElement("strang", { geschoss: G[t.i].id, medium: m, p: [rund(q[0]), rund(q[1])], strang: `${MEDIEN[m].kurz} ${n}`, pfeil: t.pfeil }));
  };
  const wohnung = new Map(G.map((g) => [g.id, wohnungen(p, g.id)]));
  const weit = (gid, a, b) => { // Strang in einer anderen Wohnung oder hinter dem Treppenhaus: wie 10 m weiter weg
    const w = wohnung.get(gid), x = w && w(a); let quer = false;
    for (let i = 1; w && i <= 20 && !quer; i++) { const y = w([a[0] + ((b[0] - a[0]) * i) / 20, a[1] + ((b[1] - a[1]) * i) / 20]); quer = y === 0 || (x != null && y != null && y !== x); }
    return abstand(a, b) + (quer ? 10 : 0);
  };
  const zirk = zirkulationNoetig(p); let warm = []; erg.zirkulation = zirk.grund;
  for (const m of REIHENFOLGE) {
    if (m === "mw" || m === "lu" || (m === "twz" && !zirk.noetig) || (opt.medien && !opt.medien.includes(m))) continue;
    const abw = MEDIEN[m].gewerk === "abwasser", hin = m !== "hrl" && m !== "twz"; // hin = fließt von der Quelle weg
    const listen = G.map((g) => anschlussListe(p, g.id, m)), geraet = (x) => x.el.typ === "gegenstand";
    const quellen = G.map((_, i) => i).filter((i) => listen[i].ziele.some((x) => geraet(x) && x.el.art !== "durchlauferhitzer"));
    const h = quellen.length ? quellen[0] : abw ? 0 : -1; // -1 = kommt von unterhalb des Hauses
    let bedarf = G.map((_, i) => i).filter((i) => listen[i].enden.some((x) => geraet(x) && !x.schacht) && !listen[i].ziele.some(geraet));
    if (abw) {
      const tief = bedarf.filter((i) => i < h);
      if (tief.length) erg.hinweise.push(`${tief.map((i) => G[i].name).join(", ")} liegt unter dem Kanalanschluss. Dort ist für ${MEDIEN[m].name} eine Hebeanlage nötig, bitte von Hand setzen.`);
      bedarf = bedarf.filter((i) => i >= h);
    }
    // Vorhandene Stränge nach Namen; reine Entlüftungen zählen nicht als Anschluss
    const gruppen = new Map();
    for (const e of p.elemente) if (e.typ === "strang" && nr.has(e.geschoss) && (e.medium === m || (m === "sw" && e.medium === "mw"))) {
      const k = e.strang || e.id; if (!gruppen.has(k)) gruppen.set(k, new Map()); gruppen.get(k).set(nr.get(e.geschoss), e);
    }
    const aktiv = (g) => [...g].filter(([, e]) => e.pfeil !== "durch_lueftung").map(([i]) => i);
    // Orte, an denen ein Strang steht oder stehen könnte. will = Geschosse, die ihn brauchen
    const orte = [...gruppen].map(([name, da]) => ({ name, da, p: [...da.values()][0].p, will: new Set(aktiv(da)), alt: true }));
    for (const x of schaechte) if (!orte.some((o) => abstand(o.p, x.p) < 1 || imUmriss(x.umriss, o.p))) orte.push({ name: null, da: new Map(), p: x.p, schacht: x, will: new Set() });
    if (!orte.length && bedarf.length) orte.push({ name: null, da: new Map(), p: null, will: new Set() }); // kein Schacht, unten gemeldet
    if (m === "twz") { // je Warmwasserstrang einer, durch dieselben Geschosse
      for (const w of warm) {
        const o = orte.find((x) => x.alt && !x.warm && abstand(x.p, w.p) < 1.5) || (w.schacht && !w.da.size && orte.find((x) => x.schacht === w.schacht));
        if (o) { w.will.forEach((i) => o.will.add(i)); o.warm = w; } else orte.push({ name: null, da: new Map(), p: w.p, will: new Set(w.will), warm: w });
      }
    } else if (m === "tww") warm = orte;
    const grenze = WEIT[MEDIEN[m].gewerk];
    if (m !== "twz") for (const i of bedarf) {
      const xs = listen[i].enden.filter((x) => geraet(x) && !x.schacht), d = (o, x) => (o.p ? weit(G[i].id, x.p, o.p) : 0), summe = (o) => xs.reduce((s, x) => s + d(o, x) + (o.alt || o.will.size ? 0 : 3), 0);
      if (!orte.some((o) => o.will.has(i))) orte.reduce((a, b) => (summe(b) < summe(a) - 1e-6 ? b : a)).will.add(i);
      for (const x of xs) {
        const jetzt = Math.min(...orte.filter((o) => o.will.has(i)).map((o) => d(o, x))), nah = orte.reduce((a, b) => (d(b, x) < d(a, x) - 1e-6 ? b : a));
        if (jetzt > grenze && d(nah, x) < jetzt - 2) nah.will.add(i);
      }
    }
    for (const ort of orte) {
      const { name, da, will, schacht } = ort;
      for (const i of [...will]) { // Pfeil zeigt in ein Geschoss, in dem es noch kein Gegenstück gibt
        const pf = da.has(i) && PFEILE[da.get(i).pfeil];
        if (pf && pf.oben === "leitung" && i + 1 < G.length) will.add(i + 1);
        if (pf && pf.unten === "leitung" && i > 0) will.add(i - 1);
      }
      if (!will.size) continue;
      const lo = abw ? h : Math.min(Math.max(h, 0), ...will), hi = Math.max(h, ...will), soll = [];
      if (abw && Math.min(...will) < h && ![...will].some((i) => i >= h)) continue; // liegt ganz unter dem Kanal
      if (lo === hi && quellen.length) continue; // Quelle im selben Geschoss, kein Strang nötig
      for (let i = lo; i <= hi; i++) {
        const auf = i < hi, ab = i > lo || !quellen.length;
        const pfeil = abw ? (auf ? (ab ? "durch_ab" : "ende_von_oben") : "ab_lueftung")
          : auf && ab ? ((i >= h) === hin ? "durch_auf" : "durch_ab")
          : auf ? ((i === h) === hin ? "start_auf" : "ende_von_oben") : (i === h) === hin ? "start_ab" : "ende_von_unten";
        soll.push({ i, pfeil, auf, ab });
      }
      const kopf = da.get(hi);
      if (abw && (!kopf || PFEILE[kopf.pfeil].oben === "lueftung" || (PFEILE[kopf.pfeil].unten !== "leitung" && lo < hi))) for (let i = hi + 1; i < G.length; i++) soll.push({ i, pfeil: "durch_lueftung" });
      const neu = [];
      for (const s of soll) {
        const e = da.get(s.i);
        if (!e) { neu.push(s); continue; }
        const pf = PFEILE[e.pfeil];
        if ((s.auf && pf.oben !== "leitung") || (s.ab && pf.unten !== "leitung") || (abw && s.auf && !s.ab && pf.unten)) erg.geaendert.push({ id: e.id, pfeil: s.pfeil });
      }
      if (!neu.length) continue;
      const vor = da.size ? [...da].sort((a, b) => Math.abs(a[0] - neu[0].i) - Math.abs(b[0] - neu[0].i))[0][1] : null;
      if (vor) for (const s of neu) erg.neu.push(neuesElement("strang", { geschoss: G[s.i].id, medium: vor.medium, layer: vor.layer, p: [...vor.p], dn: vor.dn, strang: name, pfeil: s.pfeil }));
      else if (ort.warm && !schacht) { // Warmwasserstrang steht schon: daneben, wo Platz ist
        const alle = [...p.elemente, ...erg.neu].filter((e) => e.typ === "strang"), im = p.elemente.find((e) => ((e.typ === "bereich" && e.art === "schacht") || (e.typ === "raum" && /schacht/i.test(e.name || ""))) && imUmriss(e.umriss, ort.p));
        const guete = (q) => Math.min(0.08, ...alle.map((e) => abstand(e.p, q))) - (im && !imUmriss(im.umriss, q) ? 0.05 : 0);
        const q = [0.08, 0.1, 0.12].flatMap((r) => [0, 90, 180, 270, 45, 135, 225, 315].map((g) => [ort.p[0] + r * Math.cos(g * Math.PI / 180), ort.p[1] + r * Math.sin(g * Math.PI / 180)])).reduce((a, b) => (guete(b) > guete(a) + 1e-6 ? b : a));
        setzen(m, q, neu);
      } else reihe.push({ m, neu, schacht });
    }
  }
  if (!reihe.length) return erg;
  const ohne = reihe.filter((r) => !r.schacht);
  if (ohne.length) {
    erg.offen = ohne.map((r) => ({ medium: r.m, geschosse: r.neu.map((x) => G[x.i].id) }));
    erg.hinweise.push(`Für ${ohne.map((r) => MEDIEN[r.m].name).join(", ")} fehlt ein Steigstrang. Zeichne einen Schacht ein oder setze die Stränge von Hand.`);
  }
  let eng = false;
  for (const s of schaechte) {
    // Kalt neben dem Abwasser, warm auf der anderen Seite: Zwischen warmen Leitungen würde das Kaltwasser zu warm
    const FOLGE = ["sw", "mw", "rw", "lu", "twk", "tww", "twz", "hvl", "hrl"], hier = reihe.filter((r) => r.schacht === s).sort((a, b) => FOLGE.indexOf(a.m) - FOLGE.indexOf(b.m));
    if (!hier.length) continue;
    const x = s.umriss.map((q) => q[0]), y = s.umriss.map((q) => q[1]), b = [Math.max(...x) - Math.min(...x), Math.max(...y) - Math.min(...y)], i = b[0] >= b[1] ? 0 : 1;
    // Platz je Strang: mindestens 8 cm, dicker gedämmte brauchen mehr, sonst wird es nach dem Berechnen eng
    const regeln = regelnAus((p.einstellungen || {}).routing), luft = bauAus((p.einstellungen || {}).routing).luft, dn = (m) => (m === "twz" ? 15 : m === "tww" ? 20 : 25);
    const breite = (m) => (MEDIEN[m].gewerk === "abwasser" ? 0.16 : Math.max(0.08, Math.ceil(100 * (2 * radius(m, dn(m), daemmungVon(regeln, m, dn(m), "schacht")) + luft) - 1e-6) / 100)), ges = hier.reduce((a, r) => a + breite(r.m), 0), f = Math.min(1, (b[i] - 0.04) / ges);
    let l = -(ges * f) / 2;
    for (const { m, neu } of hier) {
      const q = [...s.p]; q[i] += l + (breite(m) * f) / 2; l += breite(m) * f;
      setzen(m, q, neu);
    }
    eng = eng || f < 0.999;
  }
  if (eng) erg.hinweise.push("Der Schacht ist schmal, die Stränge stehen eng. Bitte Abstände prüfen.");
  return erg;
}
// Ergebnis von straengeSetzen ins Projekt übernehmen
export function straengeAnwenden(p, erg) {
  for (const a of erg.geaendert) { const e = p.elemente.find((x) => x.id === a.id); if (e) e.pfeil = a.pfeil; }
  p.elemente.push(...JSON.parse(JSON.stringify(erg.neu)));
  return p;
}
