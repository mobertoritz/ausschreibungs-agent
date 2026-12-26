// TGA-CAD – kleine Helfer für „Ganzes Haus“ (ganzes-haus.js), ohne Oberfläche
import { MEDIEN, abstand, anschluesse, geschoss as geschossVon, imUmriss, insWelt, mitte, rund } from "./modell.js";
import { KATALOG } from "./katalog.js";
import { regelnAus } from "./routing.js";
import { schachtGroesse } from "./schacht.js";
import { nassraeume, wohnungszahl } from "./ganzes-haus-platz.js";
import { JE_METER, LITER } from "./zirkulation.js";

export const raumHat = (raum, e) => e.geschoss === raum.geschoss && imUmriss(raum.umriss, insWelt(e, [0, 0.1]));
// Braucht der Gegenstand einen Abfluss?
export const ausfluss = (p, e) => !(KATALOG[e.art] || {}).ende && anschluesse(e, p.massstab).some((a) => a.medium === "sw");

// Kommt vermutlich ein Zirkulationsstrang dazu? Die Zapfstellen gibt es beim Planen des Schachts noch nicht, deshalb nach den Räumen
export function zirkulationWahrscheinlich(p) {
  const R = regelnAus((p.einstellungen || {}).routing).trinkwasser, sp = p.elemente.find((e) => e.art === "speicher"); if (!sp || R.zirkulation === "nie") return false;
  if (R.zirkulation === "immer" || wohnungszahl(p) > 1) return true;
  const z = (geschossVon(p, sp.geschoss) || {}).z || 0;
  return nassraeume(p).some((x) => (Math.abs(x.m[0] - sp.p[0]) + Math.abs(x.m[1] - sp.p[1]) + Math.abs(geschossVon(p, x.raum.geschoss).z - z)) * JE_METER > LITER * 0.9);
}

// Neue Stränge in einem automatischen Schacht so aufreihen, wie seine Größe berechnet wurde (Rohr, Dämmung, Zwischenraum)
export function inPlaetze(p, alt) {
  const schaechte = []; let gut = true; // wahr, wenn alle Schächte neu gereiht sind
  for (const e of p.elemente) if (e.typ === "bereich" && e.art === "schacht" && e.haus && !schaechte.some((x) => abstand(mitte(x.umriss), mitte(e.umriss)) < 0.05)) schaechte.push(e);
  for (const s of schaechte) {
    const im = p.elemente.filter((e) => e.typ === "strang" && imUmriss(s.umriss, e.p)); if (!im.length || im.some((e) => alt.has(e.id))) { if (im.length) gut = false; continue; } // steht schon etwas darin, bleibt die Reihe
    const namen = [...new Set(im.map((e) => e.strang))]; if (new Set(im.map((e) => e.medium)).size !== namen.length) { gut = false; continue; }
    const g = schachtGroesse(p, namen.map((n) => { const e = im.find((x) => x.strang === n); return { medium: e.medium, dn: Math.max(e.dn || 0, MEDIEN[e.medium].gewerk === "abwasser" ? 100 : e.medium === "twz" ? 15 : 25) }; }));
    const [a, b, c] = s.umriss, l1 = abstand(a, b), l2 = abstand(b, c), u = l1 >= l2 ? [(b[0] - a[0]) / l1, (b[1] - a[1]) / l1] : [(c[0] - b[0]) / l2, (c[1] - b[1]) / l2], m = mitte(s.umriss);
    if (Math.max(l1, l2) < g.breite - 0.06) { gut = false; continue; }
    for (const e of im) { const k = g.plaetze.find((x) => x.medium === e.medium); if (k) e.p = [rund(m[0] + u[0] * k.x - u[1] * k.y), rund(m[1] + u[1] * k.x + u[0] * k.y)]; }
  }
  return gut;
}
