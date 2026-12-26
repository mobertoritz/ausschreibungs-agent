// =====================================================================
//  TGA-CAD – Leitungsnetz als Baum
//
//  netz = { knoten: [{ id, name?, ... }], strecken: [{ id, a, b, laenge, ... }] }
//  baum() richtet das Netz von der Quelle (Hausanschluss, Speicher,
//  Wärmeerzeuger) oder dem Kanalanschluss aus und meldet Zeichenfehler.
// =====================================================================

export const zahl = (x) => (x === "" || x == null || !Number.isFinite(Number(x)) ? null : Number(x));
export const komma = (x, n = 2) => (x == null || !Number.isFinite(x) ? "–" : x.toFixed(n).replace(".", ","));

export function meldung(stufe, text, ziel = {}) { return { stufe, text, ...ziel }; }

/**
 * Ergebnis: { ordnung: [strecken-id von der Wurzel nach außen], s: Map id → {…strecke, oben, unten, eltern, kinder},
 *             verbraucher unterhalb je Strecke, meldungen }
 */
export function baum(netz, wurzel, istVerbraucher) {
  const meldungen = [];
  const knoten = new Map((netz.knoten || []).map((k) => [k.id, k]));
  const nachbarn = new Map([...knoten.keys()].map((id) => [id, []]));
  for (const s of netz.strecken || []) {
    if (!knoten.has(s.a) || !knoten.has(s.b)) { meldungen.push(meldung("fehler", "Eine Leitung hat kein gültiges Ende.", { strecke: s.id })); continue; }
    if (s.a === s.b) continue;
    nachbarn.get(s.a).push(s); nachbarn.get(s.b).push(s);
  }
  const s = new Map(), ordnung = [], besucht = new Set([wurzel]), ring = new Set();
  const letzte = new Map(); // Knoten → Strecke, über die er erreicht wird
  const schlange = [wurzel];
  while (schlange.length) {
    const k = schlange.shift();
    for (const st of nachbarn.get(k) || []) {
      if (s.has(st.id)) continue;
      const ziel = st.a === k ? st.b : st.a;
      if (besucht.has(ziel)) { ring.add(st.id); continue; }
      besucht.add(ziel);
      const eltern = letzte.get(k) || null;
      s.set(st.id, { ...st, oben: k, unten: ziel, eltern, kinder: [], verbraucher: [] });
      if (eltern) s.get(eltern).kinder.push(st.id);
      letzte.set(ziel, st.id);
      ordnung.push(st.id); schlange.push(ziel);
    }
  }
  if (ring.size) meldungen.push(meldung("fehler", "Die Leitungen bilden einen Ring. Bitte an einer Stelle trennen, gerechnet werden nur verzweigte Netze.", { strecke: [...ring][0] }));
  for (const k of knoten.values()) {
    if (k.id === wurzel || !istVerbraucher(k)) continue;
    if (!besucht.has(k.id)) { meldungen.push(meldung("fehler", `${k.name || "Gegenstand"} ist nicht mit dem Netz verbunden.`, { knoten: k.id })); continue; }
    for (let id = letzte.get(k.id); id; id = s.get(id).eltern) s.get(id).verbraucher.push(k.id);
  }
  // Leitung zum Ausdehnungsgefäß: kein Verbraucher, aber auch kein offenes Ende
  for (const k of knoten.values()) if (k.gefaess && besucht.has(k.id)) for (let id = letzte.get(k.id); id; id = s.get(id).eltern) s.get(id).gefaess = true;
  for (const st of netz.strecken || []) {
    if (st.a === st.b || ring.has(st.id) || s.has(st.id) || !knoten.has(st.a) || !knoten.has(st.b)) continue;
    meldungen.push(meldung("warnung", "Diese Leitung hängt nicht am Netz und wird nicht gerechnet.", { strecke: st.id }));
  }
  for (const id of ordnung) {
    const x = s.get(id);
    if (!(zahl(x.laenge) >= 0)) { x.laenge = 0; meldungen.push(meldung("fehler", "Länge der Leitung fehlt.", { strecke: id })); }
    if (!x.verbraucher.length && !x.gefaess) meldungen.push(meldung("warnung", "Am Ende dieser Leitung ist nichts angeschlossen.", { strecke: id }));
  }
  return { knoten, s, ordnung, letzte, besucht, meldungen, ring: ring.size > 0 };
}

// Weg von einem Knoten zurück zur Wurzel (Strecken von außen nach innen)
export function weg(b, knoten) {
  const l = [];
  for (let id = b.letzte.get(knoten); id; id = b.s.get(id).eltern) l.push(b.s.get(id));
  return l;
}

// Rohre einer Rohrart, der Größe nach
const reihen = new WeakMap();
export const reiheVon = (R) => { if (!reihen.has(R)) reihen.set(R, [...R.reihe].sort((a, b) => a[2] - b[2])); return reihen.get(R); };
// Platz in reihe, der mindestens so groß ist wie Platz j in reihe2 (andere Rohrart: nach Nennweite)
export function mindestens(reihe, i, reihe2, j) {
  if (reihe === reihe2) return Math.max(i, j);
  const k = reihe.findIndex((r) => r[0] >= reihe2[j][0]);
  return Math.max(i, k < 0 ? reihe.length - 1 : k);
}
