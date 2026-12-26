// =====================================================================
//  TGA-CAD – Ausdehnungsgefäß für Heizung und Trinkwasser
//  Reine Rechnung ohne Zeichnung. Drücke in bar Überdruck, Inhalte in Liter, Höhen in m.
//  NOCH NICHT MIT DER NORM ABGEGLICHEN. Werte und Quellen: werte.js, Block „ausdehnung“.
//    gefaessHeizung({ inhalt, hoehe, temp, ventil, … })      → { liter, noetig, vordruck, fuelldruck, enddruck, rechenweg, meldungen }
//    gefaessTrinkwasser({ speicher, ruhedruck, ventil, … })  → dasselbe
//  gewaehlt = von Hand festgelegte Größe: Sie bleibt stehen und wird geprüft (reicht: true / false).
// =====================================================================
import { WERTE_STANDARD } from "./werte.js";
import { komma as kz, meldung } from "./netz.js";

/** Ausdehnung des Wassers in %, zwischen den Tabellenwerten geradlinig. Über der Tabelle: null */
export function ausdehnungProzent(temp, tabelle = WERTE_STANDARD.ausdehnung.prozent) {
  const l = [[10, 0], ...Object.entries(tabelle).map(([t, x]) => [Number(t), x])].sort((a, b) => a[0] - b[0]);
  if (!(temp <= l[l.length - 1][0])) return null;
  const i = l.findIndex(([t]) => temp <= t); if (i <= 0) return 0;
  const [a, b] = [l[i - 1], l[i]]; return a[1] + (b[1] - a[1]) * (temp - a[0]) / (b[0] - a[0]);
}
const leer = (text) => ({ liter: null, noetig: null, reicht: false, rechenweg: [], meldungen: [meldung("fehler", text)] });
// Größe aus der Reihe oder von Hand; passt(l) prüft eine Größe, noetig ist die rechnerische Größe
function waehlen(r, reihe, gewaehlt, passt) {
  const l = [...reihe].sort((a, b) => a - b), liter = gewaehlt > 0 ? gewaehlt : l.find(passt) ?? null, o = { ...r, liter, reicht: liter != null && passt(liter), hand: gewaehlt > 0 };
  if (liter == null) o.meldungen.push(meldung("fehler", `Nötig sind ${kz(r.noetig, 0)} l. Das größte Gefäß der Reihe hat ${kz(l[l.length - 1], 0)} l. Bitte auf mehrere Gefäße aufteilen.`));
  else if (!o.reicht) o.meldungen.push(meldung("fehler", `Das eingetragene Gefäß mit ${kz(liter, 0)} l ist zu klein. Nötig sind ${kz(r.noetig, 1)} l.`));
  else o.rechenweg.push(o.hand ? `Eingetragen: ${kz(liter, 0)} l, reicht` : `Gewählt: ${kz(liter, 0)} l, das nächstgrößere Gefäß`);
  return o;
}

export function gefaessHeizung({ inhalt, hoehe, temp, ventil, vordruck, gewaehlt }, { werte = WERTE_STANDARD } = {}) {
  const A = werte.ausdehnung, H = A.heizung, sv = ventil ?? H.ventil, n = ausdehnungProzent(temp, A.prozent);
  if (!(inhalt > 0)) return leer("Der Wasserinhalt der Anlage ist nicht bekannt.");
  if (n == null) return leer(`Für ${kz(temp, 0)} °C gibt es keinen Ausdehnungswert.`);
  const p0min = hoehe / 10 + H.vordruck_zuschlag, p0 = vordruck ?? Math.max(p0min, H.vordruck_min), pe = sv - H.ventil_abstand, ve = inhalt * n / 100, meldungen = [];
  if (vordruck != null && vordruck < p0min - 1e-9) meldungen.push(meldung("warnung", `Der eingetragene Vordruck von ${kz(vordruck, 1)} bar ist zu klein. Für ${kz(hoehe, 1)} m Höhe sind mindestens ${kz(p0min, 1)} bar nötig.`));
  const f = (pe - p0) / (pe + 1), fuell = p0 + H.fuell_zuschlag;
  if (fuell >= pe) return leer(`Das Sicherheitsventil mit ${kz(sv, 1)} bar passt nicht zum Vordruck von ${kz(p0, 1)} bar. Bitte ein Ventil mit höherem Ansprechdruck wählen.`);
  // Wasservorlage: kleine Gefäße ein fester Anteil ihrer Größe, sonst Anteil des Anlageninhalts
  const vvGross = Math.max(H.vorlage_min, inhalt * H.vorlage_anteil), passt = (l) => l * f >= ve + (l <= H.klein_bis ? H.klein_vorlage * l : vvGross) - 1e-9;
  const klein = f > H.klein_vorlage ? ve / (f - H.klein_vorlage) : Infinity, istKlein = klein <= H.klein_bis, noetig = istKlein ? klein : Math.max((ve + vvGross) / f, 0);
  const rechenweg = [`Wasser in der Anlage: ${kz(inhalt, 0)} l`, `Ausdehnung bis ${kz(temp, 0)} °C: ${kz(n, 2)} % = ${kz(ve, 1)} l`,
    istKlein ? `Wasservorlage: ${kz(H.klein_vorlage * 100, 0)} % des Gefäßes (bis ${kz(H.klein_bis, 0)} l)` : `Wasservorlage: ${kz(vvGross, 1)} l`,
    vordruck != null ? `Vordruck ${kz(p0, 1)} bar, von Hand eingetragen` : `Vordruck: ${kz(hoehe, 1)} m Höhe / 10 + ${kz(H.vordruck_zuschlag, 1)} = ${kz(p0min, 1)} bar${p0 > p0min + 1e-9 ? `, mindestens ${kz(p0, 1)} bar` : ""}`,
    `Enddruck: Sicherheitsventil ${kz(sv, 1)} − ${kz(H.ventil_abstand, 1)} = ${kz(pe, 1)} bar`, `Nutzbar: (${kz(pe, 1)} − ${kz(p0, 1)}) / (${kz(pe, 1)} + 1) = ${kz(f * 100, 0)} % des Gefäßes`, `Nötig: ${kz(noetig, 1)} l`];
  return waehlen({ noetig, vordruck: p0, fuelldruck: fuell, enddruck: pe, ventil: sv, ausdehnung: ve, inhalt, rechenweg, meldungen }, H.reihe, gewaehlt, passt);
}

export function gefaessTrinkwasser({ speicher, ruhedruck, temp, ventil, gewaehlt }, { werte = WERTE_STANDARD } = {}) {
  const T = werte.ausdehnung.trinkwasser, sv = ventil ?? T.ventil, pa = ruhedruck ?? T.ruhedruck, t = temp ?? T.temp, n = ausdehnungProzent(t, werte.ausdehnung.prozent);
  if (!(speicher > 0)) return leer("Der Inhalt des Warmwasserspeichers fehlt.");
  if (n == null) return leer(`Für ${kz(t, 0)} °C gibt es keinen Ausdehnungswert.`);
  if (pa > sv * T.ruhe_max + 1e-9) return leer(`Der Ruhedruck von ${kz(pa, 1)} bar ist zu hoch für ein Sicherheitsventil mit ${kz(sv, 0)} bar. Bitte den Druckminderer auf höchstens ${kz(Math.floor(sv * T.ruhe_max * 10) / 10, 1)} bar stellen oder ein Ventil mit höherem Ansprechdruck wählen.`);
  const p0 = pa - T.vordruck_abstand, pe = sv * T.ende_anteil, ve = speicher * n * T.zuschlag / 100, f = (pe - pa) / (pe + 1) * (p0 + 1) / (pa + 1), noetig = ve / f;
  const rechenweg = [`Wasser im Speicher: ${kz(speicher, 0)} l`, `Ausdehnung bis ${kz(t, 0)} °C: ${kz(n * T.zuschlag, 2)} % = ${kz(ve, 1)} l`, `Vordruck: Ruhedruck ${kz(pa, 1)} − ${kz(T.vordruck_abstand, 1)} = ${kz(p0, 1)} bar`,
    `Enddruck: ${kz(T.ende_anteil * 100, 0)} % von ${kz(sv, 0)} bar = ${kz(pe, 1)} bar`, `Nutzbar: ${kz(f * 100, 0)} % des Gefäßes`, `Nötig: ${kz(noetig, 1)} l`];
  return waehlen({ noetig, vordruck: p0, fuelldruck: pa, enddruck: pe, ventil: sv, ausdehnung: ve, inhalt: speicher, rechenweg, meldungen: [] }, T.reihe, gewaehlt, (l) => l >= noetig - 1e-9);
}
