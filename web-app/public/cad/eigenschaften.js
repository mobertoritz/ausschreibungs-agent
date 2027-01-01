// =====================================================================
//  TGA-CAD – Eigenschaften der angeklickten Teile und eigene Typen (Rechenkern, ohne Oberfläche)
//
//    eigenschaften(p, ids)          → { titel, unter, gruppen: [{ name, felder }], hinweise, typ, merkmale … } für das Fenster „Eigenschaften“
//    setzen(p, ids, feld, wert)     ändert ein Feld an allen Teilen, prüft den Wert und zieht angeschlossene Rohre mit → { geaendert, rohre, hinweise }
//    typen(p) · typAnlegen · typAendern · typAnwenden · typLoeschen · typenUebernehmen     eigene Typen in einstellungen.bauteile
//
//  Feld: { key, name, art, wert, … }   art: wahl (optionen [[Wert, Text]], frei = auch andere Zahlen) | zahl (min, max, schritt, faktor, einheit) | text | haken | info
//  Werte stehen immer in den Einheiten des Modells (Meter, Watt). faktor und einheit sagen nur, wie sie angezeigt werden (1000, "mm").
//  verschieden: true = die gewählten Teile haben unterschiedliche Werte.
// =====================================================================
import { KATALOG } from "./katalog.js";
import { ANSCHLUSSARTEN, BAD_BREITEN, GLIED, HEIZKOERPER, PLATTEN, SAEULEN, SEITEN, bauhoehe, baulaenge, bautiefe, bauteilText, eintrag, glieder, groesseVon, groesserVorschlag, hatMasse, istHeizkoerper, leistungBei, lieferbar, masseText, normleistung, plattenName, saeulen, typVon } from "./bauteile.js";
import { DN_REIHE, GEWERKE, MEDIEN, PFEILE, TYPEN, abstand, anschluesse, flaeche, geschoss, imUmriss, insWelt, layerVon, leitungLaenge, neueId, punktZ, raumBei, raumVon, rund } from "./modell.js";
import { EINBAU, einbauWaehlen, ersetzen } from "./einbau.js";
import { rohrName, rohrVorgabe, rohrarten, rohrartSetzen, rohrartVon, rohrMass } from "./rohre.js";
import { hoeheAendern } from "./bearbeiten.js";
import { strangBereich } from "./hoehen.js";
import { raumTemperatur, einstellung } from "./rechnen/netz-cad.js";
import { WERTE_STANDARD } from "./rechnen/werte.js";

const klon = (x) => JSON.parse(JSON.stringify(x)), leer = (v) => v == null || v === "";
const kz = (x, n = 0) => (Number.isFinite(x) ? x.toFixed(n).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d)(?=,|$))/g, n ? "" : ".") : "–");
const ohneP = (x, n = 0) => kz(x, n).replaceAll(".", ""); // Maße ohne Tausenderpunkt
const zahl = (x) => (leer(x) || !Number.isFinite(Number(x)) ? null : Number(x));
const grad = (x) => ((Math.round(x * 100) / 100) % 360 + 360) % 360;
const M = { faktor: 1000, einheit: "mm", schritt: 0.01 };
const info = (key, name, wert, mehr) => ({ key, name, art: "info", wert, ...mehr }), feld = (key, name, art, wert, mehr) => ({ key, name, art, wert: wert ?? null, ...mehr });
const mmListe = (l) => l.map((x) => [x, ohneP(x * 1000)]);

// --- Freie Eigenschaften ------------------------------------------------------------
export const MERKMALE = {
  gegenstand: ["Hersteller", "Bezeichnung", "Artikelnummer", "Bemerkung"], leitung: ["Hersteller", "System", "Druckstufe", "Dämmung", "Bemerkung"], strang: ["Hersteller", "System", "Druckstufe", "Dämmung", "Bemerkung"],
  raum: ["Bemerkung"], wand: ["Aufbau", "Bemerkung"], oeffnung: ["Bemerkung"], durchbruch: ["Brandschutz"],
};
const merkmaleVon = (e) => { const fest = MERKMALE[e.typ]; if (!fest) return []; const da = new Map((e.merkmale || []).map((m) => [m.name, m.wert])); return [...fest, ...[...da.keys()].filter((n) => !fest.includes(n))].map((n) => feld("merkmal:" + n, n, "text", da.get(n) || "", { eigen: !fest.includes(n) })); };

// --- Heizkörper ---------------------------------------------------------------------
const BAUART = { heizkoerper: "Plattenheizkörper", roehrenheizkoerper: "Röhrenheizkörper", badheizkoerper: "Badheizkörper" };
const temperaturen = (p) => { const E = einstellung(p), vl = zahl(E.vorlauf) ?? WERTE_STANDARD.heizung.vorlauf; return { vl, rl: vl - (zahl(E.spreizung) ?? WERTE_STANDARD.heizung.spreizung) }; };
const heizkoerperIn = (p, r) => p.elemente.filter((x) => x.typ === "gegenstand" && istHeizkoerper(x.art) && x.geschoss === r.geschoss && raumVon(p, x) === r);
/** Was schafft der Heizkörper hier, und reicht es? { q, vl, rl, ti, kann, bedarf, raum, alle, ok, vorschlag } */
export function heizkoerperStand(p, e) {
  const q = normleistung(e), { vl, rl } = temperaturen(p), raum = raumVon(p, e), ti = raum ? raumTemperatur(raum) : 20, kann = q ? leistungBei(q, vl, rl, ti) : null, hand = zahl((e.werte || {}).leistung), r = { q, vl, rl, ti, kann, raum, bedarf: null, alle: 1, ok: null };
  if (hand > 0) r.bedarf = hand;
  else if (raum && raum.heizlast > 0) { // Rest des Raums nach Leistung verteilt, wie beim Berechnen
    const l = heizkoerperIn(p, raum), fest = l.reduce((s, x) => s + (zahl((x.werte || {}).leistung) || 0), 0), offen = l.filter((x) => !(zahl((x.werte || {}).leistung) > 0)), ges = offen.reduce((s, x) => s + normleistung(x).watt, 0);
    r.alle = l.length; r.bedarf = (Math.max(0, raum.heizlast - fest) * q.watt) / (ges || 1);
  }
  if (r.bedarf != null && kann != null) { r.ok = kann >= r.bedarf * 0.99; if (!r.ok) r.vorschlag = groesserVorschlag(e, r.bedarf, vl, rl, ti); }
  return r;
}
function heizkoerperGruppen(p, e) {
  const w = e.werte || {}, L = lieferbar(e.art), s = heizkoerperStand(p, e), art = ANSCHLUSSARTEN[w.anschlussart] ? w.anschlussart : "ventil", y = eintrag(e);
  const bau = [feld("art", "Bauart", "wahl", e.art, { optionen: Object.entries(BAUART) })];
  if (e.art === "heizkoerper") bau.push(feld("werte.typ", "Typ", "wahl", typVon(e), { optionen: Object.keys(PLATTEN).map((t) => [t, plattenName(t)]) }));
  if (e.art === "roehrenheizkoerper") bau.push(feld("werte.saeulen", "Säulen (Tiefe)", "wahl", saeulen(e), { optionen: Object.entries(SAEULEN).map(([n, t]) => [Number(n), `${n} Säulen, ${ohneP(t * 1000)} mm tief`]) }), feld("glieder", "Glieder (Lamellen)", "zahl", glieder(e), { min: 2, max: 70, schritt: 1, stellen: 0 }));
  bau.push(feld("werte.hoehe", "Bauhöhe", "wahl", bauhoehe(e), { ...M, frei: true, min: 0.15, max: 3, optionen: mmListe(L.hoehen) }));
  if (e.art !== "roehrenheizkoerper") bau.push(feld("breite", e.art === "heizkoerper" ? "Baulänge" : "Breite", "wahl", baulaenge(e), { ...M, frei: true, min: 0.2, max: 6, optionen: mmListe(e.art === "heizkoerper" ? L.breiten : BAD_BREITEN) }));
  else bau.push(info("breite_info", "Baulänge", ohneP(baulaenge(e) * 1000) + " mm"));
  bau.push(feld("tiefe", "Bautiefe", "zahl", bautiefe(e), { ...M, schritt: 0.001, min: 0.01, max: 0.5, leer: !(e.tiefe > 0), hinweis: "Kommt vom Typ. Nur ändern, wenn das Datenblatt etwas anderes sagt." }));
  const leistung = [feld("werte.norm", "Normleistung 75/65/20 °C", "zahl", s.q.watt, { einheit: "W", min: 1, max: 50000, schritt: 10, stellen: 0, leer: !s.q.hand, hinweis: s.q.hand ? "Vom Datenblatt eingetragen. Leeren nimmt wieder die Tabelle." : `Aus der Tabelle: ${s.q.quelle}. Eigenen Wert vom Datenblatt hier eintragen.` })];
  if (s.q.hand) leistung.push(feld("werte.exponent", "Heizkörperexponent n", "zahl", s.q.n, { min: 1, max: 1.6, schritt: 0.01, stellen: 3 }));
  leistung.push(info("quelle", "Herkunft", s.q.hand ? "von Hand eingetragen, ungeprüft" : (s.q.geprueft ? s.q.quelle : "ungeprüft: " + s.q.hinweis), { url: s.q.url || "", hinweis: s.q.hinweis }));
  leistung.push(info("kann", `Leistung bei ${kz(s.vl)}/${kz(s.rl)}/${kz(s.ti)} °C`, kz(s.kann) + " W"));
  leistung.push(info("bedarf", w.leistung > 0 || s.alle < 2 ? "Gebraucht werden" : `Anteil am Raum (${s.alle} Heizkörper)`, s.bedarf == null ? (s.raum ? "Heizlast des Raums fehlt" : "liegt in keinem Raum") : kz(s.bedarf) + " W", { stand: s.ok == null ? "" : s.ok ? "gut" : "fehler" }));
  leistung.push(feld("werte.leistung", "Bedarf von Hand", "zahl", zahl(w.leistung), { einheit: "W", min: 0, max: 50000, schritt: 50, stellen: 0, leerbar: true, hinweis: "Nur eintragen, wenn er nicht aus der Heizlast des Raums kommen soll." }));
  const an = [feld("werte.anschlussart", "Anschluss", "wahl", art, { optionen: Object.entries(ANSCHLUSSARTEN).map(([k, x]) => [k, x.name]) })];
  if (art !== "mitte") an.push(feld("spiegel", art === "reitend" || art === "wechselseitig" ? "Vorlauf" : "Seite", "wahl", !!e.spiegel, { optionen: [[false, "links (vom Raum gesehen)"], [true, "rechts (vom Raum gesehen)"]] }));
  an.push(feld("werte.dn", "Anschluss DN", "wahl", zahl(w.dn) || 15, { optionen: [10, 12, 15, 20, 25].map((d) => [d, "DN " + d]) }), feld("werte.bodenabstand", "Abstand zum Boden", "zahl", y.hoehen[0], { ...M, min: 0, max: 2.5 }), feld("werte.wandabstand", "Abstand zur Wand", "zahl", y.ab, { ...M, schritt: 0.005, min: 0, max: 0.5, leer: zahl(w.wandabstand) == null }));
  return { gruppen: [{ name: "Größe", felder: bau }, { name: "Leistung", felder: leistung }, { name: "Anschluss", felder: an }], stand: s };
}

// --- Übrige Gegenstände ---------------------------------------------------------------
const WERTE = {
  du: ["Anschlusswert DU", { einheit: "l/s", min: 0, max: 20, schritt: 0.1, stellen: 2 }], vr_k: ["Kaltwasser", { einheit: "l/s", min: 0, max: 20, schritt: 0.01, stellen: 2 }], vr_w: ["Warmwasser", { einheit: "l/s", min: 0, max: 20, schritt: 0.01, stellen: 2 }],
  leistung: ["Leistung", { einheit: "W", min: 0, max: 2000000, schritt: 100, stellen: 0 }], inhalt: ["Inhalt", { einheit: "l", min: 0, max: 100000, schritt: 10, stellen: 0 }], liter: ["Größe", { einheit: "l", min: 0, max: 100000, schritt: 1, stellen: 0 }], kreise: ["Heizkreise", { min: 0, max: 24, schritt: 1, stellen: 0 }],
  flaeche: ["Angeschlossene Fläche", { einheit: "m²", min: 0, max: 100000, schritt: 10, stellen: 1 }], schutzabstand: ["Schutzabstand", { einheit: "m", min: 0, max: 20, schritt: 0.5, stellen: 1 }],
};
const DAZU = { speicher: ["leistung", "inhalt"], pufferspeicher: ["inhalt"], waermeerzeuger: ["leistung", "inhalt"], waermepumpe: ["leistung", "inhalt"], hz_mag: ["liter"], tw_mag: ["liter"], eigenes: ["leistung"] };
function gegenstandGruppen(p, e) {
  if (istHeizkoerper(e.art)) return heizkoerperGruppen(p, e);
  const k = KATALOG[e.art] || {}, w = e.werte || {}, g = [];
  if (hatMasse(k)) {
    const m = groesseVon(e), rundes = k.hindernis === "rund" || w.form === "rund";
    g.push({ name: "Größe", felder: [...(e.art === "eigenes" ? [feld("werte.form", "Form", "wahl", w.form || "eckig", { optionen: [["eckig", "eckig"], ["rund", "rund"]] })] : []), feld("breite", rundes ? "Durchmesser" : "Breite", "zahl", m.breite, { ...M, min: 0.05, max: 20 }), ...(rundes ? [] : [feld("tiefe", "Tiefe", "zahl", m.tiefe, { ...M, min: 0.02, max: 20 })]), feld("hoehe", "Höhe", "zahl", m.hoehe, { ...M, min: 0.01, max: 10 }), ...(e.art === "eigenes" ? [feld("werte.kurz", "Kurzzeichen im Plan", "text", w.kurz || "", { hinweis: "Bis zu 6 Zeichen, steht im Symbol." })] : [])] });
  }
  const da = [...new Set([...Object.keys(k.werte || {}), ...(k.regen ? ["flaeche"] : []), ...(DAZU[e.art] || [])])].filter((x) => WERTE[x]);
  if (da.length) g.push({ name: "Werte für die Berechnung", felder: da.map((x) => feld("werte." + x, WERTE[x][0], "zahl", zahl(w[x]), { ...WERTE[x][1], leerbar: true })) });
  const an = anschluesse(e, p.massstab), felder = [];
  if (k.anDerWand) felder.push(feld("einbauWahl", "Einbau", "wahl", e.einbauWahl || "", { optionen: [["", "automatisch" + (e.einbau ? ` (${EINBAU[e.einbau]})` : "")], ...Object.entries(EINBAU)] }));
  if (an.some((a) => a.scheibe) || e.ohneScheiben) felder.push(feld("ohneScheiben", "Wandscheiben", "wahl", !!e.ohneScheiben, { optionen: [[false, "zeichnen und mitzählen"], [true, "weglassen"]] }));
  for (const [i, a] of an.entries()) felder.push(info("an" + i, MEDIEN[a.medium].name, `DN ${a.dn}, ${kz((a.p[2] || 0) * 100)} cm über dem Boden`));
  if (felder.length) g.push({ name: "Anschlüsse", felder });
  return { gruppen: g };
}
const lage = (p, e) => {
  const r = raumVon(p, e), f = [info("raum", "Raum", r ? [r.nr, r.name].filter(Boolean).join(" ") : "außerhalb der Räume")];
  if (!istHeizkoerper(e.art) && !(KATALOG[e.art] || {}).inLeitung) f.push(feld("z", "Höher als üblich", "zahl", e.z || 0, { ...M, min: -20, max: 30 }));
  f.push(feld("drehung", "Drehung", "zahl", grad(e.drehung || 0), { einheit: "°", min: 0, max: 360, schritt: 15, stellen: 0 })); return { name: "Lage", felder: f };
};

// --- Leitungen und Stränge --------------------------------------------------------------
const spanne = (l, n, einheit) => { const v = l.filter((x) => Number.isFinite(x)); if (!v.length) return null; const a = kz(Math.min(...v), n), b = kz(Math.max(...v), n); return (a === b ? a : `${a} bis ${b}`) + " " + einheit; };
const rohrHoehe = (e) => { let best = [-1, 0]; for (let i = 1; i < e.punkte.length; i++) { const l = abstand(e.punkte[i - 1], e.punkte[i]); if (l > best[0]) best = [l, punktZ(e, e.punkte[i - 1])]; } return best[1]; };
function rohrGruppen(p, e) {
  const m = MEDIEN[e.medium], art = rohrartVon(p, e), reihe = rohrarten(m.gewerk).find((r) => r.id === art), vor = (rohrarten(m.gewerk).find((r) => r.id === rohrVorgabe(p, m.gewerk)) || {}).name, L = e.typ === "leitung", ab = L ? (e.dnFest ? [] : e.abschnitte || []) : e.berechnet ? [e.berechnet] : [];
  const auto = [...new Set((L ? (e.abschnitte || []).map((a) => a.dn) : [e.dnBerechnet]).filter(Boolean))].sort((a, b) => a - b), dn = e.dnFest ? e.dn : auto[auto.length - 1] || e.dn, weiten = [...new Set([...(reihe ? reihe.reihe.map((r) => r.dn) : DN_REIHE[m.gewerk]), ...(e.dnFest ? [e.dn] : [])])].sort((a, b) => a - b), mass = rohrMass(art, dn);
  const rohr = [feld("rohrart", "Rohrart", "wahl", e.rohrart || "", { optionen: [["", `wie im Projekt (${vor || rohrName(p, e)})`], ...rohrarten(m.gewerk).map((r) => [r.id, r.name])] }),
    feld("dn", "Nennweite", "wahl", e.dnFest ? e.dn : 0, { optionen: [[0, auto.length ? `berechnet (DN ${auto.join(" / ")})` : `automatisch (jetzt DN ${e.dn})`], ...weiten.map((d) => [d, "DN " + d])], hinweis: "Von Hand gewählt bleibt sie beim Berechnen stehen." })];
  if (mass.bez) rohr.push(info("mass", "Rohrmaß", mass.bez.replace("x", " × ") + " mm"));
  const verlauf = L ? [feld("z", "Höhe über dem Boden", "zahl", rund(rohrHoehe(e), 4), { ...M, min: -20, max: 30 }), ...(m.gefaelle ? [feld("gefaelle", "Gefälle", "zahl", zahl(e.gefaelle) ?? m.gefaelle, { einheit: "%", min: 0, max: 50, schritt: 0.5, stellen: 1 })] : []), info("laenge", "Länge", kz(leitungLaenge(e), 2) + " m"), feld("fest", "Automatik", "wahl", !!e.fest, { optionen: [[false, "darf neu verlegt werden"], [true, "festhalten, nie neu verlegen"]] })]
    : [feld("strang", "Strangname", "text", e.strang || "", { hinweis: "Gleicher Name in allen Geschossen ist ein Strang." }), feld("pfeil", "Verlauf", "wahl", e.pfeil, { optionen: Object.entries(PFEILE).map(([k, x]) => [k, x.name]) }), feld("von", "Unterkante über dem Boden", "zahl", zahl(e.von), { ...M, min: -5, max: 30, leerbar: true, hinweis: "Leer = ab dem Fußboden." }), feld("bis", "Oberkante über dem Boden", "zahl", zahl(e.bis), { ...M, min: -5, max: 30, leerbar: true, hinweis: PFEILE[e.pfeil].oben ? "Leer = bis zum nächsten Geschoss." : "Leer = 0,30 m." })];
  if (e.datei && e.datei.spur) verlauf.push(info("datei", "Aus Datei", [e.datei.system, `DN ${e.datei.dn}`, e.datei.name].filter(Boolean).join(", "), { breit: true }));
  const hz = m.gewerk === "heizung", werte = [["durchfluss", "Durchfluss", spanne(ab.map((a) => a.durchfluss), hz ? 0 : 2, hz ? "l/h" : "l/s")], ["geschwindigkeit", "Geschwindigkeit", spanne(ab.map((a) => a.geschwindigkeit), 2, "m/s")], ["druck", "Druckverlust", m.gewerk === "abwasser" || !ab.some((a) => Number.isFinite(a.druck)) ? null : kz(ab.reduce((s, a) => s + (a.druck || 0), 0), 1) + " mbar"]].filter((x) => x[2]).map(([k, n, v]) => info("erg_" + k, n, v));
  const g = [{ name: "Rohr", felder: rohr }, { name: "Verlauf", felder: verlauf }];
  g.push({ name: "Berechnet", felder: werte.length ? werte : [info("erg", "", e.dnFest && L && (e.abschnitte || []).length ? "Nennweite ist von Hand festgelegt. Nach dem nächsten „Berechnen“ stehen hier wieder Werte." : "Noch nicht berechnet. Oben auf „Berechnen“ klicken.", { breit: true })] });
  const warnung = ab.map((a) => a.warnung).filter(Boolean); return { gruppen: g, hinweise: [...new Set(warnung)].map((text) => ({ art: "fehler", text })) };
}

// --- Gebäude und Beschriftung ---------------------------------------------------------------
const ANDERE = {
  raum: (p, e) => [{ name: "Raum", felder: [feld("name", "Name", "text", e.name), feld("nr", "Nummer", "text", e.nr), info("flaeche", "Fläche", kz(flaeche(e.umriss), 2) + " m²")] },
    { name: "Heizung", felder: [feld("temperatur", "Raumtemperatur", "zahl", zahl(e.temperatur), { einheit: "°C", min: -20, max: 40, schritt: 1, stellen: 0, leerbar: true, hinweis: `Leer = ${raumTemperatur({ ...e, temperatur: null })} °C` }), feld("heizlast", "Heizlast", "zahl", zahl(e.heizlast), { einheit: "W", min: 0, max: 1000000, schritt: 50, stellen: 0, leerbar: true }), ...(() => { const l = heizkoerperIn(p, e), { vl, rl } = temperaturen(p), kann = l.reduce((s, x) => s + leistungBei(normleistung(x), vl, rl, raumTemperatur(e)), 0); return l.length ? [info("hk", l.length > 1 ? `${l.length} Heizkörper schaffen` : "Heizkörper schafft", `${kz(kann)} W bei ${kz(vl)}/${kz(rl)} °C`, { stand: e.heizlast > 0 ? (kann >= e.heizlast * 0.99 ? "gut" : "fehler") : "" })] : []; })()] }],
  wand: (p, e) => [{ name: "Wand", felder: [feld("dicke", "Dicke", "zahl", e.dicke, { ...M, min: 0.03, max: 2 }), feld("art", "Lage", "wahl", e.art, { optionen: [["aussen", "Außenwand"], ["innen", "Innenwand"]] }), info("laenge", "Länge", kz(abstand(e.a, e.b), 2) + " m")] }],
  oeffnung: (p, e) => [{ name: e.art === "tuer" ? "Tür" : "Fenster", felder: [feld("art", "Art", "wahl", e.art, { optionen: [["fenster", "Fenster"], ["tuer", "Tür"], ...(["fenster", "tuer"].includes(e.art) ? [] : [[e.art, "Öffnung"]])] }), feld("breite", "Breite", "zahl", e.breite, { ...M, min: 0.1, max: 20 }), feld("hoehe", "Höhe", "zahl", e.hoehe, { ...M, min: 0.1, max: 10 }), ...(e.art === "tuer" ? [] : [feld("bruestung", "Brüstung", "zahl", e.bruestung || 0, { ...M, min: 0, max: 10 })])] }],
  text: (p, e) => [{ name: "Beschriftung", felder: [e.vorlage ? info("vorlage", "Inhalt", "Kommt vom beschrifteten Teil und ändert sich mit.", { breit: true }) : feld("text", "Text", "text", e.text || ""), feld("hoehe", "Schrifthöhe auf dem Plan", "zahl", e.hoehe, { einheit: "mm", min: 0.5, max: 50, schritt: 0.5, stellen: 1 }), feld("drehung", "Drehung", "zahl", grad(e.drehung || 0), { einheit: "°", min: 0, max: 360, schritt: 15, stellen: 0 })] }],
};
const ohneFelder = (p, e) => [{ name: TYPEN[e.typ] || "Teil", felder: [info("layer", "Layer", ((layerVon(p, e.layer) || {}).name || e.layer || "").replace(/_/g, " ")), info("mehr", "", { mass: "Maßketten richten sich nach dem Gebäude. Zum Ändern löschen und neu setzen.", durchbruch: "Größe und Stand stehen im Fenster „Durchbrüche“.", schnitt: "Zum Ansehen oben auf „Schnitt“ klicken." }[e.typ] || "Zu diesem Teil gibt es keine weiteren Eigenschaften.", { breit: true })] }];

function einzeln(p, e) {
  const r = e.typ === "gegenstand" ? gegenstandGruppen(p, e) : e.typ === "leitung" || e.typ === "strang" ? rohrGruppen(p, e) : { gruppen: (ANDERE[e.typ] || ohneFelder)(p, e) };
  if (e.typ === "gegenstand" && Array.isArray(e.p)) r.gruppen.push(lage(p, e));
  const m = merkmaleVon(e); if (m.length) r.gruppen.push({ name: "Angaben", felder: [...(e.typ === "gegenstand" ? [feld("name", "Eigener Name", "text", e.name || "", { hinweis: "Steht statt des Katalognamens in Plänen und Listen." })] : []), ...m], frei: true });
  return r;
}
const nameVon = (p, e) => (e.typ === "gegenstand" ? e.name || (KATALOG[e.art] || {}).name || "Gegenstand" : e.typ === "leitung" || e.typ === "strang" ? (e.typ === "strang" ? `Steigstrang ${e.strang || ""}`.trim() : MEDIEN[e.medium].name) : e.typ === "raum" ? e.name || "Raum" : e.typ === "oeffnung" ? (e.art === "tuer" ? "Tür" : "Fenster") : TYPEN[e.typ] || "Teil");
const unterVon = (p, e) => (e.typ === "gegenstand" ? masseText(e) || (GEWERKE[(layerVon(p, e.layer) || {}).gewerk] || "") : e.typ === "leitung" || e.typ === "strang" ? rohrName(p, e) : "");

const NICHT = { // was beim Festlegen eines Typs oder vor dem Setzen noch keinen Sinn ergibt
  typ: /^(art|name|bedarf|kann|raum|z|drehung|spiegel|werte\.leistung|einbauWahl|ohneScheiben|an\d+|merkmal:Bemerkung)$/, setzen: /^(bedarf|raum|z|drehung|spiegel|einbauWahl)$/ };
/** Alles, was das Fenster „Eigenschaften“ zeigt. Mehrere Teile: nur gemeinsame Felder, unterschiedliche Werte sind gekennzeichnet.
 *  opt.fuer: "typ" (Fenster zum Bearbeiten eines Typs) oder "setzen" (Bauteil hängt noch an der Maus) */
export function eigenschaften(p, ids, opt = {}) {
  const set = new Set(ids), l = p.elemente.filter((e) => set.has(e.id)); if (!l.length) return null;
  const e = l[0], alle = l.map((x) => einzeln(p, x)), r = alle[0], g = geschoss(p, e.geschoss), typ = e.typ === "gegenstand" && l.every((x) => x.typ === "gegenstand") ? (l.every((x) => x.bauteil === e.bauteil) ? e.bauteil || "" : null) : null;
  let gruppen = r.gruppen, hinweise = r.hinweise || [];
  if (l.length > 1) {
    const nach = alle.map((x) => new Map(x.gruppen.flatMap((q) => q.felder.map((f) => [f.key, f]))));
    gruppen = gruppen.map((q) => ({ ...q, felder: q.felder.filter((f) => f.art !== "info" && nach.every((n) => n.has(f.key))).map((f) => {
      const andere = nach.map((n) => n.get(f.key)), gleich = andere.every((a) => JSON.stringify(a.wert) === JSON.stringify(f.wert)), opt = f.optionen && andere.reduce((o, a) => o.filter(([v]) => (a.optionen || []).some(([x]) => x === v)), f.optionen);
      return { ...f, ...(opt ? { optionen: opt } : {}), ...(gleich ? {} : { wert: null, verschieden: true }) };
    }) })).filter((q) => q.felder.length); hinweise = [];
  }
  if (opt.fuer) gruppen = gruppen.map((q) => ({ ...q, felder: q.felder.filter((f) => !NICHT[opt.fuer].test(f.key)) })).filter((q) => q.felder.length);
  const s = r.stand; if (!opt.fuer && l.length === 1 && s && s.ok === false) hinweise = [...hinweise, { art: "fehler", text: `Zu klein: Es fehlen ${kz(s.bedarf - s.kann)} W bei ${kz(s.vl)}/${kz(s.rl)} °C.` + (s.vorschlag ? ` Passen würde ${s.vorschlag.text}.` : " Auch der größte reicht nicht, bitte einen zweiten Heizkörper setzen."), ...(s.vorschlag ? { vorschlag: s.vorschlag } : {}) }];
  if (!opt.fuer && l.length === 1) hinweise = [...hinweise, ...platzHinweise(p, e)];
  const namen = [...new Set(l.map((x) => nameVon(p, x)))], arten = [...new Set(l.map((x) => TYPEN[x.typ]))];
  return { ids: l.map((x) => x.id), anzahl: l.length, art: e.art || "", typ: e.typ, titel: l.length === 1 ? namen[0] : namen.length === 1 ? `${l.length} × ${namen[0]}` : `${l.length} Teile`, unter: l.length === 1 ? [unterVon(p, e), g && g.name].filter(Boolean).join(" · ") : namen.length === 1 ? "Änderungen gelten für alle" : `${arten.join(", ")}. Änderungen gelten für alle`,
    gruppen, hinweise, bauteil: typ, typen: typ == null ? [] : typen(p).filter((t) => t.art === e.art || (istHeizkoerper(e.art) && istHeizkoerper(t.art))).map((t) => [t.id, t.name]), eigenerTyp: e.typ === "gegenstand" && l.length === 1 && !(KATALOG[e.art] || {}).schacht };
}
// Steht das Gerät nach dem Ändern noch im Raum und nicht in einem anderen?
export function platzHinweise(p, e) {
  if (e.typ !== "gegenstand" || !Array.isArray(e.p)) return []; const k = eintrag(e); if (!k.breite || k.papier || k.inLeitung || k.mittig) return [];
  const r = raumBei(p, e.geschoss, insWelt(e, [0, Math.max(0.1, k.tiefe / 2)])), kasten = (x, q, d) => { const b = (q.streckbar && x.breite > 0 ? x.breite : q.breite) / 2 - d; return [[-b, (q.ab || 0) + d], [b, (q.ab || 0) + d], [b, q.tiefe - d], [-b, q.tiefe - d]].map((v) => insWelt(x, v)); }, K = kasten(e, k, 0.01), aus = [];
  if (r && K.some((q) => !imUmriss(r.umriss, q))) aus.push({ art: "fehler", text: "Passt so nicht in den Raum: Das Teil ragt über die Wand hinaus. Kleiner wählen oder verschieben." });
  const dicht = p.elemente.find((x) => { if (x === e || x.typ !== "gegenstand" || x.geschoss !== e.geschoss || !Array.isArray(x.p)) return false; const q = eintrag(x); if (!q.breite || q.papier || q.inLeitung || q.mittig) return false; const Q = kasten(x, q, 0.01), ueber = (A, B) => [0, 1].every((i) => { const n = [A[(i + 1) % 4][1] - A[i][1], A[i][0] - A[(i + 1) % 4][0]], s = (V) => V.map((v) => v[0] * n[0] + v[1] * n[1]), a = s(A), b = s(B); return Math.max(...a) > Math.min(...b) && Math.max(...b) > Math.min(...a); }); return ueber(K, Q) && ueber(Q, K); });
  if (dicht) aus.push({ art: "fehler", text: `Überschneidet sich mit: ${nameVon(p, dicht)}.` });
  return aus;
}

// --- Ändern -------------------------------------------------------------------------------
const TYPFELDER = new Set(["art", "breite", "tiefe", "hoehe", "glieder", "werte.typ", "werte.saeulen", "werte.hoehe", "werte.norm", "werte.exponent", "werte.form", "werte.kurz", "werte.anschlussart", "werte.dn"]);
const BAD = (e) => (e.art === "badheizkoerper" ? 1.807 : 0.6);
function fassung(e, key, wert) { // Gegenstand mit geändertem Feld, das alte Objekt bleibt unberührt
  const n = { ...e, werte: { ...e.werte } }, setz = (o, k) => { if (leer(wert)) delete o[k]; else o[k] = wert; };
  if (key === "art") { if (wert === e.art) return e; n.art = wert; delete n.tiefe; for (const k of ["norm", "exponent", "typ", "saeulen"]) delete n.werte[k]; n.werte = { ...klon(KATALOG[wert].werte || {}), ...n.werte }; if ((e.art === "badheizkoerper") !== (wert === "badheizkoerper")) n.werte.hoehe = BAD(n); if (wert === "badheizkoerper") n.breite = Math.min(0.75, baulaenge(e)); }
  else if (key === "glieder") n.breite = rund(wert * GLIED);
  else if (key.startsWith("werte.")) { const k = key.slice(6); if (leer(wert)) { if (k in ((KATALOG[e.art] || {}).werte || {})) n.werte[k] = null; else delete n.werte[k]; if (k === "norm") delete n.werte.exponent; } else n.werte[k] = wert; if (k === "typ" || k === "saeulen") delete n.tiefe; }
  else if (key === "spiegel" || key === "ohneScheiben") { if (wert) n[key] = true; else if (key === "spiegel") n[key] = false; else delete n[key]; }
  else setz(n, key);
  if (n.art === "roehrenheizkoerper") n.breite = rund(glieder(n) * GLIED);
  return n;
}
// Gegen die Feldbeschreibung prüfen. Wirft einen verständlichen Text, liefert den bereinigten Wert
function pruefeWert(f, wert) {
  if (f.art === "info") throw new Error(`„${f.name}“ wird berechnet und lässt sich nicht ändern.`);
  if (f.art === "text") return String(wert ?? "").trim().slice(0, 300);
  if (f.art === "wahl" && !f.frei) { const o = (f.optionen || []).find(([v]) => v === wert || String(v) === String(wert)); if (!o) throw new Error(`${f.name}: „${wert}“ gibt es hier nicht.`); return o[0]; }
  if (leer(wert)) { if (f.leerbar || f.leer != null) return null; throw new Error(`${f.name}: Bitte eine Zahl eintragen.`); }
  const z = Number(wert); if (!Number.isFinite(z)) throw new Error(`${f.name}: Bitte eine Zahl eintragen.`);
  const q = f.faktor || 1, n = q === 1 ? (f.stellen ?? 2) : 0; if ((f.min != null && z < f.min - 1e-9) || (f.max != null && z > f.max + 1e-9)) throw new Error(`${f.name}: Erlaubt sind ${ohneP(f.min * q, n)} bis ${ohneP(f.max * q, n)}${f.einheit ? " " + f.einheit : ""}.`);
  return f.stellen === 0 && !f.faktor ? Math.round(z) : rund(z, 4);
}
/** Ein Feld an allen Teilen ändern. Wirft einen Fehlertext, wenn der Wert nicht geht. Teile ohne dieses Feld bleiben, wie sie sind. */
export function setzen(p, ids, key, wert) {
  const aus = { geaendert: 0, rohre: 0, hinweise: [] }, rohrart = [], einbau = []; let typWeg = "", seite = false;
  for (const id of ids) {
    const e = p.elemente.find((x) => x.id === id); if (!e) continue;
    if (key.startsWith("merkmal:")) { const n = key.slice(8).trim().slice(0, 60), v = String(wert ?? "").trim().slice(0, 300); if (!n) throw new Error("Bitte einen Namen für die Eigenschaft eintragen."); const l = (e.merkmale || []).filter((m) => m.name !== n); if (v) l.push({ name: n, wert: v }); if (l.length) e.merkmale = l; else delete e.merkmale; aus.geaendert++; continue; }
    const f = einzeln(p, e).gruppen.flatMap((g) => g.felder).find((x) => x.key === key); if (!f) continue;
    const v = pruefeWert(f, wert); if (JSON.stringify(v) === JSON.stringify(f.wert) && f.leer !== true) continue; aus.geaendert++;
    if (key === "rohrart") { rohrart.push(id); wert = v; continue; }
    if (key === "einbauWahl") { einbau.push(id); wert = v; continue; }
    if (e.typ === "gegenstand") {
      const n = fassung(e, key, v); if (e.haus) n.haus = { ...e.haus, spur: "hand" }; // von Hand geändert: „Ganzes Haus“ lässt ihn in Ruhe
      if (e.bauteil && TYPFELDER.has(key)) { typWeg = e.typName || "eigener Typ"; delete n.bauteil; delete n.typName; }
      const mit = ersetzen(p, n); aus.rohre += mit; if (mit && (key === "spiegel" || key === "werte.anschlussart")) seite = true; continue;
    }
    if (e.typ === "leitung" && key === "z") { const dz = rund(v - rohrHoehe(e)); if (e.punkte.some((q) => q[2] != null)) { e.z = rund((e.z || 0) + dz); hoeheAendern(p, id, dz); } else e.z = v; continue; }
    if (key === "dn") { if (v) { e.dn = v; e.dnFest = true; } else delete e.dnFest; continue; }
    if (key === "fest") { if (v) e.fest = true; else delete e.fest; continue; }
    if (key === "von" || key === "bis") { const n = { ...e, [key]: v }, b = strangBereich(p, n); if (b[1] - b[0] < 0.05) throw new Error("Die Oberkante muss über der Unterkante liegen."); if (v == null) delete e[key]; else e[key] = v; continue; }
    if (key === "strang") { if (!v) throw new Error("Bitte einen Namen für den Strang eintragen."); }
    if (["temperatur", "heizlast"].includes(key)) { e[key] = v; continue; }
    if (key === "name" && !v && e.typ === "gegenstand") { delete e.name; continue; }
    e[key] = v; if (key === "gefaelle" || key === "pfeil") { delete e.abschnitte; delete e.berechnet; delete e.dnBerechnet; }
  }
  if (rohrart.length) { const r = rohrartSetzen(p, rohrart, wert); if (r.groesser) aus.hinweise.push(`${r.groesser === 1 ? "Eine Leitung hat" : `${r.groesser} Leitungen haben`} jetzt die nächstgrößere Nennweite, die es als diese Rohrart gibt.`); if (r.rechnen) aus.hinweise.push("Bitte neu berechnen, die Rohrart hat andere Innenmaße."); }
  if (einbau.length) einbauWaehlen(p, einbau, wert);
  if (typWeg) aus.hinweise.push(`Gehört jetzt nicht mehr zum Typ „${typWeg}“, weil die Größe geändert ist.`);
  if (seite) aus.hinweise.push("Die Rohre laufen zum neuen Anschluss mit. Schöner wird es mit „Automatisch verbinden“.");
  if (!aus.geaendert && !ids.some((id) => p.elemente.some((e) => e.id === id))) throw new Error("Das Teil gibt es nicht mehr.");
  return aus;
}
/** Vorschlag für einen zu kleinen Heizkörper übernehmen (aus heizkoerperStand) */
export function vorschlagUebernehmen(p, id) {
  const e = p.elemente.find((x) => x.id === id), s = e && heizkoerperStand(p, e), v = s && s.vorschlag; if (!v) throw new Error("Es gibt keinen passenden Vorschlag.");
  const n = { ...e, breite: v.breite, werte: { ...e.werte, ...v.werte } }; delete n.tiefe; delete n.bauteil; delete n.typName; delete n.werte.norm; delete n.werte.exponent; if (e.haus) n.haus = { ...e.haus, spur: "hand" };
  ersetzen(p, n); return v.text;
}

// --- Eigene Typen ----------------------------------------------------------------------------
export const typen = (p) => (p.einstellungen || {}).bauteile || [];
const AUS_TYP = ["norm", "exponent", "typ", "hoehe", "saeulen", "anschlussart", "dn", "form", "kurz", "anschluesse", "du", "vr_k", "vr_w", "inhalt", "liter"];
const LAYER = { abwasser: "sanitaer", trinkwasser: "tw_geraete", heizung: "hz_geraete" };
export const typAus = (e) => ({ art: e.art, ...(e.breite > 0 ? { breite: e.breite } : {}), ...(e.tiefe > 0 ? { tiefe: e.tiefe } : {}), ...(e.hoehe > 0 ? { hoehe: e.hoehe } : {}), werte: klon(Object.fromEntries(Object.entries(e.werte || {}).filter(([k, v]) => AUS_TYP.includes(k) && v != null))), merkmale: klon((e.merkmale || []).filter((m) => m.name !== "Bemerkung")) });
/** Angaben eines eigenen Typs prüfen und aufräumen. Wirft einen verständlichen Text */
export function typPruefen(p, t, id = "") {
  const name = String(t.name || "").trim().slice(0, 80); if (!name) throw new Error("Bitte einen Namen für den Typ eintragen.");
  if (typen(p).some((x) => x.id !== id && x.name.toLowerCase() === name.toLowerCase())) throw new Error(`Einen Typ mit dem Namen „${name}“ gibt es schon.`);
  if (!KATALOG[t.art]) throw new Error("Diese Art von Bauteil gibt es nicht.");
  const maß = (k, n, von, bis) => { if (leer(t[k])) return {}; const v = Number(t[k]); if (!(v >= von && v <= bis)) throw new Error(`${n}: Erlaubt sind ${ohneP(von * 1000)} bis ${ohneP(bis * 1000)} mm.`); return { [k]: rund(v) }; };
  const werte = klon(t.werte || {}); if (t.art === "eigenes") {
    for (const [k, n] of [["breite", werte.form === "rund" ? "Durchmesser" : "Breite"], ["hoehe", "Höhe"], ...(werte.form === "rund" ? [] : [["tiefe", "Tiefe"]])]) if (!(t[k] > 0)) throw new Error(`Bitte die ${n === "Durchmesser" ? "Größe" : n} eintragen.`);
    werte.anschluesse = (werte.anschluesse || []).map((a, i) => { if (!MEDIEN[a.medium]) throw new Error(`Anschluss ${i + 1}: Bitte ein Medium wählen.`); if (!(a.dn >= 5 && a.dn <= 1000)) throw new Error(`Anschluss ${i + 1}: Bitte eine Nennweite zwischen 5 und 1000 eintragen.`); return { medium: a.medium, dn: Math.round(a.dn), seite: SEITEN[a.seite] ? a.seite : "hinten", lage: rund(Number(a.lage) || 0), hoehe: rund(Number(a.hoehe) || 0) }; });
  }
  if (werte.norm != null && !(werte.norm > 0)) delete werte.norm;
  return { name, art: t.art, ...maß("breite", "Breite", 0.01, 20), ...maß("tiefe", "Tiefe", 0.01, 20), ...maß("hoehe", "Höhe", 0.01, 10), werte, merkmale: (t.merkmale || []).filter((m) => m && String(m.name || "").trim() && !leer(m.wert)).map((m) => ({ name: String(m.name).trim().slice(0, 60), wert: String(m.wert).trim().slice(0, 300) })) };
}
const speichern = (p, l) => { p.einstellungen = { ...(p.einstellungen || {}), bauteile: l }; if (!l.length) delete p.einstellungen.bauteile; };
function mitTyp(e, t) {
  const n = { ...e, art: t.art, bauteil: t.id, typName: t.name, werte: { ...(e.art === t.art ? e.werte : { ...klon(KATALOG[t.art].werte || {}), ...(e.werte && e.werte.leistung != null ? { leistung: e.werte.leistung } : {}) }) } };
  for (const k of ["breite", "tiefe", "hoehe"]) if (t[k] > 0) n[k] = t[k]; else delete n[k];
  for (const k of ["norm", "exponent"]) delete n.werte[k]; Object.assign(n.werte, klon(t.werte)); if (t.art === "eigenes") { n.name = t.name; const m = (t.werte.anschluesse || [])[0]; n.layer = m ? LAYER[MEDIEN[m.medium].gewerk] : n.layer || "hz_geraete"; }
  const neu = new Set(t.merkmale.map((m) => m.name)), l = [...(e.merkmale || []).filter((m) => !neu.has(m.name)), ...klon(t.merkmale)]; if (l.length) n.merkmale = l; else delete n.merkmale;
  if (t.art !== e.art || (t.werte.anschluesse || []).length) delete n.anschluesse; // Anschlüsse aus einer eingelesenen Datei gelten nur für das alte Bauteil
  if (e.haus) n.haus = { ...e.haus, spur: "hand" }; return n;
}
/** Neuen Typ anlegen, aus einem Gegenstand der Zeichnung (von) oder aus Angaben (daten). → Id des Typs */
export function typAnlegen(p, { name, von = "", daten = null }) {
  const e = von && p.elemente.find((x) => x.id === von); if (von && (!e || e.typ !== "gegenstand")) throw new Error("Bitte zuerst einen Gegenstand anklicken.");
  const t = { id: neueId("b"), ...typPruefen(p, { ...(e ? typAus(e) : daten), name }) }; speichern(p, [...typen(p), t]);
  if (e) p.elemente = p.elemente.map((x) => (x === e ? mitTyp(e, t) : x)); return t.id;
}
/** Typ ändern: Alle Teile dieses Typs ändern sich mit, Rohre bleiben angeschlossen. → { teile, rohre } */
export function typAendern(p, id, daten) {
  const alt = typen(p).find((t) => t.id === id); if (!alt) throw new Error("Diesen Typ gibt es nicht mehr.");
  const t = { id, ...typPruefen(p, { ...alt, ...daten }, id) }; speichern(p, typen(p).map((x) => (x.id === id ? t : x))); let teile = 0, rohre = 0;
  const weg = new Set(alt.merkmale.map((m) => m.name)); for (const e of p.elemente.filter((x) => x.bauteil === id)) { teile++; rohre += ersetzen(p, mitTyp({ ...e, merkmale: (e.merkmale || []).filter((m) => !weg.has(m.name)) }, t)); }
  return { teile, rohre };
}
/** Teile auf einen eigenen Typ umstellen. "" = vom Typ lösen, die Maße bleiben */
export function typAnwenden(p, ids, id) {
  const t = id && typen(p).find((x) => x.id === id); if (id && !t) throw new Error("Diesen Typ gibt es nicht mehr."); let n = 0;
  for (const e of p.elemente.filter((x) => ids.includes(x.id) && x.typ === "gegenstand")) { if (t) ersetzen(p, mitTyp(e, t)); else { delete e.bauteil; delete e.typName; } n++; } return n;
}
export function typLoeschen(p, id) { speichern(p, typen(p).filter((t) => t.id !== id)); let n = 0; for (const e of p.elemente) if (e.bauteil === id) { delete e.bauteil; if (e.art !== "eigenes") delete e.typName; n++; } return n; }
/** Typen aus einem anderen Projekt dazunehmen. Gleichnamige bleiben, wie sie hier sind */
export function typenUebernehmen(p, liste) { let n = 0; for (const t of liste || []) { try { const x = { id: typen(p).some((y) => y.id === t.id) ? neueId("b") : t.id || neueId("b"), ...typPruefen(p, t) }; speichern(p, [...typen(p), x]); n++; } catch { /* unbrauchbar oder schon da */ } } return n; }
/** Vorlage zum Setzen: Felder für neuesElement("gegenstand") */
export function typVorlage(t) { const { art, breite, tiefe, hoehe, werte, merkmale, bauteil, typName, name, layer } = mitTyp({ art: t.art }, t); return JSON.parse(JSON.stringify({ art, breite, tiefe, hoehe, werte, merkmale, bauteil, typName, name, layer })); }
export { bauteilText, HEIZKOERPER };
