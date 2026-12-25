// TGA-CAD – „Ganzes Haus“: Woran erkennt das Programm, dass ein Element noch dem Ablauf gehört?
// Jedes automatisch entstandene Element trägt haus: { s: Schritt, spur }. Passt die Spur nicht mehr, hat es jemand verändert, dann gehört es dem Nutzer.
const FELDER = ["typ", "art", "geschoss", "medium", "p", "punkte", "umriss", "drehung", "spiegel", "breite", "hoehe", "tiefe", "dn", "text", "ziel", "vorlage", "strang", "pfeil", "fest", "rohrart", "stil", "name", "status", "notiz", "z", "lage"];
const fein = (x) => (typeof x === "number" ? Math.round(x * 1000) / 1000 || 0 : Array.isArray(x) ? x.map(fein) : x), leer = (v) => v == null || v === false || v === "";
export function kurzwert(t) { let h = 5381; for (let i = 0; i < t.length; i++) h = ((h * 33) ^ t.charCodeAt(i)) >>> 0; return h.toString(36); }
export const spurVon = (e) => kurzwert(FELDER.filter((k) => !leer(e[k])).map((k) => k + JSON.stringify(fein(e[k]))).join());
export const ausHaus = (e) => !!(e && e.haus) && (e.haus.spur === spurVon(e) || (e.typ === "text" && !!e.bezug && !!(e.auto || {}).p && JSON.stringify(fein(e.auto.p)) === JSON.stringify(fein(e.p)))); // Beschriftung ist nur mitgewandert
// Leitungen, die nur mitgezogen wurden, weil etwas anderes verschoben wurde, gehören weiter dem Ablauf.
export const vorDemZiehen = (p) => p.elemente.filter((e) => e.typ === "leitung" && e.haus).map((e) => ({ e, alt: e.punkte.map((q) => [...q]) }));
export function mitgezogen(vorher, selbst) {
  for (const { e, alt } of vorher) if (e.haus && !selbst.has(e.id) && JSON.stringify(alt) !== JSON.stringify(e.punkte) && ausHaus({ ...e, punkte: alt })) e.haus = { ...e.haus, spur: spurVon(e) };
}
