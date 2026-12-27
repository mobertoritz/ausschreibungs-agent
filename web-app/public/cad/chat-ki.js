// =====================================================================
//  TGA-CAD – Freie Sätze im Chat mit der KI verstehen (Teil im Programm)
//  Hinaus geht ein kurzer Text: der Satz, Raumnamen, was in den Räumen steht und liegt, was markiert ist. Kein Projektname, kein Bauherr,
//  keine Zeichnung. Zurück kommen Befehle aus der festen Liste. Sie werden hier streng geprüft und dann wie immer in chat-befehle.js ausgeführt.
//  Server-Teil: web-app/src/cad/chat-ki.js
// =====================================================================
import { KATALOG } from "./katalog.js";
import { MEDIEN, geschosseSortiert, raumVon } from "./modell.js";
import { ERWEITERUNGEN } from "./erweiterungen.js";
import { ROHRARTEN } from "./rohre.js";
import { BEFEHLE, raeumeFinden } from "./chat-befehle.js";
import { vorliebeAus } from "./chat-verstehen.js";
import { satz } from "./gedaechtnis.js";
import { imRaum } from "./chat-rand.js";

/** ctx: { geschoss, auswahl, vorlieben, verlauf: [{ wer: "ich" | "du", text }] } → Text für die KI */
export function anfrage(p, text, ctx) {
  const gid = ctx.geschoss, hier = p.elemente.filter((e) => e.geschoss === gid), aus = new Set(ctx.auswahl || []), z = [], raeume = hier.filter((e) => e.typ === "raum");
  z.push("GESCHOSSE: " + geschosseSortiert(p).map((g) => `${g.kurz || g.name} = ${g.name}${g.id === gid ? " (gerade offen)" : ""}`).join(", "));
  z.push("RÄUME HIER:");
  for (const r of raeume.slice(0, 60)) {
    const g = hier.filter((e) => e.typ === "gegenstand" && raumVon(p, e) === r).map((e) => e.art), l = new Set(hier.filter((e) => e.typ === "leitung" && e.punkte.some((q, i) => { if (!i) return false; const t = Math.hypot(q[0] - e.punkte[i - 1][0], q[1] - e.punkte[i - 1][1]) > 0.02 && imRaum(r.umriss, e.punkte[i - 1], q); return t && t[1] - t[0] > 0.3; })).map((e) => e.medium));
    z.push(`- ${r.name}${g.length ? "; " + [...new Set(g)].map((a) => (g.filter((x) => x === a).length > 1 ? g.filter((x) => x === a).length + "×" : "") + a).join(" ") : ""}${l.size ? "; Leitungen " + [...l].join(" ") : ""}`);
  }
  const andere = geschosseSortiert(p).filter((g) => g.id !== gid).map((g) => `${g.kurz || g.name}: ${[...new Set(p.elemente.filter((e) => e.typ === "raum" && e.geschoss === g.id).map((e) => e.name))].slice(0, 20).join(", ")}`); if (andere.length) z.push("ANDERE GESCHOSSE: " + andere.join(" | "));
  if (aus.size) { const n = {}; for (const e of p.elemente) if (aus.has(e.id)) { const k = e.typ === "gegenstand" ? e.art : e.typ + (e.medium ? " " + e.medium : ""); n[k] = (n[k] || 0) + 1; } z.push("MARKIERT: " + Object.entries(n).map(([k, x]) => `${x}× ${k}`).join(", ")); } else z.push("MARKIERT: nichts");
  const v = (ctx.vorlieben || []).filter((x) => x.aktiv !== false).slice(-20); if (v.length) z.push("GEWOHNHEITEN DES ANWENDERS: " + v.map(satz).join(" "));
  const l = (ctx.verlauf || []).slice(-6); if (l.length) z.push("BISHER:", ...l.map((x) => `${x.wer === "ich" ? "Anwender" : "Programm"}: ${String(x.text).slice(0, 300)}`));
  z.push("SATZ DES ANWENDERS:", String(text).slice(0, 1000));
  return z.join("\n");
}

const ausListe = (l, erlaubt) => (Array.isArray(l) ? [...new Set(l.filter((x) => erlaubt(x)))] : []), zahl = (x, von, bis) => (typeof x === "number" && x >= von && x <= bis ? x : null);
/** Antwort der KI in Befehle übersetzen. Alles Unbekannte fällt weg. → { befehle } | { frage } | { antwort } | null */
export function antwortPruefen(roh, p, ctx = {}) {
  if (!roh || typeof roh !== "object") return null;
  const befehle = [];
  for (const a of Array.isArray(roh.befehle) ? roh.befehle.slice(0, 12) : []) {
    if (!a || !BEFEHLE.includes(a.tun)) return null; // lieber nachfragen als die Hälfte tun
    const G = a.geschoss && String(a.geschoss).toLowerCase(), g = G === "alle" ? "alle" : G ? (p.geschosse.find((x) => [x.kurz, x.name, x.id].some((y) => String(y || "").toLowerCase() === G)) || {}).id : undefined; if (G && !g) return null;
    const medien = ausListe(a.medien, (m) => MEDIEN[m]), raum = String(a.raum || "").trim().slice(0, 60), art = Object.hasOwn(KATALOG, a.art || "") ? a.art : ""; if ((a.art && !art) || (raum && !raeumeFinden(p, raum, ctx.geschoss).raeume.length)) return null;
    const welcher = ["links", "rechts", "oben", "unten", "alle"].includes(a.welcher) ? a.welcher : "", cm = zahl(a.cm, -600, 2000), was = ["leitung", "strang", "gegenstand"].includes(a.was) ? a.was : "";
    const wahl = { ...(was ? { was } : {}), ...(medien.length ? { medien } : {}), ...(raum ? { raum } : {}), ...(welcher ? { welcher } : {}), ...(g ? { geschoss: g } : {}), ...(art ? { art, was: "gegenstand" } : {}), ...(a.markiert ? { auswahl: true } : {}) };
    const ort = { ...(raum ? { raum } : {}), ...(welcher ? { welcher } : {}), ...(g ? { geschoss: g } : {}) }, leer = !raum && !medien.length && !art && !a.markiert;
    const b = { tun: a.tun };
    if (["rand", "verschieben", "drehen", "spiegeln", "loeschen", "nennweite", "hoehe", "festhalten"].includes(a.tun) && leer) return { frage: roh.frage || "Was genau meinst du? Klick es an oder nenne Raum und Leitung." };
    if (a.tun === "rand") Object.assign(b, { wahl, ...(cm != null ? { abstand: Math.abs(cm) / 100 } : {}), ...(["links", "rechts", "oben", "unten"].includes(a.richtung) ? { seite: a.richtung } : {}) });
    else if (a.tun === "verschieben" && a.wohin) {
      const nach = String(a.nach_raum || "").trim().slice(0, 60), seite = ["links", "rechts", "oben", "unten"].includes(a.richtung) ? a.richtung : "";
      const zu = { fenster: { fenster: true }, tuer: { tuer: true }, mitte: { mitte: true }, ecke: { ecke: seite || true }, gegenueber: { wand: "gegenueber" }, wand: seite && { wand: seite }, neben: Object.hasOwn(KATALOG, a.neben || "") && { neben: a.neben, ...(seite ? { seite } : {}) }, raum: nach && raeumeFinden(p, nach, "alle").raeume.length && { raum: nach } }[a.wohin];
      if (a.wohin === "ganz" ? !seite : !zu) return { frage: roh.frage || "Wohin genau?" }; Object.assign(b, { wahl }, a.wohin === "ganz" ? { richtung: seite, ganz: true } : { zu });
    }
    else if (a.tun === "auskunft") Object.assign(b, { wahl, was: ["wo", "inhalt", "raum"].includes(a.auskunft) ? a.auskunft : "inhalt" });
    else if (a.tun === "verschieben") { if (!["links", "rechts", "oben", "unten"].includes(a.richtung) || !cm) return { frage: roh.frage || "In welche Richtung und um wie viel Zentimeter?" }; Object.assign(b, { wahl, richtung: a.richtung, weg: Math.abs(cm) / 100 }); }
    else if (a.tun === "drehen") Object.assign(b, { wahl, grad: zahl(a.grad, -360, 360) || 90 });
    else if (a.tun === "nennweite") { if (!zahl(a.dn, 6, 600)) return null; Object.assign(b, { wahl, dn: a.dn }); }
    else if (a.tun === "hoehe") { if (cm == null) return null; Object.assign(b, { wahl, ...(a.bezug === "relativ" ? { um: cm / 100 } : { auf: cm / 100 }) }); }
    else if (a.tun === "rohrart") { if (!ROHRARTEN[a.rohrart]) return null; Object.assign(b, { rohrart: a.rohrart }, leer || (!raum && !a.markiert) ? { gewerke: [...new Set(medien.map((m) => MEDIEN[m].gewerk))] } : { wahl }); }
    else if (a.tun === "setzen") { if (!art) return null; Object.assign(b, { art, ...ort, ...(zahl(a.anzahl, 1, 6) ? { anzahl: a.anzahl, nochEins: true } : {}) }); }
    else if (["ausstatten", "straenge", "masse"].includes(a.tun)) Object.assign(b, ort);
    else if (a.tun === "verlegen") Object.assign(b, { wahl, neu: !!a.neu, ...(["markiert", "strang"].includes(a.ziel) ? { ziel: a.ziel } : {}) });
    else if (a.tun === "heizflaeche") {
      if (!["fbh", "heizkoerper", "neu"].includes(a.heizflaeche)) return null; const namen = (l) => (Array.isArray(l) ? l.map((x) => String(x || "").trim().slice(0, 60)).filter(Boolean) : []), raeume = [...new Set([...namen(a.raeume), ...(raum ? [raum] : [])])], ausser = namen(a.ausser), v = zahl(a.grad, 25, 60); if ([...raeume, ...ausser].some((n) => !raeumeFinden(p, n, g || ctx.geschoss).raeume.length)) return null;
      Object.assign(b, { ziel: a.heizflaeche, ...(g ? { geschoss: g } : {}), ...(raeume.length ? { raeume } : {}), ...(ausser.length ? { ausser } : {}), ...(v ? { vorlauf: v } : {}), ...(zahl(a.cm, 5, 40) ? { abstand: a.cm / 100 } : {}) });
    }
    else if (a.tun === "festhalten") Object.assign(b, { wahl, an: a.an !== false });
    else if (a.tun === "ansicht") Object.assign(b, { ...(g && g !== "alle" ? { geschoss: g } : {}), ...(typeof a.dreid === "boolean" ? { dreid: a.dreid } : {}) });
    else if (a.tun === "layer") Object.assign(b, { layer: [...medien, ...ausListe(a.layer, (i) => p.layer.some((y) => y.id === i))], sichtbar: a.sichtbar !== false, nur: !!a.nur });
    else if (a.tun === "fenster") { if (!ERWEITERUNGEN.some((e) => e.id === a.fenster)) return null; b.id = a.fenster; }
    else if (a.tun === "merken") { const t = String(a.satz || "").trim(); if (!t) return null; b.vorlieben = vorliebeAus(t, p) || [{ art: "notiz", text: t }]; }
    else if (a.tun === "vergessen") b.text = String(a.satz || "");
    else if (["spiegeln", "loeschen", "beschriften", "zaehlen", "zeigen"].includes(a.tun)) b.wahl = wahl;
    befehle.push(b);
  }
  if (befehle.length) return { befehle };
  if (typeof roh.frage === "string" && roh.frage.trim()) return { frage: roh.frage.trim().slice(0, 400) };
  if (typeof roh.antwort === "string" && roh.antwort.trim()) return { antwort: roh.antwort.trim().slice(0, 1200) };
  return null;
}
