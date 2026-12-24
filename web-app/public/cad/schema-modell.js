// =====================================================================
//  TGA-CAD – Strangschema Abwasser: Daten, Ableitung aus dem Grundriss, Bearbeiten, Prüfen
//  Läuft im Browser und in den Tests. Beschreibung: web-app/CAD.md („Schema“)
//
//  Das Schema ist ein Baum, der zum Kanal hin fließt. Eine „Kette“ ist eine liegende Leitung:
//  Liste von Teilen, das erste liegt am weitesten weg, das letzte mündet zuerst ins Ziel.
//    gegenstand { id, typ, geschoss, art, name?, werte:{du} bzw. {flaeche, c} bei Regen, leitung }
//    zweig      { id, typ, teile:[Kette], geschoss? }                     Abzweig mit mehreren Teilen
//    strang     { id, typ, name, medium?:"rw", lueftung:"dach"|"ventil"|"keine", dnFest?, anschluesse:[{ id, geschoss, seite:"l"|"r", teile:[Kette] }] }
//  Jedes Teil hat  leitung (Stück vom Teil bis zur Kette) und  strecke (Stück der Kette danach, bis zum nächsten Teil).
//  Teile der obersten Kette mit  ende  fließen nicht in den Kanal: "regen" = eigene Regenwasser-Einleitung,
//  "kanal" = eigener zweiter Kanalanschluss, "offen" = im Grundriss nicht verbunden.
//  Leitungsstück = { laenge?, gefaelle?, dnFest?, einbau?:[Arten aus EINBAU], els?:[Ids im Grundriss] }
// =====================================================================
import { KATALOG } from "./katalog.js";
import { netz, PFEILE, geschosseSortiert, neueId, anschluesse, lot, rund } from "./modell.js";
import { abwasserRechnen } from "./rechnen/abwasser.js";
import { WERTE_STANDARD } from "./rechnen/werte.js";

export const SCHEMA_VERSION = 1;
// Was im Schema auf einer Leitung sitzt: { art: Name }
export const EINBAU = Object.fromEntries(Object.values(KATALOG).filter((k) => k.einbau || k.schacht || k.pumpe).map((k) => [k.art, k.name]));
const kat = (art) => KATALOG[art] || {};
const mitFlagge = (st, was) => (st.einbau || []).some((e) => kat(e)[was]);
// Wohin das Wasser läuft: { art: Name } für den Kanalanschluss und für die Einleitung von Regenwasser
export const zieleFuer = (ende) => Object.values(KATALOG).filter((k) => k.ende === ende).map((k) => [k.art, k.name]);
export const LUEFTUNG = { dach: "Über Dach", ventil: "Belüftungsventil", keine: "Keine" };
// Gegenstände, die Abwasser liefern
export const istRegen = (art) => !!(KATALOG[art] || {}).regen;
const istAblauf = (art) => istRegen(art) || ((KATALOG[art] || { werte: {} }).werte.du != null && KATALOG[art].anschluesse.some((a) => a.medium === "sw"));
export const schemaArten = () => Object.values(KATALOG).filter((k) => istAblauf(k.art));
export const regenStrang = (s) => s.medium === "rw";

const klon = (x) => JSON.parse(JSON.stringify(x));
const id = () => neueId("s");
const stueck = () => ({ einbau: [], els: [] });
const mitStuecken = (t) => ({ ...t, leitung: t.leitung || stueck(), strecke: t.strecke || stueck() });

export function neuesSchema(projekt, mehr = {}) {
  return { version: SCHEMA_VERSION, quelle: "frei", titel: "Strangschema Abwasser", geschosse: geschosseSortiert(projekt).map(({ id, name, kurz, z, hoehe }) => ({ id, name, kurz, z, hoehe })),
    kanal: null, rueckstauebene: 0, teile: [], ...mehr };
}

// --- Durchlaufen -----------------------------------------------------------
// fn(teil, { kette, i, strang, anschluss, eltern }) für jedes Teil, auch in Zweigen und an Strängen
export function durchlaufen(kette, fn, kontext = {}) {
  kette.forEach((t, i) => {
    fn(t, { ...kontext, kette, i });
    if (t.typ === "zweig") durchlaufen(t.teile, fn, { ...kontext, eltern: t });
    if (t.typ === "strang") for (const a of t.anschluesse) durchlaufen(a.teile, fn, { strang: t, anschluss: a, eltern: t });
  });
}
export function finden(schema, gesucht) {
  let r = null;
  durchlaufen(schema.teile, (t, k) => { if (t.id === gesucht) r = { teil: t, ...k }; });
  return r;
}
export const straenge = (schema) => { const l = []; durchlaufen(schema.teile, (t) => t.typ === "strang" && l.push(t)); return l; };
export const gegenstaende = (kette) => { const l = []; durchlaufen(kette, (t) => t.typ === "gegenstand" && l.push(t)); return l; };
export const hatStrang = (kette) => { let r = false; durchlaufen(kette, (t) => { if (t.typ === "strang") r = true; }); return r; };
export const duVon = (g) => { const v = g.werte && g.werte.du; return Number.isFinite(v) ? v : ((KATALOG[g.art] || {}).werte || {}).du || 0; };
// Regen in l/s: Fläche × Abflussbeiwert × Regenspende r in l/(s·ha), wie in rechnen/netz-cad.js
export const flaecheVon = (g) => (g.werte && g.werte.flaeche > 0 ? g.werte.flaeche : 0);
export const beiwertVon = (g, W = WERTE_STANDARD) => (g.werte && Number.isFinite(g.werte.c) ? g.werte.c : (W.gegenstaende[g.art] || {}).c ?? 1);
const regenVon = (g, r, W) => (istRegen(g.art) ? (((g.werte || {}).r > 0 ? g.werte.r : r) * beiwertVon(g, W) * flaecheVon(g)) / 10000 : 0);
// Was durch eine Kette fließt: { regen, schmutz }
export function fuehrt(kette) { const f = { regen: false, schmutz: false }; durchlaufen(kette, (t) => { if (t.typ === "gegenstand") f[istRegen(t.art) ? "regen" : "schmutz"] = true; if (t.typ === "strang" && !t.anschluesse.length) f[regenStrang(t) ? "regen" : "schmutz"] = true; }); return f; }
const nurRegen = (kette) => { const f = fuehrt(kette); return f.regen && !f.schmutz; };
export const nameVon = (g) => g.name || (KATALOG[g.art] || {}).name || "Gegenstand";

// Leere Zweige und Anschlüsse entfernen, überflüssige Zweige auflösen
function aufraeumenKette(kette, geschosse) {
  const neu = [];
  for (const t of kette) {
    if (t.typ === "zweig") {
      t.teile = aufraeumenKette(t.teile, geschosse);
      if (!t.teile.length) continue;
      if (t.ende) { neu.push(t); continue; }
      if (t.teile.length === 1) { const x = t.teile[0]; x.leitung = x.typ === "gegenstand" ? x.leitung : zusammen(x.leitung, x.strecke); x.strecke = t.strecke; neu.push(x); continue; }
      if (!neu.length) { t.teile[t.teile.length - 1].strecke = zusammen(t.teile[t.teile.length - 1].strecke, t.strecke); neu.push(...t.teile); continue; }
    }
    if (t.typ === "strang") {
      for (const a of t.anschluesse) a.teile = aufraeumenKette(a.teile, geschosse);
      t.anschluesse = t.anschluesse.filter((a) => a.teile.length && geschosse.has(a.geschoss));
    }
    if (t.typ === "gegenstand" && !geschosse.has(t.geschoss)) continue;
    neu.push(t);
  }
  return neu;
}
export function aufraeumen(schema) { schema.teile = aufraeumenKette(schema.teile, new Set(schema.geschosse.map((g) => g.id))); return schema; }
function zusammen(a, b) {
  a = a || stueck(); b = b || stueck();
  return { laenge: a.laenge == null && b.laenge == null ? undefined : rund((a.laenge || 0) + (b.laenge || 0), 2), gefaelle: b.gefaelle ?? a.gefaelle, dnFest: b.dnFest || a.dnFest,
    einbau: [...new Set([...(a.einbau || []), ...(b.einbau || [])])], els: [...new Set([...(a.els || []), ...(b.els || [])])] };
}

// Gespeichertes Schema lesen, fehlende Felder ergänzen. Liefert null, wenn es kein Schema ist.
export function schemaLesen(roh) {
  if (!roh || typeof roh !== "object" || !Array.isArray(roh.teile) || !Array.isArray(roh.geschosse) || !roh.geschosse.length) return null;
  if (roh.version > SCHEMA_VERSION) return null;
  const s = klon(roh);
  const ganz = (kette) => (Array.isArray(kette) ? kette : []).filter((t) => t && t.id && (t.typ === "gegenstand" ? KATALOG[t.art] : t.typ === "zweig" || t.typ === "strang")).map((t) => {
    t = mitStuecken(t);
    for (const k of ["leitung", "strecke"]) { t[k].einbau = t[k].einbau || []; t[k].els = t[k].els || []; }
    if (t.typ === "zweig") t.teile = ganz(t.teile);
    if (t.typ === "strang") t.anschluesse = (t.anschluesse || []).map((a) => ({ ...a, id: a.id || id(), teile: ganz(a.teile) }));
    return t;
  });
  s.teile = ganz(s.teile);
  if (!Number.isFinite(s.rueckstauebene)) s.rueckstauebene = 0;
  return aufraeumen(s);
}

// --- Bearbeiten (ändern das übergebene Schema) -------------------------------
export function naechsterStrangname(schema, vor = "SW") {
  const da = new Set(straenge(schema).map((s) => s.name)); let n = 1;
  while (da.has(vor + " " + n)) n++;
  return vor + " " + n;
}
// Oberste Kette, in die ein Teil gehört. Regen läuft getrennt zur eigenen Einleitung, außer bei Mischwasser (schema.misch).
export function hauptkette(schema, regen, anlegen = true) {
  if (!regen || schema.misch) return schema.teile;
  let z = schema.teile.find((t) => t.ende === "regen");
  if (!z && anlegen) schema.teile.push((z = mitStuecken({ id: id(), typ: "zweig", geschoss: null, teile: [], ende: "regen" })));
  return z ? z.teile : [];
}
const einfuegen = (schema, kette, i, t) => { const ende = kette === schema.teile ? kette.filter((x) => !x.ende).length : kette.length; kette.splice(Math.min(i ?? ende, ende), 0, t); };
// Mischwasser an: Regen fließt in den Kanal. Aus: Regen bekommt wieder seine eigene Einleitung.
export function mischSetzen(schema, an) {
  if (!!schema.misch === !!an) return;
  const von = hauptkette(schema, true), regen = von.filter((t) => t.ende == null && nurRegen([t]));
  for (const t of regen) von.splice(von.indexOf(t), 1);
  schema.misch = !!an;
  const nach = hauptkette(schema, true);
  for (const t of regen) einfuegen(schema, nach, undefined, t);
  aufraeumen(schema);
}
// Neuer Fallstrang an Stelle i der Grundleitung (0 = am weitesten vom Kanal weg)
export function strangSetzen(schema, i, mehr = {}) {
  const regen = mehr.medium === "rw";
  const s = mitStuecken({ id: id(), typ: "strang", name: naechsterStrangname(schema, regen ? "RW" : "SW"), lueftung: regen ? "keine" : "dach", anschluesse: [], ...mehr });
  einfuegen(schema, hauptkette(schema, regen), i, s);
  return s;
}
export const kanalSetzen = (schema, seite = "r") => (schema.kanal = { ...(schema.kanal || { id: id() }), seite });

// ziel = { strang, geschoss, seite, i? } (an einen Fallstrang) oder { grund: true, geschoss, i? } (direkt an die Grundleitung)
export function gegenstandSetzen(schema, ziel, was) {
  const g = typeof was === "string" ? mitStuecken({ id: id(), typ: "gegenstand", art: was, werte: istRegen(was) ? {} : { du: KATALOG[was].werte.du } }) : was;
  g.geschoss = ziel.geschoss;
  if (ziel.grund) { einfuegen(schema, hauptkette(schema, istRegen(g.art)), ziel.i, g); return g; }
  const s = finden(schema, ziel.strang);
  if (!s || s.teil.typ !== "strang") throw new Error("Diesen Fallstrang gibt es nicht mehr.");
  if (regenStrang(s.teil) !== istRegen(g.art)) throw new Error("Regenwasser und Schmutzwasser brauchen getrennte Fallstränge.");
  let a = s.teil.anschluesse.find((x) => x.geschoss === ziel.geschoss && x.seite === ziel.seite);
  if (!a) s.teil.anschluesse.push((a = { id: id(), geschoss: ziel.geschoss, seite: ziel.seite, teile: [] }));
  a.teile.splice(ziel.i ?? 0, 0, g);
  return g;
}
export function entfernen(schema, welche) {
  if (schema.kanal && schema.kanal.id === welche) { schema.kanal = null; return true; }
  const f = finden(schema, welche);
  if (!f) return false;
  f.kette.splice(f.i, 1);
  aufraeumen(schema);
  return true;
}
// Teil an eine andere Stelle ziehen. ziel wie bei gegenstandSetzen, für Stränge { i } in der Grundleitung.
export function verschieben(schema, welche, ziel) {
  const f = finden(schema, welche);
  if (!f) return false;
  const regen = f.teil.typ === "strang" ? regenStrang(f.teil) : istRegen(f.teil.art), nach = ziel.grund || f.teil.typ === "strang" ? hauptkette(schema, regen) : null;
  let i = ziel.i;
  const s = !nach && finden(schema, ziel.strang);
  if (s && regenStrang(s.teil) !== regen) throw new Error("Regenwasser und Schmutzwasser brauchen getrennte Fallstränge.");
  const a = s && s.teil.anschluesse.find((x) => x.geschoss === ziel.geschoss && x.seite === ziel.seite);
  if (i != null && f.kette === (nach || (a && a.teile)) && f.i < i) i--;
  f.kette.splice(f.i, 1);
  if (f.teil.typ === "strang") einfuegen(schema, nach, i, f.teil);
  else gegenstandSetzen(schema, { ...ziel, i }, f.teil);
  aufraeumen(schema);
  return true;
}
const neueIds = (kette, gid) => { durchlaufen(kette, (t) => { t.id = id(); t.geschoss = t.typ === "strang" ? undefined : gid; t.leitung.els = []; t.strecke.els = []; delete t.el; }); return kette; };
// Anschlüsse eines Geschosses an demselben Strang auf andere Geschosse übertragen (ersetzt, was dort hängt)
export function geschossKopieren(schema, strangId, von, nach) {
  const s = finden(schema, strangId); if (!s) return 0;
  const vorlage = s.teil.anschluesse.filter((a) => a.geschoss === von && !hatStrang(a.teile));
  if (!vorlage.length) return 0;
  const ziele = nach.filter((g) => g !== von && !s.teil.anschluesse.some((a) => a.geschoss === g && hatStrang(a.teile)));
  s.teil.anschluesse = s.teil.anschluesse.filter((a) => !ziele.includes(a.geschoss));
  for (const g of ziele) for (const a of vorlage) s.teil.anschluesse.push({ id: id(), geschoss: g, seite: a.seite, teile: neueIds(klon(a.teile), g) });
  return ziele.length;
}
export function geschossDazu(schema, wo) {
  const l = schema.geschosse;
  const hoehe = 2.75;
  if (wo === "unten") {
    const u = l[0], n = l.filter((g) => g.z < -0.5).length + 1;
    l.unshift({ id: neueId("g"), name: n > 1 ? n + ". Untergeschoss" : "Kellergeschoss", kurz: n > 1 ? n + ". UG" : "KG", z: rund(u.z - hoehe, 2), hoehe });
    return l[0];
  }
  const o = l[l.length - 1], n = l.filter((g) => g.z > 0.5).length + 1;
  const g = { id: neueId("g"), name: n + ". Obergeschoss", kurz: n + ". OG", z: rund(o.z + o.hoehe, 2), hoehe };
  l.push(g);
  return g;
}
export function geschossWeg(schema, gid) {
  if (schema.geschosse.length < 2) return false;
  schema.geschosse = schema.geschosse.filter((g) => g.id !== gid);
  aufraeumen(schema);
  return true;
}
// Leitungsstücke: Schlüssel "<teil>:a" (Anschluss des Teils), "<teil>:s" (Kette danach), "<strang>:f" (Fallstrang)
export function stueckVon(schema, key) {
  const [tid, art] = String(key).split(":"), f = finden(schema, tid);
  if (!f) return null;
  return { ...f, art, stueck: art === "f" ? f.teil : art === "a" ? f.teil.leitung : f.teil.strecke };
}

// --- Übergabe an die Abwasser-Rechnung ------------------------------------------
// Erstes Teil einer Kette: Liegt dort ein Gegenstand, ist dessen Anschluss bis zum nächsten Teil ein einziges Stück.
export const hatStrecke = (kette, i) => i > 0 || kette[i].typ !== "gegenstand";
// Baum, wie ihn abwasserRechnen() erwartet: nach = Stück flussabwärts, null = Kanal
export function rechenTeile(schema, werte = WERTE_STANDARD, r = null) {
  const spende = r || schema.regen_r || werte.regen.r;
  const out = [];
  const G = werte.gegenstaende;
  const eins = (key, nach, art, st, mehr = {}) => out.push({ id: key, nach, art, laenge: st.laenge, gefaelle: st.gefaelle, dnFest: st.dnFest || null, belueftet: mitFlagge(st, "belueftet"), ...mehr });
  const kette = (teile, ziel) => {
    let weiter = ziel;
    for (let i = teile.length - 1; i >= 0; i--) {
      const t = teile[i], vorher = teile.slice(0, i + 1);
      if (hatStrecke(teile, i)) {
        eins(t.id + ":s", weiter, hatStrang(vorher) || nurRegen(vorher) ? "grundleitung" : "sammelanschluss", // wie beim Rechnen im Grundriss: erst ab dem ersten Strang
          i || t.typ !== "strang" ? t.strecke : zusammen(t.leitung, t.strecke));
        weiter = t.id + ":s";
      }
      if (t.typ === "gegenstand") eins(t.id + ":a", weiter, istRegen(t.art) ? "grundleitung" : "einzelanschluss", i ? t.leitung : zusammen(t.leitung, t.strecke), { gegenstaende: [{ name: nameVon(t), du: istRegen(t.art) ? 0 : duVon(t), regen: regenVon(t, spende, werte), dn: (G[t.art] || {}).dn || 0, wc: !!(G[t.art] || {}).wc, kueche: !!(G[t.art] || {}).kueche }] });
      if (t.typ === "zweig") kette(t.teile, weiter);
      if (t.typ === "strang") {
        if (i > 0) { eins(t.id + ":a", weiter, "grundleitung", t.leitung); }
        eins(t.id + ":f", i > 0 ? t.id + ":a" : weiter, "fallstrang", { dnFest: t.dnFest }, { name: t.name });
        for (const a of t.anschluesse) kette(a.teile, t.id + ":f");
      }
    }
  };
  // Teile mit eigenem Ende (nicht verbunden oder eigener Kanal) fließen nicht mit in die Grundleitung
  kette(schema.teile.filter((t) => !t.ende), null);
  for (const t of schema.teile.filter((x) => x.ende)) kette(t.typ === "zweig" ? t.teile : [t], null);
  return out;
}
export function schemaRechnen(schema, opt = {}) {
  const r = abwasserRechnen(rechenTeile(schema, opt.werte, opt.r), { k: schema.k, ...opt }), leer = new Set(straenge(schema).filter((s) => !s.anschluesse.length).map((s) => s.id));
  r.meldungen = r.meldungen.filter((m) => !/kein Abwasser/.test(m.text) && !leer.has(String(m.teil || "").split(":")[0]));
  for (const x of Object.values(r.teile)) if (/kein Abwasser/.test(x.warnung || "")) x.warnung = "";
  return r;
}

// --- Prüfen ----------------------------------------------------------------------
// [{ stufe:"fehler"|"warnung", text, ids:[Teile] }]
export function schemaPruefen(schema) {
  const h = [], alle = gegenstaende(schema.teile), str = straenge(schema);
  if (!alle.length && !str.length) return h;
  const ohneFlaeche = alle.filter((g) => istRegen(g.art) && !flaecheVon(g));
  if (ohneFlaeche.length) h.push({ stufe: "fehler", art: "flaeche", text: `Angeschlossene Fläche in m² fehlt: ${aufzaehlen(ohneFlaeche)}. Ohne sie gibt es keine Dimension.`, ids: ohneFlaeche.map((t) => t.id) });
  if (!schema.regen_r && alle.some((g) => istRegen(g.art) && !(g.werte.r > 0))) h.push({ stufe: "warnung", art: "regenspende", text: `Die Regenspende ist mit ${WERTE_STANDARD.regen.r} l/(s·ha) nur angenommen. Bitte den örtlichen Wert (KOSTRA-DWD) unter „Blatt“ eintragen.`, ids: [] });
  if (!schema.kanal && schema.teile.some((t) => !t.ende)) h.push({ stufe: "fehler", art: "kanal", text: "Der Kanalanschluss fehlt. Ohne ihn ist offen, wohin das Abwasser fließt.", ids: [] });
  const lose = schema.teile.filter((t) => t.ende === "offen");
  if (lose.length) h.push({ stufe: "fehler", art: "lose", text: `${lose.length === 1 ? "Ein Teil ist" : lose.length + " Teile sind"} im Grundriss nicht an einen Kanal oder eine Einleitung angeschlossen.`, ids: lose.map((t) => t.id) });
  const leer = str.filter((s) => !s.anschluesse.length);
  if (leer.length) h.push({ stufe: "warnung", text: `Ohne Gegenstände: ${leer.map((s) => s.name).join(", ")}.`, ids: leer.map((s) => s.id) });
  const ohne = str.filter((s) => s.lueftung === "keine" && !regenStrang(s) && s.anschluesse.length);
  if (ohne.length) h.push({ stufe: "warnung", text: `Ohne Entlüftung nach oben: ${ohne.map((s) => s.name).join(", ")}.`, ids: ohne.map((s) => s.id) });
  // Rückstau: was tiefer als die Rückstauebene liegt, braucht einen Schutz; was höher liegt, soll nicht darüber laufen
  const z = new Map(schema.geschosse.map((g) => [g.id, g.z])), tief = [], hoch = [];
  const schutz = (st) => mitFlagge(st, "schutz");
  const lauf = (kette, ab) => {
    let s = ab;
    for (let i = kette.length - 1; i >= 0; i--) {
      const t = kette[i]; s = s || schutz(t.strecke);
      const e = s || schutz(t.leitung) || !!kat(t.art).schutz;
      if (t.typ === "gegenstand") { const unten = z.get(t.geschoss) < schema.rueckstauebene - 0.01; if (unten && !e) tief.push(t); if (!unten && (s || schutz(t.leitung))) hoch.push(t); }
      if (t.typ === "zweig") lauf(t.teile, e);
      if (t.typ === "strang") for (const a of t.anschluesse) lauf(a.teile, e);
    }
  };
  lauf(schema.teile, false);
  // Fäkalien und Regen dürfen nicht in Abscheider für Fett, Stärke oder Öl
  const falsch = new Map(), abscheider = (st) => (st.einbau || []).map((e) => kat(e).abscheider).find(Boolean);
  const durch = (kette, ab) => {
    let a = ab;
    for (let i = kette.length - 1; i >= 0; i--) {
      const t = kette[i]; a = a || abscheider(t.strecke);
      const e = a || abscheider(t.leitung);
      if (t.typ === "gegenstand" && e && ((WERTE_STANDARD.gegenstaende[t.art] || {}).wc || (istRegen(t.art) && !/Öl/.test(e)))) falsch.set(e, [...(falsch.get(e) || []), t]);
      if (t.typ === "zweig") durch(t.teile, e);
      if (t.typ === "strang") for (const x of t.anschluesse) durch(x.teile, e);
    }
  };
  durch(schema.teile, null);
  for (const [name, l] of falsch) h.push({ stufe: "fehler", art: "abscheider", text: `Darf nicht über den ${name} laufen: ${aufzaehlen(l)}. Bitte dahinter anschließen.`, ids: l.map((t) => t.id) });
  const verwendet = new Set(); durchlaufen(schema.teile, (t) => { for (const st of [t.leitung, t.strecke]) for (const e of st.einbau || []) if (kat(e).abscheider) verwendet.add(kat(e).name); });
  if (verwendet.size) h.push({ stufe: "info", art: "nenngroesse", text: `Die Größe wird nicht berechnet: ${[...verwendet].join(", ")}. Bitte nach Angaben des Herstellers wählen.`, ids: [] });
  const ang = alle.filter((g) => (WERTE_STANDARD.gegenstaende[g.art] || {}).annahme && duVon(g) === kat(g.art).werte.du);
  if (ang.length) h.push({ stufe: "info", art: "annahme", text: `Anschlusswert angenommen, in den Tabellen gibt es keinen eigenen: ${[...new Set(ang.map((g) => `${kat(g.art).name} (${WERTE_STANDARD.gegenstaende[g.art].annahme})`))].join(", ")}.`, ids: ang.map((g) => g.id) });
  if (tief.length) h.push({ stufe: "warnung", art: "rueckstau", text: `Unter der Rückstauebene und ohne Schutz: ${aufzaehlen(tief)}. Rückstauverschluss oder Hebeanlage vorsehen.`, ids: tief.map((t) => t.id) });
  if (hoch.length) h.push({ stufe: "warnung", art: "rueckstau_oben", text: `Liegt über der Rückstauebene, läuft aber über einen Rückstauschutz: ${aufzaehlen(hoch)}. Besser mit freiem Gefälle daran vorbei führen.`, ids: hoch.map((t) => t.id) });
  return h;
}
function aufzaehlen(l) {
  const n = new Map(); for (const t of l) n.set(nameVon(t), (n.get(nameVon(t)) || 0) + 1);
  const a = [...n].map(([k, v]) => (v > 1 ? v + " × " : "") + k);
  return a.length > 4 ? a.slice(0, 4).join(", ") + " und weitere" : a.join(", ");
}

// =====================================================================
//  Aus dem gezeichneten Grundriss
// =====================================================================
// Kurzer Stempel des Abwasser-Teils der Zeichnung: ändert er sich, ist das Schema nicht mehr aktuell
export function planStempel(p) {
  const t = JSON.stringify([p.geschosse.map((g) => [g.id, g.name, g.kurz, g.z, g.hoehe]), p.elemente.filter((e) => ["sw", "mw", "rw", "lu"].includes(e.medium) || (e.typ === "gegenstand" && istAbwasser(e)))
    .map((e) => [e.id, e.geschoss, e.medium, e.punkte, e.p, e.drehung, e.spiegel, e.art, e.strang, e.pfeil, e.gefaelle, e.dnFest ? e.dn : 0, e.werte && [e.werte.du, e.werte.flaeche, e.werte.c, e.werte.r]])]);
  let h = 5381; for (let i = 0; i < t.length; i++) h = ((h * 33) ^ t.charCodeAt(i)) >>> 0;
  return h.toString(36);
}
const istAbwasser = (e) => { const k = KATALOG[e.art]; return !!k && ((e.anschluesse || k.anschluesse).some((a) => ["sw", "mw", "rw"].includes(a.medium)) || !!k.einbau); };

// Liefert { schema, hinweise:[{ stufe, text, els }] }; schema = null, wenn es nichts zu zeigen gibt
export function schemaAusProjekt(p) {
  const n = netz(p, { medien: ["sw", "mw", "rw", "lu"] }), hinweise = [];
  const el = new Map(p.elemente.map((e) => [e.id, e])), K = new Map(n.knoten.map((k) => [k.id, k]));
  const an = new Map(n.knoten.map((k) => [k.id, []]));
  const kante = (k) => { an.get(k.von).push({ k, zu: k.nach }); an.get(k.nach).push({ k, zu: k.von }); };
  const luft = n.kanten.filter((k) => k.medium === "lu");
  for (const k of n.kanten) if (k.medium !== "lu") kante(k);
  const kn = (elId, ansch) => n.knoten.find((k) => k.an.some((a) => a.el === elId && a.anschluss === ansch));
  // Hebeanlage: Zulauf und Druckleitung gehören zusammen
  for (const e of p.elemente) if (e.typ === "gegenstand" && kat(e.art).pumpe) {
    const a = kn(e.id, "sw"), b = kn(e.id, "druck");
    if (a && b && a !== b) kante({ id: "hebe" + e.id, el: e.id, medium: "sw", von: a.id, nach: b.id, laenge: 0, einbau: [e.art] });
  }
  // Einbauteile, die auf einer Leitung sitzen
  for (const e of p.elemente) if (e.typ === "gegenstand" && kat(e.art).einbau) {
    let best = null;
    for (const k of n.kanten) {
      const l = el.get(k.el); if (k.strang || !l || l.geschoss !== e.geschoss || k.medium === "lu") continue;
      let s = 0;
      for (let i = 1; i < l.punkte.length; i++) {
        const a = l.punkte[i - 1], b = l.punkte[i], q = lot(a, b, e.p), len = Math.hypot(b[0] - a[0], b[1] - a[1], (b[2] || 0) - (a[2] || 0)), st = s + q.t * len; s += len;
        if (q.d < 0.1 && st >= k.s0 - 0.01 && st <= k.s1 + 0.01 && (!best || q.d < best.d)) best = { d: q.d, k, st };
      }
    }
    if (best) { const l = (best.k.sitzt = best.k.sitzt || []); l.push([best.st, e.art]); l.sort((a, b) => a[0] - b[0]); best.k.einbau = l.map((x) => x[1]); }
    else hinweise.push({ stufe: "warnung", text: `${KATALOG[e.art].name} sitzt auf keiner Abwasserleitung und fehlt deshalb im Schema.`, els: [e.id] });
  }
  const strangEl = (k) => k.an.map((a) => el.get(a.el)).find((e) => e && e.typ === "strang");
  const gegen = (k) => k.an.map((a) => el.get(a.el)).filter((e) => e && e.typ === "gegenstand");
  const besucht = new Set(), drin = new Set(); let ring = false;
  const einbauKnoten = (k) => gegen(k).filter((e) => kat(e.art).schacht).map((e) => e.art);
  // von = Knoten flussaufwärts: Einbauteile stehen in Fließrichtung
  const dran = (st, k, von) => {
    const l = el.get(k.el), g = l && Number.isFinite(l.gefaelle) ? l.gefaelle : undefined;
    return zusammen(st, { laenge: k.laenge, gefaelle: g, dnFest: l && l.dnFest ? l.dn : undefined, einbau: von != null && von === k.nach ? [...(k.einbau || [])].reverse() : k.einbau || [], els: k.el ? [k.el] : [] });
  };
  const verlaengern = (kette, k, von) => { const t = kette[kette.length - 1]; if (kette.length === 1 && t.typ === "gegenstand") t.leitung = dran(t.leitung, k, von); else t.strecke = dran(t.strecke, k, von); return kette; };
  const alsTeil = (kette) => {
    if (kette.length > 1) return mitStuecken({ id: id(), typ: "zweig", geschoss: null, teile: kette });
    const t = kette[0]; if (t.typ !== "gegenstand") { t.leitung = zusammen(t.leitung, t.strecke); t.strecke = stueck(); }
    return t;
  };
  const laengeVon = (kette) => kette.reduce((s, t) => s + (t.strecke.laenge || 0) + (t.typ === "gegenstand" ? 0.01 : 1), kette[0].leitung.laenge || 0);
  const verketten = (listen) => {
    if (!listen.length) return [];
    const haupt = listen.reduce((a, b) => (laengeVon(b) > laengeVon(a) ? b : a));
    return [...haupt, ...listen.filter((l) => l !== haupt).map(alsTeil)];
  };
  const zufluss = (k, ohneStrang) => {
    const l = [];
    for (const { k: ka, zu } of an.get(k.id)) {
      if (ohneStrang && ka.strang) continue;
      if (besucht.has(ka.id)) continue;
      besucht.add(ka.id);
      if (drin.has(zu)) { ring = true; continue; }
      const kette = sammeln(K.get(zu));
      if (kette.length) l.push(verlaengern(kette, ka, zu));
    }
    return l;
  };
  const teilAus = (e) => mitStuecken({ id: id(), typ: "gegenstand", art: e.art, geschoss: e.geschoss, el: e.id, werte: istRegen(e.art) ? { flaeche: e.werte.flaeche, c: e.werte.c, r: e.werte.r } : { du: Number.isFinite(e.werte.du) ? e.werte.du : KATALOG[e.art].werte.du }, ...(e.name ? { name: e.name } : {}) });
  // alles, was an diesem Knoten ankommt, als Kette
  function sammeln(k) {
    drin.add(k.id);
    const s = strangEl(k);
    let kette;
    const eigene = gegen(k).filter((e) => istAblauf(e.art)).map(teilAus);
    if (s) kette = strangSammeln(k, s);
    else {
      kette = verketten(zufluss(k));
      kette.push(...eigene);
    }
    const einb = einbauKnoten(k);
    if (einb.length && kette.length) { const t = kette[kette.length - 1], st = kette.length === 1 && t.typ === "gegenstand" ? "leitung" : "strecke"; t[st] = zusammen(t[st], { einbau: einb }); }
    return kette;
  }
  function strangSammeln(start, s) {
    const teil = mitStuecken({ id: id(), typ: "strang", name: s.strang || "SW ?", ...(s.medium === "rw" ? { medium: "rw" } : {}), lueftung: "keine", anschluesse: [], els: [] });
    const reihe = [start], grund = []; let dn = null;
    for (let i = 0; i < reihe.length; i++) for (const { k: ka, zu } of an.get(reihe[i].id)) {
      if (!ka.strang || besucht.has(ka.id)) continue;
      besucht.add(ka.id);
      if (!drin.has(zu)) { drin.add(zu); reihe.push(K.get(zu)); }
    }
    reihe.sort((a, b) => a.p[2] - b.p[2]);
    for (const k of reihe) {
      const e = strangEl(k); if (!e) continue;
      teil.els.push(e.id); if (e.dnFest) dn = Math.max(dn || 0, e.dn);
      if ((PFEILE[e.pfeil] || {}).oben === "lueftung") teil.lueftung = "dach";
      const seiten = { l: [], r: [] };
      const ketten = zufluss(k, true);
      const direkt = gegen(k).filter((x) => istAblauf(x.art)).map((x) => [teilAus(x)]);
      for (const kette of [...ketten, ...direkt]) {
        if (k === start && hatStrang(kette)) { grund.push(kette); continue; }
        const xs = []; durchlaufen(kette, (t) => { const ge = el.get(t.typ === "strang" ? t.els[0] : t.el); if (ge) xs.push(ge.p[0]); });
        const m = xs.reduce((a, b) => a + b, 0) / (xs.length || 1);
        seiten[m < k.p[0] ? "l" : "r"].push(kette);
      }
      for (const seite of ["l", "r"]) if (seiten[seite].length) teil.anschluesse.push({ id: id(), geschoss: k.geschoss, seite, teile: verketten(seiten[seite]) });
    }
    if (luft.some((k) => k.strang && k.strang === s.strang)) teil.lueftung = "dach";
    if (dn) teil.dnFest = dn;
    return [...verketten(grund), teil];
  }

  const kanaele = p.elemente.filter((e) => e.typ === "gegenstand" && kat(e.art).ende === "kanal");
  const regenEnden = p.elemente.filter((e) => e.typ === "gegenstand" && kat(e.art).ende === "regen");
  const schema = neuesSchema(p, { quelle: "grundriss", stempel: planStempel(p) });
  let seite = "r";
  const wurzeln = kanaele.map((e) => kn(e.id, "sw")).filter(Boolean).map((k) => { drin.add(k.id); return { k, kette: verketten(zufluss(k)) }; });
  wurzeln.sort((a, b) => gegenstaende(b.kette).length - gegenstaende(a.kette).length);
  const kanalEl = wurzeln.length ? gegen(wurzeln[0].k).find((e) => kat(e.art).ende === "kanal") : null;
  if (kanalEl) {
    schema.kanal = { id: id(), el: kanalEl.id, ...(kanalEl.art === "kanal" ? {} : { art: kanalEl.art }), dn: (anschluesse(kanalEl, p.massstab)[0] || {}).dn };
    schema.teile = wurzeln[0].kette;
    if (!schema.teile.length) hinweise.push({ stufe: "fehler", text: "Am Kanalanschluss endet keine Leitung.", els: [kanalEl.id] });
  }
  const dazu = (kette, ende, ziel, standard) => { schema.teile.push(mitStuecken({ id: id(), typ: "zweig", geschoss: null, teile: kette, ende, ...(ziel && ziel.art !== standard ? { ziel: ziel.art } : {}) })); };
  for (const w of wurzeln.slice(1)) if (w.kette.length) dazu(w.kette, "kanal", gegen(w.k).find((e) => kat(e.art).ende === "kanal"), "kanal");
  for (const e of regenEnden) { const k = kn(e.id, "rw"); if (!k || drin.has(k.id)) continue; drin.add(k.id); const kette = verketten(zufluss(k)); if (kette.length) dazu(kette, "regen", e, "kanal_rw"); }
  // Netze ohne Verbindung zum Kanal: vom tiefsten losen Ende bzw. Strangfuß aus lesen
  const frei = [];
  for (const t of n.netze) {
    const kk = t.knoten.map((i) => K.get(i)).filter((k) => !drin.has(k.id) && an.get(k.id).length);
    if (!kk.length || kk.some((k) => gegen(k).some((e) => kat(e.art).ende))) continue;
    const rang = (k) => (n.offen.includes(k.id) ? 0 : strangEl(k) ? 1 : 2);
    kk.sort((a, b) => a.p[2] - b.p[2] || rang(a) - rang(b));
    const tiefste = kk.filter((k) => k.p[2] < kk[0].p[2] + 1.5).sort((a, b) => rang(a) - rang(b) || a.p[2] - b.p[2]);
    const kette = sammeln(tiefste[0]);
    if (gegenstaende(kette).length || straengeIn(kette)) frei.push(kette);
  }
  const regenFrei = frei.filter(nurRegen); frei.splice(0, frei.length, ...frei.filter((f) => !nurRegen(f)));
  if (!schema.kanal && frei.length) { frei.sort((a, b) => gegenstaende(b).length - gegenstaende(a).length); schema.teile = frei[0]; for (const f of frei.slice(1)) dazu(f, "offen"); }
  else for (const f of frei) dazu(f, "offen");
  for (const f of regenFrei) dazu(f, "offen");

  // Der Kanal steht im Schema auf der Seite, auf der er auch im Grundriss liegt
  if (kanalEl) {
    const xs = []; durchlaufen(schema.teile, (t) => { const e = el.get(t.typ === "strang" ? (t.els || [])[0] : t.el); if (e) xs.push(e.p[0]); });
    if (xs.length && kanalEl.p[0] < xs.reduce((a, b) => a + b, 0) / xs.length) seite = "l";
    schema.kanal.seite = seite;
  }
  if (ring) hinweise.push({ stufe: "warnung", text: "Leitungen bilden einen Ring. Im Schema ist er an einer Stelle aufgetrennt.", els: [] });
  const gezeigt = new Set(); durchlaufen(schema.teile, (t) => t.el && gezeigt.add(t.el));
  const fehlt = p.elemente.filter((e) => e.typ === "gegenstand" && istAblauf(e.art) && !gezeigt.has(e.id));
  if (fehlt.length) hinweise.push({ stufe: "fehler", text: `Nicht an Abwasser angeschlossen: ${aufzaehlen(fehlt)}.`, els: fehlt.map((e) => e.id) });
  const lose = n.offen.map((i) => K.get(i)).filter((k) => k.medium !== "lu" && !(k.art === "strang"));
  if (lose.length) hinweise.push({ stufe: "warnung", text: `${lose.length} ${lose.length === 1 ? "Leitungsende hängt" : "Leitungsenden hängen"} im Grundriss frei.`, els: [...new Set(n.kanten.filter((k) => lose.some((o) => o.id === k.von || o.id === k.nach)).map((k) => k.el))] });
  if (!schema.teile.length) return { schema: null, hinweise };
  if (fuehrt(schema.teile.filter((t) => !t.ende)).regen) schema.misch = true;
  const rr = ((p.einstellungen || {}).berechnung || {}).regen_r; if (Number(rr) > 0) schema.regen_r = Number(rr);
  aufraeumen(schema);
  schema.meldungen = hinweise;
  return { schema, hinweise };
}
const straengeIn = (kette) => hatStrang(kette);
