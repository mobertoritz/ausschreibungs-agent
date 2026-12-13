// =====================================================================
//  PDF-Seiten "Heizkörper-Check" (H 1) und "Hydraulischer Abgleich" (H 2)
//  Werden an den Heizlast-Bericht angehängt oder als eigenes Monteur-Blatt
//  ausgegeben. Rechnet nichts selbst: nimmt heizflaechenCheck().
// =====================================================================
import { Pdf, A4, mm, umbrechen, breite } from "../pdf.js";
import { MARKEN } from "../beleg-pdf.js";
import { HF_ARTEN } from "./heizflaechen.js";

const GRAU = "#5b6372", TEXT = "#1a1a1a", LINIE = "#c9c9c9", HELL = "#f0f2f5";
const L = mm(18), R = A4.b - mm(16), BREIT = R - L;
const W = (x) => (x == null || !isFinite(x) ? "" : Math.round(Number(x)).toLocaleString("de-DE"));
const F = (x, n = 1) => (x == null || x === "" || !isFinite(x) ? "" : Number(x).toLocaleString("de-DE", { maximumFractionDigits: n, minimumFractionDigits: 0 }));
const STATUS = { ok: "reicht", knapp: "knapp", zu_klein: "zu klein", keine: "keine Heizfläche" };

export function koerperName(k) {
  if (k.bezeichnung) return k.bezeichnung;
  if (k.art === "platte") return `Typ ${k.typ || "?"} ${k.hoehe || "?"}×${k.laenge || "?"}`;
  if (k.art === "glieder") return `Glieder ${k.glieder || "?"} Stk.`;
  if (k.art === "fbh") return `FBH ${F(k.flaeche, 1)} m²`;
  return HF_ARTEN[k.art] || "Heizkörper";
}

/**
 * Hängt die Seiten an ein bestehendes Pdf an (neue Seiten) oder füllt bei ersteSeite=true die aktuelle Seite zuerst.
 * c = heizflaechenCheck(), p = Projekt
 */
export function heizflaechenSeiten(pdf, p, c, { titel = "", ersteSeite = false } = {}) {
  const M = MARKEN.heizlast;
  let y = 0, erste = ersteSeite;
  const neueSeite = () => {
    if (erste) erste = false; else pdf.neueSeite();
    pdf.rechteck(0, 0, A4.b, mm(3.2), { fuellung: M.dunkel });
    pdf.rechteck(0, mm(3.2), mm(50), mm(1), { fuellung: M.akzent });
    pdf.text(L, mm(11), M.name, { groesse: 9, fett: true, farbe: M.dunkel });
    pdf.text(R, mm(11), titel, { groesse: 8, farbe: GRAU, rechts: true });
    y = mm(18);
  };
  const platz = (h) => { if (y + h > A4.h - mm(18)) { neueSeite(); return true; } return false; };
  const absatz = (t, { groesse = 8.5, fett = false, farbe = TEXT } = {}) => {
    for (const z of umbrechen(t, BREIT, groesse, fett)) { platz(groesse * 1.4); pdf.text(L, y + groesse, z, { groesse, fett, farbe }); y += groesse * 1.4; }
  };
  const blatt = (t, kurz) => {
    neueSeite();
    pdf.rechteck(L, y, BREIT * 0.6, 17, { fuellung: "#e2e5ea" });
    pdf.rahmen(L, y, BREIT, 17, { farbe: "#555555" });
    pdf.text(L + 5, y + 12, t, { groesse: 10.5, fett: true });
    pdf.text(R - 5, y + 12, `Seite ${kurz}`, { groesse: 8.5, rechts: true });
    y += 17 + 4;
    pdf.text(L, y + 9, [(p.daten && p.daten.vorgang && p.daten.vorgang.projekt_nr) || "", p.name, p.adresse].filter(Boolean).join(" · "), { groesse: 8.5, farbe: GRAU });
    y += 16;
  };
  const tabelle = (spalten, zeilen, { groesse = 7.8, fett = new Set(), farben = {} } = {}) => {
    const f = BREIT / spalten.reduce((s, x) => s + x.b, 0);
    const xs = []; let x = L; for (const s of spalten) { xs.push(x); x += s.b * f; }
    const zh = groesse * 1.75;
    const kopf = () => {
      pdf.rechteck(L, y, BREIT, zh, { fuellung: HELL });
      spalten.forEach((s, i) => pdf.text(s.rechts ? xs[i] + s.b * f - 3 : xs[i] + 3, y + zh - 4.2, s.t, { groesse: groesse - 0.5, fett: true, farbe: GRAU, rechts: s.rechts }));
      y += zh;
    };
    kopf();
    zeilen.forEach((z, zi) => {
      if (platz(zh)) kopf();
      const ft = fett.has(zi);
      z.forEach((t, i) => {
        const s = spalten[i]; let tx = String(t ?? "");
        while (tx.length > 1 && breite(tx, groesse, ft) > s.b * f - 6) tx = tx.slice(0, -2) + "…";
        pdf.text(s.rechts ? xs[i] + s.b * f - 3 : xs[i] + 3, y + zh - 4.2, tx, { groesse, fett: ft, rechts: s.rechts, farbe: (farben[zi] && farben[zi][i]) || TEXT });
      });
      y += zh;
      pdf.linie(L, y, R, y, { staerke: 0.3, farbe: LINIE });
    });
  };
  const a = c.auslegung, g = c.gebaeude;

  // ---------------- H 1 Heizkörper-Check ----------------
  blatt("HEIZKÖRPER-CHECK", "H 1");
  const kh = mm(24);
  pdf.rechteck(L, y, BREIT, kh, { fuellung: "#fff7e8" });
  pdf.rechteck(L, y, mm(1.4), kh, { fuellung: M.akzent });
  const kac = [
    ["Geprüft für", `${F(a.vorlauf, 0)}/${F(a.ruecklauf, 0)} °C`, "Vorlauf / Rücklauf"],
    ["Nötiger Vorlauf", g.unerreichbar ? "über " + F(75, 0) + " °C" : g.vorlauf_noetig_rund != null ? `${g.vorlauf_noetig_rund} °C` : "–", g.unerreichbar ? `reicht nicht: ${g.nicht_erreicht.join(", ")}` : g.kritisch ? `kritischer Raum: ${g.kritisch}` : "mit den vorhandenen Heizflächen"],
    ["Zu tauschen / ergänzen", `${g.zu_klein + g.ohne} Räume`, `${g.tausch} ${g.tausch === 1 ? "Tauschvorschlag" : "Tauschvorschläge"}`],
  ];
  const kb = (BREIT - mm(6)) / 3;
  kac.forEach(([t1, t2, t3], i) => {
    const x = L + mm(6) + i * kb;
    pdf.text(x, y + mm(7), t1, { groesse: 8, farbe: GRAU });
    pdf.text(x, y + mm(14.5), t2, { groesse: 13, fett: true, farbe: M.dunkel });
    let t = t3; while (t.length > 1 && breite(t, 7.6) > kb - 8) t = t.slice(0, -2) + "…";
    pdf.text(x, y + mm(20), t, { groesse: 7.6, farbe: GRAU });
  });
  y += kh + 10;
  const zeilen = [], fett = new Set(), farben = {};
  for (const r of c.raeume) {
    fett.add(zeilen.length);
    farben[zeilen.length] = { 6: r.status === "ok" ? "#166534" : r.status === "knapp" ? "#9a6700" : "#9a3412" };
    zeilen.push([`${r.geschoss ? r.geschoss + " · " : ""}${r.name}`, F(r.theta_int, 0), W(r.bedarf), W(r.phi_n_summe || ""), W(r.phi_ausl), r.bedarf ? F(r.deckung * 100, 0) + " %" : "",
      STATUS[r.status] || r.status, r.vorlauf_noetig != null ? F(Math.ceil(r.vorlauf_noetig), 0) + " °C" : r.koerper.length && r.status === "zu_klein" ? "> 75 °C" : ""]);
    for (const k of r.koerper) {
      zeilen.push(["   " + koerperName(k), "", k.art === "fbh" ? "" : W(k.anteil), W(k.phi_n), k.art === "fbh" ? `${F(k.q, 0)} W/m²` : W(k.phi_ausl), "", k.tausch ? "Tausch: " + k.tausch.text : k.noetig_n ? `mind. ${W(k.noetig_n)} W Norm` : k.fehlt ? "Leistung fehlt" : "", ""]);
    }
  }
  tabelle([{ t: "Raum / Heizfläche", b: 44 }, { t: "°C", b: 7, rechts: true }, { t: "Heizlast W", b: 15, rechts: true }, { t: "Norm 75/65 W", b: 17, rechts: true },
    { t: `bei ${F(a.vorlauf, 0)}/${F(a.ruecklauf, 0)} W`, b: 17, rechts: true }, { t: "Deckung", b: 12, rechts: true }, { t: "Ergebnis", b: 40 }, { t: "VL nötig", b: 13, rechts: true }], zeilen, { fett, farben });
  y += 8;
  absatz("Norm 75/65 = Wärmeleistung nach EN 442 bei 75/65/20 °C. Leistung bei Auslegung = Normleistung · (logarithmische Übertemperatur / 49,83 K) hoch n, mit n = 1,3 (Platten, Glieder) bzw. 1,4 (Konvektoren). Werte aus Typ und Maß sind Richtwerte (±10 %); maßgeblich ist das Datenblatt des Herstellers. Tauschvorschläge behalten Bauhöhe und, wenn möglich, Baulänge. Fußbodenheizung: Grenze ca. 100 W/m² im Aufenthaltsbereich; Vorlauf nach Herstellerdiagramm (Verlegeabstand, Bodenbelag).", { groesse: 7.4, farbe: GRAU });

  // ---------------- H 2 Hydraulischer Abgleich ----------------
  blatt("HYDRAULISCHER ABGLEICH – EINSTELLWERTE", "H 2");
  absatz(`Verfahren B (raumweise Heizlast). Vorlauf ${F(a.vorlauf, 0)} °C, Auslegungsspreizung ${F(a.spreizung, 0)} K, Differenzdruck am Ventil ${F(a.dp_ventil_mbar, 0)} mbar${a.ventil ? `, Ventil: ${a.ventil}` : ""}. Die Rücklauftemperatur ergibt sich je Heizkörper aus Heizlast und Größe; überdimensionierte Heizkörper bekommen weniger Wasser.`, { groesse: 8.3 });
  y += 4;
  const az = [];
  for (const r of c.raeume) for (const k of r.koerper) {
    az.push([`${r.geschoss ? r.geschoss + " · " : ""}${r.name}`, koerperName(k), k.art === "fbh" ? "Heizkreisverteiler" : k.ventil || a.ventil || "", W(k.anteil), k.ruecklauf != null ? F(k.ruecklauf, 1) : "", k.lh ? W(k.lh) + (k.min_gesetzt ? "*" : "") : "", k.kv != null ? F(k.kv, 3) : "", k.einstellung || (k.lh ? "nach Diagramm" : "")]);
  }
  tabelle([{ t: "Raum", b: 30 }, { t: "Heizfläche", b: 32 }, { t: "Ventil", b: 22 }, { t: "Leistung W", b: 15, rechts: true }, { t: "RL °C", b: 11, rechts: true },
    { t: "l/h", b: 11, rechts: true }, { t: "kv m³/h", b: 13, rechts: true }, { t: "Einstellung", b: 22 }], az);
  y += 8;
  platz(70);
  const pz = [["Gesamtvolumenstrom", `${W(g.volumenstrom)} l/h (${F(g.volumenstrom / 1000, 2)} m³/h)`],
    ["Rohrnetz ungünstigster Strang", `${W(g.strang_m)} m hin + zurück${g.strang_geschaetzt ? " (geschätzt)" : ""}: ${F(g.dp_rohr_mbar, 0)} mbar`],
    ["Ventil + Wärmeerzeuger", `${F(a.dp_ventil_mbar, 0)} + ${F(a.dp_erzeuger_mbar || 0, 0)} mbar`],
    ["Förderhöhe Pumpe (Richtwert)", `${F(g.dp_gesamt_mbar, 0)} mbar, ca. ${F(g.foerderhoehe_m, 1)} m`]];
  for (const [k, v] of pz) { pdf.text(L, y + 9, k, { groesse: 8.6, farbe: GRAU }); pdf.text(L + mm(62), y + 9, v, { groesse: 8.8, fett: k.startsWith("Förder") }); y += 13; }
  y += 6;
  absatz("Volumenstrom l/h = Leistung W / (1,163 · (Vorlauf − Rücklauf)); kv = Volumenstrom m³/h / Wurzel(Differenzdruck bar). „Einstellung“ zeigt die Voreinstellstufe, wenn die Stufen des Ventils hinterlegt sind, bei druckunabhängigen Ventilen den einzustellenden Volumenstrom. Sonst Stufe mit dem kv-Wert aus dem Diagramm des Ventilherstellers ablesen. * = auf den kleinsten einstellbaren Volumenstrom angehoben. Pumpe nach Gesamtvolumenstrom und Förderhöhe einstellen (Differenzdruck konstant), danach Raumtemperaturen kontrollieren.", { groesse: 7.4, farbe: GRAU });
  for (const h of c.hinweise.filter((x) => x.stufe !== "info").slice(0, 8)) absatz("Hinweis: " + (h.raum ? h.raum + ": " : "") + h.text, { groesse: 7.6, farbe: "#9a3412" });
}

// Eigenständiges Monteur-Blatt (nur H 1 + H 2)
export function abgleichPdf(p, c, { firma = {} } = {}) {
  const titel = `Heizkörper und Abgleich ${p.name || ""}`.trim();
  const pdf = new Pdf({ titel, autor: firma.name || "" });
  heizflaechenSeiten(pdf, p, c, { titel, ersteSeite: true });
  const n = pdf.seiten.length;
  pdf.seiten.forEach((s, i) => { pdf.s = s; pdf.text(R, A4.h - mm(9), `Seite ${i + 1} von ${n}`, { groesse: 7.5, farbe: GRAU, rechts: true }); pdf.text(L, A4.h - mm(9), `${MARKEN.heizlast.name} · ${titel}`, { groesse: 7.5, farbe: GRAU }); });
  return pdf.bytes();
}
