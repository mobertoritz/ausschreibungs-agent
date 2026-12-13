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

const GRAU = "#5b6372", TEXT = "#1a1a1a", LINIE = "#c9c9c9", HELL = "#f0f2f5";
const L = mm(18), R = A4.b - mm(16), BREIT = R - L;
const W = (x) => Math.round(Number(x) || 0).toLocaleString("de-DE");
const F = (x, n = 2) => (x == null || x === "" || !isFinite(x) ? "" : Number(x).toLocaleString("de-DE", { maximumFractionDigits: n }));

export const griechisch = (t) => String(t ?? "").replace(/Φ_?/g, "Phi ").replace(/θ_?int/g, "Innentemp.").replace(/θ_?e\b/g, "Theta e").replace(/θ_?/g, "Theta ").replace(/Δ/g, "d").replace(/ε/g, "eps");

/**
 * p = Heizlast-Projekt, e = Ergebnis berechne(), firma = firmaLaden(),
 * plaene = [{ jpeg: Uint8Array, b, h, titel }]
 */
export function berichtPdf(p, e, { firma = {}, plaene = [], norm } = {}) {
  const M = MARKEN.heizlast;
  const g = e.gebaeude, gd = (p.daten && p.daten.gebaeude) || {};
  const raeume = (p.daten && p.daten.raeume) || [];
  const titel = `Heizlastberechnung ${p.name || ""}`.trim();
  const pdf = new Pdf({ titel, autor: firma.name || "" });
  // Griechische Formelzeichen gibt es in den PDF-Standardschriften nicht → lesbar umschreiben
  const roh = pdf.text.bind(pdf);
  pdf.text = (x, yy, t, o) => roh(x, yy, griechisch(t), o);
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

  // Raumtabelle
  ueberschrift("Raumheizlasten");
  const mitRH = !!g.phi_RH;
  const sp = [{ t: "Raum", b: 30 }, { t: "Geschoss", b: 12 }, { t: "Nutzung", b: 16 }, { t: "θint °C", b: 9, rechts: true }, { t: "A m²", b: 10, rechts: true },
    { t: "V m³", b: 10, rechts: true }, { t: "ΦT W", b: 10, rechts: true }, { t: "ΦV W", b: 10, rechts: true }, ...(mitRH ? [{ t: "ΦRH W", b: 10, rechts: true }] : []),
    { t: "ΦHL W", b: 11, rechts: true }, { t: "W/m²", b: 9, rechts: true }];
  const zeilen = e.raeume.map((r) => [r.name, r.geschoss, NUTZUNGEN[r.nutzung] || "", F(r.theta_int, 1), F(r.flaeche), F(r.volumen, 1), W(r.phi_T), W(r.phi_V), ...(mitRH ? [W(r.phi_RH)] : []), W(r.phi_HL), F(r.w_m2, 0)]);
  zeilen.push(["Summe Räume", "", "", "", F(g.flaeche, 1), F(g.volumen, 1), W(g.phi_T), "", ...(mitRH ? [W(g.phi_RH)] : []), W(g.summe_raeume), ""]);
  zeilen.push(["Gebäudeheizlast", "", "", "", "", "", W(g.phi_T), W(g.phi_V), ...(mitRH ? [""] : []), W(g.phi_HL), F(g.w_m2, 0)]);
  tabelle(sp.map((c) => ({ ...c, t: c.t.replace("Φ", "Phi ").replace("θ", "Theta ") })), zeilen, { fettZeilen: new Set([zeilen.length - 1, zeilen.length - 2]) });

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

  // ---------------- Bauteile je Raum ----------------
  neueSeite();
  pdf.text(L, y + 11, "Berechnung je Raum", { groesse: 11.5, fett: true, farbe: M.dunkel }); y += 20;
  for (const r of e.raeume) {
    platz(80);
    pdf.text(L, y + 10, r.name, { groesse: 10, fett: true });
    pdf.text(R, y + 10, `${r.geschoss} · θint ${F(r.theta_int, 1)} °C · A ${F(r.flaeche)} m² · V ${F(r.volumen, 1)} m³`.replace("θint", "Innentemp."), { groesse: 8, farbe: GRAU, rechts: true });
    y += 15;
    const z = r.posten.map((x) => [x.bezeichnung + (x.info ? ` (${x.info})` : ""), BAUTEIL_TYPEN[x.typ] || x.typ, GEGEN[x.gegen] || x.gegen, x.orientierung === "unbekannt" ? "" : x.orientierung || "",
      F(x.A), F(x.u_korr ?? x.u, 3), x.faktor === 1 ? "" : F(x.faktor), F(x.dT, 1), W(x.phi)]);
    z.push(["Transmission ΦT".replace("Φ", "Phi "), "", "", "", "", "", "", "", W(r.phi_T)]);
    z.push([`Lüftung (q_v ${F(r.q_v, 1)} m³/h)`, "", "", "", "", "", "", F(r.theta_int - g.theta_e, 1), W(r.phi_V)]);
    z.push([`Norm-Heizlast (${F(r.w_m2, 0)} W/m²)`, "", "", "", "", "", "", "", W(r.phi_HL)]);
    tabelle([{ t: "Bauteil", b: 34 }, { t: "Typ", b: 15 }, { t: "grenzt an", b: 17 }, { t: "Ri.", b: 6 }, { t: "A m²", b: 9, rechts: true }, { t: "U korr.", b: 9, rechts: true },
      { t: "Faktor", b: 8, rechts: true }, { t: "ΔT K".replace("Δ", "d"), b: 8, rechts: true }, { t: "Phi W", b: 10, rechts: true }], z, { groesse: 7.6, fettZeilen: new Set([z.length - 1]) });
    y += 8;
  }

  // ---------------- Randbedingungen ----------------
  ueberschrift("Randbedingungen");
  const rb = [["Norm-Außentemperatur θe", `${F(g.theta_e, 1)} °C`], ["Jahresmittel der Außentemperatur", g.theta_m_e != null ? `${F(g.theta_m_e, 1)} °C` : "–"],
    ["Luftdichtheit n50", `${F(g.n50, 2)} 1/h`], ["Wärmebrückenzuschlag ΔU_WB", `${F(g.delta_u_wb, 2)} W/(m²K)`],
    ["Lüftung", g.lueftung_verfahren === "huelle" ? "Gebäudewert nach Hüllfläche verteilt" : "je Raum (Infiltration und Mindestluftwechsel)"],
    ["Erdreich", { b_faktor: "vereinfacht mit Temperatur-Korrekturfaktor", jahresmittel: "über Jahresmittel der Außentemperatur" }[g.erdreich_verfahren] || g.erdreich_verfahren || "–"],
    ["Beheizte Nachbarbereiche", { gleich: "gleich warm (ΔT = 0)", jahresmittel: "nach Norm (Mittelwert)", fest: "feste Temperatur" }[g.nachbar_modus] || g.nachbar_modus || "–"]]
    .map(([a, b]) => [a.replace("θe", "").replace("ΔU_WB", "").trim(), String(b).replace("ΔT", "dT")]);
  tabelle([{ t: "Randbedingung", b: 45 }, { t: "Wert", b: 55 }], rb);
  const kat = Object.entries(gd.katalog || {}).filter(([, v]) => v && v.u != null && v.u !== "");
  if (kat.length) { y += 8; tabelle([{ t: "Kürzel", b: 12 }, { t: "Bauteil", b: 70 }, { t: "U W/(m²K)", b: 18, rechts: true }], kat.map(([k, v]) => [k, v.bezeichnung || "", F(v.u, 3)])); }

  y += 10;
  absatz("Die Berechnung ermittelt die Norm-Heizlast unter den genannten Randbedingungen. Sie ersetzt keine Prüfung vor Ort. Abweichungen zwischen Plan und Ausführung (Fenster, Dämmung, Raumnutzung) verändern das Ergebnis. Bitte die Werte vor der Bestellung des Wärmeerzeugers mit dem ausführenden Fachbetrieb abstimmen.", { groesse: 8, farbe: GRAU });
  if (firma.name) { y += 10; absatz(`Erstellt von ${firma.name}${firma.ort ? ", " + firma.ort.replace(/^\d{5}\s*/, "") : ""}, ${new Date().toLocaleDateString("de-DE", { timeZone: "Europe/Berlin" })}`, { groesse: 8.5 }); }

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
