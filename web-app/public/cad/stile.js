// =====================================================================
//  TGA-CAD – Beschriftungsstile
//  Ein Stil legt für einen oder mehrere Maßstäbe fest, was beschriftet wird, wie groß und mit welchem Text.
//  projekt.beschriftungsstile = [Stil…] (fehlt es, gelten STILE), projekt.stil = Id des festen Stils der Zeichnung
//  oder leer (dann zählt der Maßstab). Höhen und Abstände in mm auf dem Papier.
// =====================================================================
const S = (id, name, massstaebe, mehr = {}) => {
  const s = {
    id, name, massstaebe, symbol: 1, linien: 1, farbe: "layer", freistellen: true,
    leitung: { an: true, hoehe: 2.5, vorlage: "{kurz} DN {dn}  {gefaelle}", min: 12 }, // min: kürzere Leitungen bleiben ohne Text
    strang: { an: true, hoehe: 2.5, vorlage: "{strang}  DN {dn}" },
    gegenstand: { an: false, hoehe: 2, vorlage: "{name}\n{leistung}" },
    raum: { an: true, hoehe: 2.5, zeilen: ["name", "flaeche", "werte"] },
    mass: { hoehe: 2.5, einheit: "m", detail: true, abstand: 12, reihe: 8 },
    text: { hoehe: 2.5 },
  };
  for (const [k, v] of Object.entries(mehr)) s[k] = v && typeof v === "object" ? { ...s[k], ...v } : v;
  return s;
};
export const STILE = [
  S("detail", "Detail 1:20", [20, 25], { leitung: { vorlage: "{kurz} DN {dn}  {gefaelle}", min: 15 }, gegenstand: { an: true, hoehe: 2.5 } }),
  S("ausfuehrung", "Ausführung 1:50", [50]),
  S("entwurf", "Entwurf 1:100", [75, 100], { symbol: 0.7, linien: 0.7, leitung: { hoehe: 1.8, vorlage: "{kurz} {dn}", min: 12 }, strang: { hoehe: 1.8, vorlage: "{strang}  {dn}" }, gegenstand: { hoehe: 1.8 }, raum: { hoehe: 2 }, mass: { hoehe: 1.8, einheit: "m_cm", abstand: 10, reihe: 7 }, text: { hoehe: 2 } }),
  S("uebersicht", "Übersicht 1:200", [200, 250, 500], { symbol: 0.5, linien: 0.5, leitung: { an: false, hoehe: 1.8, vorlage: "{kurz} {dn}", min: 15 }, strang: { hoehe: 1.8, vorlage: "{strang}" }, gegenstand: { hoehe: 1.8 }, raum: { hoehe: 1.8, zeilen: ["name"] }, mass: { hoehe: 1.8, einheit: "m_cm", detail: false, abstand: 8, reihe: 6 }, text: { hoehe: 1.8 } }),
];
export const MASSSTAEBE = [10, 20, 25, 50, 75, 100, 200, 250, 500];
export const EINHEITEN = { m: "Meter (3,51)", m_cm: "Meter, unter 1 m in cm (3,51 und 24)", cm: "Zentimeter (351)", mm: "Millimeter (3510)" };
export const RAUMZEILEN = { name: "Nummer und Name", flaeche: "Fläche", werte: "Temperatur und Heizlast" };
const klon = (x) => JSON.parse(JSON.stringify(x));

export const stile = (p) => (Array.isArray(p.beschriftungsstile) && p.beschriftungsstile.length ? p.beschriftungsstile : STILE);
// Stil für einen Maßstab: genau passend, sonst der mit dem nächstgelegenen Maßstab. → { stil, passend }
export function stilFuer(p, massstab) {
  const l = stile(p), da = l.find((s) => s.massstaebe.includes(massstab)); if (da) return { stil: da, passend: true };
  const weg = (s) => Math.min(...(s.massstaebe.length ? s.massstaebe : [1e9]).map((m) => Math.abs(Math.log(m / massstab))));
  return { stil: l.reduce((a, b) => (weg(b) < weg(a) - 1e-9 ? b : a)), passend: false };
}
export const stilVon = (p) => mitDurchbruch((p.stil && stile(p).find((s) => s.id === p.stil)) || stilFuer(p, p.massstab || 50).stil);
// Durchbrüche tragen Nummer, Maße und Lage in der Schriftgröße der Stränge, dafür gibt es keine eigene Einstellung
function mitDurchbruch(s) { return { ...s, durchbruch: { an: true, hoehe: s.strang.hoehe, vorlage: "{nr}\n{masse}\n{lage}" } }; }

const zahl = (x, std, min, max) => { const v = Number(x); return Number.isFinite(v) && x !== "" && x != null ? Math.min(max, Math.max(min, v)) : std; };
// Unvollständige oder unsinnige Angaben durch Vorgaben ersetzen
export function stilPruefen(roh) {
  const r = roh && typeof roh === "object" ? roh : {}, v = S("", "", []), o = (k) => ({ ...v[k], ...(r[k] && typeof r[k] === "object" ? r[k] : {}) }), aus = { ...v, ...r };
  aus.id = String(r.id || "stil" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5)); aus.name = String(r.name || "").trim().slice(0, 80) || "Stil ohne Namen";
  aus.massstaebe = [...new Set((Array.isArray(r.massstaebe) ? r.massstaebe : []).map(Number).filter((m) => m >= 1 && m <= 5000))].sort((a, b) => a - b);
  aus.symbol = zahl(r.symbol, 1, 0.3, 2); aus.linien = zahl(r.linien, 1, 0.3, 2); aus.farbe = r.farbe === "schwarz" ? "schwarz" : "layer"; aus.freistellen = r.freistellen !== false;
  for (const k of ["leitung", "strang", "gegenstand", "raum", "mass", "text"]) { aus[k] = o(k); aus[k].hoehe = zahl(aus[k].hoehe, v[k].hoehe, 1, 20); }
  for (const k of ["leitung", "strang", "gegenstand"]) aus[k].vorlage = String(aus[k].vorlage || v[k].vorlage).slice(0, 200);
  aus.leitung.min = zahl(aus.leitung.min, 12, 0, 200); aus.mass.abstand = zahl(aus.mass.abstand, 12, 3, 80); aus.mass.reihe = zahl(aus.mass.reihe, 8, 3, 40);
  if (!EINHEITEN[aus.mass.einheit]) aus.mass.einheit = "m";
  aus.raum.zeilen = (Array.isArray(aus.raum.zeilen) ? aus.raum.zeilen : []).filter((z) => RAUMZEILEN[z]);
  return aus;
}
// Anlegen oder ändern. Ein Maßstab gehört immer nur zu einem Stil: der zuletzt gespeicherte bekommt ihn.
export function stilSpeichern(p, stil) {
  const s = stilPruefen(stil), l = klon(stile(p)), i = l.findIndex((x) => x.id === s.id);
  if (i < 0) l.push(s); else l[i] = s;
  for (const x of l) if (x !== s) x.massstaebe = x.massstaebe.filter((m) => !s.massstaebe.includes(m));
  p.beschriftungsstile = l; return s;
}
export function stilLoeschen(p, id) {
  const l = klon(stile(p)).filter((s) => s.id !== id); if (!l.length) throw new Error("Ein Stil muss übrig bleiben.");
  p.beschriftungsstile = l; if (p.stil === id) p.stil = "";
  for (const x of p.layouts || []) if (x.stil === id) x.stil = "";
}
// Neuer Stil für einen Maßstab, abgeleitet vom nächstgelegenen
export function stilVorlage(p, massstab) {
  const s = klon(stilFuer(p, massstab).stil); delete s.id;
  return stilPruefen({ ...s, name: `Stil 1:${massstab}`, massstaebe: [massstab] });
}
