// =====================================================================
//  KI-Hilfe beim Einlesen: Bildgröße für Claude, Antwort in den Plan übernehmen
//  Der Aufruf selbst liegt auf dem Server (src/cad-ki.js). Hier wird nur umgerechnet:
//  Bildpunkte (y nach unten) → Einheiten des Plans (y nach oben).
// =====================================================================
import { abstand, median } from "./geometrie.js";
import { massstabFinden } from "./plan.js";
import { wandRichtung, STANDARD } from "./erkennen.js";

// Grenzen für Claude ab Opus 4.7: längste Kante 2576, höchstens 4784 Kacheln zu 28 × 28 Bildpunkten
const KANTE = 2576, KACHELN = 4784, K = 28;
export const passtInsBild = (b, h) => Math.ceil(b / K) * K <= KANTE && Math.ceil(h / K) * K <= KANTE && Math.ceil(b / K) * Math.ceil(h / K) <= KACHELN;
// Größtes Format mit gleichem Seitenverhältnis, das Claude nicht mehr selbst verkleinert
export function bildGroesse(b, h) {
  if (passtInsBild(b, h)) return { breite: Math.round(b), hoehe: Math.round(h) };
  let lo = 0, hi = 1;
  for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if (passtInsBild(Math.round(b * m), Math.round(h * m))) lo = m; else hi = m; }
  return { breite: Math.round(b * lo), hoehe: Math.round(h * lo) };
}

// Welcher Teil des Blatts geht an die KI? Höchstens der gewählte Ausschnitt, und davon nur, wo etwas gezeichnet ist
// (Planeinheiten, y von oben). Leeres Papier kostet sonst Tokens und macht die Schrift kleiner.
export function kiRahmen(plan) {
  const H = plan.hoehe, k = plan.ausschnitt || { x1: 0, y1: 0, x2: plan.breite, y2: H }, gx = Math.max(0, k.x1), gy = Math.max(0, H - k.y2), X = Math.min(plan.breite, k.x2), Y = Math.min(H, H - k.y1), ganz = { x: gx, y: gy, b: X - gx, h: Y - gy }, xs = [], ys = [];
  for (const l of plan.linien || []) { xs.push(l.a[0], l.b[0]); ys.push(l.a[1], l.b[1]); }
  for (const t of plan.texte || []) if (t.x >= gx && t.x <= X && H - t.y >= gy && H - t.y <= Y) { xs.push(t.x); ys.push(t.y); }
  if (xs.length < 40) return ganz;
  const von = (l) => l.reduce((a, b) => Math.min(a, b), Infinity), bis = (l) => l.reduce((a, b) => Math.max(a, b), -Infinity);
  const x1 = von(xs), x2 = bis(xs), y1 = von(ys), y2 = bis(ys), rand = 0.08 * Math.max(x2 - x1, y2 - y1); // Beschriftung steht oft neben den Linien
  const x = Math.max(gx, x1 - rand), oben = Math.max(gy, H - y2 - rand), b = Math.min(X, x2 + rand) - x, h = Math.min(Y, H - y1 + rand) - oben;
  return b >= 100 && h >= 100 && b * h < 0.9 * ganz.b * ganz.h ? { x, y: oben, b, h } : ganz;
}

// Antwort in den Plan einsetzen. ort(x, y) rechnet Bildpunkte des gesendeten Bildes in Planeinheiten um.
// Danach läuft die normale Erkennung (Maßstab, Räume, Texte) noch einmal darüber.
// rahmen (kiRahmen): was die KI außerhalb schon gelesen hat, etwa ein anderes Geschoss auf dem Blatt, bleibt stehen.
export function kiInPlan(plan, ki, ort, einheitJePixel, rahmen = null) {
  const alt = (l, wo) => (rahmen ? (l || []).filter((e) => { const [x, y] = wo(e); return (x < rahmen.x || x > rahmen.x + rahmen.b || plan.hoehe - y < rahmen.y || plan.hoehe - y > rahmen.y + rahmen.h); }) : []);
  const war = plan.ki || {}, mitte = (e) => [(e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2];
  const h = 14 * einheitJePixel, texte = [];
  const setze = (x, y, dy, text) => { const [px, py] = ort(x, y); texte.push({ x: px, y: py - dy * h, h, text, winkel: 0, layer: "KI", ki: true }); };
  for (const r of ki.raeume || []) {
    setze(r.x, r.y, 0, r.name);
    if (r.flaeche_m2) setze(r.x, r.y, 0.4, `${komma(r.flaeche_m2)} m²`);
    if (r.hoehe_m) setze(r.x, r.y, 0.8, `LH ${komma(r.hoehe_m)}`);
  }
  if (ki.massstab) texte.push({ x: 0, y: 0, h, text: `M 1:${ki.massstab}`, winkel: 0, layer: "KI", ki: true });
  const masse = (ki.masse || []).map((m) => ({ a: ort(m.x1, m.y1), b: ort(m.x2, m.y2), wert: m.meter, text: m.text, ki: true }));
  return { ...plan, texte: [...plan.texte.filter((t) => !t.ki), ...alt(plan.texte.filter((t) => t.ki && !(ki.massstab && /^M 1:/.test(t.text))), (t) => [t.x, t.y]), ...texte],
    masse: [...(plan.masse || []).filter((m) => !m.ki), ...alt((plan.masse || []).filter((m) => m.ki), mitte), ...masse],
    ki: { oeffnungen: [...alt(war.oeffnungen, (o) => o.p), ...(ki.oeffnungen || []).map((o) => ({ ...o, p: ort(o.x, o.y) }))], waende: [...alt(war.waende, mitte), ...(ki.fehlende_waende || []).map((w) => ({ a: ort(w.x1, w.y1), b: ort(w.x2, w.y2), dicke: w.dicke_m }))] } };
}
const komma = (z) => String(Math.round(z * 1000) / 1000).replace(".", ",");

// Maßstab: zuerst feste Regeln, dann die von der KI gelesenen Maße. Die KI trifft Endpunkte nur auf
// ein paar Bildpunkte genau. Deshalb rasten sie auf Striche des Plans ein, und mehrere Maße müssen sich einig sein.
export function massstabMitKi(plan) {
  const fest = massstabFinden(plan);
  if (fest.sicher) return fest;
  const m = (plan.masse || []).filter((x) => x.ki && x.wert > 0.2 && abstand(x.a, x.b) > 0);
  if (!m.length) return fest;
  const grob = m.map((x) => x.wert / abstand(einrasten(plan, x, 0), einrasten(plan, x, 1)));
  let best = [];
  for (const f of grob) { const g = grob.filter((y) => Math.abs(y / f - 1) < 0.015); if (g.length > best.length) best = g; }
  const faktor = median(best.length > 1 ? best : grob);
  const einig = best.length >= 3 && best.length >= m.length * 0.5;
  return { faktor, sicher: einig, text: einig ? `Maßstab aus ${best.length} von der KI gelesenen Maßen` : `Maßstab nur geschätzt (${best.length} von ${m.length} gelesenen Maßen passen zusammen). Bitte ein Maß nachmessen` };
}
function einrasten(plan, m, ende) {
  const p = ende ? m.b : m.a, q = ende ? m.a : m.b, l = abstand(p, q), c = (p[0] - q[0]) / l, s = (p[1] - q[1]) / l, tol = Math.min(0.03 * l, 10 * (plan.unschaerfe ? 1 : l / 400));
  let best = null;
  for (const z of plan.linien) { // kurzer Querstrich oder Wandkante quer zur Maßlinie
    const zl = abstand(z.a, z.b); if (!zl || Math.abs(((z.b[0] - z.a[0]) * c + (z.b[1] - z.a[1]) * s) / zl) > 0.05) continue;
    const u = (z.a[0] - p[0]) * c + (z.a[1] - p[1]) * s, v1 = -(z.a[0] - p[0]) * s + (z.a[1] - p[1]) * c, v2 = -(z.b[0] - p[0]) * s + (z.b[1] - p[1]) * c;
    if (Math.abs(u) > tol || Math.min(v1, v2) > 2 * tol || Math.max(v1, v2) < -2 * tol) continue;
    if (best == null || Math.abs(u) < Math.abs(best)) best = u;
  }
  return best == null ? p : [p[0] + c * best, p[1] + s * best];
}

// Nach der Erkennung: Tür/Fenster der KI mit den gefundenen Öffnungen abgleichen, fehlende Wände ergänzen.
// f, ursprung wie bei inMeter. Danach raeumeErgaenzen() aufrufen. Von Hand Geändertes bleibt.
export function kiInGebaeude(geb, plan, f, ursprung = [0, 0]) {
  if (!plan.ki) return { ergaenzt: 0, geaendert: 0 };
  const m = (p) => [(p[0] - ursprung[0]) * f, (p[1] - ursprung[1]) * f];
  let ergaenzt = 0, geaendert = 0, nw = 0, no = 0;
  const frei = (p, l, n) => { let id; do id = p + "k" + ++n.n; while (l.some((x) => x.id === id)); return id; };
  const zw = { n: nw }, zo = { n: no };
  for (const w of plan.ki.waende) {
    const a = m(w.a), b = m(w.b), l = abstand(a, b), mitte = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    if (l < 0.3 || l > 40) continue;
    const c = (b[0] - a[0]) / l, s = (b[1] - a[1]) / l;
    const da = geb.waende.some((x) => { const [xc, xs] = wandRichtung(x), dx = mitte[0] - x.a[0], dy = mitte[1] - x.a[1], u = dx * xc + dy * xs; return Math.abs(c * xs - s * xc) < 0.15 && Math.abs(-dx * xs + dy * xc) < x.dicke / 2 + 0.15 && u > 0 && u < abstand(x.a, x.b); });
    if (da) continue;
    // Enden auf nahe Wandachsen ziehen, damit der Raum zugeht
    const zieh = (p) => { let best = p, bd = 0.35; for (const x of geb.waende) { const [xc, xs] = wandRichtung(x), dx = p[0] - x.a[0], dy = p[1] - x.a[1], u = Math.max(0, Math.min(abstand(x.a, x.b), dx * xc + dy * xs)), q = [x.a[0] + xc * u, x.a[1] + xs * u], d = abstand(p, q); if (d < bd) { bd = d; best = q; } } return best; };
    geb.waende.push({ id: frei("w", geb.waende, zw), a: zieh(a), b: zieh(b), dicke: w.dicke || 0.115, hoehe: (geb.waende[0] && geb.waende[0].hoehe) || STANDARD.raumhoehe, art: "innen", unsicher: "Von der KI ergänzt, bitte Lage prüfen", ki: true });
    ergaenzt++;
  }
  for (const o of plan.ki.oeffnungen) {
    const p = m(o.p); let best = null;
    for (const w of geb.waende) {
      const [c, s] = wandRichtung(w), dx = p[0] - w.a[0], dy = p[1] - w.a[1], u = dx * c + dy * s, v = Math.abs(-dx * s + dy * c), l = abstand(w.a, w.b);
      if (v > w.dicke / 2 + 0.25 || u < 0 || u > l) continue;
      if (!best || v < best.v) best = { w, u, v, l };
    }
    if (!best) continue;
    const treffer = geb.oeffnungen.filter((x) => x.wand === best.w.id && Math.abs(x.abstand - best.u) < x.breite / 2 + 0.2).sort((a, b) => Math.abs(a.abstand - best.u) - Math.abs(b.abstand - best.u))[0];
    if (treffer) {
      if (treffer.hand) continue;
      if (treffer.art !== o.art) {
        if (treffer.unsicher) { treffer.art = o.art; treffer.unsicher = null; if (o.art === "fenster") { treffer.hoehe = STANDARD.fensterhoehe; treffer.bruestung = STANDARD.bruestung; } else treffer.bruestung = 0; geaendert++; }
        else treffer.unsicher = `Die KI liest hier ${{ fenster: "ein Fenster", tuer: "eine Tür", durchgang: "einen Durchgang" }[o.art]}, bitte prüfen`;
      } else if (/Türbogen|Türsymbol/.test(treffer.unsicher || "")) treffer.unsicher = null;
      if (treffer.hoehe_angenommen && o.hoehe_m) { treffer.hoehe = o.hoehe_m; treffer.hoehe_angenommen = false; }
      if (o.bruestung_m != null && o.art === "fenster") treffer.bruestung = o.bruestung_m;
      if (o.breite_m && Math.abs(o.breite_m - treffer.breite) < 0.1) treffer.breite = o.breite_m;
    } else if (o.breite_m && o.breite_m < best.l) {
      geb.oeffnungen.push({ id: frei("o", geb.oeffnungen, zo), wand: best.w.id, art: o.art, abstand: Math.max(o.breite_m / 2, Math.min(best.l - o.breite_m / 2, best.u)), breite: o.breite_m,
        hoehe: o.hoehe_m || (o.art === "fenster" ? STANDARD.fensterhoehe : STANDARD.tuerhoehe), bruestung: o.art === "fenster" ? o.bruestung_m ?? STANDARD.bruestung : 0, unsicher: "Von der KI ergänzt, bitte Lage prüfen", ki: true });
      ergaenzt++;
    }
  }
  return { ergaenzt, geaendert };
}
