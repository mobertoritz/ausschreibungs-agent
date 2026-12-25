// =====================================================================
//  TGA-CAD – mehrere Lösungen für eine Verlegung (Rechenkern, ohne Oberfläche)
//  Dieselbe Aufgabe wird mit verschiedenen Zielen gerechnet: kurzer Weg, wenige Bögen, wenige Durchbrüche, an der Wand,
//  durch den Flur, andere Anschlussart, dazu der Vorschlag der KI. Übrig bleibt, was sich wirklich unterscheidet und
//  fachlich mithalten kann. Namen wie „Kürzester Weg“ vergibt der Kern nur nach den gemessenen Werten.
//  Gezeichnet und geprüft wird jede Lösung von verlegen() in routing.js.
//  Neue Art von Lösung: ein Eintrag in ARTEN.
// =====================================================================
import { MEDIEN, abstand, lot } from "./modell.js";
import { REIHENFOLGE, regelnAus, verlegen, medienMitBedarf, anschlussListe } from "./routing.js";

const FLUR = "flur, diele, gang";
// regeln(R) liefert, was gegenüber den Einstellungen anders ist, oder null, wenn die Lösung hier nicht passt
const ARTEN = [
  { name: "Andere Führung", regeln: (R) => ({ wandnah: 0, bogen: R.bogen * 0.3, durchbruch: R.durchbruch * 0.3 }) },
  { name: "Andere Führung", regeln: (R) => ({ bogen: Math.max(3, R.bogen * 3) }) },
  { name: "Andere Führung", regeln: (R) => ({ durchbruch: Math.max(8, R.durchbruch * 4), tueren: R.tueren === "nie" ? "nie" : "gern" }) },
  { name: "Durch den Flur gebündelt", flur: true, regeln: () => ({ bevorzugen: FLUR }) },
  { name: "Immer an der Wand entlang", regeln: () => ({ wandnah: 6, bogen: 0.3 }) },
  { name: "Durchgeschleift, von Gegenstand zu Gegenstand", art: "reihe", gewerke: ["trinkwasser", "heizung"], regeln: () => ({ verlegeart: "reihe" }) },
  { name: "Jeder Gegenstand einzeln zum Strang", art: "einzel", gewerke: ["trinkwasser", "heizung"], regeln: () => ({ verlegeart: "einzel" }) },
  { name: "Mit Abzweigen", art: "baum", gewerke: ["trinkwasser", "heizung"], regeln: () => ({ verlegeart: "baum" }) },
];

const strecken = (e) => e.punkte.slice(1).map((q, i) => ({ a: e.punkte[i], b: q, l: abstand(e.punkte[i], q), medium: e.medium })).filter((s) => s.l > 1e-4); // senkrechte Stücke haben im Grundriss keine Länge
const kreuzt = (a, b, c, d) => { const o = (p, q, r) => Math.sign(Math.round(((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])) * 1e6)); return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0; };

// Was eine Lösung ausmacht. Liegen mehrere Leitungen beim Durchgang durch eine Wand dicht beieinander, zählt das als ein Durchbruch; Türen zählen nicht.
export function kennwerte(p, gid, erg) {
  const neu = erg.neu.filter((e) => e.typ === "leitung"), S = neu.flatMap(strecken), weg = new Set(erg.entfernt || []);
  const hier = p.elemente.filter((e) => e.geschoss === gid && !weg.has(e.id)), alt = hier.filter((e) => e.typ === "leitung").flatMap(strecken);
  const loecher = [];
  for (const w of hier) if (w.typ === "wand") {
    const l = abstand(w.a, w.b); if (l < 0.01) continue;
    const tueren = hier.filter((o) => o.typ === "oeffnung" && o.wand === w.id && o.art === "tuer");
    for (const s of S) {
      const n = (s.b[0] - s.a[0]) * (w.b[1] - w.a[1]) - (s.b[1] - s.a[1]) * (w.b[0] - w.a[0]); if (Math.abs(n) < 1e-9) continue;
      const t = ((w.a[0] - s.a[0]) * (w.b[1] - w.a[1]) - (w.a[1] - s.a[1]) * (w.b[0] - w.a[0])) / n, u = ((w.a[0] - s.a[0]) * (s.b[1] - s.a[1]) - (w.a[1] - s.a[1]) * (s.b[0] - s.a[0])) / n;
      if (t < 0 || t > 1 || u < 0 || u > 1 || tueren.some((o) => Math.abs(u * l - o.abstand) < o.breite / 2)) continue;
      const q = [s.a[0] + (s.b[0] - s.a[0]) * t, s.a[1] + (s.b[1] - s.a[1]) * t];
      if (!loecher.some((x) => abstand(x, q) < 0.25)) loecher.push(q);
    }
  }
  let kreuzungen = 0;
  S.forEach((s, i) => { for (const t of [...S.slice(i + 1), ...alt]) if (t.medium !== s.medium && kreuzt(s.a, s.b, t.a, t.b)) kreuzungen++; });
  const b = Object.values(erg.bilanz || {});
  return { laenge: Math.round(S.reduce((x, s) => x + s.l, 0) * 100) / 100, boegen: b.reduce((x, y) => x + (y.boegen || 0), 0), durchbrueche: loecher.length, kreuzungen };
}
const zahl = (n, eins, viele) => `${String(n).replace(".", ",")} ${n === 1 ? eins : viele}`;
export const kennText = (k) => [`${String(Math.round(k.laenge * 10) / 10).replace(".", ",")} m`, zahl(k.boegen, "Bogen", "Bögen"), zahl(k.durchbrueche, "Wanddurchbruch", "Wanddurchbrüche"), ...(k.kreuzungen ? [zahl(k.kreuzungen, "Kreuzung", "Kreuzungen")] : [])].join(" · ");

// Anteil der Leitungen von A, die gleich liegen wie in B
export function gleich(A, B) {
  let ges = 0, da = 0; const T = B.neu.flatMap(strecken);
  for (const s of A.neu.flatMap(strecken)) { const n = Math.max(1, Math.round(s.l / 0.15)), nah = T.filter((t) => t.medium === s.medium);
    for (let i = 0; i < n; i++) { const f = (i + 0.5) / n, q = [s.a[0] + (s.b[0] - s.a[0]) * f, s.a[1] + (s.b[1] - s.a[1]) * f]; ges += s.l / n; if (nah.some((t) => lot(t.a, t.b, q).d < 0.2)) da += s.l / n; } }
  return ges ? da / ges : 1;
}
export const offen = (e) => e.fehler.reduce((n, f) => n + (f.els ? f.els.length : 1), 0);
export const aufwand = (k) => k.laenge + k.boegen * 0.7 + k.durchbrueche * 2 + k.kreuzungen * 0.5; // ein Maß, um deutlich schlechtere Lösungen auszusortieren

// Lösungen für EIN Gewerk (opt.medien). opt wie bei verlegen(), dazu max (Vorgabe 5) und plan (KI). Ändert p nicht.
// Liefert [{ id, name, text, vorteil, kennwerte, erg }]. Vorn steht der Vorschlag der KI, sonst der genau nach den Einstellungen. Ohne Weg oder ohne Bedarf: nur diese eine.
export function vorschlaege(p, opt) { const g = suchen(p, opt); for (;;) { const x = g.next(); if (x.done) return x.value; } }
// Dasselbe mit Pausen, damit das Fenster bedienbar bleibt. fortschritt(n, von) läuft vor jeder Rechnung.
export async function vorschlaegeLangsam(p, opt, fortschritt = () => {}) {
  const g = suchen(p, opt); for (;;) { const x = g.next(); if (x.done) return x.value; fortschritt(...x.value); await new Promise((r) => setTimeout(r)); }
}
function* suchen(p, opt) {
  const { plan, max = 5, ...o } = opt, gid = opt.geschoss, R = opt.regeln || regelnAus((p.einstellungen || {}).routing);
  const medien = opt.medien || medienMitBedarf(p, gid), g = MEDIEN[medien[0]] ? MEDIEN[medien[0]].gewerk : "abwasser", lauf = opt.lauf || "r" + Date.now().toString(36);
  const rechne = (name, mehr = {}, art = R[g].verlegeart) => { const erg = verlegen(p, { ...o, regeln: R, lauf, ...mehr }); return { name, art, erg, kennwerte: kennwerte(p, gid, erg) }; };
  const wahl = ARTEN.length + 1; let nr = 0;
  yield [1, wahl];
  const basis = rechne("Nach deinen Einstellungen"), liste = [basis], bereit = basis.erg.neu.length > 0;
  const anschluesse = () => Math.max(...medien.map((m) => { const l = anschlussListe(p, gid, m); return new Set(l.enden.map((x) => x.el.id)).size; }), 0);
  // Nur aufnehmen, was gleich viel anschließt, sich sichtbar unterscheidet und nicht deutlich schlechter ist
  const anders = (x, y) => (x.art !== y.art ? 0.97 : 0.8) > Math.min(gleich(x.erg, y.erg), gleich(y.erg, x.erg));
  const taugt = (x, grenze) => x.erg.neu.length && offen(x.erg) <= offen(basis.erg) && aufwand(x.kennwerte) <= grenze * Math.min(...liste.map((y) => aufwand(y.kennwerte))) + 1 && liste.every((y) => anders(x, y));
  if (bereit) {
    if (plan && medien.some((m) => plan[m])) { const x = rechne("Vorschlag der KI", { plan }, "ki"); if (taugt(x, 1.8)) liste.unshift(x); }
    const flur = p.elemente.some((e) => e.typ === "raum" && e.geschoss === gid && FLUR.split(", ").some((w) => (e.name || "").toLowerCase().includes(w))), n = anschluesse();
    const weitere = [];
    for (const a of ARTEN) {
      if ((a.gewerke && !a.gewerke.includes(g)) || (a.art && (a.art === R[g].verlegeart || n < 3)) || (a.flur && !flur)) continue;
      yield [2 + weitere.length, wahl];
      weitere.push(rechne(a.name, { schnell: true, regeln: { ...R, [g]: { ...R[g], ...a.regeln(R[g]) } } }, a.art));
    }
    const spar = weitere.filter((x) => x.erg.neu.length).sort((a, b) => aufwand(a.kennwerte) - aufwand(b.kennwerte));
    // Andere Anschlussart ist immer ein echter Unterschied, sie darf mehr Rohr kosten
    for (const x of [...spar.filter((y) => y.art === R[g].verlegeart), ...spar.filter((y) => y.art !== R[g].verlegeart)]) if (liste.length < max && taugt(x, x.art === "einzel" ? 3 : x.art === R[g].verlegeart ? 1.5 : 1.8)) liste.push(x);
    // Zu wenig Auswahl: Wege meiden, die es schon gibt
    for (let i = 0; i < 3 && liste.length < Math.min(4, max); i++) {
      const mehr = i === 1 ? { durchbruch: R[g].durchbruch * 0.4, wandnah: Math.min(1, R[g].wandnah) } : i === 2 ? { bogen: R[g].bogen * 0.4 } : {};
      yield [wahl, wahl];
      const x = rechne("Andere Führung", { schnell: true, anders: liste.flatMap((y) => y.erg.neu), regeln: { ...R, [g]: { ...R[g], ...mehr } } });
      if (taugt(x, 1.7)) liste.push(x);
    }
  }
  // Namen nach den gemessenen Werten: nur wer allein vorn liegt, darf so heißen
  if (liste.length > 1) for (const [feld, name] of [["laenge", "Kürzester Weg"], ["durchbrueche", "Wenigste Wanddurchbrüche"], ["boegen", "Wenigste Bögen"], ["kreuzungen", "Wenigste Kreuzungen"]]) {
    const s = [...liste].sort((a, b) => a.kennwerte[feld] - b.kennwerte[feld]), x = s[0];
    if (s[1].kennwerte[feld] - x.kennwerte[feld] > (feld === "laenge" ? 0.3 : 0)) (x.plus = x.plus || []).push(name);
  }
  const da = new Set();
  return liste.map((x, i) => {
    const eigen = x === basis || x.art === "ki" || x.art !== R[g].verlegeart; let name = !eigen && x.plus ? x.plus[0] : x.name;
    if (!eigen && !x.plus && da.has(name)) name = "Andere Führung"; if (da.has(name) || name === "Andere Führung") name = nr++ ? `Andere Führung ${nr}` : "Andere Führung";
    da.add(name);
    const vorn = (x.plus || []).filter((t) => t !== name).map((t) => t[0].toLowerCase() + t.slice(1));
    return { id: "v" + (i + 1), name, text: kennText(x.kennwerte), vorteil: vorn.join(", "), kennwerte: x.kennwerte, ki: x.art === "ki", erg: x.erg };
  });
}
// Medien in den Schritten, in denen man sich entscheidet: ein Gewerk nach dem anderen, große Leitungen zuerst
export const schritteVon = (medien) => ["abwasser", "trinkwasser", "heizung"].map((g) => ({ gewerk: g, medien: REIHENFOLGE.filter((m) => MEDIEN[m].gewerk === g && medien.includes(m)) })).filter((s) => s.medien.length);
