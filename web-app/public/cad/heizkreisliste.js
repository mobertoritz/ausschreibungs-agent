// =====================================================================
//  TGA-CAD – Heizkreisliste je Verteiler der Fußbodenheizung (ohne Oberfläche)
//    heizkreisliste(p, werte?)  → { verteiler: [{ id, name, ort, vorlauf, ruecklauf, lh, dp, rohr_m, mischer, kreise: [Kreis] }], ohne: [Kreis], hinweise }
//    Kreis = { el, raumId, raum, nr, gezeichnet, laenge (m), abstand (cm), lmin, lh, dp (mbar), leistung (W) }, null = dafür fehlt eine Angabe
//    heizkreisBlaetter(p)       → Excel-Blätter,   heizkreisPdf(Pdf, p) → Bytes, je Verteiler ein Blatt für die Baustelle
//  Gezeichnete Rohrschlangen liefern Nummer und Länge samt Zuleitung. Ohne Zeichnung kommen Zahl und Länge aus der Berechnung.
// =====================================================================
import { geschoss, geschosseSortiert, leitungLaenge, raumVon } from "./modell.js";
import { einstellung, fussboden } from "./rechnen/netz-cad.js";
import { rohr } from "./rechnen/hydraulik.js";
import { WERTE_STANDARD } from "./rechnen/werte.js";

const kz = (x, n = 0) => (x == null || !Number.isFinite(x) ? "–" : x.toFixed(n).replace(".", ","));

export function heizkreisliste(p, W = WERTE_STANDARD) {
  const E = einstellung(p), F = fussboden(p, W, E), R = W.rohre[E.fbh_rohr || W.fbh.rohr] || W.rohre.fbh16, erg = new Map(F.raeume.map((r) => [r.id, r])), hinweise = [];
  const raeume = new Map(p.elemente.filter((e) => e.typ === "raum").map((r) => [r.id, r])), kreise = p.elemente.filter((e) => e.typ === "heizkreis"), vert = p.elemente.filter((e) => e.typ === "gegenstand" && e.art === "fbh_verteiler"), vIds = new Set(vert.map((v) => v.id)), zeilen = [];
  for (const [id, r] of raeume) {
    const f = erg.get(id), S = kreise.filter((e) => e.raum === id).sort((a, b) => a.nr - b.nr); if (!f && !S.length) continue;
    const fbh = f && f.lh ? f : null, name = [r.nr, r.name || "Raum"].filter(Boolean).join(" "), L = S.map(leitungLaenge), summe = L.reduce((a, b) => a + b, 0), n = S.length || (fbh ? fbh.kreise : 1);
    if (!f) hinweise.push(`${name}: Es sind Heizkreise gezeichnet, der Raum hat aber keine Fußbodenheizung eingestellt.`);
    for (let i = 0; i < n; i++) {
      const e = S[i], laenge = e ? L[i] : fbh ? fbh.laenge_kreis : null, anteil = e ? L[i] / (summe || 1) : 1 / n, lh = fbh ? fbh.lh * anteil : null;
      zeilen.push({ el: e ? e.id : null, raumId: id, raum: name, geschoss: r.geschoss, v: e && vIds.has(e.verteiler) ? e.verteiler : F.zuVerteiler.get(id) || null, nr: e ? Number(e.nr) || null : null, gezeichnet: !!e, laenge, abstand: e ? Math.round((e.abstand || 0) * 200) / 2 : fbh ? fbh.abstand / 10 : null,
        lh, lmin: lh == null ? null : lh / 60, dp: fbh && laenge ? (rohr(lh / 3600, R.di, R.k, (fbh.vorlauf + fbh.ruecklauf) / 2).r * laenge * 1.1) / 100 : null, leistung: fbh ? fbh.leistung * anteil : null, vorlauf: fbh ? fbh.vorlauf : null, ruecklauf: fbh ? fbh.ruecklauf : null });
    }
  }
  for (const e of kreise) if (!raeume.has(e.raum)) hinweise.push(`Heizkreis ${e.nr || ""}: Der Raum dazu fehlt in der Zeichnung.`.replace("  ", " "));
  const hoehe = new Map(geschosseSortiert(p).map((g, i) => [g.id, i]));
  const verteiler = vert.sort((a, b) => hoehe.get(a.geschoss) - hoehe.get(b.geschoss)).map((v) => {
    const l = zeilen.filter((z) => z.v === v.id), r = raumVon(p, v), g = geschoss(p, v.geschoss) || {}, mehrere = vert.filter((x) => x.geschoss === v.geschoss);
    // Erst die gezeichneten mit ihrer Nummer, die übrigen zählen dahinter weiter
    let nr = Math.max(0, ...l.map((z) => z.nr || 0)); for (const z of l) if (!z.nr) z.nr = ++nr;
    l.sort((a, b) => a.nr - b.nr); const doppelt = [...new Set(l.filter((z, i) => i && l[i - 1].nr === z.nr).map((z) => z.nr))], mit = l.filter((z) => z.lh != null), lh = mit.reduce((s, z) => s + z.lh, 0);
    const x = { id: v.id, name: v.name || `Verteiler ${g.kurz || g.name || ""}${mehrere.length > 1 ? " " + (mehrere.indexOf(v) + 1) : ""}`.trim(), ort: [g.name, r && r.name].filter(Boolean).join(", "), kreise: l, rohr: R.name, rohr_m: l.reduce((s, z) => s + (z.laenge || 0), 0), lh,
      vorlauf: mit.length ? Math.max(...mit.map((z) => z.vorlauf)) : null, ruecklauf: lh ? mit.reduce((s, z) => s + z.lh * z.ruecklauf, 0) / lh : null, dp: mit.length ? Math.max(...mit.map((z) => z.dp || 0)) : null, mischer: !!(v.berechnet || {}).mischer };
    if (doppelt.length) hinweise.push(`${x.name}: ${doppelt.length === 1 ? `Die Nummer ${doppelt[0]} kommt` : `Die Nummern ${doppelt.join(", ")} kommen`} mehrfach vor.`);
    if (!l.length) hinweise.push(`${x.name}: Es hängt kein Raum daran.`);
    if (new Set(mit.map((z) => z.vorlauf)).size > 1) hinweise.push(`${x.name}: Die Räume sind mit verschiedenen Vorlauftemperaturen gerechnet. Am Verteiler gibt es nur eine.`);
    return x;
  });
  const ohne = zeilen.filter((z) => !z.v); ohne.forEach((z, i) => { z.nr = z.nr || i + 1; });
  if (ohne.length) hinweise.push(`Ohne Verteiler: ${[...new Set(ohne.map((z) => z.raum))].join(", ")}. Setze im selben Geschoss einen Verteiler.`);
  const geschaetzt = zeilen.filter((z) => !z.gezeichnet && z.laenge != null).length;
  if (geschaetzt) hinweise.push(`${geschaetzt === zeilen.length ? "Die Rohrschlangen sind" : `${geschaetzt} ${geschaetzt === 1 ? "Heizkreis ist" : "Heizkreise sind"}`} noch nicht gezeichnet. Dort sind die Längen gerechnet und mit „ca.“ gekennzeichnet.`);
  return { verteiler, ohne, hinweise: [...hinweise, ...F.meldungen.filter((m) => m.stufe !== "info" && !/fehlt ein Verteiler|kein Verteiler/.test(m.text)).map((m) => m.text)] };
}

export const laengeText = (z) => (z.laenge == null ? "–" : `${z.gezeichnet ? "" : "ca. "}${kz(z.laenge)} m`);
const runde = (x, n = 0) => (x == null ? "" : Math.round(x * 10 ** n) / 10 ** n);
export function heizkreisBlaetter(p, W) {
  const { verteiler, ohne } = heizkreisliste(p, W), kopf = ["Nr", "Raum", "Länge m", "Länge", "Abstand cm", "Durchfluss l/min", "Durchfluss l/h", "Druckverlust mbar", "Leistung W"], zeile = (z) => [z.nr, z.raum, runde(z.laenge), z.laenge == null ? "" : z.gezeichnet ? "gezeichnet" : "gerechnet", runde(z.abstand, 1), runde(z.lmin, 1), runde(z.lh), runde(z.dp), runde(z.leistung)], namen = new Set();
  const blatt = (t) => { const s = t.replace(/[\\/?*[\]:]/g, " ").slice(0, 28).trim() || "Verteiler"; let n = s; for (let i = 2; namen.has(n.toLowerCase()); i++) n = `${s} ${i}`; namen.add(n.toLowerCase()); return n; }; // Excel verlangt eindeutige Namen
  return [...verteiler.filter((v) => v.kreise.length).map((v) => [blatt(v.name), [kopf, ...v.kreise.map(zeile), ["Summe", v.ort, runde(v.rohr_m), "", "", runde(v.lh / 60, 1), runde(v.lh), "", runde(v.kreise.reduce((s, z) => s + (z.leistung || 0), 0))]]]), ...(ohne.length ? [[blatt("Ohne Verteiler"), [kopf, ...ohne.map(zeile)]]] : [])];
}

// Ein Blatt je Verteiler, A4 hoch, mit leerer Spalte zum Abhaken. Pdf = Klasse aus src/pdf.js
export function heizkreisPdf(Pdf, p, { W, datum = "" } = {}) {
  const { verteiler } = heizkreisliste(p, W), l = verteiler.filter((v) => v.kreise.length), d = new Pdf({ titel: `Heizkreisliste ${p.name}` }), X = 50, RE = 545, firma = (p.plankopf || {}).firma || "";
  const S = [["Nr.", 50], ["Raum", 82], ["Länge", 285, 1], ["Abstand", 338, 1], ["Durchfluss", 405, 1], ["Druckverlust", 478, 1], ["eingestellt", RE, 1]];
  let erste = true;
  for (const v of l) {
    let y = 0, seite = 0;
    const kopf = () => {
      if (!erste) d.neueSeite(); erste = false; seite++;
      d.text(X, 56, "Heizkreisliste", { groesse: 18, fett: true }).text(RE, 56, [p.name, datum].filter(Boolean).join(" · "), { groesse: 10, rechts: true });
      d.text(X, 80, `${v.name}${seite > 1 ? " (Fortsetzung)" : ""}`, { groesse: 13, fett: true }).text(X, 96, v.ort, { groesse: 10 });
      d.text(X, 114, `Vorlauf ${kz(v.vorlauf)} °C, Rücklauf ${kz(v.ruecklauf)} °C, zusammen ${kz(v.lh / 60, 1)} l/min, Rohr ${v.rohr}, ${kz(v.rohr_m)} m${v.mischer ? ", mit Mischer und Pumpe" : ""}`, { groesse: 10 });
      y = 142; for (const [t, x, re] of S) d.text(x, y, t, { groesse: 9, fett: true, rechts: !!re }); y += 6; d.linie(X, y, RE, y); y += 16;
    };
    kopf();
    for (const z of v.kreise) {
      if (y > 760) kopf();
      const raum = z.raum.length > 34 ? z.raum.slice(0, 32) + "…" : z.raum;
      d.text(50, y, String(z.nr), { groesse: 11, fett: true }).text(82, y, raum, { groesse: 11 }).text(285, y, laengeText(z), { groesse: 11, rechts: true }).text(338, y, z.abstand == null ? "–" : kz(z.abstand, z.abstand % 1 ? 1 : 0) + " cm", { groesse: 11, rechts: true })
        .text(405, y, z.lmin == null ? "–" : kz(z.lmin, 1) + " l/min", { groesse: 11, fett: true, rechts: true }).text(478, y, z.dp == null ? "–" : kz(z.dp) + " mbar", { groesse: 11, rechts: true });
      d.linie(RE - 48, y + 2, RE, y + 2); y += 8; d.linie(X, y, RE, y, { staerke: 0.3, farbe: "#c8cdce" }); y += 16;
    }
    d.text(X, 800, "Aus der Zeichnung gerechnet, Rechenwerte noch nicht mit der Norm abgeglichen.", { groesse: 8, farbe: "#566164" }); if (firma) d.text(RE, 800, firma, { groesse: 8, rechts: true, farbe: "#566164" });
  }
  return d.bytes();
}
