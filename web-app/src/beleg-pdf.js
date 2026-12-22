// =====================================================================
//  Angebot und Rechnung als PDF (Briefbogen nach DIN 5008, Form B)
//  Kleinunternehmer: keine Umsatzsteuer, Hinweis nach § 19 UStG.
//  Pflichtangaben einer Rechnung (§ 14 Abs. 4 UStG): Name und Anschrift
//  von Leistendem und Empfänger, Steuernummer, Datum, fortlaufende Nummer,
//  Art und Umfang der Leistung, Zeitpunkt der Leistung, Entgelt.
// =====================================================================
import { Pdf, A4, mm, breite, umbrechen } from "./pdf.js";
import { qrCode, epcText } from "./qr.js";

export const MARKEN = {
  heizlast: { name: "heizlast-profi.de", zusatz: "Heizlastberechnung nach DIN EN 12831", web: "heizlast-profi.de",
    mail: "info@heizlast-profi.de", dunkel: "#0f1e33", akzent: "#f5a623" },
  bim: { name: "BIM und CAD", zusatz: "TGA-Planung · BIM-Datenarbeit · Entwässerung", web: "bimundcad.de",
    mail: "info@bimundcad.de", dunkel: "#0a1220", akzent: "#1aa595" },
};

export const euro = (n) => {
  const v = Math.round((Number(n) || 0) * 100) / 100;
  const [g, k] = Math.abs(v).toFixed(2).split(".");
  return (v < 0 ? "-" : "") + g.replace(/\B(?=(\d{3})+(?!\d))/g, ".") + "," + k + " €";
};
export const datumDE = (iso) => {
  const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}.${m[2]}.${m[1]}` : String(iso || "");
};
const mengeDE = (n) => String(Math.round((Number(n) || 0) * 100) / 100).replace(".", ",");
// Kaufmännisch auf Cent runden, bei Minus genauso wie bei Plus (sonst hebt ein Storno die Rechnung nicht genau auf)
export const cent = (n) => { const v = Number(n) || 0; return Math.sign(v) * Math.round((Math.abs(v) + 1e-9) * 100) / 100 || 0; };
export const posSumme = (p) => cent((Number(p.menge) || 0) * (Number(p.preis) || 0));
export const summe = (pos) => cent((pos || []).reduce((s, p) => s + posSumme(p), 0));

const GRAU = "#5b6372", TEXT = "#1a1a1a", LINIE = "#c9c9c9";
const L = mm(25), R = A4.b - mm(20), BREIT = R - L;

/**
 * d = { art: "angebot"|"rechnung", marke, absender:{name,strasse,ort,tel,steuernummer,iban,bic,bank},
 *       kunde:{name,firma,zusatz,strasse,ort}, nummer, datum, projekt_nr, leistung_von, leistung_bis,
 *       betreff, einleitung, positionen:[{text,menge,einheit,preis}], schluss, faellig, gueltig_bis, entwurf,
 *       infoliste:{titel,einleitung,punkte:[text],schluss} (nur Angebot, src/infoliste.js) }
 */
export function belegPdf(d) {
  const M = MARKEN[d.marke] || MARKEN.bim;
  const a = d.absender || {};
  const k = d.kunde || {};
  const istRechnung = d.art === "rechnung";
  const titel = d.titel || `${istRechnung ? "Rechnung" : "Angebot"} ${d.nummer || ""}`.trim();
  const pdf = new Pdf({ titel, autor: a.name || "" });

  // --- Briefkopf ---
  const kopf = () => {
    pdf.rechteck(0, 0, A4.b, mm(4), { fuellung: M.dunkel });
    pdf.rechteck(0, mm(4), mm(60), mm(1.2), { fuellung: M.akzent });
    pdf.text(L, mm(19), M.name, { groesse: 18, fett: true, farbe: M.dunkel });
    pdf.text(L, mm(24.5), M.zusatz, { groesse: 8.5, farbe: GRAU });
    const rechts = [a.name, a.strasse, a.ort, a.tel ? "Tel. " + a.tel : "", M.mail, M.web].filter(Boolean);
    rechts.forEach((t, i) => pdf.text(R, mm(13) + i * 10.5, t, { groesse: 8, farbe: i === 0 ? TEXT : GRAU, fett: i === 0, rechts: true }));
  };
  // --- Fußzeile mit Bank und Steuernummer ---
  const fuss = (nr, von) => {
    const y = A4.h - mm(22);
    pdf.linie(L, y, R, y, { farbe: LINIE });
    const sp = [
      [a.name, a.strasse, a.ort],
      [a.tel ? "Tel. " + a.tel : "", M.mail, M.web],
      [a.bank ? a.bank : "Bankverbindung", a.iban ? "IBAN " + a.iban : "IBAN bitte in den Einstellungen eintragen", a.bic ? "BIC " + a.bic : ""],
      [a.steuernummer ? "Steuernummer " + a.steuernummer : "Steuernummer bitte eintragen", "Kleinunternehmer nach § 19 UStG", `Seite ${nr} von ${von}`],
    ];
    const x = [0, 0.21, 0.44, 0.75].map((f) => L + f * BREIT);
    sp.forEach((z, i) => z.filter(Boolean).forEach((t, j) => pdf.text(x[i], y + 11 + j * 9, t, { groesse: 6.8, farbe: GRAU })));
  };

  kopf();
  // Anschriftfeld (Form B: 45 mm von oben)
  const absZeile = [a.name, a.strasse, a.ort].filter(Boolean).join(" · ");
  pdf.text(L, mm(48), absZeile, { groesse: 7, farbe: GRAU });
  pdf.linie(L, mm(49.2), L + breite(absZeile, 7), mm(49.2), { staerke: 0.3, farbe: GRAU });
  const empf = [k.firma, k.name && k.name !== k.firma ? k.name : "", k.zusatz, k.strasse, k.ort].filter(Boolean);
  empf.forEach((t, i) => pdf.text(L, mm(56) + i * 13, t, { groesse: 10.5 }));

  // Infoblock rechts
  const info = [
    [istRechnung ? "Rechnungsnummer" : "Angebotsnummer", d.nummer || "(Entwurf)"],
    [istRechnung ? "Rechnungsdatum" : "Datum", datumDE(d.datum)],
    d.projekt_nr ? ["Projekt", d.projekt_nr] : null,
    istRechnung && (d.leistung_von || d.leistung_bis) ? ["Leistungszeitraum",
      d.leistung_von && d.leistung_bis && d.leistung_von !== d.leistung_bis ? `${datumDE(d.leistung_von)} – ${datumDE(d.leistung_bis)}` : datumDE(d.leistung_bis || d.leistung_von)] : null,
    !istRechnung && d.gueltig_bis ? ["Gültig bis", datumDE(d.gueltig_bis)] : null,
    istRechnung && d.faellig ? ["Zahlbar bis", datumDE(d.faellig)] : null,
  ].filter(Boolean);
  const ix = mm(125);
  info.forEach(([t, v], i) => {
    pdf.text(ix, mm(56) + i * 13, t, { groesse: 8.5, farbe: GRAU });
    pdf.text(R, mm(56) + i * 13, v, { groesse: 9, fett: i === 0, rechts: true });
  });

  let y = mm(103);
  if (d.entwurf) pdf.text(R, y - 22, "ENTWURF – nicht versenden", { groesse: 9, fett: true, farbe: "#c0392b", rechts: true });
  if (d.vermerk) pdf.text(R, y - 22, d.vermerk, { groesse: 9, fett: true, farbe: "#c0392b", rechts: true });
  pdf.text(L, y, titel, { groesse: 15, fett: true, farbe: M.dunkel });
  y += 18;
  if (d.betreff) {
    for (const z of umbrechen(d.betreff, BREIT, 10.5, true)) { pdf.text(L, y, z, { groesse: 10.5, fett: true }); y += 14; }
  }
  y += 8;

  const seitenUmbruch = (bedarf) => {
    if (y + bedarf <= A4.h - mm(32)) return false;
    pdf.neueSeite(); kopf(); y = mm(40); return true;
  };
  const absatz = (t, opt = {}) => {
    for (const z of umbrechen(t, BREIT, 10)) { seitenUmbruch(14); pdf.text(L, y, z, { groesse: 10, ...opt }); y += 14; }
  };
  if (d.einleitung) { absatz(d.einleitung); y += 8; }

  // --- Positionstabelle ---
  const sp = { pos: L + 4, text: L + 30, menge: L + BREIT - 175, preis: L + BREIT - 90, betrag: R - 4 };
  const textBreite = sp.menge - 40 - sp.text;
  const tabKopf = () => {
    pdf.rechteck(L, y - 11, BREIT, 17, { fuellung: "#eef0f3" });
    pdf.text(sp.pos, y, "Pos.", { groesse: 8.5, fett: true });
    pdf.text(sp.text, y, "Leistung", { groesse: 8.5, fett: true });
    pdf.text(sp.menge, y, "Menge", { groesse: 8.5, fett: true, rechts: true });
    pdf.text(sp.preis, y, "Einzelpreis", { groesse: 8.5, fett: true, rechts: true });
    pdf.text(sp.betrag, y, "Betrag", { groesse: 8.5, fett: true, rechts: true });
    y += 18;
  };
  tabKopf();
  (d.positionen || []).forEach((p, i) => {
    const zeilen = umbrechen(p.text || "", textBreite, 9.5);
    const hoehe = zeilen.length * 12.5 + 6;
    if (seitenUmbruch(hoehe + 10)) tabKopf();
    pdf.text(sp.pos, y, String(i + 1), { groesse: 9.5 });
    zeilen.forEach((z, j) => pdf.text(sp.text, y + j * 12.5, z, { groesse: 9.5 }));
    pdf.text(sp.menge, y, `${mengeDE(p.menge)} ${p.einheit || ""}`.trim(), { groesse: 9.5, rechts: true });
    pdf.text(sp.preis, y, euro(p.preis), { groesse: 9.5, rechts: true });
    pdf.text(sp.betrag, y, euro(posSumme(p)), { groesse: 9.5, rechts: true });
    y += hoehe;
    pdf.linie(L, y - 9, R, y - 9, { staerke: 0.3, farbe: "#dddddd" });
  });
  seitenUmbruch(60);
  y += 4;
  pdf.linie(sp.preis - 60, y - 9, R, y - 9, { staerke: 0.8, farbe: M.dunkel });
  pdf.text(sp.preis, y + 4, istRechnung ? "Rechnungsbetrag" : "Gesamtbetrag", { groesse: 10.5, fett: true, rechts: true });
  pdf.text(sp.betrag, y + 4, euro(summe(d.positionen)), { groesse: 10.5, fett: true, rechts: true });
  y += 26;
  absatz("Gemäß § 19 UStG wird keine Umsatzsteuer berechnet (Kleinunternehmerregelung).", { farbe: GRAU });
  y += 10;
  // Zusatzleistungen: kann der Kunde dazunehmen, stehen nicht im Gesamtbetrag
  if (!istRechnung && (d.zusatz || []).length) {
    seitenUmbruch(60);
    pdf.text(L, y, "Auf Wunsch zusätzlich (nicht im Gesamtbetrag enthalten)", { groesse: 10, fett: true }); y += 16;
    for (const p of d.zusatz) {
      const zeilen = umbrechen(p.text || "", sp.preis - 60 - L, 9.5);
      seitenUmbruch(zeilen.length * 12.5 + 6);
      zeilen.forEach((z, j) => pdf.text(L + (j ? 8 : 0), y + j * 12.5, (j ? "" : "+ ") + z, { groesse: 9.5 }));
      pdf.text(sp.betrag, y, `${Number(p.menge) !== 1 ? `${mengeDE(p.menge)} ${p.einheit || ""} · ` : ""}${euro(posSumme(p))}`, { groesse: 9.5, rechts: true });
      y += zeilen.length * 12.5 + 4;
    }
    y += 10;
  }
  if (d.schluss) { absatz(d.schluss); y += 10; }
  // GiroCode (EPC-QR): Kunde scannt mit der Banking-App, Betrag und Verwendungszweck sind eingetragen
  if (istRechnung && d.girocode && !d.entwurf) {
    let q = null;
    try { q = qrCode(epcText(d.girocode), { stufe: "M" }); } catch (e) { q = null; }
    if (q) {
      const kante = mm(27), modul = kante / (q.groesse + 2);
      seitenUmbruch(kante + 20);
      const x0 = L, y0 = y - 6;
      pdf.rechteck(x0, y0, kante, kante, { fuellung: "#ffffff" });
      for (let r = 0; r < q.groesse; r++) {
        for (let c = 0; c < q.groesse; c++) {
          if (!q.module[r][c]) continue;
          let n = 1; while (c + n < q.groesse && q.module[r][c + n]) n++;
          pdf.rechteck(x0 + (c + 1) * modul, y0 + (r + 1) * modul, n * modul + 0.05, modul + 0.05, { fuellung: "#000000" });
          c += n - 1;
        }
      }
      const tx = x0 + kante + mm(5);
      pdf.text(tx, y0 + 16, "Bequem bezahlen mit GiroCode", { groesse: 9.5, fett: true });
      pdf.text(tx, y0 + 29, "Mit der Banking-App scannen: Empfänger, Betrag und", { groesse: 8.5, farbe: GRAU });
      pdf.text(tx, y0 + 40, "Verwendungszweck sind schon eingetragen.", { groesse: 8.5, farbe: GRAU });
      y = y0 + kante + 18;
    }
  }
  seitenUmbruch(40);
  pdf.text(L, y, "Mit freundlichen Grüßen", { groesse: 10 }); y += 26;
  pdf.text(L, y, a.name || "", { groesse: 10 });

  // Infoliste (nur Angebot): was der Kunde für die Bearbeitung liefern soll, zum Abhaken (src/infoliste.js)
  const il = d.infoliste;
  if (!istRechnung && il && (il.punkte || []).length) {
    y += 34;
    // Ganze Liste möglichst auf einer Seite: passt sie hier nicht mehr, aber auf eine neue Seite, dort beginnen
    const hoch = 42 + umbrechen(il.einleitung || "", BREIT, 10).length * 14 + il.punkte.reduce((s, p) => s + umbrechen(p, BREIT - 18, 9.5).length * 12.5 + 5, 0)
      + (il.schluss ? 6 + umbrechen(il.schluss, BREIT, 10).length * 14 : 0);
    if (hoch < A4.h - mm(72)) seitenUmbruch(hoch); else seitenUmbruch(110);
    pdf.rechteck(L, y - 13, BREIT, 20, { fuellung: "#eef0f3" });
    pdf.rechteck(L, y - 13, mm(1.2), 20, { fuellung: M.akzent });
    pdf.text(L + 10, y, il.titel || "Was ich für die Bearbeitung brauche", { groesse: 11, fett: true, farbe: M.dunkel });
    y += 22;
    if (il.einleitung) { absatz(il.einleitung); y += 4; }
    const kasten = 8, einzug = 18;
    for (const p of il.punkte) {
      const zeilen = umbrechen(p, BREIT - einzug, 9.5);
      seitenUmbruch(zeilen.length * 12.5 + 8);
      // leeres Kästchen zum Abhaken
      const kx = L + 1, ky = y - kasten + 1;
      pdf.linie(kx, ky, kx + kasten, ky, { staerke: 0.6, farbe: GRAU });
      pdf.linie(kx, ky + kasten, kx + kasten, ky + kasten, { staerke: 0.6, farbe: GRAU });
      pdf.linie(kx, ky, kx, ky + kasten, { staerke: 0.6, farbe: GRAU });
      pdf.linie(kx + kasten, ky, kx + kasten, ky + kasten, { staerke: 0.6, farbe: GRAU });
      zeilen.forEach((z, j) => pdf.text(L + einzug, y + j * 12.5, z, { groesse: 9.5 }));
      y += zeilen.length * 12.5 + 5;
    }
    if (il.schluss) { y += 6; absatz(il.schluss, { farbe: GRAU }); }
  }

  // Widerruf und AGB (nur Angebot, nur wenn Mo sie freigegeben hat; src/rechtliches.js)
  for (const [ueber, t] of !istRechnung && d.recht ? [["Widerrufsbelehrung", d.recht.widerruf], ["Allgemeine Geschäftsbedingungen", d.recht.agb]] : []) {
    if (!t) continue;
    pdf.neueSeite(); kopf(); y = mm(40);
    pdf.text(L, y, ueber, { groesse: 13, fett: true, farbe: M.dunkel }); y += 20;
    let vorher = ""; // Überschrift = kurze Zeile nach einer Leerzeile
    for (const zeile of String(t).split("\n")) {
      const nachLeer = !vorher.trim(); vorher = zeile;
      if (!zeile.trim()) { y += 6; continue; }
      const titelzeile = nachLeer && zeile.length < 45 && !/[.:,)*]$/.test(zeile);
      for (const z of umbrechen(zeile, BREIT, 9, titelzeile)) { seitenUmbruch(12); pdf.text(L, y, z, { groesse: 9, fett: titelzeile }); y += 12; }
    }
  }

  const n = pdf.seiten.length;
  pdf.seiten.forEach((s, i) => { pdf.s = s; fuss(i + 1, n); });
  return pdf.bytes();
}
