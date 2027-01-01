// =====================================================================
//  Geräte, Sanitärgegenstände und Armaturen aus einer IFC-Datei → bearbeitbare Gegenstände
//  Teil 1  geraeteLesen()   holt aus der Datei Name, Art und umschließenden Kasten (Weltlage, Meter). Aufruf: ifc-gebaeude.js
//  Teil 2  geraeteZuordnen() entscheidet, welcher Gegenstand des Katalogs das ist. Der Nutzer kann es im Fenster je Typ umstellen.
//  Teil 3  geraeteUebernehmen() legt sie ins Projekt, nach den Rohren.
//
//  Woran erkannt wird, in dieser Reihenfolge: Art in der Datei (TOILETPAN …), Name auf Deutsch oder Englisch, Größe und Höhe.
//  Das Letzte ist geraten und heißt deshalb „bitte prüfen“. Was niemand erkennt, wird ein „Eigenes Bauteil“ mit Namen und echten Maßen.
//  Welches Rohr wo anschließt, steht nicht in der Datei: Ein Rohrende, an dem kein anderes Rohr hängt und das am Gerät liegt, ist sein Anschluss.
// =====================================================================
import { KATALOG } from "../katalog.js";
import { HOEHEN, PLATTEN, SAEULEN, eintrag, hatMasse, istHeizkoerper } from "../bauteile.js";
import { MEDIEN, hoeheAbs, lot, neuesElement, rund } from "../modell.js";
import { strangBereich } from "../hoehen.js";
import { ausDatei, stockVon } from "./ifc-rohre.js";

const text = (v) => (v == null ? "" : typeof v === "object" ? String(v.v ?? "") : String(v)).trim();
const kennung = (guid) => "d" + String(guid).replace(/\$/g, "-").replace(/[^\w-]/g, "");

// ---------------------------------------------------------------------
//  1. Lesen
// ---------------------------------------------------------------------
const KLASSEN = ["IFCSANITARYTERMINAL", "IFCWASTETERMINAL", "IFCSPACEHEATER", "IFCBOILER", "IFCPUMP", "IFCTANK", "IFCUNITARYEQUIPMENT", "IFCHEATEXCHANGER", "IFCCHILLER", "IFCENERGYCONVERSIONDEVICE", "IFCFLOWMETER", "IFCVALVE", "IFCINTERCEPTOR", "IFCELECTRICAPPLIANCE", "IFCFLOWTERMINAL", "IFCFLOWMOVINGDEVICE", "IFCFLOWSTORAGEDEVICE", "IFCFLOWCONTROLLER", "IFCFIRESUPPRESSIONTERMINAL"];
const SAMMEL = { IFCFLOWTERMINAL: /^IFC(SANITARY|WASTE|FIRESUPPRESSION)TERMINALTYPE$/, IFCFLOWMOVINGDEVICE: /^IFCPUMPTYPE$/, IFCFLOWSTORAGEDEVICE: /^IFCTANKTYPE$/, IFCFLOWCONTROLLER: /^IFC(VALVE|FLOWMETER)TYPE$/ }; // IFC2x3: Was es ist, steht erst am Typ
const KATEGORIE = [[/^(plumbing fixtures|sanitärinstallationen)$/i, "IFCSANITARYTERMINAL"], [/^(mechanical equipment|plumbing equipment|hls-bauteile|mechanische geräte|sanitärgeräte)$/i, "GERAET"], [/^(pipe accessories|rohrzubehör)$/i, "ARMATUR"], [/^sprinklers?$/i, "IFCFIRESUPPRESSIONTERMINAL"]];

export function geraeteLesen({ A, T, alle, geo, typVon, gehoert, wert, koerper, kanten }) {
  const aus = [], dazu = (id, klasse, name) => {
    const t = koerper(id); if (!t.length) return; const m = geo.platz(id), a = A(id), ty = typVon.get(id), b = ty != null ? A(ty) : [];
    const w = Math.hypot(m[0], m[4]) > 0.5 ? Math.atan2(m[4], m[0]) : 0, c = Math.cos(w), s = Math.sin(w), k = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (let i = 0; i < t.length; i += 3) { const q = [t[i] * c + t[i + 1] * s, -t[i] * s + t[i + 1] * c, t[i + 2]]; for (let j = 0; j < 3; j++) { k[j] = Math.min(k[j], q[j]); k[j + 3] = Math.max(k[j + 3], q[j]); } }
    const welt = (x, y) => [x * c - y * s, x * s + y * c], vor = [...a, ...b].map((x) => x && x.e).find((x) => x && !["NOTDEFINED", "USERDEFINED", "ELEMENT"].includes(x)) || "";
    aus.push({ id, guid: a[0], klasse, vor, name, worte: [name, text(a[4]), text(b[2]), text(b[8])].join(" "), hersteller: text(wert(id, "Hersteller") || wert(id, "Manufacturer")),
      ecken: [welt(k[0], k[1]), welt(k[3], k[1]), welt(k[3], k[4]), welt(k[0], k[4])], z0: k[2], z1: k[5], ursprung: [m[3], m[7]], linien: kanten(t) });
  };
  const schoen = (id) => { const a = A(id), n = text(a[2]) || text(a[4]); return n.replace(/ \(\d+\)$/, "").replace(/:\d{4,}$/, ""); };
  for (const id of alle(...KLASSEN).filter(gehoert)) {
    const k = T(id), ty = T(typVon.get(id)), n = schoen(id).replace(/^(plumbing fixtures|sanitärinstallationen|mechanical equipment|hls-bauteile|plumbing equipment|pipe accessories|rohrzubehör|sprinklers?):/i, ""); let klasse = k;
    if (SAMMEL[k]) { if (ty && SAMMEL[k].test(ty)) klasse = ty.replace(/TYPE$/, ""); else if (ty || !artAusName(n)) continue; else klasse = "GERAET"; }
    if (k === "IFCENERGYCONVERSIONDEVICE" && ty) klasse = ty.replace(/TYPE$/, "");
    if (k === "IFCELECTRICAPPLIANCE" && !artAusName(`${n} ${text(A(id)[4])}`) && !/DISHWASHER|WASHINGMACHINE/.test(JSON.stringify(A(id)))) continue;
    if (/COIL|EVAPORATOR|CONDENSER/.test(klasse)) continue; dazu(id, klasse, n || "ohne Namen");
  }
  for (const id of alle("IFCBUILDINGELEMENTPROXY").filter(gehoert)) { const n = schoen(id), i = n.indexOf(":"); if (i < 0) continue; const k = KATEGORIE.find(([r]) => r.test(n.slice(0, i))); if (k) dazu(id, k[1], n.slice(i + 1).trim() || "ohne Namen"); }
  return aus;
}
/** Weltlage → Plan, hin wie in ifc-gebaeude.js: [x, y] → [x, y], dz wird von der Höhe abgezogen */
export const geraeteLegen = (l, hin, dz) => l.map(({ id, ...g }) => ({ ...g, ecken: g.ecken.map(hin), ursprung: hin(g.ursprung), z0: rund(g.z0 - dz), z1: rund(g.z1 - dz), linien: g.linien.map((x) => x.map(hin)) }));

// ---------------------------------------------------------------------
//  2. Was ist es?
// ---------------------------------------------------------------------
const VORDEFINIERT = { TOILETPAN: "wc", WCSEAT: "", CISTERN: "", WASHHANDBASIN: "waschtisch", SHOWER: "dusche", BATH: "wanne", BIDET: "bidet", URINAL: "urinal", SINK: "spuele", FLOORTRAP: "bodenablauf", FLOORWASTE: "bodenablauf", DISHWASHER: "geschirrspueler", WASHINGMACHINE: "waschmaschine", RADIATOR: "heizkoerper", EXPANSION: "hz_mag", CHECK: "tw_rv", ISOLATING: "hz_absperr", REGULATING: "hz_regulier", CIRCULATOR: "hz_pumpe", DIVERTING: "hz_umschalt" };
// Reihenfolge zählt: das Genauere zuerst
const NAMEN = [
  [/urinal|pissoir/, "urinal"], [/\bbidet/, "bidet"], [/doppelwasch|double (basin|lav|vanity)/, "doppelwaschtisch"], [/handwasch|hand ?rinse|cloakroom/, "handwaschbecken"],
  [/ausguss|mop sink|service sink|janitor/, "ausguss"], [/wasch(tisch|becken)|wash ?basin|washhand|lavator|vanity/, "waschtisch"], [/bodenablauf|floor drain|gully|duschrinne/, "bodenablauf"], [/dusch|shower/, "dusche"], [/wanne\b|bath ?tub|\btub\b/, "wanne"],
  [/\bwc\b|\bw\.c\.|toilet|klosett|water closet|tiefspül/, "wc"], [/geschirrsp|dishwasher/, "geschirrspueler"], [/waschmaschine|washing machine|clothes washer/, "waschmaschine"], [/spüle|\bsinks?\b|spülbecken/, "spuele"],
  [/handtuch|badheizk|towel/, "badheizkoerper"], [/röhren(heiz|radiat)|column radiator/, "roehrenheizkoerper"], [/heizkörper|radiator/, "heizkoerper"], [/heizkreisverteiler|(fußboden|flächen)heizung.*verteiler|heating manifold/, "fbh_verteiler"],
  [/ausdehnungs|expansion (tank|vessel)/, "hz_mag"], [/puffer|buffer (tank|vessel)/, "pufferspeicher"], [/durchlauferhitzer|tankless|instantaneous/, "durchlauferhitzer"], [/(warmwasser|trinkwasser)(speicher|bereiter|erwärmer)|water heater|hot water (tank|cylinder)/, "speicher"],
  [/wärmepumpe.*(außen|luft)|(außen|luft).*wärmepumpe|air source heat pump/, "waermepumpe"], [/heizkessel|gaskessel|brennwert|therme\b|wärmeerzeuger|\bboiler\b/, "waermeerzeuger"], [/hebeanlage|sewage (lift|ejector)/, "hebeanlage"], [/hausanschluss|wasserzähler|water meter/, "hausanschluss"],
];
const ARMATUREN = [[/rückstau|backwater/, "rueckstau"], [/reinigungs(öffnung|stück)|putzstück|clean ?out/, "revision"], [/rückfluss|rückschlag|check valve|non.?return|backflow/, "rv"], [/strangregul|regulier|abgleich|balanc|regulating/, "regulier"], [/umschalt|dreiwege|3-wege|three.way|diverting|mischventil/, "umschalt"], [/filter|druckminder|strainer|schmutzfäng|pressure reduc/, "filter"], [/pumpe|\bpump\b/, "pumpe"], [/absperr|kugelhahn|schieber|ventil|valve|hahn|shut.?off|gate|butterfly/, "absperr"]];
const sauber = (t) => ` ${String(t || "").toLowerCase().replace(/[_,;/]+/g, " ")} `;
const artAusName = (t) => { const s = sauber(t), x = NAMEN.find(([r]) => r.test(s)); return x ? x[1] : ""; };
const nachName = new Map(Object.values(KATALOG).filter((k) => k.name).map((k) => [k.name.toLowerCase(), k.art]));
function armatur(s, gewerk) { const x = ARMATUREN.find(([r]) => r.test(s)); if (!x) return ""; if (x[1] === "rueckstau" || x[1] === "revision") return x[1]; if (gewerk === "abwasser") return KATALOG.absperrschieber && x[1] === "absperr" ? "absperrschieber" : ""; if (gewerk === "trinkwasser") return { rv: "tw_rv", filter: "tw_filter", pumpe: "tw_pumpe" }[x[1]] || "tw_absperr"; return { regulier: "hz_regulier", umschalt: "hz_umschalt", pumpe: "hz_pumpe", absperr: "hz_absperr" }[x[1]] || ""; }

// Ohne Namen bleibt nur die Gestalt. uk = Unterkante über dem Fußboden. Nur für Sanitärgegenstände
function artAusGroesse({ b, t, h, uk, rohre }) {
  const lang = Math.max(b, t), kurz = Math.min(b, t), ok = uk + h, sw = Math.max(0, ...rohre.filter((r) => r.gewerk === "abwasser").map((r) => r.da));
  if (sw >= 80) return "wc";
  if (sw && sw < 75 && h >= 0.5 && lang <= 0.6 && rohre.some((r) => r.medium === "twk") && !rohre.some((r) => r.medium === "tww")) return "urinal";
  if (uk >= 0.45 && h <= 0.5 && lang <= 1.6) return lang < 0.5 && !rohre.length ? "handwaschbecken" : lang > 1.1 ? "doppelwaschtisch" : "waschtisch";
  if (uk < 0.3 && lang >= 1.4 && kurz >= 0.6 && h >= 0.35 && h < 1.2) return "wanne";
  if (uk < 0.3 && kurz >= 0.65 && lang <= 2.3) return "dusche";
  if (kurz < 0.15 && h > 0.7) return "badheizkoerper";
  if (uk >= 0.2 && h >= 0.5 && lang <= 0.5) return "urinal";
  if (uk < 0.5 && ok <= 1.3 && kurz >= 0.3 && kurz <= 0.6 && lang >= 0.45 && lang <= 0.85 && h >= 0.25) return "wc";
  return "eigenes";
}
const masse = (g) => { const [a, b, , d] = g.ecken, l = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]); return { b: l(a, b), t: l(a, d), h: g.z1 - g.z0 }; };
const stock = (haus, g) => stockVon(haus, g.z0 + Math.min(0.3, (g.z1 - g.z0) / 2));
const inWasser = (art) => !!(KATALOG[art] || {}).inLeitung;
const schluessel = (g) => `${g.klasse === "GERAET" || g.klasse === "ARMATUR" ? g.klasse : g.klasse.replace("IFC", "")}|${g.name}`;

// Rohrenden der Datei in der Nähe des Geräts (nur fürs Erkennen, angeschlossen wird später an den fertigen Leitungen)
function rohreBei(haus, g) {
  const k = [Math.min(...g.ecken.map((q) => q[0])), Math.min(...g.ecken.map((q) => q[1])), g.z0, Math.max(...g.ecken.map((q) => q[0])), Math.max(...g.ecken.map((q) => q[1])), g.z1], l = [];
  for (const t of (haus.rohre || { teile: [] }).teile) if (t.medium) for (const q of [t.a, t.b]) if ([0, 1, 2].every((i) => q[i] > k[i] - 0.03 && q[i] < k[i + 3] + 0.03)) { l.push({ medium: t.medium, gewerk: MEDIEN[t.medium].gewerk, da: t.da }); break; }
  return l;
}
function erkennen(haus, g) { // → { art, sicher }. "" = nicht vorschlagen (Löschwasser)
  const s = sauber(g.worte), sanitaer = g.klasse === "IFCSANITARYTERMINAL", sich = (art) => ({ art, sicher: true });
  const genau = nachName.get(g.name.toLowerCase()) || [...nachName].find(([n]) => n.length > 5 && s.trim().endsWith(" " + n))?.[1]; if (genau && genau !== "eigenes") return sich(genau); // aus diesem CAD ausgegeben
  if (g.klasse === "IFCFIRESUPPRESSIONTERMINAL") return sich("");
  if (["IFCVALVE", "ARMATUR", "IFCPUMP", "IFCFLOWMETER"].includes(g.klasse)) {
    const r = rohreBei(haus, g), gew = (r[0] || {}).gewerk || "", hz = VORDEFINIERT[g.vor] || (g.klasse === "IFCPUMP" ? "hz_pumpe" : ""); if (/expansion|ausdehnung/.test(s)) return sich(gew === "trinkwasser" ? "tw_mag" : "hz_mag"); if (/sump|hebe|ejector/.test(s)) return sich("hebeanlage");
    const a = armatur(s, gew); if (a) return sich(a); if (hz && r.length) return sich(gew === "trinkwasser" ? { hz_pumpe: "tw_pumpe", hz_absperr: "tw_absperr" }[hz] || (KATALOG[hz].gruppe === "trinkwasser" ? hz : "eigenes") : hz === "tw_rv" ? "eigenes" : hz);
    return { art: "eigenes", sicher: false };
  }
  const n = artAusName(s); if (n) return sich(n === "hz_mag" && rohreBei(haus, g).some((r) => r.gewerk === "trinkwasser") ? "tw_mag" : n);
  if (VORDEFINIERT[g.vor]) return sich(VORDEFINIERT[g.vor]);
  if (g.klasse === "IFCBOILER") return sich("waermeerzeuger"); if (g.klasse === "IFCSPACEHEATER") return sich("heizkoerper");
  if (sanitaer) { const i = stock(haus, g); return { art: artAusGroesse({ ...masse(g), uk: g.z0 - haus.geschosse[i].z, rohre: rohreBei(haus, g) }), sicher: false }; }
  return { art: "eigenes", sicher: false };
}
/** Gleichnamige Geräte fürs Fenster: [{ key, name, anzahl, masse: [b, t, h] vom ersten, verschieden, art, sicher }], die meisten zuerst. zu: { key: art oder "" } vom Nutzer */
export function geraeteGruppen(haus, zu = {}) {
  const m = new Map();
  for (const g of haus.geraete || []) { const k = schluessel(g); let x = m.get(k); if (!x) { const q = masse(g); m.set(k, x = { key: k, name: g.name, anzahl: 0, masse: [q.b, q.t, q.h], wahl: new Map() }); } x.anzahl++; { const q = masse(g); if ([q.b, q.t, q.h].some((v, i) => Math.abs(v - x.masse[i]) > 0.05)) x.verschieden = true; } const e = erkennen(haus, g), s = `${e.art}|${e.sicher ? 1 : ""}`; x.wahl.set(s, (x.wahl.get(s) || 0) + 1); }
  return [...m.values()].map(({ wahl, ...x }) => { const [art, sicher] = [...wahl].sort((a, b) => b[1] - a[1])[0][0].split("|"); return { ...x, art: zu[x.key] != null ? zu[x.key] : art, sicher: zu[x.key] != null || !!sicher }; }).sort((a, b) => b.anzahl - a.anzahl || a.name.localeCompare(b.name));
}
/** Jedes Gerät mit Art und Geschoss */
export function geraeteZuordnen(haus, zu = {}) { const m = new Map(geraeteGruppen(haus, zu).map((g) => [g.key, g.art])); return (haus.geraete || []).map((g) => ({ ...g, art: m.get(schluessel(g)), stock: stock(haus, g) })); }
/** Hintergrund eines Geschosses samt Umrissen der Geräte, die nicht übernommen werden. alt: bisheriger Hintergrund oder null */
export function hintergrundMitGeraeten(haus, i, alt, zu, mit = true) {
  const l = geraeteZuordnen(haus, zu).filter((g) => g.stock === i && !(mit && g.art)); if (!l.length) return alt;
  const h = alt ? { ...alt, layer: [...alt.layer], linien: [...alt.linien] } : { layer: [], linien: [], texte: [] };
  for (const g of l) { const name = g.klasse === "IFCSANITARYTERMINAL" ? "Sanitär (Architekt)" : "Geräte, nicht übernommen"; let n = h.layer.indexOf(name); if (n < 0) n = h.layer.push(name) - 1; for (const [a, b] of g.linien) if (h.linien.length < 40000) h.linien.push([rund(a[0], 3), rund(a[1], 3), rund(b[0], 3), rund(b[1], 3), n]); }
  return h;
}

// ---------------------------------------------------------------------
//  3. Ins Projekt
// ---------------------------------------------------------------------
/** Kennzeichen des unveränderten Zustands, wie rohrSpur() */
export const geraetSpur = (e) => JSON.stringify([e.geschoss, e.art, e.p.map((x) => Math.round(x * 1000)), Math.round((e.drehung || 0) * 10), !!e.spiegel, e.breite, e.tiefe, e.hoehe, e.z || 0, e.name || "", e.werte, e.anschluesse || [], e.merkmale || [], e.einbauWahl || "", e.bauteil || ""]);
const unveraendert = (e) => e.datei.spur === geraetSpur(e);

// Welche der vier Seiten steht an der Wand? 1. Bezugspunkt der Familie, er sitzt bei Wandgeräten hinten in der Mitte  2. Wand direkt dahinter  3. Revit zeichnet die Rückseite oben
function rueckseite(g, waende) {
  const E = g.ecken, seiten = [2, 0, 1, 3].map((i) => { const a = E[i], b = E[(i + 1) % 4], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], c = [(E[0][0] + E[2][0]) / 2, (E[0][1] + E[2][1]) / 2], l = Math.hypot(m[0] - c[0], m[1] - c[1]) || 1; return { m, n: [(m[0] - c[0]) / l, (m[1] - c[1]) / l], breite: Math.hypot(a[0] - b[0], a[1] - b[1]), tiefe: 2 * l }; });
  const u = seiten.find((s) => { const d = [g.ursprung[0] - s.m[0], g.ursprung[1] - s.m[1]]; return Math.abs(d[0] * s.n[0] + d[1] * s.n[1]) < 0.03 && Math.abs(d[0] * s.n[1] - d[1] * s.n[0]) < 0.15 * s.breite; }); if (u) return u;
  const w = seiten.map((s) => ({ s, d: abstandZurWand(s.m, s.n, waende) })).sort((a, b) => a.d - b.d)[0]; return w.d < 0.12 ? w.s : seiten[0];
}
// Abstand von einer Geräteseite (Mitte m, Richtung n nach außen) zur nächsten Wandfläche, die ihr gegenüber liegt
function abstandZurWand(m, n, waende) {
  let d = Infinity; for (const w of waende) { const l = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]); if (l < 0.05) continue; const v = [(w.a[1] - w.b[1]) / l, (w.b[0] - w.a[0]) / l]; if (Math.abs(v[0] * n[0] + v[1] * n[1]) < 0.98) continue; const q = lot(w.a, w.b, m); if (q.t <= 0 || q.t >= 1) continue; if ((q.p[0] - m[0]) * n[0] + (q.p[1] - m[1]) * n[1] < -0.02) continue; d = Math.min(d, Math.abs(q.d - w.dicke / 2)); }
  return d;
}
function bauen(g, geschoss, waende) {
  const k = KATALOG[g.art], s = rueckseite(g, waende), h = g.z1 - g.z0, uk = g.z0 - geschoss.z, runde = (v) => rund(Math.max(0.02, v), 3), werte = {}, felder = {}; let p = s.m, z = uk;
  const roh = (Math.atan2(s.n[0], -s.n[1]) * 180) / Math.PI, gerade = Math.round(roh / 90) * 90, drehung = rund(((Math.abs(roh - gerade) < 0.05 ? gerade : roh) + 360) % 360, 2);
  if (k.mittig || k.papier) p = [(g.ecken[0][0] + g.ecken[2][0]) / 2, (g.ecken[0][1] + g.ecken[2][1]) / 2];
  if (istHeizkoerper(g.art)) {
    Object.assign(werte, { bodenabstand: rund(Math.max(0, uk), 3), wandabstand: 0, hoehe: runde(h) }); Object.assign(felder, { breite: runde(s.breite), tiefe: runde(s.tiefe) }); z = 0;
    const nah = (l) => Object.entries(l).map(([t, x]) => [t, x.tiefe ?? x]).reduce((a, b) => (Math.abs(b[1] - s.tiefe) < Math.abs(a[1] - s.tiefe) ? b : a))[0];
    if (g.art === "heizkoerper") werte.typ = nah(PLATTEN); if (g.art === "roehrenheizkoerper") werte.saeulen = +nah(SAEULEN);
  } else if (g.art === "eigenes" || hatMasse(k)) {
    const H = HOEHEN[g.art] || [0, h], f = h / (H[1] - H[0]); Object.assign(felder, { breite: runde(s.breite), tiefe: runde(s.tiefe) }); z = uk - (g.art === "eigenes" ? 0 : H[0]);
    if (g.art === "eigenes" || (f > 0.4 && f < 2.5)) felder.hoehe = runde(h); // eine Dusche mit Glaswand soll kein hoher Klotz werden, ein Waschtisch mit Säule kein dicker
    else if (H[0] > 0.3) { z = uk + h - H[1]; if (Math.abs(z) < 0.15) z = 0; } // dann zählt die Oberkante
  }
  const merkmale = [...(g.hersteller ? [{ name: "Hersteller", wert: g.hersteller }] : []), ...(g.art !== "eigenes" && g.name !== "ohne Namen" ? [{ name: "Bezeichnung", wert: g.name }] : [])], name = g.name === "ohne Namen" ? "Gerät aus der Datei" : /[a-zäöü]{4}/i.test(g.name) ? g.name : `Gerät ${g.name}`;
  return neuesElement("gegenstand", { id: kennung(g.guid), geschoss: geschoss.id, art: g.art, p: [rund(p[0]), rund(p[1])], drehung, werte, ...felder, ...(Math.abs(z) > 0.0005 ? { z: rund(z, 3) } : {}), ...(g.art === "eigenes" ? { name } : {}), ...(merkmale.length ? { merkmale } : {}) });
}
// Freie Rohrenden: hier hört eine Leitung auf und keine andere schließt an → [{ e, p: [x, y, z absolut], weg: Richtung vom Ende weg ins Rohr (Grad) oder null }]
function freieEnden(p) {
  const l = p.elemente.filter((e) => e.typ === "leitung" && e.punkte.length > 1).map((e) => ({ e, q: e.punkte.map((x) => [x[0], x[1], hoeheAbs(p, e, x)]) })), aus = [], nahe3 = (a, b, q) => { const u = [0, 1, 2].map((i) => b[i] - a[i]), L = u[0] ** 2 + u[1] ** 2 + u[2] ** 2, t = L ? Math.max(0, Math.min(1, [0, 1, 2].reduce((s, i) => s + (q[i] - a[i]) * u[i], 0) / L)) : 0; return Math.hypot(...[0, 1, 2].map((i) => q[i] - a[i] - u[i] * t)); };
  for (const { e, q } of l) for (const [i, j] of [[0, 1], [q.length - 1, q.length - 2]]) {
    const z = q[i]; if (l.some((x) => x.e !== e && MEDIEN[x.e.medium].gruppe === MEDIEN[e.medium].gruppe && x.q.some((b, n) => n && nahe3(x.q[n - 1], b, z) < 0.012))) continue;
    if (p.elemente.some((x) => x.typ === "strang" && x.geschoss === e.geschoss && MEDIEN[x.medium].gruppe === MEDIEN[e.medium].gruppe && Math.hypot(x.p[0] - z[0], x.p[1] - z[1]) < 0.012)) continue;
    const d = [q[j][0] - z[0], q[j][1] - z[1]]; aus.push({ e, p: z, weg: Math.hypot(...d) > 0.005 ? (Math.atan2(d[1], d[0]) * 180) / Math.PI : null });
  }
  // Ein Strang, der am Gerät endet: etwa der Abfluss, der unter dem Waschtisch aus dem Boden kommt
  const st = p.elemente.filter((e) => e.typ === "strang").map((e) => { const g = p.geschosse.find((x) => x.id === e.geschoss), [v, o] = strangBereich(p, e); return { e, von: g.z + v, bis: g.z + o }; });
  for (const s of st) for (const z of [s.von, s.bis]) {
    const q = [s.e.p[0], s.e.p[1], z]; if (st.some((x) => x !== s && Math.hypot(x.e.p[0] - q[0], x.e.p[1] - q[1]) < 0.012 && Math.min(Math.abs(x.von - z), Math.abs(x.bis - z)) < 0.05)) continue;
    if (l.some((x) => MEDIEN[x.e.medium].gruppe === MEDIEN[s.e.medium].gruppe && x.q.some((b, n) => n && nahe3(x.q[n - 1], b, q) < 0.012))) continue; aus.push({ e: s.e, p: q, weg: null });
  }
  return aus;
}
// Weltpunkt → Lage am Gegenstand (Umkehrung von insWelt, samt gestreckter Breite wie in laengs())
function insLokal(e, q) {
  const w = ((e.drehung || 0) * Math.PI) / 180, c = Math.cos(w), s = Math.sin(w), d = [q[0] - e.p[0], q[1] - e.p[1]], k = eintrag(e), x = d[0] * c + d[1] * s, y = -d[0] * s + d[1] * c, f = e.breite && k.breite ? e.breite / k.breite : 1, H = (k.breite || 0) / 2;
  return [Math.abs(x) <= H * f ? x / f : Math.sign(x) * (Math.abs(x) - H * f + H), y];
}
const NAH = 0.25; // m: So weit darf ein Rohrende vom Gerät weg sein. Dazwischen sitzt in der Datei ein Formteil

/** Geräte der Datei ins Projekt, nach rohreUebernehmen(). ziele: [{ i, id }] der geladenen Geschosse. → { geraete, armaturen, angeschlossen, offen, behalten, ausgelassen } */
export function geraeteUebernehmen(p, haus, ziele, { zuordnung = {} } = {}) {
  const id = new Map(ziele.map((x) => [x.i, x.id])), name = haus.datei || "", alle = geraeteZuordnen(haus, zuordnung), guids = new Set(alle.map((g) => kennung(g.guid))), fest = new Set(), weg = new Set(), geladen = new Set(id.values());
  for (const e of p.elemente) if (e.typ === "gegenstand" && ausDatei(e) && ((e.datei.name || "") === name || guids.has(e.id))) { if (!unveraendert(e) || !(geladen.has(e.geschoss) || !p.geschosse.some((g) => g.id === e.geschoss))) fest.add(e.id); else weg.add(e.id); }
  const behalten = p.elemente.filter((e) => fest.has(e.id) && !unveraendert(e)).length; p.elemente = p.elemente.filter((e) => !weg.has(e.id));
  const wande = new Map(), neu = [], aus = { geraete: 0, armaturen: 0, angeschlossen: 0, offen: 0, behalten, ausgelassen: 0 }, da = new Set(p.elemente.map((e) => e.id));
  for (const g of alle) if (g.art && KATALOG[g.art]) {
    const gid = id.get(g.stock); if (!gid) { aus.ausgelassen++; continue; } if (fest.has(kennung(g.guid))) continue;
    if (!wande.has(gid)) wande.set(gid, p.elemente.filter((e) => e.typ === "wand" && e.geschoss === gid));
    const e = bauen(g, p.geschosse.find((x) => x.id === gid), wande.get(gid)), wunsch = e.id; for (let n = 2; da.has(e.id); n++) e.id = `${wunsch}-${n}`; da.add(e.id); neu.push({ e, g });
  }
  // Armaturen auf ihre Leitung setzen
  for (const { e } of neu) if (inWasser(e.art)) {
    let best = null; for (const l of p.elemente) if (l.typ === "leitung" && l.geschoss === e.geschoss) for (let i = 1; i < l.punkte.length; i++) { const a = l.punkte[i - 1], b = l.punkte[i]; if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.01) continue; const q = lot(a, b, e.p), z = a[2] + (b[2] - a[2]) * q.t, d = Math.hypot(q.d, 0.5 * Math.max(0, Math.abs(z - (e.z || 0)) - 0.15)); if (q.d < 0.1 && (!best || d < best.d)) best = { d, q, w: (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI }; }
    if (best) { e.p = [rund(best.q.p[0]), rund(best.q.p[1])]; e.drehung = rund((best.w + 360) % 360, 2); } aus.armaturen++;
  } else aus.geraete++;
  // Jedes freie Rohrende gehört zum nächsten Gerät im selben Geschoss
  const an = new Map(); if (p.elemente.some((e) => e.typ === "leitung" && ausDatei(e))) for (const r of freieEnden(p)) {
    let best = null; for (const { e } of neu) if (e.geschoss === r.e.geschoss && !(KATALOG[e.art] || {}).papier) { const g = neu.find((x) => x.e === e).g, d = zumKasten(g, r.p); if (d <= NAH && (!best || d < best.d)) best = { e, d, g }; }
    if (best) { if (!an.has(best.e)) an.set(best.e, []); an.get(best.e).push({ ...r, d: best.d }); }
  }
  for (const { e } of neu) {
    const l = an.get(e); if (l) {
      const zahl = {}, gz = p.geschosse.find((x) => x.id === e.geschoss).z, gesehen = []; e.anschluesse = [];
      for (const r of l.sort((a, b) => a.d - b.d)) { const m = r.e.medium, q = insLokal(e, r.p); if (gesehen.some((x) => x.m === m && Math.hypot(...x.p.map((v, i) => v - r.p[i])) < 0.01)) continue; gesehen.push({ m, p: r.p }); zahl[m] = (zahl[m] || 0) + 1;
        const k = eintrag(e), b = (k.breite || 0) / 2, innen = [Math.max(-b, Math.min(b, q[0])), Math.max(0, Math.min(k.tiefe || 0, q[1]))];
        e.anschluesse.push({ id: m + (zahl[m] > 1 ? "_" + zahl[m] : ""), medium: m, dn: r.e.dn, p: [rund(q[0]), rund(q[1]), rund(r.p[2] - gz - (e.z || 0), 3)], richtung: r.weg == null ? null : rund((((r.weg - (e.drehung || 0)) % 360) + 360) % 360, 1), ...(r.d > 0.02 ? { stutzen: [innen.map((v) => rund(v))] } : {}) }); }
      if (e.art !== "eigenes") for (const a of eintrag(e).anschluesse || []) if (!zahl[a.medium]) { const { wandseitig, scheibe, ...x } = a; e.anschluesse.push({ ...x }); } // was noch fehlt, etwa der Rücklauf, bleibt als offener Anschluss des Katalogs
      if (KATALOG[e.art].anDerWand) e.einbauWahl = "putz"; // die echte Lage steht fest, das Programm soll es nicht vor eine Vorwand rücken
      if (e.art === "eigenes") e.layer = { abwasser: "sanitaer", trinkwasser: "tw_geraete", heizung: "hz_geraete" }[MEDIEN[e.anschluesse[0].medium].gewerk];
      aus.angeschlossen++;
    } else if (!(KATALOG[e.art] || {}).papier) aus.offen++;
    e.datei = { name }; e.datei.spur = geraetSpur(e); p.elemente.push(e);
  }
  return aus;
}
function zumKasten(g, q) { // Abstand eines Punkts zum gedrehten Kasten, 0 = innen
  const [a, b, , d] = g.ecken, f = (u) => { const v = [u[0] - a[0], u[1] - a[1]], l = Math.hypot(...v) || 1, t = ((q[0] - a[0]) * v[0] + (q[1] - a[1]) * v[1]) / l; return Math.max(0, -t, t - l); };
  return Math.hypot(f(b), f(d), Math.max(0, g.z0 - q[2], q[2] - g.z1));
}
