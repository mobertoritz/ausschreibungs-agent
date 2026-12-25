// =====================================================================
//  TGA-CAD – KI denkt beim Verlegen mit
//  Die KI zeichnet nichts. Sie bekommt den Grundriss als kurze Textliste samt dem Vorschlag des Rechenkerns
//  und nennt nur die Medien, die sie anders führen würde (Wunschwege, Anschlussart, Reihenfolge).
//  routing.js macht daraus saubere, verbundene Leitungen und prüft sie. Ohne Schlüssel, bei Fehlern oder
//  unbrauchbaren Antworten bleibt es beim Vorschlag des Rechenkerns.
//  Es gehen nur Geometrie, Raum- und Gegenstandsnamen und der eigene Hinweis hinaus: kein Projektname, kein Bauherr, keine Adresse.
// =====================================================================
import { MEDIEN, PFEILE } from "./modell.js";
import { KATALOG } from "./katalog.js";
import { bauAus } from "./hoehen.js";
import { praxisZahl } from "./praxis-pruefen.js";
import { verlegen3d } from "./routing-3d.js";
import { verlegen, verlegenMitPlan, anschlussListe, medienMitBedarf, nameVon, regelnAus } from "./routing.js";

const cm = (x) => Math.round(x * 100), pkt = (q) => cm(q[0]) + "," + cm(q[1]), zug = (l) => l.map(pkt).join(" ");

// Kurztext für die KI. Liefert { text, medien, ids: Map(Kürzel → Element-Id), rahmen:[x1,y1,x2,y2] }
export function anfrageBauen(p, opt) {
  const gid = opt.geschoss, hier = p.elemente.filter((e) => e.geschoss === gid), R = opt.regeln || regelnAus((p.einstellungen || {}).routing);
  const medien = opt.medien || medienMitBedarf(p, gid), ids = new Map(), kuerzel = new Map(), z = [];
  const wand = new Map(hier.filter((e) => e.typ === "wand").map((e) => [e.id, e]));
  z.push("RÄUME (Name: Ecken)"); for (const e of hier) if (e.typ === "raum") z.push(`${e.name || "Raum"}: ${zug(e.umriss)}`);
  z.push("WÄNDE (Mittellinie, Dicke, A = außen, I = innen)"); for (const e of wand.values()) z.push(`${pkt(e.a)} ${pkt(e.b)} ${cm(e.dicke)} ${e.art === "aussen" ? "A" : "I"}`);
  const t = hier.filter((e) => e.typ === "oeffnung" && e.art === "tuer" && wand.has(e.wand));
  if (t.length) z.push("TÜREN (Mitte, Breite)");
  for (const e of t) { const w = wand.get(e.wand), l = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]) || 1; z.push(`${pkt([w.a[0] + ((w.b[0] - w.a[0]) * e.abstand) / l, w.a[1] + ((w.b[1] - w.a[1]) * e.abstand) / l])} ${cm(e.breite)}`); }
  const b = hier.filter((e) => e.typ === "bereich" && (e.art !== "trasse" || opt.modus === "bereiche"));
  if (b.length) z.push("BEREICHE");
  for (const e of b) z.push(`${{ trasse: "Leitungen nur hier", sperre: "verboten", schacht: "Schacht" }[e.art]}${e.medien && e.medien.length ? " (" + e.medien.join(" ") + ")" : ""}: ${zug(e.umriss)}`);
  z.push("ANSCHLÜSSE (Kürzel, Name, je Medium die Lage)");
  const zeilen = new Map();
  for (const m of medien) { const l = anschlussListe(p, gid, m); for (const [art, xs] of [["Z", l.ziele], ["G", l.enden]]) for (const x of xs) {
    if (!kuerzel.has(x.el.id)) { const k = (x.el.typ === "strang" ? "S" : "G") + (kuerzel.size + 1); kuerzel.set(x.el.id, k); ids.set(k, x.el.id); zeilen.set(x.el.id, [`${k} ${nameVon(p, x.el)}${x.el.typ === "strang" ? ", " + PFEILE[x.el.pfeil].name : ""}:`]); }
    zeilen.get(x.el.id).push(`${m}${art === "Z" ? " (Ziel)" : ""} ${pkt(x.p)}`);
  } }
  for (const l of zeilen.values()) z.push(l.join(" "));
  z.push("REGELN");
  for (const g of [...new Set(medien.map((m) => MEDIEN[m].gewerk))]) z.push(`${g}: Anschlussart ${R[g].verlegeart}, Wandabstand ${cm(R[g].wandabstand)}, im Fußboden ${cm(R[g].bodenabstand)}, Außenwand ${R[g].aussenwand ? "erlaubt" : g === "abwasser" ? "tabu, außer gerade hinaus zum Kanal" : "tabu"}, Türen ${R[g].tueren}${R[g].meiden ? ", meiden: " + R[g].meiden : ""}`);
  if (opt.dreid) {
    const b = opt.bau, g = p.geschosse.find((x) => x.id === gid);
    z.push("HÖHEN (3D)", `Geschosshöhe ${cm(g.hoehe)}, Fußbodenaufbau ${cm(b.aufbau)}, davon Estrich ${cm(b.estrich)}, Rohdecke ${cm(b.decke)}, Platz unter der Decke ${cm(b.abhang)}`);
    for (const x of [...new Set(medien.map((m) => MEDIEN[m].gewerk))]) z.push(`${x}: Höhenlage ${R[x].lage}, Decke außerhalb des Schachts durchbohren ${R[x].deckendurchbruch ? "erlaubt" : "verboten"}`);
  }
  const basis = opt.basis || verlegen(p, { ...opt, plan: undefined });
  z.push("VORSCHLAG DES PROGRAMMS (Linienzüge, | trennt)");
  for (const m of medien) z.push(`${m}: ${basis.neu.filter((e) => e.medium === m).map((e) => zug(e.punkte)).join(" | ") || "kein Weg gefunden"}`);
  const w = String(opt.hinweis || "").trim().slice(0, 1000);
  if (w) z.push("WUNSCH DES PLANERS", w);
  const xs = hier.flatMap((e) => (e.typ === "wand" ? [e.a, e.b] : e.p ? [e.p] : e.umriss || []));
  return { text: z.join("\n"), medien, ids, dreid: !!opt.dreid, rahmen: [Math.min(...xs.map((q) => q[0])) - 1, Math.min(...xs.map((q) => q[1])) - 1, Math.max(...xs.map((q) => q[0])) + 1, Math.max(...xs.map((q) => q[1])) + 1] };
}

// Antwort prüfen und in den Plan für routing.js wandeln. Unbrauchbares fällt weg und wird gezählt, es wird nichts geraten.
export function antwortPruefen(roh, anfrage) {
  const plan = {}, gruende = {}, r = anfrage.rahmen; let verworfen = 0;
  if (!roh || typeof roh !== "object" || !Array.isArray(roh.medien)) return { plan, gruende, hinweise: [], verworfen: 1 };
  for (const x of roh.medien.slice(0, 20)) {
    if (!x || !anfrage.medien.includes(x.medium) || plan[x.medium]) { verworfen++; continue; }
    const wege = [];
    for (const l of (Array.isArray(x.wege) ? x.wege : []).slice(0, 15)) {
      const q = Array.isArray(l) ? l.map((a) => (a && typeof a === "object" ? (Array.isArray(a) ? a : [a.x, a.y]) : [])).filter((a) => a.length === 2 && a.every(Number.isFinite)).map((a) => [a[0] / 100, a[1] / 100]) : [];
      if (q.length < 2 || q.length > 40 || !q.every((a) => a[0] >= r[0] && a[0] <= r[2] && a[1] >= r[1] && a[1] <= r[3])) { verworfen++; continue; }
      wege.push(q);
    }
    const y = { wege };
    if (["baum", "reihe", "einzel"].includes(x.verlegeart)) y.verlegeart = x.verlegeart;
    if (anfrage.dreid && ["boden", "vorwand", "decke", "darunter"].includes(x.lage) && !(x.lage === "decke" && MEDIEN[x.medium].gewerk === "abwasser")) y.lage = x.lage;
    y.reihenfolge = (Array.isArray(x.reihenfolge) ? x.reihenfolge : []).map((k) => anfrage.ids.get(String(k))).filter(Boolean);
    if (!wege.length && !y.lage && !y.verlegeart && !y.reihenfolge.length) { verworfen++; continue; }
    plan[x.medium] = y;
    if (x.grund) gruende[x.medium] = String(x.grund).slice(0, 300);
  }
  return { plan, gruende, hinweise: (Array.isArray(roh.hinweise) ? roh.hinweise : []).filter((h) => typeof h === "string" && h.trim()).slice(0, 5).map((h) => h.trim().slice(0, 300)), verworfen };
}

// Kompletter Ablauf. frage(text) ruft den Server und liefert { antwort, kosten? } oder wirft.
// Ergebnis wie verlegen(), dazu ki: { benutzt:[Medien], gruende, hinweise, kosten, fehler? }
// Dasselbe in 3D. frage(text) wird je Geschoss einmal gerufen, von oben nach unten. Ergebnis wie verlegen3d(), dazu ki.
// Der Vorschlag der KI wird nur übernommen, wenn damit nicht mehr Mängel entstehen als ohne sie.
export async function verlegen3dMitKi(p, opt, frage) {
  const e3 = (p.einstellungen || {}).routing, bau = opt.bau || bauAus(e3), gids = opt.geschosse || [opt.geschoss];
  const basis = verlegen3d(p, opt), ki = { benutzt: [], gruende: {}, hinweise: [], kosten: null, fehler: undefined, verworfen: [] };
  let erg = basis; const plaene = {};
  for (const gid of gids) {
    const hier = basis.neu.filter((e) => e.geschoss === gid); if (!hier.length) continue; // nichts zu verlegen: keine Tokens ausgeben
    const medien = (opt.medien || medienMitBedarf(p, gid)).filter((m) => m !== "lu");
    const a = anfrageBauen(p, { ...opt, geschoss: gid, medien, dreid: true, bau, basis: { neu: hier } });
    let r; try { r = await frage(a.text); } catch (e) { ki.fehler = String((e && e.message) || e); break; }
    if (r && r.kosten != null) ki.kosten = (ki.kosten || 0) + r.kosten;
    if (!r || !r.antwort || !Array.isArray(r.antwort.medien)) { ki.fehler = "Die Antwort der KI war nicht brauchbar."; continue; }
    const g = antwortPruefen(r.antwort, a); ki.hinweise.push(...g.hinweise);
    for (const m of Object.keys(g.plan)) {
      const versuch = { ...plaene, [gid]: { ...plaene[gid], [m]: g.plan[m] } }, e = verlegen3d(p, { ...opt, plaene: versuch });
      if (maengel(e) <= maengel(erg)) { erg = e; plaene[gid] = versuch[gid]; ki.benutzt.push(m); if (g.gruende[m]) ki.gruende[m] = g.gruende[m]; } else ki.verworfen.push(m);
    }
  }
  ki.benutzt = [...new Set(ki.benutzt)]; if (!ki.verworfen.length) delete ki.verworfen; if (!ki.fehler) delete ki.fehler;
  return { ...erg, ki };
}
const maengel = (e) => e.fehler.reduce((s, f) => s + (f.els ? f.els.length : 1), 0) * 100 + e.pruefung.meldungen.filter((m) => m.stufe === "fehler").length + praxisZahl(e.pruefung.meldungen.filter((m) => m.art === "praxis")) / 1000; // Praxisregeln entscheiden, wenn sonst alles gleich gut ist

export async function verlegenMitKi(p, opt, frage) {
  const basis = verlegen(p, opt), leer = { benutzt: [], gruende: {}, hinweise: [], kosten: null };
  if (!basis.neu.length && !basis.fehler.some((f) => f.el)) return { ...basis, ki: leer }; // nichts zu verlegen: keine Tokens ausgeben
  const a = anfrageBauen(p, { ...opt, basis });
  let r;
  try { r = await frage(a.text); } catch (e) { return { ...basis, ki: { ...leer, fehler: String((e && e.message) || e) } }; }
  const g = antwortPruefen(r && r.antwort, a), erg = Object.keys(g.plan).length ? verlegenMitPlan(p, { ...opt, plan: g.plan }) : { ...basis, geplant: [], verworfen: [] };
  const gruende = Object.fromEntries(Object.entries(g.gruende).filter(([m]) => erg.geplant.includes(m)));
  const ki = { benutzt: erg.geplant, plan: erg.plan || {}, gruende, hinweise: g.hinweise, kosten: (r && r.kosten) ?? null };
  if (!r || !r.antwort || !Array.isArray(r.antwort.medien)) ki.fehler = "Die Antwort der KI war nicht brauchbar.";
  else if (erg.verworfen.length) ki.verworfen = erg.verworfen;
  return { ...erg, ki };
}
