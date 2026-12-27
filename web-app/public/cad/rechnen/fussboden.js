// =====================================================================
//  TGA-CAD – Fußbodenheizung auslegen (Nassestrich, Rohr auf der Dämmung)
//
//  Die Wärmeabgabe kommt aus der Wärmeleitung, nicht aus Normtabellen:
//  Rohre im Abstand T liegen in einer Estrichplatte, unten gedämmt, oben
//  Belag und Übergang an den Raum. Das Temperaturfeld wird als Fourierreihe
//  gelöst (Reihe von Linienquellen in einer Platte). Daraus folgen
//    K_H     Wärmedurchgang Heizwasser → Raum in W/(m²K), q = K_H · Δθ_H
//    welle   heißeste Stelle über dem Rohr im Verhältnis zum Mittel
//  Kontrolle: eigene Gegenrechnung mit Differenzenverfahren (±0,3 %) und
//  Herstellertabellen von Uponor und TECE (diese liegen 0 bis 10 % höher,
//  die Auslegung hier ist also etwas vorsichtiger). Siehe Tests.
//  Δθ_H = logarithmische Übertemperatur des Heizwassers.
// =====================================================================
import { WERTE_STANDARD } from "./werte.js";
import { rohr, dichte } from "./hydraulik.js";
import { komma as kz, meldung, zahl } from "./netz.js";

// abstand, ueberdeckung, da, di in mm; lambdaE Estrich, lambdaR Rohr; rB = R_λ,B
export function waermeabgabe({ abstand, ueberdeckung, lambdaE, rB, da, di, lambdaR, alpha = 10.8 }) {
  const T = abstand / 1000, D = da / 1000, z0 = ueberdeckung / 1000 + D / 2, h = 1 / (1 / alpha + rB), bi = h / lambdaE;
  // Temperaturen über dem Raum bei 1 W/m² Fußboden (= T Watt je Meter Rohr)
  let summe = 0, welle = 1;
  for (let m = 1; m <= 400; m++) {
    const k = 2 * Math.PI * m / T;
    if (k * z0 > 300) break;
    // über dem Rohr: f = cosh(kz) + bi/k·sinh(kz), darunter cosh(k(H−z)) mit H = Unterseite Rohr
    const f = Math.cosh(k * z0) + bi / k * Math.sinh(k * z0), fs = k * Math.sinh(k * z0) + bi * Math.cosh(k * z0);
    const a = 2 / lambdaE / (fs + f * k * Math.tanh(k * D / 2)); // Schwankung an der Estrichoberfläche
    summe += (a * f * lambdaE * k - 1) / m;                      // ohne die Spitze am Rohr, die steht im Logarithmus
    welle += a * h;
  }
  const estrich = 1 / h + z0 / lambdaE + T / (2 * Math.PI * lambdaE) * (Math.log(T / (Math.PI * D)) + summe);
  const wand = T * Math.log(da / di) / (2 * Math.PI * lambdaR);
  return { kh: 1 / (estrich + wand), welle };
}
// Eigene K_H-Werte aus der Werte-Datei: { "150": [K_H bei R_λ,B 0, 0.05, 0.10, 0.15] }
export function khTabelle(tab, abstand, rB) {
  const z = tab && tab[abstand]; if (!z) return null;
  const x = Math.min(3, Math.max(0, rB / 0.05)), i = Math.min(2, Math.floor(x));
  return z[i] + (z[i + 1] - z[i]) * (x - i);
}

// Zulässige Wärmestromdichte: heißeste Stelle an der Oberfläche höchstens dTmax über Raum
export const grenzleistung = (welle, dTmax) => 8.92 * Math.max(0, dTmax / welle) ** 1.1;
export const uebertemperatur = (vl, rl, ti) => (!(rl > ti) ? 0 : Math.abs(vl - rl) < 1e-6 ? vl - ti : (vl - rl) / Math.log((vl - ti) / (rl - ti)));
// Spreizung, bei der sich dT einstellt (Bisektion); null, wenn der Vorlauf nicht reicht
export function spreizungFuer(vl, ti, dT) {
  if (!(dT > 0) || dT >= vl - ti) return null;
  let lo = 1e-6, hi = vl - ti - 1e-6;
  for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (uebertemperatur(vl, vl - m, ti) > dT) lo = m; else hi = m; }
  return (lo + hi) / 2;
}

export const LAGEN_UNTEN = { beheizt: "über beheiztem Raum", unbeheizt: "über unbeheiztem Raum", erdreich: "über Erdreich", aussenluft: "über Außenluft" };

/**
 * raum = { id, name, flaeche (beheizbar, m²), heizlast (W), temperatur, bad?, belag? (R_λ,B), anbindung? (m einfacher Weg),
 *          abstand? (mm, von Hand), laengen? ([m] je gezeichnetem Heizkreis, samt Zuleitung), daemmung?, temp_unten?, unten? ("beheizt" | "unbeheizt" | "erdreich" | "aussenluft") }
 */
export function fbhRaum(raum, opt = {}) {
  const alle = opt.werte || WERTE_STANDARD, F = alle.fbh, R = alle.rohre[opt.rohr || F.rohr] || alle.rohre.fbh16, meldungen = [], w = [];
  const vl = zahl(opt.vorlauf) ?? F.vorlauf, A = zahl(raum.flaeche), phi = zahl(raum.heizlast), ti = zahl(raum.temperatur) ?? (raum.bad ? 24 : 20), name = raum.name || "Raum";
  const fehler = (t) => ({ id: raum.id, name, ok: false, meldungen: [meldung("fehler", `${name}: ${t}`, { raum: raum.id })], rechenweg: [] });
  if (!(A > 0)) return fehler("Fläche fehlt.");
  if (!(phi > 0)) return fehler("Heizlast fehlt. Bitte am Raum eintragen oder aus dem Heizlast-Projekt übernehmen.");
  if (!(vl > ti)) return fehler(`Der Vorlauf (${kz(vl, 0)} °C) muss wärmer als der Raum (${kz(ti, 0)} °C) sein.`);
  const rB = zahl(raum.belag) ?? (raum.bad ? F.belag_bad : F.belag);
  if (rB > F.belag_max) meldungen.push(meldung("warnung", `${name}: Der Bodenbelag dämmt stärker als erlaubt (${kz(rB)} statt höchstens ${kz(F.belag_max)} m²K/W).`, { raum: raum.id }));
  const q = phi / A, dTo = (raum.bad ? F.oberflaeche.bad : F.oberflaeche.wohnen) - ti;
  w.push(`Nötig: ${kz(phi, 0)} W / ${kz(A, 1)} m² = ${kz(q, 0)} W/m²`);
  if (dTo <= 0) return fehler("Der Raum ist wärmer als die erlaubte Bodentemperatur.");
  const fall = (T) => {
    const k = waermeabgabe({ abstand: T, ueberdeckung: F.ueberdeckung, lambdaE: F.lambda_estrich, rB, da: R.da, di: R.di, lambdaR: R.lambda, alpha: F.alpha });
    k.kh = khTabelle(F.kh_tabelle, T, rB) ?? k.kh;
    const grenz = grenzleistung(k.welle, dTo), spMin = Math.min(F.spreizung_min, (vl - ti) * 0.6);
    const qMax = Math.min(grenz, k.kh * uebertemperatur(vl, vl - spMin, ti)); // mehr geht mit diesem Vorlauf nicht
    return { T, ...k, grenz, spMin, qMax, vorlauf: ti + q / k.kh + F.spreizung_min / 2 };
  };
  const T0 = zahl(raum.abstand), faelle = (T0 > 0 ? [T0] : [...F.abstaende].sort((a, b) => b - a)).map(fall);
  let f = faelle.find((x) => x.qMax >= q - 1e-9), reicht = true;
  if (!f) { reicht = false; f = faelle.reduce((a, b) => (b.qMax > a.qMax ? b : a)); }
  const qIst = reicht ? q : f.qMax, dT = qIst / f.kh;
  const sp = Math.min(F.spreizung_max, spreizungFuer(vl, ti, dT) ?? f.spMin), spreizung = Math.max(f.spMin, sp);
  w.push(`Verlegeabstand ${kz(f.T / 10, 0)} cm: Boden gibt ${kz(f.kh)} W/m² je Grad Übertemperatur ab (Belag ${kz(rB)} m²K/W, ${F.ueberdeckung} mm Estrich über dem Rohr)`);
  w.push(`Höchstens ${kz(f.grenz, 0)} W/m², damit der Boden nirgends über ${raum.bad ? F.oberflaeche.bad : F.oberflaeche.wohnen} °C warm wird`);
  w.push(`Heizwasser ${kz(vl, 1)}/${kz(vl - spreizung, 1)} °C, das sind ${kz(uebertemperatur(vl, vl - spreizung, ti), 1)} K über dem Raum, gebraucht werden ${kz(dT, 1)} K`);
  // Wärme nach unten zählt für die Wassermenge mit
  const lage = (F.unten || {})[raum.unten], soll = lage ? lage.daemmung : F.daemmung, daemm = zahl(raum.daemmung) ?? soll, tU = zahl(raum.temp_unten) ?? (lage ? lage.temp : F.temp_unten);
  w.push(`${LAGEN_UNTEN[raum.unten] || LAGEN_UNTEN.beheizt}: Dämmung unter dem Rohr ${kz(daemm)} m²K/W, darunter ${kz(tU, 0)} °C`);
  if (daemm < soll - 1e-9) meldungen.push(meldung("warnung", `${name}: Die Dämmung unter der Fußbodenheizung ist zu dünn (${kz(daemm)} statt mindestens ${kz(soll)} m²K/W, ${LAGEN_UNTEN[raum.unten] || LAGEN_UNTEN.beheizt}).`, { raum: raum.id }));
  const rUnten = daemm + F.decke + 1 / F.alpha_unten, rOben = 1 / F.alpha + rB + F.ueberdeckung / 1000 / F.lambda_estrich;
  const qU = Math.max(0, (qIst * rOben + ti - tU) / rUnten);
  const lh = A * (qIst + qU) / (1.163 * spreizung), anb = zahl(raum.anbindung) ?? F.anbindung, rohrFlaeche = A / (f.T / 1000);
  let n = 1, laenge, dp, x;
  const L = (raum.laengen || []).filter((v) => v > 0); // Rohrschlangen sind gezeichnet: Anzahl und Länge stehen fest, der längste Kreis bestimmt den Druck
  if (L.length) {
    n = L.length; laenge = Math.max(...L); x = rohr((lh * laenge) / L.reduce((s, v) => s + v, 0) / 3600, R.di, R.k, vl - spreizung / 2); dp = x.r * laenge * 1.1 / 100;
    if (laenge > F.kreis_max * 1.02) meldungen.push(meldung("warnung", `${name}: Der längste gezeichnete Heizkreis hat ${kz(laenge, 0)} m, vorgesehen sind höchstens ${kz(F.kreis_max, 0)} m.`, { raum: raum.id }));
    if (dp > F.dp_max * 1.02) meldungen.push(meldung("warnung", `${name}: Der längste gezeichnete Heizkreis braucht ${kz(dp, 0)} mbar, vorgesehen sind höchstens ${kz(F.dp_max, 0)} mbar.`, { raum: raum.id }));
  } else for (; n <= 30; n++) { laenge = rohrFlaeche / n + 2 * anb; x = rohr(lh / n / 3600, R.di, R.k, vl - spreizung / 2); dp = x.r * laenge * 1.1 / 100; if (laenge <= F.kreis_max + 1e-9 && dp <= F.dp_max) break; }
  if (n > 30) { n = 30; meldungen.push(meldung("fehler", `${name}: Mit ${kz(anb, 0)} m Anbindung passt kein Heizkreis unter ${F.kreis_max} m. Verteiler näher setzen.`, { raum: raum.id })); }
  w.push(`Nach unten gehen ${kz(qU, 0)} W/m², zusammen ${kz(lh, 0)} l/h`);
  w.push(L.length ? `${n === 1 ? "Ein Heizkreis" : `${n} Heizkreise`} wie gezeichnet, ${n === 1 ? "" : "der längste "}${kz(laenge, 0)} m ${R.name}, ${kz(lh / 60, 1)} l/min im Raum und ${kz(dp, 0)} mbar` : `${n} ${n === 1 ? "Heizkreis" : "Heizkreise"} zu ${kz(laenge, 0)} m ${R.name} (mit ${kz(2 * anb, 0)} m Anbindung), je ${kz(lh / n / 60, 1)} l/min und ${kz(dp, 0)} mbar`);
  const rest = Math.max(0, phi - qIst * A);
  if (!reicht) {
    const best = Math.min(...faelle.map((y) => y.vorlauf)), durchBoden = Math.max(...faelle.map((y) => y.grenz)) < q;
    meldungen.push(meldung("warnung", `${name}: Es fehlen ${kz(rest, 0)} W. ` + (durchBoden ? "Der Boden darf nicht wärmer werden, hier hilft nur eine zusätzliche Heizfläche." : `Nötig wären etwa ${Math.ceil(best)} °C Vorlauf oder ein zusätzlicher Heizkörper.`), { raum: raum.id }));
  }
  if (x.v > 0 && x.v < 0.05) w.push("Sehr wenig Durchfluss, am Verteiler schwer einzustellen");
  return { id: raum.id, name, ok: reicht && !meldungen.some((m) => m.stufe === "fehler"), flaeche: A, heizlast: phi, temperatur: ti, abstand: f.T, kh: f.kh, q, q_ist: qIst, q_grenz: f.grenz, q_unten: qU,
    oberflaeche: ti + (qIst / 8.92) ** (1 / 1.1), vorlauf: vl, ruecklauf: vl - spreizung, spreizung, vorlauf_noetig: Math.min(...faelle.map((y) => y.vorlauf)), unten: raum.unten || "beheizt", daemmung: daemm, kreise: n, laenge_kreis: laenge, rohr_m: L.length ? L.reduce((s, v) => s + v, 0) : laenge * n, gezeichnet: L.length > 0, rohr: R.name,
    lh, lh_kreis: lh / n, lmin_kreis: lh / n / 60, dp, geschwindigkeit: x.v, leistung: qIst * A, rest, belag: rB, anbindung: anb, meldungen, rechenweg: w, liter: Math.PI * (R.di / 2000) ** 2 * (L.length ? L.reduce((s, v) => s + v, 0) : laenge * n) * 1000 * (dichte(20) / 1000) };
}
export const fbhRechnen = (raeume, opt = {}) => {
  const l = raeume.map((r) => fbhRaum(r, opt));
  return { raeume: l, meldungen: l.flatMap((r) => r.meldungen), lh: l.reduce((s, r) => s + (r.lh || 0), 0), kreise: l.reduce((s, r) => s + (r.kreise || 0), 0), rohr_m: l.reduce((s, r) => s + (r.rohr_m || 0), 0), dp: Math.max(0, ...l.map((r) => r.dp || 0)) };
};
