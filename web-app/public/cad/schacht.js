// =====================================================================
//  TGA-CAD – Schacht mit Leitungen setzen (Rechenkern, ohne Oberfläche)
//  Aus den gewünschten Leitungen und ihren Nennweiten folgt, wie groß der Schacht sein muss. Mit einem Klick entstehen
//  Schacht, Steigstränge mit passenden Pfeilen und die Deckendurchbrüche in allen gewählten Geschossen.
//  Platz je Leitung = Rohr außen + Dämmung, dazwischen „abstand“, außen herum die Luft aus den Durchbruch-Regeln.
//  Übliche Erfahrungswerte, keine Normwerte. Platz für Abschottungen (Brandschutz) muss der Planer prüfen.
// =====================================================================
import { MEDIEN, geschosseSortiert, neuesElement, rund } from "./modell.js";
import { regelnAus } from "./routing.js";
import { daemmungVon } from "./daemmung.js";
import { radius } from "./hoehen.js";
import { autoBeschriften, naechsterStrang } from "./bearbeiten.js";
import { einfuegen, einstellung, ermitteln } from "./durchbrueche.js";

const AUF = new Set(["twk", "tww", "hvl", "lu"]); // fließt nach oben, alles andere nach unten
const REIHUNG = ["sw", "mw", "rw", "lu", "twk", "tww", "twz", "hvl", "hrl"];
const hoch = (x, s) => rund(Math.ceil(x / s - 1e-6) * s, 3);
export const ABSTAND = 0.05;

/**
 * Wie groß muss der Schacht sein? rohre = [{ medium, dn }], opt = { reihen: 1 | 2, abstand (m), gedreht }
 * → { breite, tiefe, plaetze: [{ medium, dn, x, y, r }] }, x und y von der Mitte aus, r mit Dämmung
 */
export function schachtGroesse(p, rohre, { reihen = 1, abstand = ABSTAND, gedreht = false } = {}) {
  if (!rohre || !rohre.length) throw new Error("Bitte mindestens eine Leitung wählen.");
  const E = einstellung(p), regeln = regelnAus((p.einstellungen || {}).routing);
  const l = [...rohre].sort((a, b) => REIHUNG.indexOf(a.medium) - REIHUNG.indexOf(b.medium) || b.dn - a.dn).map((x) => ({ medium: x.medium, dn: x.dn, r: radius(x.medium, x.dn, daemmungVon(regeln, x.medium, x.dn, "schacht")) }));
  const laenge = (z) => z.reduce((s, x) => s + 2 * x.r, 0) + abstand * Math.max(0, z.length - 1);
  let zeilen = [l];
  if (reihen === 2 && l.length > 1) { // so teilen, dass die längere Reihe möglichst kurz wird
    let best = Infinity; for (let i = 1; i < l.length; i++) { const m = Math.max(laenge(l.slice(0, i)), laenge(l.slice(i))); if (m < best - 1e-9) { best = m; zeilen = [l.slice(0, i), l.slice(i)]; } }
  }
  const dick = zeilen.map((z) => 2 * Math.max(...z.map((x) => x.r))), B = Math.max(...zeilen.map(laenge)), T = dick.reduce((s, x) => s + x, 0) + abstand * (zeilen.length - 1), plaetze = [];
  let y = T / 2;
  zeilen.forEach((z, i) => { let x = -B / 2; for (const k of z) { plaetze.push({ ...k, x: rund(x + k.r), y: rund(y - (i ? dick[i] - k.r : k.r)) }); x += 2 * k.r + abstand; } y -= dick[i] + abstand; });
  const breite = hoch(B + 2 * E.luft, E.stufe), tiefe = hoch(T + 2 * E.luft, E.stufe);
  return gedreht ? { breite: tiefe, tiefe: breite, plaetze: plaetze.map((k) => ({ ...k, x: rund(-k.y), y: k.x })) } : { breite, tiefe, plaetze };
}

// Pfeil je Geschoss: unten beginnt oder endet die Leitung, dazwischen geht sie durch. Schmutzwasser wird über Dach entlüftet.
export function pfeilFuer(medium, i, n, lueftung = true) {
  if (medium === "lu") return i === 0 ? "ende_lueftung" : "durch_lueftung";
  const auf = AUF.has(medium), oben = i === n - 1, unten = i === 0;
  if (n > 1 && unten) return auf ? "start_auf" : "ende_von_oben";
  if (oben && (medium === "sw" || medium === "mw") && lueftung) return "ab_lueftung";
  if (n > 1 && oben) return auf ? "ende_von_unten" : "start_ab";
  return auf ? "durch_auf" : "durch_ab";
}

/**
 * Schacht setzen, ändert p. q = Mitte, opt = { rohre, reihen, abstand, gedreht, von, bis (Geschoss-Ids), lueftung }
 * → { name, breite, tiefe, straenge: [Nummern], durchbrueche: [Nummern] }
 */
export function schachtSetzen(p, q, opt) {
  const g = schachtGroesse(p, opt.rohre, opt), alle = geschosseSortiert(p), i0 = Math.max(0, alle.findIndex((x) => x.id === opt.von)), i1 = opt.bis ? alle.findIndex((x) => x.id === opt.bis) : alle.length - 1;
  const etagen = alle.slice(Math.min(i0, i1), Math.max(i0, i1) + 1), neu = new Set(), nummern = [];
  let nr = 1; while (p.elemente.some((e) => e.typ === "bereich" && e.name === "Schacht " + nr)) nr++;
  const name = "Schacht " + nr, B = g.breite / 2, T = g.tiefe / 2;
  for (const x of etagen) p.elemente.push(neuesElement("bereich", { geschoss: x.id, art: "schacht", name, umriss: [[-B, -T], [B, -T], [B, T], [-B, T]].map(([a, b]) => [rund(q[0] + a), rund(q[1] + b)]) }));
  for (const k of g.plaetze) {
    const strang = naechsterStrang(p, k.medium); nummern.push(strang);
    etagen.forEach((x, i) => { const e = neuesElement("strang", { geschoss: x.id, medium: k.medium, dn: k.dn, strang, p: [rund(q[0] + k.x), rund(q[1] + k.y)], pfeil: pfeilFuer(k.medium, i, etagen.length, opt.lueftung !== false) }); p.elemente.push(e); neu.add(e.id); });
  }
  const da = [];
  for (const d of ermitteln(p)) if (d.els.some((i) => neu.has(i)) && d.els.every((i) => neu.has(i))) da.push(einfuegen(p, { ...d, auto: true }));
  for (const x of etagen) autoBeschriften(p, x.id, { ids: [...neu, ...da.filter((d) => d.geschoss === x.id).map((d) => d.id)] });
  return { name, breite: g.breite, tiefe: g.tiefe, straenge: nummern, durchbrueche: da.map((d) => d.nr) };
}
export const vorgabe = () => REIHUNG.map((medium) => ({ medium, name: MEDIEN[medium].name, dn: { sw: 100, twk: 25, tww: 20, twz: 15, hvl: 25, hrl: 25 }[medium] || MEDIEN[medium].dn, anzahl: { sw: 1, twk: 1, tww: 1 }[medium] || 0 }));
