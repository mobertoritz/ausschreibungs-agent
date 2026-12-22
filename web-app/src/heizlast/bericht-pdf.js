// =====================================================================
//  Heizlast – Kundenbericht als echtes PDF (ohne Druckdialog)
//  Deckblatt mit Ergebnis, Raumtabelle, Grundrisse mit eingezeichneten
//  Raum-Heizlasten (JPEG aus dem Browser), Bauteile je Raum, Randbedingungen,
//  Annahmen und ehrlicher Prüfstand. Rechnet nichts selbst: nimmt das
//  Ergebnis des festen Rechenkerns (rechnen.js).
// =====================================================================
import { Pdf, A4, mm, umbrechen, breite } from "../pdf.js";
import { MARKEN } from "../beleg-pdf.js";
import { BAUTEIL_TYPEN, GEGEN, NUTZUNGEN } from "./rechnen.js";
import { heizflaechenSeiten } from "./heizflaechen-pdf.js";

const GRAU = "#5b6372", TEXT = "#1a1a1a", LINIE = "#c9c9c9", HELL = "#f0f2f5";
const L = mm(18), R = A4.b - mm(16), BREIT = R - L;
const W = (x) => Math.round(Number(x) || 0).toLocaleString("de-DE");
const F = (x, n = 2) => (x == null || x === "" || !isFinite(x) ? "" : Number(x).toLocaleString("de-DE", { maximumFractionDigits: n }));

export const griechisch = (t) => String(t ?? "").replace(/Φ_?/g, "Phi ").replace(/θ_?int/g, "Innentemp.").replace(/θ_?e\b/g, "Theta e").replace(/θ_?/g, "Theta ").replace(/Δ/g, "d").replace(/ε/g, "eps");

/**
 * p = Heizlast-Projekt, e = Ergebnis berechne(), firma = firmaLaden(),
 * plaene = [{ jpeg: Uint8Array, b, h, titel }]
 */
export function berichtPdf(p, e, { firma = {}, plaene = [], norm, heizflaechen = null } = {}) {
  const M = MARKEN.heizlast;
  const g = e.gebaeude, gd = (p.daten && p.daten.gebaeude) || {};
  const raeume = (p.daten && p.daten.raeume) || [];
  const titel = `Heizlastberechnung ${p.name || ""}`.trim();
  const pdf = new Pdf({ titel, autor: firma.name || "" });
  // Griechische Formelzeichen gibt es in den PDF-Standardschriften nicht → lesbar umschreiben
  const roh0 = pdf.text.bind(pdf);
  pdf.text = (x, yy, t, o) => roh0(x, yy, griechisch(t), o);
  const roh = (x, yy, t, o) => roh0(x, yy, griechisch(t), o);
  const normText = norm || (e.parameter && e.parameter._norm) || "DIN EN 12831 (Standardverfahren) mit Beiblatt 1";
  const fehler = (e.hinweise || []).filter((h) => h.stufe === "fehler");
  let y = 0;

  const kopf = (klein) => {
    pdf.rechteck(0, 0, A4.b, mm(3.2), { fuellung: M.dunkel });
    pdf.rechteck(0, mm(3.2), mm(50), mm(1), { fuellung: M.akzent });
    if (klein) {
      pdf.text(L, mm(11), M.name, { groesse: 9, fett: true, farbe: M.dunkel });
      pdf.text(R, mm(11), titel, { groesse: 8, farbe: GRAU, rechts: true });
      y = mm(18);
    } else {
      pdf.text(L, mm(17), M.name, { groesse: 18, fett: true, farbe: M.dunkel });
      pdf.text(L, mm(22.5), M.zusatz, { groesse: 8.5, farbe: GRAU });
      const rechts = [firma.name, firma.strasse, firma.ort, firma.tel ? "Tel. " + firma.tel : "", firma.mail || M.mail, M.web].filter(Boolean);
      rechts.forEach((t, i) => pdf.text(R, mm(11) + i * 10, t, { groesse: 8, farbe: i === 0 ? TEXT : GRAU, fett: i === 0, rechts: true }));
      y = mm(36);
    }
  };
  const neueSeite = () => { pdf.neueSeite(); kopf(true); };
  const platz = (h) => { if (y + h > A4.h - mm(18)) { neueSeite(); return true; } return false; };
  const absatz = (t, { groesse = 9, fett = false, farbe = TEXT, abstand = 1.35, b = BREIT, x = L } = {}) => {
    for (const z of umbrechen(t, b, groesse, fett)) { platz(groesse * abstand); pdf.text(x, y + groesse, z, { groesse, fett, farbe }); y += groesse * abstand; }
  };
  const ueberschrift = (t) => { platz(40); y += 8; pdf.text(L, y + 11, t, { groesse: 11.5, fett: true, farbe: M.dunkel }); y += 15; pdf.linie(L, y, R, y, { staerke: 0.6, farbe: M.dunkel }); y += 5; };

  // Tabelle mit Spalten [{t, b, rechts}] und Zeilen (Arrays), Kopf wiederholt sich nach Seitenumbruch
  const tabelle = (spalten, zeilen, { groesse = 8, fettZeilen = new Set() } = {}) => {
    const gesamt = spalten.reduce((s, c) => s + c.b, 0), f = BREIT / gesamt;
    const xs = []; let x = L; for (const c of spalten) { xs.push(x); x += c.b * f; }
    const zh = groesse * 1.75;
    const kopfzeile = () => {
      pdf.rechteck(L, y, BREIT, zh, { fuellung: HELL });
      spalten.forEach((c, i) => pdf.text(c.rechts ? xs[i] + c.b * f - 3 : xs[i] + 3, y + zh - 4.2, c.t, { groesse: groesse - 0.5, fett: true, farbe: GRAU, rechts: c.rechts }));
      y += zh;
    };
    kopfzeile();
    zeilen.forEach((z, zi) => {
      if (platz(zh)) kopfzeile();
      const fett = fettZeilen.has(zi);
      z.forEach((t, i) => {
        const c = spalten[i]; let s = String(t ?? "");
        const max = c.b * f - 6;
        while (s.length > 1 && breite(s, groesse, fett) > max) s = s.slice(0, -2) + "…";
        pdf.text(c.rechts ? xs[i] + c.b * f - 3 : xs[i] + 3, y + zh - 4.2, s, { groesse, fett, rechts: c.rechts });
      });
      y += zh;
      pdf.linie(L, y, R, y, { staerke: 0.3, farbe: LINIE });
    });
  };

  // ---------------- Seite 1: Deckblatt ----------------
  kopf(false);
  pdf.text(L, y + 16, "Raumweise Heizlastberechnung", { groesse: 17, fett: true, farbe: M.dunkel });
  y += 24;
  pdf.text(L, y + 9, `nach ${normText}`, { groesse: 9, farbe: GRAU });
  y += 18;
  const meta = [["Projekt", p.name], ["Auftraggeber", p.kunde], ["Objekt", p.adresse], ["Baujahr", gd.baujahr],
    ["Datum", new Date(e.zeit || Date.now()).toLocaleDateString("de-DE", { timeZone: "Europe/Berlin" })]].filter(([, v]) => v);
  for (const [k, v] of meta) { pdf.text(L, y + 9, k, { groesse: 9, farbe: GRAU }); pdf.text(L + mm(32), y + 9, String(v), { groesse: 9.5 }); y += 13.5; }
  y += 8;

  // Ergebnis-Kasten
  const kh = mm(30);
  pdf.rechteck(L, y, BREIT, kh, { fuellung: "#fff7e8" });
  pdf.rechteck(L, y, mm(1.4), kh, { fuellung: M.akzent });
  const kac = [
    ["Norm-Gebäudeheizlast", fehler.length ? "unvollständig" : `${W(g.phi_HL)} W`, fehler.length ? `${fehler.length} Angabe(n) fehlen` : `${F(g.phi_HL / 1000, 1)} kW`],
    ["Spezifisch", `${F(g.w_m2, 0)} W/m²`, `bei ${F(g.flaeche, 1)} m² beheizter Fläche`],
    ["Norm-Außentemperatur", `${F(g.theta_e, 1)} °C`, `${raeume.filter((r) => r.beheizt !== false).length} beheizte Räume`],
  ];
  if (g.phi_RH) kac[2] = ["Auslegung mit Aufheizen", `${W(g.phi_auslegung)} W`, `Aufheizleistung ${W(g.phi_RH)} W`];
  const kb = (BREIT - mm(6)) / 3;
  kac.forEach(([a, b, c], i) => {
    const x = L + mm(6) + i * kb;
    pdf.text(x, y + mm(8), a, { groesse: 8, farbe: GRAU });
    pdf.text(x, y + mm(17), b, { groesse: i === 0 ? 17 : 14, fett: true, farbe: M.dunkel });
    pdf.text(x, y + mm(24), c, { groesse: 7.8, farbe: GRAU });
  });
  y += kh + 10;
  absatz(`Gebäude: Transmission ${W(g.phi_T)} W + Lüftung ${W(g.phi_V)} W. Summe der Raumheizlasten: ${W(g.summe_raeume)} W. Die Gebäudeheizlast berücksichtigt die Gleichzeitigkeit der Lüftungswärmeverluste und ist der Wert für die Auslegung des Wärmeerzeugers; die Raumheizlasten gelten für die Auslegung der Heizflächen je Raum.`, { farbe: GRAU, groesse: 8.5 });
  y += 4;

  // Prüfstand (ehrlich)
  const geprueft = raeume.filter((r) => r.geprueft).length;
  const ki = p.daten && p.daten.ki;
  const grundlage = [];
  if (ki && ki.dateien && ki.dateien.length) grundlage.push(`Raumgeometrie aus den übergebenen Plänen (${ki.dateien.length} Datei(en)) erfasst${ki.modell && !/Beispiel/.test(ki.modell) ? ", KI-gestützt ausgelesen" : ""}.`);
  else if ((p.dateien || []).length) grundlage.push(`Raumgeometrie nach den übergebenen Plänen (${p.dateien.length} Datei(en)).`);
  else grundlage.push("Raumgeometrie nach Angaben des Auftraggebers.");
  grundlage.push(geprueft === raeume.length && raeume.length ? "Alle Räume wurden vom Bearbeiter einzeln geprüft." : `${geprueft} von ${raeume.length} Räumen sind vom Bearbeiter als geprüft markiert.`);
  const annahmen = [...((p.daten && p.daten.agent && p.daten.agent.annahmen) || []), ...((p.daten && p.daten.annahmen) || [])];
  ueberschrift("Grundlagen und Annahmen");
  absatz(grundlage.join(" "), { groesse: 8.8 });
  if (annahmen.length) { y += 3; absatz("Annahmen (keine Unterlagen vorhanden):", { fett: true, groesse: 8.8 }); for (const a of annahmen) absatz("• " + a, { groesse: 8.8, x: L + 6, b: BREIT - 6 }); }
  if (fehler.length) { y += 3; absatz("Hinweis: Die Berechnung ist noch unvollständig. " + fehler.map((h) => (h.raum ? h.raum + ": " : "") + h.text).slice(0, 6).join(" · "), { farbe: "#9a3412", groesse: 8.8 }); }
  if (!e.parameter_geprueft) { y += 3; absatz("Entwurf: Die Rechenwerte sind noch nicht abschließend gegen die Norm geprüft.", { farbe: "#9a3412", groesse: 8.8 }); }

  // =====================================================================
  //  Formblätter im Aufbau des Beiblatts: G 3 Gebäudezusammenstellung,
  //  G 2 Raumliste, Grundrisse, R je Raum, G 1 Gebäudedaten
  // =====================================================================
  const datum = new Date(e.zeit || Date.now()).toLocaleDateString("de-DE", { timeZone: "Europe/Berlin", day: "2-digit", month: "2-digit", year: "numeric" });
  const SYM = { "Φ": "F", "θ": "q", "Δ": "D", "ε": "e", "Σ": "S", "η": "h", "ρ": "r" };
  const SYMB = { F: 763, q: 521, D: 612, e: 439, S: 592, h: 603, r: 549 };
  // Formelzeichen mit Index: haupt = "Φ" | "θ" | "V̇" | "A" …, index klein darunter
  const formel = (x, yy, haupt, index = "", { groesse = 8.5, fett = false, rechts = false, mitte = false, messen = false } = {}) => {
    const punkt = haupt.includes("\u0307"); const h0 = haupt.replace("\u0307", "");
    const bZ = (c) => SYM[c] ? (SYMB[SYM[c]] || 250) * groesse / 1000 : breite(c, groesse, fett);
    const bH = [...h0].reduce((s, c) => s + bZ(c), 0);
    const gi = groesse * 0.72, bI = index ? breite(index, gi, fett) : 0;
    const gesamt = bH + bI + 0.6;
    if (messen) return gesamt;
    let xx = rechts ? x - gesamt : mitte ? x - gesamt / 2 : x;
    const x0 = xx;
    for (const c of h0) {
      if (SYM[c]) pdf.symbol(xx, yy, SYM[c], { groesse });
      else if (c !== " ") roh(xx, yy, c, { groesse, fett });
      xx += bZ(c);
    }
    if (punkt) pdf.rechteck(x0 + bH / 2 - 0.6, yy - groesse * 0.92, 1.2, 1.2, { fuellung: TEXT });
    if (index) roh(xx + 0.4, yy + groesse * 0.22, index, { groesse: gi, fett });
    return gesamt;
  };
  const fb = { kopfH: 15 };
  const blattKopf = (titel, kurz) => {
    neueSeite();
    pdf.rahmen(L, y, BREIT, fb.kopfH, { farbe: "#555555" });
    pdf.linie(L + BREIT * 0.5, y, L + BREIT * 0.5, y + fb.kopfH, { farbe: "#555555" });
    roh(L + 4, y + 10.5, "Projekt-Nr. / Bezeichnung", { groesse: 8.5 });
    roh(R - 4, y + 10.5, [ (p.daten && p.daten.vorgang && p.daten.vorgang.projekt_nr) || "", p.name ].filter(Boolean).join(" / "), { groesse: 8.5, rechts: true });
    y += fb.kopfH + 7;
    pdf.rechteck(L, y, BREIT * 0.5, 17, { fuellung: "#e2e5ea" });
    pdf.rahmen(L, y, BREIT, 17, { farbe: "#555555" });
    pdf.linie(L + BREIT * 0.5, y, L + BREIT * 0.5, y + 17, { farbe: "#555555" });
    roh(L + 5, y + 12, titel, { groesse: 10.5, fett: true });
    roh(L + BREIT * 0.62, y + 12, `Datum  ${datum}`, { groesse: 8.5 });
    roh(R - 5, y + 12, `Seite ${kurz}`, { groesse: 8.5, rechts: true });
    y += 17 + 8;
  };
  // Abschnittskopf (graue Leiste links, Einheit rechts) und Kasten
  const leiste = (titel, einheit = "", hoehe = 16) => {
    pdf.rechteck(L, y, BREIT * 0.5, hoehe, { fuellung: "#e2e5ea" });
    pdf.rahmen(L, y, BREIT, hoehe, { farbe: "#555555" });
    pdf.linie(L + BREIT * 0.5, y, L + BREIT * 0.5, y + hoehe, { farbe: "#555555" });
    roh(L + 5, y + hoehe - 4.5, titel, { groesse: 9.5, fett: true });
    if (einheit) roh(R - 5, y + hoehe - 4.5, einheit, { groesse: 8.5, fett: true, rechts: true });
    y += hoehe;
  };
  // Zeile mit Bezeichnung, Formelzeichen, Wert (unterstrichen) und Einheit
  const wertZeile = (x, breiteSp, text, haupt, index, wert, einheit, { fett = false, gross = false } = {}) => {
    if (gross) fett = true;
    roh(x, y + 10, text, { groesse: gross ? 10.5 : 8.5, fett });
    if (haupt) formel(x + breiteSp * 0.5, y + 10, haupt, index, { groesse: 8.5, fett });
    const xw = x + breiteSp * 0.86;
    if (wert !== "" && wert != null) roh(xw, y + 10, String(wert), { groesse: gross ? 10.5 : 8.5, fett: fett || gross, rechts: true });
    pdf.linie(x + breiteSp * 0.66, y + 12.5, xw + 1, y + 12.5, { staerke: 0.4, farbe: "#333333" });
    if (einheit) roh(xw + 4, y + 10, einheit, { groesse: 8 });
  };
  const istHuelle = (x) => x.gegen !== "beheizt" && x.gegen !== "nachbar_wohnung" && x.gegen !== "nachbar_gebaeude";
  const htE = e.raeume.reduce((s, r) => s + r.posten.filter(istHuelle).reduce((a, x) => a + x.H, 0), 0);
  const rhoCp = (e.parameter && e.parameter.luft && e.parameter.luft.rho_cp) || 0.34;
  const phiVmin = (r) => rhoCp * r.q_min * (r.theta_int - g.theta_e);
  const phiVinf = (r) => rhoCp * r.q_inf * (r.theta_int - g.theta_e);

  // ---------------- G 3 Gebäudezusammenstellung ----------------
  blattKopf("GEBÄUDEZUSAMMENSTELLUNG", "G 3");
  const sp2 = BREIT - 10;
  const kasten = (titel, einheit, zeilen) => {
    leiste(titel, einheit);
    const y0 = y; y += 4;
    for (const z of zeilen) { wertZeile(L + 5, sp2, z[0], z[1], z[2], z[3], z[4], z[5] || {}); y += z[5] && z[5].gross ? 18 : 14.5; }
    y += 3; pdf.rahmen(L, y0, BREIT, y - y0, { farbe: "#555555" }); y += 10;
  };
  const HV = rhoCp * (g.q_v || 0);
  kasten("WÄRMEVERLUST-KOEFFIZIENTEN", "W/K", [
    ["Transmissionswärmeverlust-Koeffizient (Gebäudehülle)", "ΣH", "T,e", F(htE, 1), ""],
    ["Lüftungswärmeverlust-Koeffizient", "ΣH", "V", F(HV, 1), ""],
    ["Gebäude-Wärmeverlust-Koeffizient", "H", "Geb", F(htE + HV, 1), "", { fett: true }],
  ]);
  kasten("WÄRMEVERLUSTE", "W", [
    ["Transmissionswärmeverluste (nach außen)", "Φ", "T,Geb", W(g.phi_T), "", { fett: true }],
    ["  thermisch wirksamer Luftvolumenstrom (mit Gleichzeitigkeit)", "V̇", "Geb", F(g.q_v, 1), "m³/h"],
    ["Lüftungswärmeverluste", "Φ", "V,Geb", W(g.phi_V), "", { fett: true }],
  ]);
  kasten("GEBÄUDEHEIZLAST", "W", [
    ["Netto-Heizlast", "Φ", "N,Geb", W(g.phi_HL), "", { fett: true }],
    ["Zusatz-Aufheizleistung", "Φ", "RH,Geb", W(g.phi_RH || 0), "", { fett: true }],
    ["Norm-Gebäudeheizlast", "Φ", "HL,Geb", fehler.length ? "unvollständig" : W(g.phi_auslegung ?? g.phi_HL), "", { gross: true }],
  ]);
  kasten("SPEZIFISCHE WERTE", "", [
    ["Heizlast je beheizte Gebäudefläche", "Φ/A", "N,Geb", F(g.flaeche ? (g.phi_auslegung ?? g.phi_HL) / g.flaeche : 0, 1), `W/m²  bei ${F(g.flaeche, 1)} m²`],
    ["Heizlast je beheiztes Gebäudevolumen", "Φ/V", "N,Geb", F(g.volumen ? (g.phi_auslegung ?? g.phi_HL) / g.volumen : 0, 1), `W/m³  bei ${F(g.volumen, 1)} m³`],
    ["wärmeübertragende Umfassungsfläche (außen)", "A", "", F(g.A_env, 1), "m²"],
    ["spezifischer Transmissionswärmeverlust", "H'", "T", F(g.A_env ? htE / g.A_env : 0, 2), "W/m²K", { fett: true }],
  ]);

  // ---------------- G 2 Raumliste ----------------
  blattKopf("RAUMLISTE", "G 2");
  const sp = [{ t: "Raum-Nr. / -Name", b: 122 }, { h: "Φ", i: "T,e" }, { h: "Φ", i: "T" }, { h: "Φ", i: "V,min" }, { h: "Φ", i: "V,inf" }, { h: "Φ", i: "V,su", b: 33 },
    { h: "Φ", i: "mV,inf", b: 35 }, { h: "Φ", i: "HL,Netto", b: 50 }, { h: "Φ", i: "RH", b: 40 }, { h: "Φ", i: "HL", b: 47 }];
  const rest = BREIT - sp.reduce((s, c) => s + (c.b || 0), 0), frei = sp.filter((c) => !c.b).length;
  sp.forEach((c) => { if (!c.b) c.b = rest / frei; });
  const xsp = []; { let x = L; for (const c of sp) { xsp.push(x); x += c.b; } }
  const g2Kopf = () => {
    pdf.rahmen(L, y, BREIT, 16, { farbe: "#555555" });
    sp.forEach((c, i) => {
      if (i) pdf.linie(xsp[i], y, xsp[i], y + 16, { staerke: 0.4, farbe: "#555555" });
      if (c.t) roh(xsp[i] + 3, y + 11, c.t, { groesse: 8.5 }); else formel(xsp[i] + c.b / 2, y + 11, c.h, c.i, { groesse: 9, mitte: true });
    });
    y += 16;
  };
  g2Kopf();
  const g2Zeile = (name, unten, werte, { fett = false, strich = false } = {}) => {
    if (y + 26 > A4.h - mm(18)) { blattKopf("RAUMLISTE", "G 2"); g2Kopf(); }
    const y0 = y;
    roh(xsp[0] + 3, y + 9.5, name, { groesse: 8.5, fett });
    unten.forEach((t, k) => roh(xsp[0] + 8 + k * 38, y + 21, t, { groesse: 7.8, fett }));
    werte.forEach((v, k) => { if (v !== "" && v != null) roh(xsp[k + 1] + sp[k + 1].b - 3, y + 21, v, { groesse: 8.5, fett: fett || k === werte.length - 1, rechts: true }); });
    y += 26;
    sp.forEach((c, i) => { if (i) pdf.linie(xsp[i], y0, xsp[i], y, { staerke: 0.3, farbe: "#888888" }); });
    pdf.linie(L, y0, L, y, { staerke: 0.5, farbe: "#555555" }); pdf.linie(R, y0, R, y, { staerke: 0.5, farbe: "#555555" });
    pdf.linie(L, y, R, y, { staerke: strich ? 1.2 : 0.3, farbe: strich ? "#222222" : "#bbbbbb" });
  };
  const geschosse = [...new Set(e.raeume.map((r) => r.geschoss || ""))];
  const nrVon = (r) => { const q = raeume.find((x) => x.id === r.id); return (q && q.nummer) || ""; };
  for (const gs of geschosse) {
    const rs = e.raeume.filter((r) => (r.geschoss || "") === gs);
    for (const r of rs) {
      const tE = r.posten.filter(istHuelle).reduce((a, x) => a + x.phi, 0);
      const minGilt = r.q_min >= r.q_inf;
      g2Zeile([nrVon(r), r.name].filter(Boolean).join(" / "), [`${F(r.theta_int, 1)} °C`, `${F(r.flaeche, 1)} m²`, `${F(r.volumen, 1)} m³`],
        [W(tE), W(r.phi_T), minGilt ? W(phiVmin(r)) : "", minGilt ? "" : W(phiVinf(r)), "", "", W(r.phi_HL), r.phi_RH ? W(r.phi_RH) : "", W(r.phi_auslegung ?? r.phi_HL)]);
    }
    const s = (f) => rs.reduce((a, r) => a + f(r), 0);
    const Wn = (v) => (Math.round(v) ? W(v) : "");
    g2Zeile(`Summe Geschoss ${gs || "–"}`, ["", `${F(s((r) => r.flaeche), 1)} m²`, `${F(s((r) => r.volumen), 1)} m³`],
      [Wn(s((r) => r.posten.filter(istHuelle).reduce((a, x) => a + x.phi, 0))), Wn(s((r) => r.phi_T)), Wn(s((r) => (r.q_min >= r.q_inf ? phiVmin(r) : 0))), Wn(s((r) => (r.q_min >= r.q_inf ? 0 : phiVinf(r)))), "", "",
        Wn(s((r) => r.phi_HL)), Wn(s((r) => r.phi_RH || 0)), Wn(s((r) => r.phi_auslegung ?? r.phi_HL))], { fett: true, strich: true });
  }
  g2Zeile("Gebäude", ["", `${F(g.flaeche, 1)} m²`, `${F(g.volumen, 1)} m³`], [W(g.phi_T), "", "", "", "", "", W(g.phi_HL), W(g.phi_RH || 0), W(g.phi_auslegung ?? g.phi_HL)], { fett: true, strich: true });
  y += 6;
  absatz("Geschoss-Summen addieren die Raumwerte. Gebäudezeile: Transmission nach außen, Netto-Heizlast mit Gleichzeitigkeit der Lüftung (wie G 3). Wärmeströme zwischen beheizten Räumen sind nur in den Raumwerten enthalten, deshalb ist die Gebäudeheizlast kleiner als die Summe der Räume.", { groesse: 7.5, farbe: GRAU });

  // ---------------- Grundrisse ----------------
  for (const pl of plaene) {
    neueSeite();
    pdf.text(L, y + 11, pl.titel || "Grundriss mit Raumheizlasten", { groesse: 11.5, fett: true, farbe: M.dunkel });
    y += 18;
    const maxB = BREIT, maxH = A4.h - y - mm(30);
    const s = Math.min(maxB / pl.b, maxH / pl.h);
    const b = pl.b * s, h = pl.h * s;
    pdf.bild(pl.jpeg, pl.b, pl.h, L + (maxB - b) / 2, y, b, h);
    pdf.rahmen(L + (maxB - b) / 2, y, b, h, { farbe: LINIE });
    y += h + 8;
    const leg = [["#16a34a", "unter 50 W/m²"], ["#ca8a04", "50–80 W/m²"], ["#ea580c", "80–110 W/m²"], ["#dc2626", "über 110 W/m²"]];
    let x = L;
    for (const [c, t] of leg) { pdf.rechteck(x, y + 2, 8, 8, { fuellung: c }); pdf.text(x + 11, y + 9, t, { groesse: 8, farbe: GRAU }); x += 22 + breite(t, 8); }
    y += 16;
    absatz("Eingezeichnet je Raum: Name, Innentemperatur, Fläche, Norm-Heizlast und spezifische Heizlast. Plan nicht maßstäblich.", { groesse: 7.8, farbe: GRAU });
  }

  // ---------------- R je Raum ----------------
  const KZ = { aussen: "e", unbeheizt: "u", erdreich: "g", beheizt: "b", nachbar_wohnung: "b", nachbar_gebaeude: "b" };
  e.raeume.forEach((r, ri) => {
    blattKopf("RAUM-HEIZLAST", `R ${ri + 1}`);
    const q = raeume.find((x) => x.id === r.id) || {};
    // Kopfblock
    const y0 = y, h2 = BREIT / 2 - 10, xl = L + 5, xr = L + BREIT / 2 + 5;
    y += 4;
    const zeileL = [["Geschoss", "", "", r.geschoss || "–", "", { fett: true }], ["Innentemperatur", "θ", "int", F(r.theta_int, 1), "°C", { fett: true }],
      ["Geometrie", "", "", "", "", { fett: true }], ["  Raumbreite", "b", "R", F(q.breite), "m"], ["  Raumlänge", "l", "R", F(q.laenge), "m"],
      ["  Raumfläche", "A", "R", F(r.flaeche), "m²"], ["  Raumhöhe", "h", "R", F(r.hoehe), "m"], ["  Raumvolumen", "V", "R", F(r.volumen), "m³"]];
    const zeileR = [["Raum-Nr. / -Name", "", "", [q.nummer, r.name].filter(Boolean).join(" / "), "", { fett: true }], ["Lüftung", "", "", "", "", { fett: true }],
      ["  Mindest-Luftwechsel", "n", "min", F(r.n_min, 2), "1/h"], ["  Luftwechselrate bei 50 Pa", "n", "50", F(g.n50, 2), "1/h"],
      ["  Koeffizient Abschirmklasse", "e", "", F(r.e, 2), "–"], ["  Höhen-Korrekturfaktor", "ε", "", F(g.epsilon ?? 1, 2), "–"],
      ["Zusatzheizung", "", "", "", "", { fett: true }], ["  Wiederaufheizfaktor", "f", "RH", r.phi_RH && r.flaeche ? F(r.phi_RH / r.flaeche, 1) : "", "W/m²"]];
    const zeilenZeichnen = (x, liste) => {
      const yy = y;
      liste.forEach(([t, hz, iz, v, u, o], k) => {
        y = yy + k * 13.5;
        if (!hz && !u && v !== "" && v != null) { roh(x, y + 10, t, { groesse: 8.5, fett: true }); roh(x + h2 * 0.45, y + 10, String(v), { groesse: 8.5, fett: true }); return; }
        if (!hz && !u) { roh(x, y + 10, t, { groesse: 8.5, fett: !!(o && o.fett) }); return; }
        wertZeile(x, h2, t, hz === "ε" ? "ε" : hz, iz, v, u, o || {});
      });
      y = yy;
    };
    zeilenZeichnen(xl, zeileL); zeilenZeichnen(xr, zeileR);
    y += 8 * 13.5 + 4;
    pdf.rahmen(L, y0, BREIT, y - y0, { farbe: "#555555" });
    y += 8;

    // Bauteiltabelle
    const cols = [
      { t: "Orientierung", b: 22 }, { t: "Bauteil", b: 40 }, { t: "Anzahl", b: 17, s: "n" }, { t: "Breite", b: 30, s: "b" }, { t: "Länge / Höhe", b: 30, s: "l / h" },
      { t: "Bruttofläche", b: 31, s: ["A", "Brutto"] }, { t: "Abzugsfläche", b: 30, s: ["A", "Abzug"] }, { t: "Nettofläche", b: 31, s: ["A", "Netto"] },
      { t: "grenzt an", b: 22, s: "e/u/b/g" }, { t: "angrenzende Temperatur", b: 28, s: ["θ", "u/b"] }, { t: "Korrektur-Faktor", b: 28, s: "b / f" },
      { t: "U-Wert", b: 29, s: "U" }, { t: "Korrekturwert Wärmebrücken", b: 29, s: ["ΔU", "WB"] }, { t: "korrigierter U-Wert", b: 29, s: ["U", "korr"] },
      { t: "Wärmeverlust- koeffizient", b: 35, s: ["H", "T"] }, { t: "Transmissions- wärmeverlust", b: 38, s: ["Φ", "T"] }];
    const sk = BREIT / cols.reduce((s, c) => s + c.b, 0); cols.forEach((c) => { c.b *= sk; });
    const xc = []; { let x = L; for (const c of cols) { xc.push(x); x += c.b; } }
    const einheiten = ["", "", "", "m", "", "m²", "", "", "", "°C", "", "W/m²K", "", "", "W/K", "W"];
    const tabKopf = () => {
      const yk = y, hk = 70;
      pdf.rahmen(L, yk, BREIT, hk + 26, { farbe: "#555555" });
      cols.forEach((c, i) => {
        if (i) pdf.linie(xc[i], yk, xc[i], yk + hk + 26, { staerke: 0.4, farbe: "#555555" });
        const z = umbrechen(c.t, hk - 6, 7, false).slice(0, 2);
        z.forEach((t, k) => pdf.textHoch(xc[i] + c.b / 2 + (k - (z.length - 1) / 2) * 8 + 2.5, yk + hk - 4, t, { groesse: 7 }));
        if (c.s) Array.isArray(c.s) ? formel(xc[i] + c.b / 2, yk + hk + 10, c.s[0], c.s[1], { groesse: 7.5, mitte: true }) : roh(xc[i] + c.b / 2 - breite(c.s, 7.5) / 2, yk + hk + 10, c.s, { groesse: 7.5 });
      });
      pdf.linie(L, yk + hk, R, yk + hk, { staerke: 0.4, farbe: "#555555" });
      pdf.linie(L, yk + hk + 13, R, yk + hk + 13, { staerke: 0.3, farbe: "#888888" });
      roh(xc[3] + (cols[3].b + cols[4].b) / 2 - 3, yk + hk + 23, "m", { groesse: 7.5 });
      roh(xc[5] + (cols[5].b + cols[6].b + cols[7].b) / 2 - 5, yk + hk + 23, "m²", { groesse: 7.5 });
      roh(xc[9] + cols[9].b / 2 - 4, yk + hk + 23, "°C", { groesse: 7.5 });
      roh(xc[11] + (cols[11].b + cols[12].b + cols[13].b) / 2 - 10, yk + hk + 23, "W/m²K", { groesse: 7.5 });
      roh(xc[14] + cols[14].b / 2 - 6, yk + hk + 23, "W/K", { groesse: 7.5 });
      roh(xc[15] + cols[15].b / 2 - 3, yk + hk + 23, "W", { groesse: 7.5 });
      y = yk + hk + 26;
    };
    // Spaltenmitte für Zahlen, die im Kopf als Symbol stehen
    tabKopf();
    const zh = 12;
    for (const x of r.posten) {
      if (y + zh > A4.h - mm(60)) { blattKopf("RAUM-HEIZLAST", `R ${ri + 1} (Forts.)`); tabKopf(); }
      const geo = x.geo || {};
      const uAnz = (x.u_korr ?? x.u) - (x.du_wb || 0);
      const zellen = [x.orientierung === "unbekannt" ? "" : x.orientierung || "", x.kuerzel || x.typ, geo.n != null ? String(geo.n) : "",
        F(geo.b), F(geo.l), F(geo.brutto, 1), geo.abzug ? F(geo.abzug, 1) : "", F(x.A, 1), KZ[x.gegen] || "",
        x.gegen === "aussen" ? "" : F(x.theta_a, 0), x.kf != null ? F(x.kf, 2) : x.faktor !== 1 ? F(x.faktor, 2) : "",
        F(uAnz, 2), x.du_wb ? F(x.du_wb, 2) : "", F(x.u_korr ?? x.u, 2), F(x.H, 2), W(x.phi)];
      zellen.forEach((t, i) => { if (t) roh(i < 2 ? xc[i] + 3 : xc[i] + cols[i].b - 3, y + 9, t, { groesse: 7.6, rechts: i >= 2 }); });
      cols.forEach((c, i) => { if (i) pdf.linie(xc[i], y, xc[i], y + zh, { staerke: 0.3, farbe: "#999999" }); });
      pdf.linie(L, y, L, y + zh, { staerke: 0.5, farbe: "#555555" }); pdf.linie(R, y, R, y + zh, { staerke: 0.5, farbe: "#555555" });
      y += zh;
      pdf.linie(L, y, R, y, { staerke: 0.2, farbe: "#cccccc" });
    }
    const hT = r.posten.reduce((s, x) => s + x.H, 0);
    pdf.rechteck(L, y, BREIT, 14, { fuellung: "#eef0f3" });
    pdf.rahmen(L, y, BREIT, 14, { farbe: "#555555" });
    roh(L + 4, y + 10, "TRANSMISSIONSWÄRMEVERLUST", { groesse: 8.5, fett: true });
    { let xx = xc[6]; xx += formel(xx, y + 10, "H", "T", { groesse: 8.5, fett: true }); roh(xx + 1, y + 10, "/", { groesse: 8.5, fett: true }); formel(xx + 5, y + 10, "Φ", "T", { groesse: 8.5, fett: true }); }
    roh(xc[14] + cols[14].b - 3, y + 10, F(hT, 2), { groesse: 8.5, fett: true, rechts: true });
    roh(R - 3, y + 10, W(r.phi_T), { groesse: 8.5, fett: true, rechts: true });
    y += 14 + 8;

    // Lüftung
    const yl = y; y += 3;
    const dT = r.theta_int - g.theta_e, minGilt = r.q_min >= r.q_inf;
    const lz = [["Mindest-Luftwechsel", "V̇", "min", F(r.q_min, 2), minGilt ? W(phiVmin(r)) : ""], ["natürliche Infiltration", "V̇", "inf", F(r.q_inf, 2), minGilt ? "" : W(phiVinf(r))],
      ["mechanischer Zuluftvolumenstrom", "V̇", "su", "", ""], ["Abluftvolumenüberschuss", "V̇", "mech,inf", "", ""]];
    for (const [t, hz, iz, v, ph] of lz) {
      roh(L + 10, y + 10, t, { groesse: 8.5 }); formel(L + BREIT * 0.42, y + 10, hz, iz, { groesse: 8.5 });
      pdf.linie(L + BREIT * 0.6, y + 12.5, L + BREIT * 0.73, y + 12.5, { staerke: 0.4, farbe: "#333333" }); if (v) roh(L + BREIT * 0.73, y + 10, v, { groesse: 8.5, rechts: true });
      roh(L + BREIT * 0.74, y + 10, "m³/h", { groesse: 8 });
      pdf.linie(R - 50, y + 12.5, R - 3, y + 12.5, { staerke: 0.4, farbe: "#333333" }); if (ph) roh(R - 3, y + 10, ph, { groesse: 8.5, rechts: true });
      y += 14;
    }
    roh(L + 4, y + 10, "thermisch wirksamer Luftvolumenstrom", { groesse: 8.5, fett: true }); formel(L + BREIT * 0.42, y + 10, "V̇", "therm", { groesse: 8.5, fett: true });
    roh(L + BREIT * 0.73, y + 10, F(r.q_v, 2), { groesse: 8.5, fett: true, rechts: true }); roh(L + BREIT * 0.74, y + 10, "m³/h", { groesse: 8, fett: true });
    y += 16;
    pdf.rahmen(L, yl, BREIT, y - yl, { farbe: "#555555" });
    y += 6;
    const summenLeiste = (titel, hz, iz, mitte, wert, { gross = false } = {}) => {
      const hh = gross ? 17 : 14;
      pdf.rechteck(L, y, BREIT * 0.44, hh, { fuellung: "#e2e5ea" });
      pdf.rahmen(L, y, BREIT, hh, { farbe: "#555555" });
      pdf.linie(L + BREIT * 0.44, y, L + BREIT * 0.44, y + hh, { farbe: "#555555" });
      pdf.linie(R - 52, y, R - 52, y + hh, { farbe: "#555555" });
      roh(L + 4, y + hh - 4, titel, { groesse: gross ? 10 : 8.5, fett: true });
      formel(L + BREIT * 0.3, y + hh - 4, hz, iz, { groesse: gross ? 10 : 8.5, fett: true });
      if (mitte) roh(R - 58, y + hh - 4, mitte, { groesse: 8.5, rechts: true });
      roh(R - 3, y + hh - 4, wert, { groesse: gross ? 10.5 : 8.5, fett: true, rechts: true });
      y += hh + 5;
    };
    summenLeiste("LÜFTUNGSWÄRMEVERLUST", "Φ", "V", `H_V = ${F(rhoCp * r.q_v, 2)} W/K   ·   ΔT = ${F(dT, 1)} K`.replace("ΔT", "dT").replace("H_V", "HV"), W(r.phi_V));
    summenLeiste("NETTO-HEIZLAST", "Φ", "HL,Netto", `${F(r.w_m2, 1)} W/m²      ${F(r.volumen ? r.phi_HL / r.volumen : 0, 1)} W/m³`, W(r.phi_HL));
    summenLeiste("ZUSATZ-AUFHEIZLEISTUNG", "Φ", "RH", "", W(r.phi_RH || 0));
    summenLeiste("NORM-HEIZLAST", "Φ", "HL", "", W(r.phi_auslegung ?? r.phi_HL), { gross: true });
    const notizen = r.posten.filter((x) => x.info).map((x) => `${x.kuerzel || x.typ} ${x.bezeichnung}: ${x.info}`);
    if (notizen.length) { y += 2; absatz("Hinweise: " + notizen.join(" · "), { groesse: 7.3, farbe: GRAU }); }
    absatz("e = Außenluft, u = unbeheizter Raum, b = beheizter Raum / Nachbar, g = Erdreich. Wärmeströme zu gleich warmen Nachbarn entfallen (ΔT = 0).".replace("ΔT", "dT"), { groesse: 7.3, farbe: GRAU });
  });

  // ---------------- H 1/H 2 Heizkörper-Check und Abgleich (wenn erfasst) ----------------
  if (heizflaechen) heizflaechenSeiten(pdf, p, heizflaechen, { titel });

  // ---------------- G 1 Gebäudedaten ----------------
  blattKopf("GEBÄUDEDATEN", "G 1");
  kasten("TEMPERATUREN UND KENNGRÖSSEN", "", [
    ["Norm-Außentemperatur", "θ", "e", F(g.theta_e, 1), "°C"],
    ["Jahresmittel der Außentemperatur", "θ", "m,e", g.theta_m_e != null ? F(g.theta_m_e, 1) : "–", "°C"],
    ["mittlere Innentemperatur (Volumenmittel)", "θ", "m,int", F(g.theta_mittel, 1), "°C"],
    ["Luftwechselrate bei 50 Pa", "n", "50", F(g.n50, 2), "1/h"],
    ["Höhen-Korrekturfaktor", "ε", "", F(g.epsilon ?? 1, 2), "–"],
    ["Wärmebrückenzuschlag", "ΔU", "WB", F(g.delta_u_wb, 2), "W/m²K"],
    ["Baujahr", "", "", gd.baujahr || "–", ""],
  ]);
  y -= 4;
  absatz(`Lüftung: ${g.lueftung_verfahren === "huelle" ? "Gebäudewert nach Hüllfläche verteilt" : "je Raum aus Infiltration und Mindestluftwechsel"}. Erdreich: ${{ b_faktor: "vereinfacht mit Temperatur-Korrekturfaktor b", jahresmittel: "über das Jahresmittel der Außentemperatur" }[g.erdreich_verfahren] || g.erdreich_verfahren || "–"}. Beheizte Nachbarbereiche: ${{ gleich: "gleich warm (dT = 0)", jahresmittel: "Mittelwert nach Norm", fest: "feste Temperatur" }[g.nachbar_modus] || g.nachbar_modus || "–"}. Wandflächen: ${g.wandmasse === "aussen" ? `Außenmaße mit halber Innenwanddicke und Geschosshöhe (Außenwand ${F(g.dicken.aussen * 100, 1)} cm, Innenwand ${F(g.dicken.innen * 100, 1)} cm, Decke ${F(g.dicken.decke * 100, 1)} cm)` : "Innenmaße"}.`, { groesse: 8, farbe: GRAU });
  y += 8;
  const kat = Object.entries(gd.katalog || {}).filter(([, v]) => v && v.u != null && v.u !== "");
  if (kat.length) { leiste("BAUTEILE", "U in W/m²K"); y += 2; tabelle([{ t: "Kürzel", b: 14 }, { t: "Bauteil", b: 70 }, { t: "U", b: 16, rechts: true }], kat.map(([k, v]) => [k, v.bezeichnung || "", F(v.u, 2)])); }
  y += 12;
  if (firma.name) { absatz(`Erstellt von ${firma.name}${firma.ort ? ", " + firma.ort.replace(/^\d{5}\s*/, "") : ""}, ${datum}`, { groesse: 8.5 }); y += 4; }
  absatz("Die Berechnung ermittelt die Norm-Heizlast unter den genannten Randbedingungen. Sie ersetzt keine Prüfung vor Ort. Abweichungen zwischen Plan und Ausführung (Fenster, Dämmung, Raumnutzung) verändern das Ergebnis. Bitte die Werte vor der Bestellung des Wärmeerzeugers mit dem ausführenden Fachbetrieb abstimmen.", { groesse: 8, farbe: GRAU });

  // Seitenzahlen
  const n = pdf.seiten.length;
  pdf.seiten.forEach((s, i) => { pdf.s = s; pdf.text(R, A4.h - mm(9), `Seite ${i + 1} von ${n}`, { groesse: 7.5, farbe: GRAU, rechts: true }); pdf.text(L, A4.h - mm(9), `${M.name} · ${titel}`, { groesse: 7.5, farbe: GRAU }); });
  return pdf.bytes();
}

// Base64 (ohne data:-Präfix) → Uint8Array; JPEG-Größe aus dem SOF-Segment lesen
export function jpegAusBase64(b64) {
  const bin = atob(String(b64).replace(/^data:[^,]+,/, ""));
  const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  if (u[0] !== 0xff || u[1] !== 0xd8) throw Object.assign(new Error("Plan-Bild ist kein JPEG."), { status: 400 });
  let i = 2;
  while (i < u.length) {
    if (u[i] !== 0xff) { i++; continue; }
    const m = u[i + 1], len = (u[i + 2] << 8) | u[i + 3];
    if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { jpeg: u, h: (u[i + 5] << 8) | u[i + 6], b: (u[i + 7] << 8) | u[i + 8], komponenten: u[i + 9] };
    i += 2 + len;
  }
  throw Object.assign(new Error("JPEG-Größe nicht lesbar."), { status: 400 });
}
