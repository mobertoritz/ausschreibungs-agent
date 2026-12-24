// =====================================================================
//  TGA-CAD – Abwasser bemessen (Schmutz-, Regen- und Mischwasser)
//
//  Läuft ohne Browser und ohne Zeichnung. Eingabe ist ein Baum, der zum
//  Kanal zeigt:
//    teile: [{ id,
//      nach,              // id des Teils flussabwärts, null = am Kanal
//      art?,              // "einzelanschluss" | "sammelanschluss" | "fallstrang" | "grundleitung"; fehlt sie, wird sie erkannt
//      senkrecht?,        // true hilft beim Erkennen von Fallleitungen
//      gegenstaende?: [{ name, du, dn, wc?, kueche?, regen? (l/s) }],   // direkt am Teil angeschlossen
//      du?, wc?, kuechen?, dn_min?, regen?,                     // oder schon zusammengefasst
//      rohr? (eigene Rohrart, begrenzt die Nennweiten), laenge?, boegen?, hoehe?, gefaelle? (cm/m = %), belueftet?, aussen?, dnFest?, name? }]
//    opt: { k: 0.5, werte }
//  Ausgabe: { teile: { [id]: { dn, art, durchfluss, summeDu, geschwindigkeit, auslastung, text, rechenweg: [Text], warnung } }, meldungen }
//
//  Grundlage: Qww = K · √ΣDU, mindestens der größte einzelne Anschlusswert.
//  Liegende Leitungen werden mit Prandtl-Colebrook gerechnet. Regen kommt
//  zum Schmutzwasser dazu (Mischwasser). Regenfallleitungen nach Wyly-Eaton.
//  Pumpendruckleitungen und Nebenlüftungen gehören nicht dazu.
// =====================================================================
import { WERTE_STANDARD } from "./werte.js";
import { teilgefuellt, regenFall } from "./hydraulik.js";
import { komma as kz, meldung, zahl } from "./netz.js";

export const ABWASSER_ARTEN = { einzelanschluss: "Einzelanschluss", sammelanschluss: "Sammelanschluss", fallstrang: "Fallleitung", grundleitung: "Sammel- oder Grundleitung" };

// Längen und Höhen auf 10 cm genau vergleichen, so wie sie in der Meldung stehen (sonst „1,0 m statt höchstens 1,0 m“)
const mehr = (x, grenze) => Math.round(x * 10) > Math.round(grenze * 10);

export function abwasserRechnen(teile, opt = {}) {
  const W = (opt.werte || WERTE_STANDARD).abwasser, RW = (opt.werte || WERTE_STANDARD).regen, K = zahl(opt.k) || W.k.wohnen, meldungen = [], aus = {};
  // Nennweiten, die es in der Rohrart gibt. Ohne Rohrart (Schema) gilt die ganze Auswahl.
  const rohre = (opt.werte || WERTE_STANDARD).rohre, auswahl = (art) => { const R = art && rohre[art], l = [...W.dn_auswahl].sort((a, b) => a - b); if (!R || !R.reihe) return l; const da = R.reihe.map((r) => r[0]); return [...new Set([...l, ...(R.dn_dazu || [])])].filter((d) => da.includes(d) && W.di[d]).sort((a, b) => a - b); };
  const kIdx = K <= 0.5 ? 0 : K <= 0.7 ? 1 : 2;
  const t = new Map();
  for (const x of teile) t.set(x.id, { ...x, oben: [] });
  for (const x of t.values()) {
    if (x.nach == null) continue;
    if (t.has(x.nach)) t.get(x.nach).oben.push(x.id);
    else { meldungen.push(meldung("fehler", `${x.name || "Ein Teil"} endet an einem Teil, das es nicht gibt.`, { teil: x.id })); x.nach = null; }
  }
  // Reihenfolge von oben nach unten (Kreise fallen auf)
  const ordnung = [], offen = new Map([...t.values()].map((x) => [x.id, x.oben.length]));
  const bereit = [...t.values()].filter((x) => !x.oben.length).map((x) => x.id);
  while (bereit.length) {
    const id = bereit.pop(); ordnung.push(id);
    const n = t.get(id).nach;
    if (n != null) { offen.set(n, offen.get(n) - 1); if (!offen.get(n)) bereit.push(n); }
  }
  if (ordnung.length < t.size) meldungen.push(meldung("fehler", "Die Abwasserleitungen laufen im Kreis. Bitte eine Verbindung trennen."));

  for (const id of ordnung) {
    const dns = auswahl(t.get(id).rohr), naechste = (dn) => dns.find((d) => d >= dn) ?? null, R = rohre[t.get(id).rohr];
    const x = t.get(id), o = x.oben.map((i) => t.get(i)), weg = [], warn = [];
    const g = x.gegenstaende || [];
    // Summen: eigene Gegenstände und alles, was von oben kommt
    x.sDu = g.reduce((s, y) => s + (zahl(y.du) || 0), 0) + (zahl(x.du) || 0) + o.reduce((s, y) => s + y.sDu, 0);
    x.sRegen = g.reduce((s, y) => s + (zahl(y.regen) || 0), 0) + (zahl(x.regen) || 0) + o.reduce((s, y) => s + y.sRegen, 0);
    x.duMax = Math.max(0, ...g.map((y) => zahl(y.du) || 0), zahl(x.du_max) || (x.wc ? 2 : 0), ...o.map((y) => y.duMax));
    x.wcs = g.filter((y) => y.wc).length + (Number(x.wc) || 0) + o.reduce((s, y) => s + y.wcs, 0);
    x.kue = g.filter((y) => y.kueche).length + (Number(x.kuechen) || 0) + o.reduce((s, y) => s + y.kue, 0);
    x.anzahl = g.length + (g.length ? 0 : zahl(x.anzahl) ?? (x.du ? 2 : 0)) + o.reduce((s, y) => s + y.anzahl, 0);
    const mitFall = o.some((y) => y.art === "fallstrang" || y.unterFall);
    x.unterFall = mitFall;
    if (!ABWASSER_ARTEN[x.art]) x.art = x.senkrecht ? "fallstrang" : mitFall || x.sRegen > 0 ? "grundleitung" : x.anzahl <= 1 ? "einzelanschluss" : "sammelanschluss";
    // Längster liegender Weg bis hierher (für die Grenzen der unbelüfteten Anschlussleitung)
    const anschl = o.filter((y) => /anschluss/.test(y.art));
    x.weg = (zahl(x.laenge) || 0) + Math.max(0, ...anschl.map((y) => y.weg));
    // Ein Belüftungsventil am Anfang des längsten Wegs belüftet auch die Stücke danach
    if (/anschluss/.test(x.art) && anschl.length && anschl.reduce((a, b) => (b.weg > a.weg ? b : a)).belueftet) x.belueftet = true;
    x.bogen = (zahl(x.boegen) || 0) + (x.art === "einzelanschluss" ? Math.max(0, ...anschl.map((y) => y.bogen)) : 0);

    const wurzel = K * Math.sqrt(x.sDu), qww = Math.max(wurzel, x.duMax), q = qww + x.sRegen, regen = x.sRegen > 0, misch = regen && x.sDu > 0;
    if (x.sDu > 0) weg.push(`ΣDU = ${kz(x.sDu, 1)} l/s`);
    if (x.sDu > 0) weg.push(`Qww = K · √ΣDU = ${kz(K, 1)} · √${kz(x.sDu, 1)} = ${kz(wurzel)} l/s` + (x.duMax > wurzel ? `, größter Einzelwert ${kz(x.duMax, 1)} l/s ist maßgebend` : ""));
    else if (!regen) warn.push("Hier ist kein Abwasser angeschlossen.");
    if (regen) weg.push(misch ? `Dazu Regenwasser ${kz(x.sRegen)} l/s, zusammen ${kz(q)} l/s Mischwasser` : `Regenwasser ${kz(x.sRegen)} l/s`);

    // Mindestmaß aus Anschluss, WC und den Leitungen davor
    const wcMin = x.wcs ? Math.max(80, ...g.filter((y) => y.wc).map((y) => zahl(y.dn) || 80), ...(x.duMax >= 2.5 ? [100] : [])) : 0;
    const eigen = Math.max(0, zahl(x.dn_min) || 0, ...g.map((y) => zahl(y.dn) || 0));
    const vorher = Math.max(0, ...o.map((y) => y.dn || 0));
    const min = Math.max(eigen, wcMin, vorher);
    let dn = naechste(min || dns[0]), qMax = null, v = null;
    if (min) weg.push(`Mindestens DN ${min}: ${[eigen === min && "Anschluss des Gegenstands", wcMin === min && "WC angeschlossen", vorher === min && "Leitung davor, gegen die Fließrichtung wird nicht verengt"].filter(Boolean)[0]}`);
    const hoch = (passt) => dns.filter((d) => d >= (min || 0)).find(passt) ?? null;
    const liegend = () => {
      const L = W.liegend, gef = zahl(x.gefaelle) ?? L.gefaelle;
      const fuell = zahl(x.fuellung) ?? (regen ? RW.fuellung : L.fuellung), leistung = (d) => teilgefuellt(W.di[d], gef, fuell, L.kb);
      dn = hoch((d) => W.di[d] && leistung(d).q >= q);
      if (dn == null) { warn.push(`Auch DN ${dns[dns.length - 1]}${R ? " (" + R.name + ")" : ""} reicht bei ${kz(gef, 1)} cm/m Gefälle nicht. Mehr Gefälle, aufteilen${R && dns[dns.length - 1] < 200 ? " oder eine Rohrart mit größeren Nennweiten" : ""}.`); dn = dns[dns.length - 1]; }
      const l = leistung(dn); qMax = l.q; v = l.v;
      weg.push(`DN ${dn} (innen ${kz(W.di[dn], 0)} mm) schafft bei ${kz(gef, 1)} cm/m und ${kz(fuell, 1)} Füllung ${kz(l.q)} l/s mit ${kz(l.v)} m/s`);
      if (gef < L.gefaelle_min) warn.push(`Gefälle ${kz(gef, 1)} cm/m ist kleiner als ${kz(L.gefaelle_min, 1)} cm/m.`);
      else if (x.aussen && gef < 100 / dn - 1e-9) warn.push(`Außerhalb des Gebäudes mindestens 1:${dn} (${kz(100 / dn, 1)} cm/m) Gefälle.`);
      if (gef > 5) warn.push("Gefälle über 5 cm/m: Wasser kann den Feststoffen davonlaufen.");
      if (l.v < L.v_min) warn.push(`Fließgeschwindigkeit ${kz(l.v)} m/s ist kleiner als ${kz(L.v_min, 1)} m/s.`);
      if (l.v > L.v_max) warn.push(`Fließgeschwindigkeit ${kz(l.v)} m/s ist größer als ${kz(L.v_max, 1)} m/s.`);
    };

    if (x.art === "einzelanschluss") {
      const E = W.einzel, zuviel = [];
      if (mehr(x.weg, E.laenge)) zuviel.push(`${kz(x.weg, 1)} m lang statt höchstens ${kz(E.laenge, 1)} m`);
      if (x.bogen > E.boegen) zuviel.push(`${x.bogen} Bögen statt höchstens ${E.boegen}`);
      if (mehr(zahl(x.hoehe) || 0, E.hoehe)) zuviel.push(`${kz(x.hoehe, 1)} m Höhenunterschied statt höchstens ${kz(E.hoehe, 1)} m`);
      if (zuviel.length && !x.belueftet) warn.push(`Belüftung nötig: ${zuviel.join(", ")}.`);
      if (zahl(x.gefaelle) != null && x.gefaelle < (x.belueftet ? W.liegend.gefaelle_min : E.gefaelle)) warn.push(`Gefälle ${kz(x.gefaelle, 1)} cm/m ist zu klein, nötig ist ${kz(x.belueftet ? W.liegend.gefaelle_min : E.gefaelle, 1)} cm/m.`);
    } else if (x.art === "sammelanschluss") {
      const passt = (d) => W.sammel[d] && x.sDu <= W.sammel[d].du[kIdx] + 1e-9 && x.wcs <= W.sammel[d].wc;
      const s = hoch(passt);
      if (s != null) {
        dn = s; const S = W.sammel[s];
        weg.push(`DN ${s} darf als unbelüfteter Sammelanschluss ΣDU bis ${kz(S.du[kIdx], 1)} l/s${S.wc && S.wc < 99 ? ` und ${S.wc} WC` : ""} aufnehmen`);
        qMax = Math.max(K * Math.sqrt(S.du[kIdx]), q);
        if (mehr(x.weg, S.laenge) && !x.belueftet) {
          const s2 = hoch((d) => passt(d) && !mehr(x.weg, W.sammel[d].laenge));
          if (s2 != null) { weg.push(`${kz(x.weg, 1)} m sind für DN ${s} zu lang (höchstens ${S.laenge} m), daher DN ${s2}`); dn = s2; }
          else warn.push(`Belüftung nötig: ${kz(x.weg, 1)} m lang statt höchstens ${S.laenge} m.`);
        }
        const gMin = x.belueftet ? W.liegend.gefaelle_min : W.einzel.gefaelle;
        if (zahl(x.gefaelle) != null && x.gefaelle < gMin) warn.push(`Gefälle ${kz(x.gefaelle, 1)} cm/m ist zu klein, nötig ist ${kz(gMin, 1)} cm/m.`);
      } else {
        weg.push("Zu viel für einen unbelüfteten Sammelanschluss, als liegende Leitung gerechnet");
        if (!x.belueftet) warn.push("Belüftung nötig: zu viele Gegenstände für einen unbelüfteten Sammelanschluss.");
        liegend();
      }
    } else if (x.art === "fallstrang" && regen) {
      if (misch) warn.push("Regenwasser und Schmutzwasser brauchen getrennte Fallleitungen. Erst in der Grundleitung zusammenführen.");
      const kann = (d) => regenFall(W.di[d], RW.fall_fuellung, RW.fall_kb);
      dn = hoch((d) => W.di[d] && kann(d) >= q);
      if (dn == null) { warn.push("Der Abfluss ist für eine Fallleitung zu groß. Bitte auf mehrere Stränge verteilen."); dn = dns[dns.length - 1]; }
      qMax = kann(dn);
      weg.push(`Regenfallleitung DN ${dn} (innen ${kz(W.di[dn], 0)} mm) nimmt bei Füllungsgrad ${kz(RW.fall_fuellung)} ${kz(qMax, 1)} l/s auf`);
    } else if (x.art === "fallstrang") {
      const i = (x.innenradius ?? W.fall_innenradius) ? 1 : 0;
      const kuecheZuViel = (d) => d <= 70 && x.kue > W.fall_70_kuechen;
      dn = hoch((d) => W.fall[d] && W.fall[d][i] >= q - 1e-9 && !kuecheZuViel(d));
      if (dn == null) { warn.push(`Der Abfluss ist für eine Fallleitung zu groß. Bitte auf mehrere Stränge verteilen.`); dn = dns[dns.length - 1]; }
      qMax = (W.fall[dn] || [])[i] ?? null;
      weg.push(`Fallleitung DN ${dn} mit Hauptlüftung nimmt ${kz(qMax, 1)} l/s auf (Abzweige ${i ? "mit" : "ohne"} Innenradius)`);
      if (x.kue > W.fall_70_kuechen && dn > 70) weg.push(`Mehr als ${W.fall_70_kuechen} Küchen: DN 70 nicht erlaubt`);
    } else liegend();

    if (dn == null) { warn.push(`Kein passender Durchmesser in der Auswahl${R ? " (" + R.name + ")" : ""}.`); dn = dns[dns.length - 1]; }
    if (min && dn < min) warn.push(`Nötig ist mindestens DN ${min}, das gibt es ${R ? "als " + R.name + " " : ""}nicht. Bitte eine andere Rohrart wählen.`);
    else if (R && min && dn > min && dn === dns[0]) weg.push(`${R.name} gibt es erst ab DN ${dn}`);
    const noetig = dn, fest = zahl(x.dnFest);
    if (fest) {
      weg.push(`Von Hand festgelegt: DN ${fest}`);
      if (fest < noetig) warn.push(`Festgelegt ist DN ${fest}, nötig wäre DN ${noetig}.`);
      dn = fest;
    }
    x.dn = dn;
    aus[id] = { dn, dn_noetig: noetig, art: x.art, durchfluss: q, summeDu: x.sDu, regen: x.sRegen, geschwindigkeit: v, q_max: qMax, auslastung: qMax ? q / qMax : null, wc: x.wcs,
      text: `DN ${dn}`, ...(R && R.reihe ? { rohr: (R.reihe.find((r) => r[0] === dn) || [])[1] || "" } : {}), rechenweg: weg, warnung: warn.join(" ") };
    for (const w of warn) meldungen.push(meldung("warnung", w, { teil: id, name: x.name || ABWASSER_ARTEN[x.art] }));
  }
  return { teile: aus, meldungen, k: K };
}
