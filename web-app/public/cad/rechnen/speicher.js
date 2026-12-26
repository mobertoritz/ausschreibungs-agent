// =====================================================================
//  TGA-CAD – Größe des Warmwasserspeichers
//  wohnungenAusZeichnung(p)  Wohnungen mit Zimmerzahl und Ausstattung aus Räumen und Gegenständen
//  speicherGroesse(…)        Bedarfskennzahl N nach dem Verfahren der DIN 4708, dazu der kleinste passende Speicher
//  Die Literzahl kommt aus Beispielwerten eines Herstellers (W.speicher.reihe): Jeder Speicher hat seine eigene Leistungskennzahl.
// =====================================================================
import { geschosseSortiert, mitte, raumBei } from "../modell.js";
import { wohnungen } from "../routing.js";
import { WERTE_STANDARD } from "./werte.js";
import { komma as kz, meldung } from "./netz.js";

export const BAD = { wanne: "Badewanne", wanne_gross: "große Badewanne", dusche: "Dusche", dusche_spar: "Dusche mit Sparbrause", dusche_luxus: "Luxusdusche" };
const ART = { wanne_eck: "wanne_gross", wanne: "wanne", wanne_frei: "wanne", dusche: "dusche", dusche_rinne: "dusche", dusche_stoepsel: "dusche" }, RANG = ["wanne_gross", "wanne", "dusche"];
const name = (r) => `${r.name || r.nutzung || ""}`, KUECHE = /k(ü|ue)che|kochen/i, ZIMMER = /wohn|schlaf|kind|\bess|b(ü|ue)ro|arbeit|g[aä]st|zimmer/i, KEIN = /\bwc\b|toilette|bad|dusch|wasch|technik|keller|treppe/i;
export const istZimmer = (r) => ZIMMER.test(name(r)) && !KEIN.test(name(r)); // Küche, Bad und Flur zählen nicht als Raum

/** → [{ id, name, raeume, bad: Art oder "", stellen }]. Die Wohnung heißt nach ihrer Küche, id = Raum-id der Küche */
export function wohnungenAusZeichnung(p) {
  const raeume = p.elemente.filter((e) => e.typ === "raum" && e.umriss && e.umriss.length > 2), kuechen = raeume.filter((r) => KUECHE.test(name(r)) && !/wasch/i.test(name(r))), aus = [];
  const zapf = p.elemente.filter((e) => e.typ === "gegenstand" && ART[e.art]).map((e) => ({ art: ART[e.art], raum: raumBei(p, e.geschoss, e.p) }));
  const dazu = (id, titel, l, teiler = 1) => {
    const z = zapf.filter((x) => l.includes(x.raum));
    aus.push({ id, name: titel, raeume: Math.round(l.filter(istZimmer).length / teiler), bad: RANG.find((a) => z.some((x) => x.art === a)) || "", stellen: z.length / teiler });
  };
  if (!raeume.length) return aus;
  if (kuechen.length < 2) { dazu((kuechen[0] || raeume[0]).id, "Wohnung", raeume); return aus; } // ein Haushalt, auch über mehrere Geschosse
  for (const g of geschosseSortiert(p)) {
    const hier = raeume.filter((r) => r.geschoss === g.id), k = kuechen.filter((r) => r.geschoss === g.id), w = wohnungen(p, g.id); let nr = 0;
    const gruppe = (r) => { const n = w && w(mitte(r.umriss)); return n > 0 ? n : null; }, fertig = new Set();
    for (const r of k) {
      const n = gruppe(r); if (n && fertig.has(n)) continue; fertig.add(n);
      dazu(r.id, k.length > 1 ? `${g.name}, Wohnung ${++nr}` : g.name, n ? hier.filter((x) => gruppe(x) === n) : hier.filter((x) => !gruppe(x)), n ? 1 : k.filter((x) => !gruppe(x)).length);
    }
  }
  return aus;
}

const stufe = (tabelle, x) => { const l = Object.entries(tabelle).map(([a, b]) => [Number(a), b]).sort((a, b) => a[0] - b[0]); return (l.find(([a]) => a >= x - 1e-9) || l[l.length - 1])[1]; };
/** Anteil der Leistungskennzahl, der bei dieser Speichertemperatur übrig bleibt (dazwischen geradlinig). null = zu kalt */
export function tempFaktor(t, tabelle) {
  const l = Object.entries(tabelle).map(([a, b]) => [Number(a), b]).sort((a, b) => a[0] - b[0]); if (t < l[0][0]) return null;
  for (let i = 1; i < l.length; i++) if (t <= l[i][0]) return l[i - 1][1] + (l[i][1] - l[i - 1][1]) * (t - l[i - 1][0]) / (l[i][0] - l[i - 1][0]);
  return l[l.length - 1][1];
}
/** wohnungen = [{ name, raeume, personen?, bad }], anzahl = Speicher nebeneinander → { n, noetig (Leistungskennzahl je Speicher bei 60 °C), liter (je Speicher), nl, kw, personen, wohnungen, rechenweg, meldungen } */
export function speicherGroesse({ wohnungen: l, temp, anzahl = 1 }, { werte = WERTE_STANDARD } = {}) {
  const S = werte.speicher, t = temp ?? S.temp, f = tempFaktor(t, S.temp_faktor), meldungen = [], klein = l.length > 0 && l.every((w) => w.raeume <= S.klein_bis);
  const w = l.map((x) => { const vor = klein ? S.klein_personen : stufe(S.personen, Math.max(1, x.raeume)), personen = x.personen ?? vor, bad = x.bad || "wanne"; return { ...x, vorgabe: vor, personen, bad, angenommen: !x.bad, wh: personen * S.bedarf[bad] }; });
  const wh = w.reduce((s, x) => s + x.wh, 0), n = wh / (S.normal_personen * S.bedarf.wanne), personen = w.reduce((s, x) => s + x.personen, 0);
  const rechenweg = [...w.map((x) => `${x.name}: ${kz(x.personen, 1)} Personen × ${kz(S.bedarf[x.bad], 0)} Wh (${BAD[x.bad]}) = ${kz(x.wh, 0)} Wh`), `Bedarfskennzahl N: ${kz(wh, 0)} / (${kz(S.normal_personen, 1)} × ${kz(S.bedarf.wanne, 0)}) = ${kz(n, 2)}`];
  const r = { n, noetig: null, liter: null, nl: null, kw: null, personen, wohnungen: w, temp: t, rechenweg, meldungen };
  if (!(n > 0)) { meldungen.push(meldung("fehler", "Es wohnt niemand in den Wohnungen. Bitte die Personen eintragen.")); return r; }
  if (f == null) { meldungen.push(meldung("fehler", `Mit ${kz(t, 0)} °C im Speicher lässt sich keine Größe nennen. Bitte mindestens ${Math.min(...Object.keys(S.temp_faktor).map(Number))} °C eintragen.`)); return r; }
  const noetig = r.noetig = n / f / anzahl, treffer = [...S.reihe].sort((a, b) => a[0] - b[0]).find((x) => x[1] >= noetig - 1e-9);
  if (f < 1) rechenweg.push(`Speicher mit ${kz(t, 0)} °C schafft nur ${kz(f * 100, 0)} %: nötig ist eine Leistungskennzahl von ${kz(n / f, 2)}`);
  if (anzahl > 1) rechenweg.push(`Verteilt auf ${anzahl} Speicher: je ${kz(noetig, 2)}`);
  const ohne = w.filter((x) => x.angenommen); if (ohne.length) meldungen.push(meldung("info", `${ohne.length === 1 ? ohne[0].name : `In ${ohne.length} Wohnungen`}: Keine Badewanne und keine Dusche gezeichnet. Gerechnet ist mit einer Badewanne.`));
  if (!treffer) { const g = [...S.reihe].sort((a, b) => b[0] - a[0])[0]; meldungen.push(meldung("fehler", `Nötig ist eine Leistungskennzahl von ${kz(noetig, 1)}. Der größte Speicher der Liste (${kz(g[0], 0)} l) hat ${kz(g[1], 1)}. Bitte mehrere Speicher setzen oder den Hersteller fragen.`)); return r; }
  [r.liter, r.nl, r.kw] = treffer;
  rechenweg.push(`Gewählt: ${kz(r.liter, 0)} l, Leistungskennzahl rund ${kz(r.nl, 1)} (Beispiel eines Herstellers bei 60 °C und mindestens ${kz(r.kw, 0)} kW)`, `Zum Vergleich: ${kz(personen, 1)} Personen brauchen am Tag ${kz(personen * S.liter_tag[0], 0)} bis ${kz(personen * S.liter_tag[1], 0)} l mit 45 °C`);
  if (r.liter * anzahl > S.grossanlage) meldungen.push(meldung(t < 60 ? "warnung" : "info", `Über ${kz(S.grossanlage, 0)} l gilt das als Großanlage. Am Austritt des Speichers müssen immer 60 °C sein${t < 60 ? `, eingetragen sind ${kz(t, 0)} °C` : ""}.`));
  return r;
}
