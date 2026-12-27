// =====================================================================
//  TGA-CAD – Befehle aus dem Chat ausführen (reines JS, ohne Oberfläche)
//  Ein Befehl = { tun: "<Name aus BEFEHLE>", … }. Er kommt aus chat-verstehen.js (feste Sätze) oder von der KI (chat-ki.js).
//  Gezeichnet und geprüft wird nur hier und in den vorhandenen Rechenkernen. Was die KI sagt, wird nie direkt gezeichnet.
//  wahl = worauf sich der Befehl bezieht: { was: "leitung" | "strang" | "gegenstand", medien, raum, welcher, geschoss: Id | "alle", art, dn, auswahl: true }
//
//  ausfuehren(p, befehle, ctx) ändert p nicht und liefert
//    { projekt?: neuer Stand, zeilen: [{ text, art: "" | "hinweis" | "fehler" }], aktionen: [für FreeCAD], vorlieben?: neue Liste,
//      frage?, optionen?, offen?: Rückfrage, naechstes: [{ name, befehle | satz }] = Knöpfe für den nächsten Schritt, anders?: Befehl für einen anderen Weg, sofort: true = ohne Vorschau übernehmen, titel: Name des Schritts in „Rückgängig“ }
// =====================================================================
import { KATALOG } from "./katalog.js";
import { MEDIEN, GEWERKE, abstand, anschluesse, geschoss, imUmriss, insWelt, layerVon, leitungLaenge, mitte, passt, punktZ, rund } from "./modell.js";
import { autoBeschriften, autoMasse, drehen, hoeheAendern, loeschen, schwerpunkt, spiegeln, streckeSchieben, verschieben } from "./bearbeiten.js";
import { istAuto } from "./routing.js";
import { anschlussBild, festhalten, loesungen, verbinden, verbindenAnwenden } from "./verbinden.js";
import { engText, platzieren, raumAusstatten, straengeAnwenden, straengeSetzen } from "./platzieren.js";
import { dnPassend, rohrIds, rohrVorgabe, rohrVorgabeSetzen, rohrartSetzen, rohrartVon, rohrarten } from "./rohre.js";
import { anDenRand, imRaum } from "./chat-rand.js";
import { raeumeDafuer, umbauen } from "./fussboden-umbau.js";
import { merken, raumart, satz, schluessel, vorliebePruefen } from "./gedaechtnis.js";

export const BEFEHLE = ["rand", "verschieben", "drehen", "spiegeln", "loeschen", "nennweite", "rohrart", "hoehe", "beschriften", "masse", "setzen", "ausstatten", "straenge", "verlegen", "heizflaeche", "festhalten", "zaehlen", "zeigen", "ansicht", "layer", "fenster", "rueckgaengig", "wiederholen", "merken", "vergessen", "gedaechtnis", "hilfe"];
export const BEISPIELE = ["Mach im Flur die Leitungen an den Rand", "Verleg das Abwasser im Erdgeschoss neu", "Setz ein Waschbecken ins Bad", "Fußbodenheizung statt Heizkörpern in der Etage", "Schieb das WC im Bad 10 cm nach links", "Leitungen immer mit 5 cm Abstand zur Wand", "Blende die Heizung aus"];
const klon = (x) => JSON.parse(JSON.stringify(x)), zahl = (n, e, m) => `${n} ${n === 1 ? e : m}`, komma = (x, n = 1) => String(rund(x, n)).replace(".", ","), cm = (m) => komma(m * 100) + " cm";
const RICHTUNG = { links: [-1, 0], rechts: [1, 0], oben: [0, 1], unten: [0, -1] }, NACH = { links: "nach links", rechts: "nach rechts", oben: "nach oben", unten: "nach unten" };
const liste = (l) => (l.length < 2 ? l.join("") : l.slice(0, -1).join(", ") + " und " + l[l.length - 1]);
const gname = (p, id) => (geschoss(p, id) || {}).name || "";
const kurzname = (art) => ((KATALOG[art] || {}).name || art).replace(/ \d.*$|,.*$/, "");
export function medienName(medien) {
  const m = new Set(medien), aus = [], G = { abwasser: ["sw", "mw", "rw", "lu"], trinkwasser: ["twk", "tww", "twz"], heizung: ["hvl", "hrl"] };
  for (const [g, l] of Object.entries(G)) { const da = l.filter((x) => m.has(x)); if (da.length === l.length) aus.push(g === "abwasser" ? "Abwasser" : GEWERKE[g]); else aus.push(...da.map((x) => MEDIEN[x].name)); }
  return liste(aus);
}

// --- Wen meint der Befehl? ------------------------------------------------------------------------
export function raeumeFinden(p, name, gid) {
  const alle = p.elemente.filter((e) => e.typ === "raum"), n = String(name).toLowerCase(), klein = (e) => String(e.name || "").toLowerCase(), stufen = [(e) => klein(e) === n, (e) => klein(e).startsWith(n), (e) => raumart(e.name) && raumart(e.name) === (raumart(n) || n), (e) => klein(e).includes(n)];
  for (const s of stufen) { const l = alle.filter((e) => s(e) && (gid === "alle" || e.geschoss === gid)); if (l.length) return { raeume: l, woanders: false }; }
  for (const s of stufen) { const l = alle.filter(s); if (l.length) return { raeume: l.filter((e) => e.geschoss === l[0].geschoss), woanders: true }; }
  return { raeume: [], woanders: false };
}
const inhalt = (raum, e) => { let l = 0; for (let i = 1; i < e.punkte.length; i++) { const t = abstand(e.punkte[i - 1], e.punkte[i]) > 0.02 && imRaum(raum.umriss, e.punkte[i - 1], e.punkte[i]); if (t) l += t[1] - t[0]; } return l; };
// Gegenstände stehen mit dem Rücken genau auf der Raumkante, deshalb zählt die Stelle 10 cm davor
const imRaumStehen = (raum, e) => imUmriss(raum.umriss, e.p) || (e.typ === "gegenstand" && imUmriss(raum.umriss, insWelt(e, [0, 0.1])));
// Der Raum, vor allem wenn es ihn im Geschoss mehrmals gibt: „im linken Bad“
function welcher(raeume, w) {
  if (raeume.length < 2 || !w || w === "alle") return raeume;
  const k = w === "links" || w === "rechts" ? 0 : 1, l = [...raeume].sort((a, b) => mitte(a.umriss)[k] - mitte(b.umriss)[k]);
  return [w === "links" || w === "unten" ? l[0] : l[l.length - 1]];
}
function welcherFrage(p, raeume, b) {
  const m = raeume.map((r) => mitte(r.umriss)), dx = Math.max(...m.map((q) => q[0])) - Math.min(...m.map((q) => q[0])), dy = Math.max(...m.map((q) => q[1])) - Math.min(...m.map((q) => q[1]));
  return { frage: `Im ${gname(p, raeume[0].geschoss)} gibt es „${raeume[0].name}“ ${raeume.length}-mal. Welchen Raum meinst du?`, optionen: [...(dx >= dy ? ["links", "rechts"] : ["oben", "unten"]), raeume.length === 2 ? "beide" : "alle"], offen: { befehle: [b], fehlt: "welcher" } };
}
/** → { el, raeume, gid, wo: „im Flur“, zeilen, fehler?, frage? } */
function waehlen(p, b, ctx, opt = {}) {
  const w = b.wahl || {}, gid = w.geschoss || ctx.geschoss, r = { el: [], raeume: [], gid, wo: "", zeilen: [] };
  if (w.raum) {
    const f = raeumeFinden(p, w.raum, gid);
    if (!f.raeume.length) { const da = [...new Set(p.elemente.filter((e) => e.typ === "raum" && e.geschoss === ctx.geschoss && e.name).map((e) => e.name))].slice(0, 10); return { ...r, fehler: `Einen Raum „${w.raum}“ finde ich nicht.` + (da.length ? ` Hier gibt es: ${da.join(", ")}.` : " In diesem Geschoss gibt es noch keine Räume.") }; }
    if (f.woanders && w.geschoss) return { ...r, fehler: `Im ${gname(p, w.geschoss)} gibt es keinen Raum „${w.raum}“.` };
    r.raeume = welcher(f.raeume, w.welcher); r.gid = r.raeume[0].geschoss; if (f.woanders) r.zeilen.push({ text: `„${r.raeume[0].name}“ gibt es im ${gname(p, r.gid)}.`, art: "" });
    r.wo = `${r.raeume.length > 1 ? `in ${r.raeume.length} Räumen „${r.raeume[0].name}“` : `in „${r.raeume[0].name}“`}`;
  } else r.wo = gid === "alle" ? "im ganzen Haus" : `im ${gname(p, gid)}`;
  const aus = new Set(ctx.auswahl || []), was = opt.was || w.was;
  if (w.auswahl && !aus.size) return { ...r, fehler: "Es ist nichts markiert. Klick die Teile in der Zeichnung an und schreib es dann noch einmal." };
  const bedient = (q, e) => p.elemente.some((g) => g.typ === "gegenstand" && g.geschoss === e.geschoss && imRaumStehen(q, g) && anschluesse(g, p.massstab).some((a) => e.punkte.some((x) => abstand(x, a.p) <= 0.05)));
  const suche = (drin) => p.elemente.filter((e) => {
    if (w.auswahl ? !aus.has(e.id) : r.gid !== "alle" && e.geschoss !== r.gid) return false;
    if (was ? e.typ !== was : w.auswahl ? false : !["leitung", "strang", "gegenstand"].includes(e.typ)) if (!(w.auswahl && (!was || opt.auchAnderes))) return false;
    if (w.medien && w.medien.length && !(e.medium && w.medien.includes(e.medium))) return false;
    if (w.art && !(e.typ === "gegenstand" && artPasst(e.art, w.art))) return false;
    if (w.dn && e.dn !== w.dn) return false;
    if (r.raeume.length && !r.raeume.some((q) => q.geschoss === e.geschoss && (e.typ === "leitung" ? drin(q, e) : e.p && imRaumStehen(q, e)))) return false;
    return true;
  });
  r.el = suche((q, e) => inhalt(q, e) >= 0.3);
  if (!r.el.length && r.raeume.length) { r.el = suche(bedient); r.bedient = true; } // Rohre in der Wand oder im Nachbarraum, die hier etwas anschließen
  if (w.auswahl) { r.wo = ""; const g = r.el[0]; if (g) r.gid = g.geschoss; }
  if (opt.eindeutig && r.raeume.length > 1 && !w.welcher && !w.auswahl && new Set(r.el.map((e) => r.raeume.findIndex((q) => (e.typ === "leitung" ? inhalt(q, e) >= 0.3 : imRaumStehen(q, e))))).size > 1) return { ...r, ...welcherFrage(p, r.raeume, b) };
  return r;
}
// „WC“ meint auch das bodenstehende WC, „Dusche“ auch die bodengleiche
const artPasst = (a, w) => a === w || a.startsWith(w + "_") || (w === "waschtisch" && /waschtisch|handwaschbecken/.test(a)) || (w === "heizkoerper" && a === "badheizkoerper") || (w === "wc" && /^wc/.test(a));
function nennen(el) {
  const l = el.filter((e) => e.typ === "leitung").length, s = el.filter((e) => e.typ === "strang").length, g = el.filter((e) => e.typ === "gegenstand"), rest = el.length - l - s - g.length, arten = [...new Set(g.map((e) => e.art))];
  return liste([...(l ? [zahl(l, "Leitung", "Leitungen")] : []), ...(s ? [zahl(s, "Steigstrang", "Steigstränge")] : []), ...(arten.length > 3 ? [`${g.length} Gegenstände`] : arten.map((a) => { const n = g.filter((e) => e.art === a).length; return n === 1 ? kurzname(a) : `${n} × ${kurzname(a)}`; })), ...(rest ? [zahl(rest, "weiteres Teil", "weitere Teile")] : [])]);
}
const STRAENGE = (geschoss) => ({ name: "Fehlende Steigstränge setzen", befehle: [{ tun: "straenge", geschoss }] });
const wasFehlt = (b, r) => { const w = b.wahl || {}, t = w.art ? kurzname(w.art) : w.medien && w.medien.length ? `Leitungen für ${medienName(w.medien)}` : w.was === "gegenstand" ? "Gegenstände" : w.was === "strang" ? "Steigstränge" : "Leitungen"; return w.auswahl ? "Unter den markierten Teilen ist nichts Passendes." : `${r.wo.charAt(0).toUpperCase() + r.wo.slice(1)} finde ich ${w.art ? "nichts Passendes: " + t : "keine " + t}.`; };

// --- Die Befehle: (p, b, ctx) → { zeilen, … }, p darf geändert werden -----------------------------------
const F = (text) => ({ zeilen: [{ text, art: "fehler" }] }), OK = (text, ...mehr) => ({ zeilen: [{ text, art: "" }, ...mehr.filter(Boolean)] }), H = (text) => text && { text, art: "hinweis" };
const T = {
  rand(p, b, ctx) {
    const r = waehlen(p, b, ctx, { was: "leitung" }); if (r.fehler) return F(r.fehler); if (!r.el.length) return F(wasFehlt(b, r));
    const ids = r.el.map((e) => e.id), raeume = r.raeume.length ? r.raeume : p.elemente.filter((q) => q.typ === "raum" && q.geschoss === r.gid && r.el.some((e) => inhalt(q, e) >= 0.6));
    if (!raeume.length) return F("Diese Leitungen liegen in keinem Raum. Ohne Raum weiß ich nicht, wo der Rand ist.");
    const e = anDenRand(p, { raeume, ids, abstand: b.abstand, seite: b.seite }), seite = { links: "an die linke Wand", rechts: "an die rechte Wand", oben: "an die obere Wand", unten: "an die untere Wand" }[b.seite] || "an die Wand", ort = r.wo ? r.wo + " " : "";
    const quer = e.quer ? H(`${e.quer === 1 ? "Eine Strecke quert den Raum nur und bleibt" : `${e.quer} Strecken queren den Raum nur und bleiben`}, an der Wand entlang wäre der Weg viel länger.`) : null, nicht = e.nicht ? H(`${e.nicht === 1 ? "Eine Strecke bleibt" : `${e.nicht} Strecken bleiben`} liegen, dort ist etwas im Weg oder der Anschluss würde abreißen.`) : null;
    if (!e.anzahl) return { zeilen: [{ text: e.schon ? `${ort ? ort.charAt(0).toUpperCase() + ort.slice(1) : ""}${ort ? "liegen" : "Es liegen"} die Leitungen schon am Rand.` : `${ort ? ort.charAt(0).toUpperCase() + ort.slice(1) : ""}${ort ? "läuft" : "Es läuft"} keine Leitung längs einer Wand, die ich verschieben kann.`, art: "" }, quer, nicht].filter(Boolean), zeigen: ids };
    return { ...OK(`${zahl(e.anzahl, "Strecke", "Strecken")} ${ort}${seite} geschoben${b.abstand != null ? `, ${cm(b.abstand)} Abstand` : ""}.`, nicht), zeigen: e.verschoben };
  },
  verschieben(p, b, ctx) {
    const r = waehlen(p, b, ctx, { eindeutig: true, auchAnderes: true }); if (r.frage) return r; if (r.fehler) return F(r.fehler); if (!r.el.length) return F(wasFehlt(b, r));
    const v = RICHTUNG[b.richtung]; if (!v || !(b.weg > 0)) return F("Dafür fehlt mir die Richtung oder die Länge.");
    if (b.weg > 20) return F("Mehr als 20 m schiebe ich nicht auf einmal. Stimmt die Zahl?");
    const rohre = r.raeume.length ? r.el.filter((e) => e.typ === "leitung") : [], teile = r.el.filter((e) => !rohre.includes(e)); let n = 0;
    if (teile.length) verschieben(p, teile.map((e) => e.id), v[0] * b.weg, v[1] * b.weg);
    for (const { id } of rohre) for (const raum of r.raeume) { // nur die Strecken in diesem Raum, die quer zur Richtung laufen
      const fertig = new Set();
      for (let runde = 0; runde < 40; runde++) {
        const e = p.elemente.find((x) => x.id === id); let i = -1;
        for (let k = 0; k + 1 < e.punkte.length && i < 0; k++) { const a = e.punkte[k], c = e.punkte[k + 1], l = abstand(a, c); if (l < 0.3 || Math.abs((c[0] - a[0]) * v[0] + (c[1] - a[1]) * v[1]) / l > 0.3) continue; const t = imRaum(raum.umriss, a, c), q = rund(a[0] * v[0] + a[1] * v[1], 3); if (t && t[1] - t[0] >= 0.3 && !fertig.has(q)) i = k; }
        if (i < 0) break;
        const q = e.punkte[i], s = q[0] * v[0] + q[1] * v[1]; streckeSchieben(p, id, i, v[0] * b.weg, v[1] * b.weg); fertig.add(rund(s, 3)); fertig.add(rund(s + b.weg, 3)); n++;
      }
    }
    if (rohre.length && !n && !teile.length) return F(`${r.wo.charAt(0).toUpperCase() + r.wo.slice(1)} läuft keine Strecke quer zu dieser Richtung. Schieben geht nur seitlich.`);
    return { ...OK(`${teile.length ? nennen(teile) : zahl(n, "Strecke", "Strecken")} ${cm(b.weg)} ${NACH[b.richtung]} geschoben.`), zeigen: r.el.map((e) => e.id) };
  },
  drehen(p, b, ctx) {
    const r = waehlen(p, b, ctx, { eindeutig: true }); if (r.frage) return r; if (r.fehler) return F(r.fehler); const el = r.el.filter((e) => e.typ === "gegenstand"); if (!el.length) return F(r.el.length ? "Drehen geht nur bei Gegenständen." : wasFehlt(b, r));
    for (const e of el) drehen(p, [e.id], b.grad || 90, schwerpunkt(p, [e.id]));
    return { ...OK(`${nennen(el)} um ${Math.abs(b.grad || 90)}° ${(b.grad || 90) < 0 ? "im" : "gegen den"} Uhrzeigersinn gedreht.`), zeigen: el.map((e) => e.id) };
  },
  spiegeln(p, b, ctx) {
    const r = waehlen(p, b, ctx, { eindeutig: true }); if (r.frage) return r; if (r.fehler) return F(r.fehler); const el = r.el.filter((e) => e.typ === "gegenstand"); if (!el.length) return F(r.el.length ? "Spiegeln geht nur bei Gegenständen." : wasFehlt(b, r));
    for (const e of el) spiegeln(p, [e.id]);
    return { ...OK(`${nennen(el)} gespiegelt.`), zeigen: el.map((e) => e.id) };
  },
  loeschen(p, b, ctx) {
    const r = waehlen(p, b, ctx, { eindeutig: true, auchAnderes: true }); if (r.frage) return r; if (r.fehler) return F(r.fehler);
    if (b.wahl && b.wahl.auswahl) r.el = p.elemente.filter((e) => (ctx.auswahl || []).includes(e.id) && (!b.wahl.medien || b.wahl.medien.includes(e.medium)));
    const weiter = r.raeume.length && !r.bedient ? r.el.filter((e) => e.typ === "leitung" && Math.max(...r.raeume.map((q) => inhalt(q, e))) < 0.5 * e.punkte.reduce((s, q, i) => s + (i ? abstand(q, e.punkte[i - 1]) : 0), 0)) : [], el = r.el.filter((e) => !weiter.includes(e));
    const bleibt = weiter.length ? H(`${weiter.length === 1 ? "Eine Leitung läuft" : `${weiter.length} Leitungen laufen`} hauptsächlich durch andere Räume und ${weiter.length === 1 ? "bleibt" : "bleiben"}.`) : null;
    if (!el.length) return bleibt ? { zeilen: [bleibt] } : F(wasFehlt(b, r));
    const text = nennen(el); loeschen(p, el.map((e) => e.id));
    return OK(`${text} gelöscht.`, bleibt);
  },
  nennweite(p, b, ctx) {
    const r = waehlen(p, b, ctx); if (r.fehler) return F(r.fehler); const el = r.el.filter((e) => e.typ === "leitung" || e.typ === "strang"); if (!el.length) return F(wasFehlt(b, r));
    const dn = Math.round(b.dn); if (!(dn >= 6 && dn <= 600)) return F(`DN ${b.dn} gibt es nicht.`);
    let fremd = 0; for (const e of el) { if (dnPassend(rohrartVon(p, e), dn) !== dn) fremd++; e.dn = dn; e.dnFest = true; delete e.abschnitte; }
    return { ...OK(`${nennen(el)} auf DN ${dn} gesetzt. Beim Berechnen bleibt das so stehen.`, fremd ? H(`Für ${fremd === 1 ? "eine" : fremd} davon gibt es die eingestellte Rohrart nicht in DN ${dn}. Bitte prüfen.`) : null), zeigen: el.map((e) => e.id) };
  },
  rohrart(p, b, ctx) {
    const name = (rohrarten("abwasser").concat(rohrarten("trinkwasser"), rohrarten("heizung")).find((x) => x.id === b.rohrart) || {}).name; if (!name) return F("Diese Rohrart kenne ich nicht.");
    if (b.wahl) {
      const r = waehlen(p, b, ctx); if (r.fehler) return F(r.fehler); const el = r.el.filter((e) => e.typ === "leitung" || e.typ === "strang"); if (!el.length) return F(wasFehlt(b, r));
      const x = rohrartSetzen(p, el.map((e) => e.id), b.rohrart); if (x.falsch === el.length) return F(`${name} gibt es für diese Leitungen nicht.`);
      return { ...OK(x.geaendert ? `${zahl(x.geaendert, "Leitung ist", "Leitungen sind")} jetzt ${name}.` : `Das ist schon ${name}.`, x.falsch ? H(`${x.falsch} passen nicht dazu und bleiben.`) : null, x.groesser ? H("Wo es die Nennweite nicht gibt, gilt die nächstgrößere.") : null, x.rechnen ? H("Bitte neu berechnen, die alten Rechenwerte gelten nicht mehr.") : null), zeigen: el.map((e) => e.id) };
    }
    const G = ["abwasser", "trinkwasser", "heizung"].filter((g) => rohrIds(g).includes(b.rohrart) && (!(b.gewerke || []).length || b.gewerke.includes(g))); if (!G.length) return F(`${name} gibt es für ${liste((b.gewerke || []).map((g) => GEWERKE[g]))} nicht.`);
    if (G.every((g) => rohrVorgabe(p, g) === b.rohrart)) return OK(`${liste(G.map((g) => GEWERKE[g]))}: ${name} ist schon eingestellt.`);
    let rechnen = false; for (const g of G) rechnen = rohrVorgabeSetzen(p, g, b.rohrart).rechnen || rechnen;
    return OK(`${liste(G.map((g) => GEWERKE[g]))} in diesem Projekt auf ${name} umgestellt.`, rechnen ? H("Bitte neu berechnen, die alten Rechenwerte gelten nicht mehr.") : null);
  },
  hoehe(p, b, ctx) {
    const r = waehlen(p, b, ctx, { was: "leitung" }); if (r.fehler) return F(r.fehler); if (!r.el.length) return F(wasFehlt(b, r));
    if (b.auf != null && Math.abs(b.auf) > 6) return F("Diese Höhe liegt außerhalb des Geschosses.");
    for (const e of r.el) {
      const h = e.punkte.map((q) => punktZ(e, q)).sort((x, y) => x - y)[Math.floor(e.punkte.length / 2)], dz = b.auf != null ? b.auf - h : b.um;
      if (e.punkte.some((q) => q[2] != null)) hoeheAendern(p, e.id, dz); e.z = rund((e.z ?? h) + dz);
    }
    return { ...OK(`${nennen(r.el)} ${b.auf != null ? `auf ${komma(b.auf, 2)} m über dem Fußboden gelegt` : `${cm(Math.abs(b.um))} ${b.um > 0 ? "höher" : "tiefer"} gelegt`}.`, H("Bitte in 3D prüfen, ob die Anschlüsse noch passen.")), zeigen: r.el.map((e) => e.id) };
  },
  beschriften(p, b, ctx) {
    const r = waehlen(p, b, ctx); if (r.fehler) return F(r.fehler); const w = b.wahl || {}, gids = r.gid === "alle" ? p.geschosse.map((g) => g.id) : [r.gid], ein = w.raum || w.medien || w.art || w.auswahl || w.dn, ids = r.el.map((e) => e.id); let n = 0;
    if (ein && !ids.length) return F(wasFehlt(b, r));
    for (const g of gids) n += autoBeschriften(p, g, { alle: true, ...(ein ? { ids } : {}) }).length;
    return OK(n ? `${zahl(n, "Beschriftung", "Beschriftungen")} gesetzt.` : "Dort ist schon alles beschriftet.");
  },
  masse(p, b, ctx) {
    const gid = b.geschoss && b.geschoss !== "alle" ? b.geschoss : ctx.geschoss, n = autoMasse(p, gid, ["unten", "links"]).length;
    if (!n) return F(`Im ${gname(p, gid)} gibt es noch keine Wände zum Bemaßen.`);
    for (const h of p.hintergrund || []) if (h.geschoss === gid && h.art === "vektor") h.ohneMasse = true;
    return OK(`${zahl(n, "Maßkette", "Maßketten")} im ${gname(p, gid)} gesetzt.`);
  },
  setzen(p, b, ctx) {
    if (!KATALOG[b.art]) return F("Diesen Gegenstand gibt es im Katalog nicht.");
    if (KATALOG[b.art].inLeitung) return F(`${kurzname(b.art)} sitzt in einer Leitung. Nimm dafür die Tafel „Gegenstände“ und klick auf die Stelle.`);
    const r = waehlen(p, { wahl: { raum: b.raum, welcher: b.welcher, geschoss: b.geschoss, was: "gegenstand" } }, ctx); if (r.fehler) return F(r.fehler); if (!r.raeume.length) return F("In welchen Raum? Nenne ihn bitte dazu.");
    if (r.raeume.length > 1 && !b.welcher) return welcherFrage(p, r.raeume, b);
    const da = r.raeume.filter((q) => r.el.some((e) => artPasst(e.art, b.art) && imRaumStehen(q, e))), neu = [], voll = [], knapp = [], n = Math.min(6, Math.max(1, b.anzahl || 1));
    for (const q of r.raeume) { if (da.includes(q) && !b.nochEins && n === 1) continue; for (let i = 0; i < n; i++) { const x = raumAusstatten(p, q, [b.art], { nochEins: true }); if (x.neu.length) { p.elemente.push(...x.neu); neu.push(...x.neu); knapp.push(...x.eng); } else { voll.push(q.name); break; } } }
    const schon = da.length && !b.nochEins && n === 1 ? H(`${kurzname(b.art)} gibt es ${r.wo} schon. Schreib „noch ein …“, wenn du ein weiteres willst.`) : null, eng = voll.length ? H(`In „${voll[0]}“ ist kein freier Platz für ${kurzname(b.art)}, bitte von Hand setzen.`) : null;
    if (!neu.length) return { zeilen: [schon || eng] };
    return { ...OK(`${nennen(neu)} ${r.wo} gesetzt.`, schon, eng, ...knapp.map((x) => H(engText(x)))), zeigen: neu.map((e) => e.id), naechstes: r.raeume.length === 1 ? [{ name: "Jetzt anschließen", befehle: [{ tun: "verlegen", wahl: { raum: b.raum, art: b.art, geschoss: r.gid, ...(b.welcher ? { welcher: b.welcher } : {}) } }] }] : undefined };
  },
  ausstatten(p, b, ctx) {
    const gid = b.geschoss && b.geschoss !== "alle" ? b.geschoss : ctx.geschoss, r = b.raum ? waehlen(p, { wahl: { raum: b.raum, welcher: b.welcher, geschoss: b.geschoss } }, ctx) : { gid, raeume: [], wo: `im ${gname(p, gid)}` }; if (r.fehler) return F(r.fehler);
    const e = platzieren(p, { geschoss: r.gid, ...(r.raeume.length ? { raeume: r.raeume.map((x) => x.id) } : {}) }); p.elemente.push(...e.neu);
    return { zeilen: [{ text: e.neu.length ? `${nennen(e.neu)} ${r.wo} gesetzt.` : `${r.wo.charAt(0).toUpperCase() + r.wo.slice(1)} ist nichts dazugekommen.`, art: "" }, ...e.hinweise.map(H)], zeigen: e.neu.map((x) => x.id) };
  },
  straenge(p, b, ctx) {
    const e = straengeSetzen(p, { geschoss: b.geschoss && b.geschoss !== "alle" ? b.geschoss : ctx.geschoss }); straengeAnwenden(p, e);
    return { zeilen: [{ text: e.neu.length || e.geaendert.length ? `${zahl(new Set(e.neu.map((x) => x.strang)).size, "Steigstrang", "Steigstränge")} gesetzt oder ergänzt.` : "Es fehlt kein Steigstrang.", art: "" }, ...e.hinweise.map(H)], zeigen: e.neu.map((x) => x.id) };
  },
  // Rechnet verbinden.js. wahl = wer, neu = Vorhandenes ersetzen, ziel: "markiert" | "strang" = woran, weg: 1, 2, … = ein anderer Weg als der erste
  verlegen(p, b, ctx) {
    const w = b.wahl || {}, teil = w.raum || w.art || (w.auswahl && (ctx.auswahl || []).length), r = teil ? waehlen(p, { ...b, wahl: { ...w, medien: undefined, was: undefined } }, ctx) : { gid: w.geschoss || ctx.geschoss, el: [], raeume: [], wo: w.geschoss === "alle" ? "im ganzen Haus" : `im ${gname(p, w.geschoss || ctx.geschoss)}` }; if (r.fehler) return F(r.fehler);
    const gids = r.gid === "alle" ? p.geschosse.map((g) => g.id) : [r.gid], medien = w.medien && w.medien.length ? w.medien : undefined, zeilen = [], neu = [], fehlt = new Set(), Ort = r.wo ? r.wo.charAt(0).toUpperCase() + r.wo.slice(1) : "";
    const markiert = p.elemente.filter((e) => (ctx.auswahl || []).includes(e.id) && (e.typ === "leitung" || e.typ === "strang") && e.geschoss === r.gid), geraete = r.el.filter((e) => e.typ === "gegenstand" && anschluesse(e, p.massstab).length), ids = teil ? geraete.map((e) => e.id) : undefined;
    if (teil && !ids.length) return F(w.auswahl && markiert.length ? "Markiert ist nur eine Leitung. Klick den Gegenstand dazu an, der daran soll." : `${Ort || "Unter den markierten Teilen"} steht nichts, was angeschlossen werden kann.`);
    let ziel; if (b.ziel === "markiert" || (w.auswahl && markiert.length)) { ziel = markiert.map((e) => e.id); if (!ziel.length) return F("Es ist keine Leitung und kein Steigstrang markiert. Klick das Ziel in der Zeichnung an und schreib es dann noch einmal."); }
    else if (b.ziel === "strang") {
      const braucht = geraete.flatMap((e) => anschluesse(e, p.massstab)).map((a) => a.medium), s = p.elemente.filter((e) => e.typ === "strang" && e.geschoss === r.gid && (!medien || medien.includes(e.medium)) && (!teil || braucht.some((m) => passt(e.medium, m)))), von = geraete.length ? schwerpunkt(p, ids) : null; if (!s.length) return { ...F(`Im ${gname(p, r.gid)} gibt es dafür keinen Steigstrang.`), naechstes: [STRAENGE(r.gid)] };
      ziel = [...new Set(s.map((e) => e.medium))].map((m) => s.filter((e) => e.medium === m).sort((x, y) => (von ? abstand(x.p, von) - abstand(y.p, von) : 0))[0].id);
      if (!von) ziel = undefined; // ganze Etage: Jeder Gegenstand nimmt den Strang, der am besten passt
    }
    let laenge = 0, weg = 0, letzter = false;
    for (const g of gids) {
      const opt = { geschoss: g, ...(medien ? { medien } : {}), ...(ids ? { ids } : {}), ...(ziel ? { ziel } : {}), ...(b.neu ? { neu: true } : {}) }; let e = verbinden(p, opt);
      if (b.weg && gids.length === 1) { const l = [e]; for (const x of loesungen(p, opt, e)) { if (x) l.push(x); if (l.length > b.weg) break; } letzter = b.weg % l.length === 0; e = l[b.weg % l.length]; }
      verbindenAnwenden(p, e); e.fehltZiel && e.fehltZiel.forEach((m) => fehlt.add(m));
      neu.push(...e.neu); weg += e.entfernt.length; laenge += Object.values(e.bilanz).reduce((s, x) => s + (x.laenge || 0), 0);
      const vor = gids.length > 1 ? gname(p, g) + ": " : ""; for (const f of e.fehler) zeilen.push({ text: vor + f.text, art: "fehler" }); for (const h of e.hinweise) zeilen.push(H(vor + h.text));
    }
    const was = medien ? medienName(medien) + " " : "", klar = [...new Map(zeilen.map((z) => [z.text, z])).values()], z = klar.slice(0, 6); if (klar.length > 6) z.push(H(`Dazu ${klar.length - 6} weitere Hinweise, siehe Fenster „Leitungen verlegen“.`));
    if (letzter) z.unshift(H("Einen weiteren Weg finde ich nicht, das ist wieder der erste."));
    const liegt = b.neu && !neu.length ? p.elemente.filter((e) => e.typ === "leitung" && (r.gid === "alle" || e.geschoss === r.gid) && (!medien || medien.includes(e.medium)) && (!r.raeume.length || r.raeume.some((q) => inhalt(q, e) >= 0.3))) : [], hand = liegt.filter((e) => !istAuto(e) && !e.fest).length;
    if (hand) z.push(H(`${hand === 1 ? "Eine Leitung ist" : `${hand} Leitungen sind`} von Hand gezeichnet. Die ersetze ich nicht von selbst. Lösch sie zuerst, dann verlege ich neu.`));
    if (!neu.length && !weg && !gids.some((g) => anschlussBild(p, { geschoss: g, medien, ids }).length)) return { zeilen: [{ text: `${Ort || "Bei den markierten Teilen"} braucht nichts einen Anschluss${medien ? ` für ${medienName(medien)}` : ""}.`, art: "" }] };
    const straenge = fehlt.size ? [STRAENGE(r.gid)] : [];
    if (!neu.length && !weg) return { zeilen: [...(z.some((x) => x.art === "fehler") ? [] : [{ text: `${was ? was + (r.wo || "") : Ort || "Markiertes"}: Es ist schon alles angeschlossen.`, art: "" }]), ...z], naechstes: b.neu || straenge.length || hand ? straenge : [{ name: "Neu verlegen", befehle: [{ ...b, neu: true }] }] };
    return { zeilen: [{ text: `${was}${r.wo || "für die markierten Teile"} ${weg ? "neu " : ""}verlegt: ${zahl(neu.length, "Leitung", "Leitungen")}, ${komma(laenge)} m.`, art: "" }, ...z], zeigen: neu.map((e) => e.id),
      ...(gids.length === 1 && neu.length ? { anders: { ...b, weg: (b.weg || 0) + 1 } } : {}), naechstes: [...straenge, ...(neu.length ? [{ name: "Neue Leitungen beschriften", befehle: [{ tun: "beschriften", wahl: { was: "leitung", geschoss: r.gid, ...(medien ? { medien } : {}) } }] }] : [])] };
  },
  // Heizkörper gegen Fußbodenheizung und zurück, gerechnet in fussboden-umbau.js. ziel: "fbh" | "heizkoerper" | "neu" (Rohrschlangen neu zeichnen) | "kreis"
  heizflaeche(p, b, ctx) {
    const g0 = b.geschoss || ctx.geschoss, gids = g0 === "alle" ? p.geschosse.map((g) => g.id) : [g0], ziel = b.ziel === "neu" ? "heizkoerper" : b.ziel, zeilen = [], zeigen = [], je = new Map(), dazu = (g, l) => je.set(g, [...new Set([...(je.get(g) || []), ...l])]); // „neu“ und zurück: nur Räume, die schon Fußbodenheizung haben
    if (b.ziel === "kreis") {
      const v = p.elemente.filter((e) => e.art === "fbh_verteiler" && gids.includes(e.geschoss)); if (v.length) return { ...OK(`Die Fußbodenheizung ${g0 === "alle" ? "" : `im ${gname(p, g0)} `}hat schon ihren eigenen Heizkreis: Der Verteiler hängt mit eigenen Leitungen am Steigstrang${v.some((e) => (e.berechnet || {}).mischer) ? ", Mischer und Pumpe sitzen am Verteiler" : ""}.`), zeigen: v.map((e) => e.id) };
      return { zeilen: [H("Einen eigenen Heizkreis kann ich für Fußbodenheizung zeichnen. Für Heizkörper allein geht das noch nicht.")], naechstes: [{ name: "Fußbodenheizung mit eigenem Heizkreis", befehle: [{ ...b, ziel: "fbh" }] }] };
    }
    for (const n of b.raeume || []) { const f = raeumeFinden(p, n, g0); if (!f.raeume.length || (f.woanders && b.geschoss)) return F(`Einen Raum „${n}“ finde ich ${b.geschoss && g0 !== "alle" ? `im ${gname(p, g0)} ` : ""}nicht.`); for (const r of f.raeume) dazu(r.geschoss, [r.id]); }
    if (!(b.raeume || []).length) for (const g of gids) dazu(g, raeumeDafuer(p, g, ziel).map((r) => r.id));
    for (const n of b.ausser || []) { const l = raeumeFinden(p, n, g0).raeume.map((r) => r.id); if (!l.length) return F(`Einen Raum „${n}“ finde ich nicht.`); for (const [g, x] of je) je.set(g, x.filter((i) => !l.includes(i))); }
    const los = [...je].filter(([, l]) => l.length), wo = g0 === "alle" ? "im ganzen Haus" : `im ${gname(p, g0)}`; if (!los.length) return F(ziel === "heizkoerper" ? `Fußbodenheizung gibt es ${wo} nicht.` : `${wo.charAt(0).toUpperCase() + wo.slice(1)} gibt es keine Räume, in die Fußbodenheizung passt. Räume entstehen beim Einlesen des Grundrisses oder mit „Raum“ in der Zeichentafel.`);
    const ist = (i) => p.elemente.find((e) => e.id === i), fertig = (i) => (ist(i).heizflaeche || {}).art === "fbh" && p.elemente.some((e) => e.typ === "heizkreis" && e.raum === i);
    if (b.ziel === "fbh" && !b.vorlauf && !b.abstand && !b.ohneZusatz && los.every(([, l]) => l.every(fertig))) return { ...OK("Dort ist schon Fußbodenheizung gezeichnet."), zeigen: p.elemente.filter((e) => e.typ === "heizkreis" && los.some(([, l]) => l.includes(e.raum))).map((e) => e.id), naechstes: [{ name: "Rohrschlangen neu zeichnen", befehle: [{ ...b, ziel: "neu" }] }] };
    let gut = 0; const zusatz = [], strang = [];
    for (const [g, l] of los) {
      const vor = los.length > 1 ? gname(p, g) + ": " : "", halt = JSON.stringify(p), r = umbauen(p, { ziel: b.ziel, raeume: l, vorlauf: b.vorlauf, abstand: b.abstand, ohneZusatz: b.ohneZusatz });
      if (r.fehler) { Object.assign(p, JSON.parse(halt)); zeilen.push({ text: vor + r.fehler, art: "fehler" }); continue; }
      gut++; for (const z of r.zeilen) zeilen.push(z.art === "hinweis" && zeilen.some((y) => y.text.endsWith(z.text)) ? null : { ...z, text: vor + z.text }); zeigen.push(...r.zeigen); if (r.zusatz) zusatz.push(...r.zusatz.map((i) => ist(i).name)); if (r.fehltStrang) strang.push(g);
    }
    const naechstes = [...(zusatz.length ? [{ name: "Trotzdem ohne Heizkörper", befehle: [{ tun: "heizflaeche", ziel: "fbh", ...(b.geschoss ? { geschoss: b.geschoss } : { geschoss: los[0][0] }), raeume: [...new Set(zusatz)], ohneZusatz: true }] }] : []),
      ...(strang.length ? [{ name: "Steigstränge setzen und anschließen", befehle: strang.flatMap((g) => [{ tun: "straenge", geschoss: g }, { tun: "verlegen", wahl: { geschoss: g, medien: ["hvl", "hrl"] } }]) }] : []), ...(gut && b.ziel !== "heizkoerper" ? [{ name: "Berechnung öffnen", befehle: [{ tun: "fenster", id: "berechnen" }] }] : [])];
    return { zeilen: zeilen.filter(Boolean), zeigen, naechstes: gut ? naechstes : [] };
  },
  festhalten(p, b, ctx) {
    const r = waehlen(p, b, ctx, { was: "leitung" }); if (r.fehler) return F(r.fehler); if (!r.el.length) return F(wasFehlt(b, r));
    return { ...OK(festhalten(p, r.el.map((e) => e.id), b.an !== false).text), sofort: true };
  },
  zaehlen(p, b, ctx) {
    const w = b.wahl || {}, haus = !w.geschoss && !w.raum && !w.auswahl, r = waehlen(p, haus ? { ...b, wahl: { ...w, geschoss: "alle" } } : b, ctx); if (r.fehler) return F(r.fehler);
    const l = r.el.filter((e) => e.typ === "leitung"), ort = r.wo || "markiert"; if (!r.el.length) return OK(`Keine ${ort}.`);
    const meter = (x) => komma(x.reduce((s, e) => s + leitungLaenge(e), 0)), je = [...new Set(l.map((e) => e.medium))].map((m) => `${MEDIEN[m].name} ${meter(l.filter((e) => e.medium === m))} m`);
    const g = r.el.filter((e) => e.typ !== "leitung"), eigen = r.raeume.length && l.length ? H("Gezählt ist jeweils die ganze Leitung, auch wo sie in andere Räume läuft.") : null;
    return { ...OK([l.length ? `${ort.charAt(0).toUpperCase() + ort.slice(1)}: ${zahl(l.length, "Leitung", "Leitungen")}, zusammen ${meter(l)} m${je.length > 1 ? ` (${je.join(", ")})` : ""}.` : "", g.length && (w.art || !l.length || w.was !== "leitung") ? `${ort.charAt(0).toUpperCase() + ort.slice(1)}: ${nennen(g)}.` : ""].filter(Boolean).join(" "), eigen), antwort: true };
  },
  zeigen(p, b, ctx) {
    const r = waehlen(p, b, ctx); if (r.fehler) return F(r.fehler); const w = b.wahl || {};
    const ids = w.raum && !w.medien && !w.art && !w.was ? r.raeume.map((x) => x.id) : r.el.map((e) => e.id); if (!ids.length) return F(wasFehlt(b, r));
    return { ...OK(w.raum && !w.medien && !w.art && !w.was ? `Hier ist ${r.raeume.length > 1 ? "„" + r.raeume[0].name + "“, " + r.raeume.length + "-mal" : "„" + r.raeume[0].name + "“"}.` : `${nennen(r.el)} markiert.`), aktionen: [{ art: "zeigen", ids }] };
  },
  ansicht(p, b) {
    const a = []; if (b.geschoss && geschoss(p, b.geschoss)) a.push({ art: "geschoss", id: b.geschoss }); if (b.dreid != null) a.push({ art: "ansicht", dreid: !!b.dreid }); if (!a.length) return F("Dieses Geschoss gibt es nicht.");
    return { ...OK([b.geschoss ? gname(p, b.geschoss) : "", b.dreid == null ? "" : b.dreid ? "3D-Ansicht" : "Grundriss"].filter(Boolean).join(", ") + "."), aktionen: a };
  },
  layer(p, b) {
    const mit = (b.layer || []).includes("hvl") && (b.layer || []).includes("hrl") ? ["hz_fbh"] : [], l = [...new Set([...(b.layer || []), ...mit])].filter((i) => layerVon(p, i)), an = b.sichtbar !== false; if ((b.layer || []).length && !l.length) return F("Diesen Layer gibt es nicht.");
    if (!l.length) { if (!an) return F("Dann wäre nichts mehr zu sehen. Sag bitte, was ich ausblenden soll."); for (const x of p.layer) x.sichtbar = true; return { ...OK("Alles ist wieder eingeblendet."), sofort: true }; }
    if (b.nur) for (const x of p.layer) { if (MEDIEN[x.id] || x.id === "hz_fbh") x.sichtbar = l.includes(x.id); else if (l.includes(x.id)) x.sichtbar = true; } else for (const i of l) layerVon(p, i).sichtbar = an;
    const namen = liste([...(l.some((i) => MEDIEN[i]) ? [medienName(l.filter((i) => MEDIEN[i]))] : []), ...l.filter((i) => !MEDIEN[i] && !mit.includes(i)).map((i) => layerVon(p, i).name.replace(/^[A-Z0-9]+_/, "").replace(/_/g, " "))]);
    return { ...OK(b.nur ? `Von den Leitungen ist nur noch zu sehen: ${namen}.` : `${namen} ${an ? "eingeblendet" : "ausgeblendet"}.`), sofort: true };
  },
  fenster: (p, b) => ({ ...OK("Das Fenster wird geöffnet."), aktionen: [{ art: "fenster", id: b.id }] }),
  rueckgaengig: () => ({ zeilen: [], aktionen: [{ art: "rueckgaengig" }] }),
  wiederholen: () => ({ zeilen: [], aktionen: [{ art: "wiederholen" }] }),
  gedaechtnis: () => ({ zeilen: [], aktionen: [{ art: "gedaechtnis" }] }),
  hilfe: () => ({ ...OK("Schreib einfach, was du willst. Zum Beispiel:"), naechstes: BEISPIELE.map((satz) => ({ name: satz, satz })) }),
  merken(p, b, ctx) {
    const v = (b.vorlieben || []).map(vorliebePruefen).filter(Boolean); if (!v.length) return F("Das kann ich mir so nicht merken.");
    const ganz = merken(ctx.vorlieben, v, ctx.tag), zeilen = [{ text: `Gemerkt: ${v.map(satz).join(" ")}`, art: "gut" }], vorher = klon(p); let naechstes;
    for (const x of v) if (x.art === "rohrart" && rohrVorgabe(p, x.gewerk) !== x.wert) rohrVorgabeSetzen(p, x.gewerk, x.wert);
    if (JSON.stringify(vorher.einstellungen) !== JSON.stringify(p.einstellungen)) zeilen.push({ text: "In diesem Projekt stelle ich es auch gleich um.", art: "" });
    if (v.some((x) => x.art === "notiz")) zeilen.push(H("Dafür gibt es keine feste Regel. Es wirkt nur, wenn die KI deinen Satz auswertet."));
    const r = v.find((x) => x.art === "routing"); if (r) { zeilen.push({ text: "Es gilt ab dem nächsten automatischen Verlegen.", art: "" }); naechstes = [{ name: `${{ abwasser: "Abwasser", trinkwasser: "Trinkwasser", heizung: "Heizung" }[r.gewerk] || "Alles"} im ${gname(p, ctx.geschoss)} neu verlegen`, befehle: [{ tun: "verlegen", neu: true, wahl: { was: "leitung", ...(r.gewerk ? { medien: Object.keys(MEDIEN).filter((m) => MEDIEN[m].gewerk === r.gewerk) } : {}) } }] }]; }
    const eigen = v.filter((x) => x.art === "routing" && !x.raum && (x.gewerk ? [x.gewerk] : ["abwasser", "trinkwasser", "heizung"]).some((g) => { const e = (((p.einstellungen || {}).routing || {})[g] || {})[x.regel]; return e != null && e !== x.wert; }));
    if (eigen.length) { for (const x of eigen) for (const g of x.gewerk ? [x.gewerk] : ["abwasser", "trinkwasser", "heizung"]) if (((p.einstellungen.routing || {})[g] || {})[x.regel] != null) delete p.einstellungen.routing[g][x.regel]; zeilen.push({ text: "In diesem Projekt war etwas anderes eingestellt. Das ersetze ich.", art: "" }); }
    return { zeilen, vorlieben: ganz, naechstes };
  },
  vergessen(p, b, ctx) {
    const alt = ctx.vorlieben || []; if (!alt.length) return OK("Ich habe mir noch nichts gemerkt.");
    if (/^(?:alles|alle)\b/.test(b.text || "")) return { ...OK("Das ganze Gedächtnis löschst du bitte in der Liste, damit das nicht aus Versehen passiert."), aktionen: [{ art: "gedaechtnis" }] };
    const worte = String(b.text || "").toLowerCase().split(/[^a-zäöüß0-9]+/).filter((x) => x.length > 2 && !/^(?:mit|der|die|das|dem|den|und|wieder|sache|regel|immer)$/.test(x)), punkte = alt.map((v) => { const s = satz(v).toLowerCase(); return worte.filter((x) => s.includes(x.slice(0, Math.max(4, x.length - 2)))).length; }), best = Math.max(0, ...punkte);
    if (!best) return { ...OK("Dazu habe ich nichts gemerkt. Hier ist die Liste."), aktionen: [{ art: "gedaechtnis" }] };
    const weg = alt.filter((_, i) => punkte[i] === best); if (weg.length > 1 && best < worte.length) return { ...OK("Da passen mehrere. Lösch bitte in der Liste, was du meinst."), aktionen: [{ art: "gedaechtnis" }] };
    return { zeilen: [{ text: `Vergessen: ${weg.map(satz).join(" ")}`, art: "gut" }], vorlieben: alt.filter((v) => !weg.includes(v)), verworfen: weg.map(schluessel) };
  },
};
const TITEL = { rand: "Leitungen an den Rand", verschieben: "Verschieben", drehen: "Drehen", spiegeln: "Spiegeln", loeschen: "Löschen", nennweite: "Nennweite ändern", rohrart: "Rohrart ändern", hoehe: "Höhe ändern", beschriften: "Automatisch beschriften", masse: "Maßketten", setzen: "Gegenstand setzen", ausstatten: "Raum einrichten", straenge: "Steigstränge setzen", verlegen: "Leitungen verlegt", heizflaeche: "Heizflächen umgebaut", festhalten: "Leitungen festhalten", layer: "Layer ein- oder ausblenden", merken: "Rohrart ändern" };

/** ctx: { geschoss, auswahl: [Ids], vorlieben, tag: "2026-12-25" } */
export function ausfuehren(p, befehle, ctx = {}) {
  let q = klon(p); const erg = { zeilen: [], aktionen: [], zeigen: [], naechstes: [], getan: [] }, vor = JSON.stringify(p), k = { ...ctx }; let sofort = true;
  for (const [i, b] of befehle.slice(0, 12).entries()) {
    const fn = Object.hasOwn(T, b.tun) && T[b.tun]; if (!fn) { erg.zeilen.push({ text: "Das gehört nicht zu dem, was ich hier tun kann.", art: "fehler" }); continue; }
    const halt = JSON.stringify(q); let r;
    try { r = fn(q, b, k); } catch (e) { q = JSON.parse(halt); r = F(`Das hat nicht geklappt: ${e.message}`); }
    if (r.frage) { erg.zeilen.length = 0; return { ...erg, aktionen: [], frage: r.frage, optionen: r.optionen, offen: { ...r.offen, befehle: [...befehle.slice(0, i), ...r.offen.befehle, ...befehle.slice(i + 1)], stelle: i }, sofort: false }; }
    erg.zeilen.push(...r.zeilen.filter(Boolean).map((z) => ({ ...z, text: z.text.charAt(0).toUpperCase() + z.text.slice(1) }))); erg.aktionen.push(...(r.aktionen || [])); erg.zeigen.push(...(r.zeigen || [])); if (r.naechstes) erg.naechstes = r.naechstes; if (r.anders && befehle.length === 1) erg.anders = r.anders;
    if (r.vorlieben) { erg.vorlieben = r.vorlieben; k.vorlieben = r.vorlieben; } if (r.verworfen) erg.verworfen = r.verworfen;
    if (JSON.stringify(q) !== halt) { erg.getan.push(b.tun); if (!r.sofort) sofort = false; }
  }
  if (JSON.stringify(q) !== vor) { erg.projekt = q; const t = [...new Set(erg.getan.map((x) => TITEL[x] || "Ändern"))]; erg.titel = "Chat: " + (t.length > 1 ? `${t[0]} und mehr` : t[0]); } else erg.naechstes = erg.getan.length || !erg.zeilen.some((z) => z.art === "fehler") ? erg.naechstes : [];
  const da = new Set(q.elemente.map((e) => e.id)); erg.zeigen = [...new Set(erg.zeigen)].filter((i) => da.has(i));
  return { ...erg, sofort: sofort && !!erg.projekt };
}
/** Geht der Befehl sofort (Ansicht, Zählen, Merken)? Alles andere rechnet FreeCAD nebenbei, damit das Fenster nicht stehen bleibt. */
export const gehtSofort = (befehle) => befehle.every((b) => ["zaehlen", "zeigen", "ansicht", "layer", "festhalten", "fenster", "rueckgaengig", "wiederholen", "merken", "vergessen", "gedaechtnis", "hilfe"].includes(b.tun));

/** Unterschied für die Vorschau: { weg: [Ids], neu: [Ids], geschosse: [Ids], umriss } */
export function unterschiede(alt, neu) {
  const vor = new Map(alt.elemente.map((e) => [e.id, JSON.stringify(e)])), nach = new Set(neu.elemente.map((e) => e.id)), anders = neu.elemente.filter((e) => vor.get(e.id) !== JSON.stringify(e)), fort = alt.elemente.filter((e) => !nach.has(e.id));
  const sicht = (e) => { const { abschnitte, dn, dnFest, rohrart, dnBerechnet, berechnet, heizflaeche, heizlast, heizlastAngenommen, ...x } = e; return JSON.stringify(x); }, altEl = new Map(alt.elemente.map((e) => [e.id, e])), sichtbar = anders.filter((e) => !altEl.has(e.id) || sicht(altEl.get(e.id)) !== sicht(e));
  return { weg: [...fort.map((e) => e.id), ...sichtbar.filter((e) => vor.has(e.id)).map((e) => e.id)], neu: sichtbar.map((e) => e.id), nurWerte: anders.filter((e) => !sichtbar.includes(e)).map((e) => e.id), geschosse: [...new Set([...fort, ...anders].map((e) => e.geschoss))] };
}
