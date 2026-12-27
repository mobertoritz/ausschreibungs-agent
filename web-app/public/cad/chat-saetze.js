// =====================================================================
//  TGA-CAD – Sätze zu Größe, Typ und Eigenschaften sowie Tauschen und Kopieren verstehen, ohne KI
//    „Mach alle Heizkörper 20 % größer“ · „Heizkörper im Bad auf 1,20 m“ · „alle Heizkörper Typ 33“ · „Dusche 90 x 120“ · „Im Bad 24 Grad“
//    „Tausch die Badewanne gegen eine Dusche“ · „Kopier den Heizkörper aus dem Wohnzimmer in den Flur“
//  → { befehle } | Rückfrage | null, wenn es um etwas anderes geht. Aufgerufen in einzeln() von chat-verstehen.js, gerechnet in chat-aendern.js.
// =====================================================================
import { artAus, geschossAus, laengeAus, raumAus, richtungAus } from "./chat-verstehen.js";
import { ANSCHLUSSARTEN } from "./bauteile.js";

const VERGLEICH = [[/größer\S*|vergrößer\S*|stärker\S*|kräftiger\S*|mehr leistung/, "groesse", 1], [/kleiner\S*|verkleiner\S*|schwächer\S*|weniger leistung/, "groesse", -1], [/breiter\S*|länger\S*|verbreiter\S*|verlänger\S*/, "breite", 1], [/schmaler\S*|schmäler\S*|kürzer\S*|verkürz\S*|kürz\S*/, "breite", -1],
  [/höher\S*|erhöh\S*/, "hoehe", 1], [/niedriger\S*|flacher\S*|senk\S*|tiefer hängen/, "hoehe", -1], [/tiefer\S*/, "tiefe", 1]].map(([w, f, v]) => [new RegExp(`(?:^| )(?:${w.source})(?= |$)`), f, v]);
const WARM = [[/(?:^| )(?:wärmer|warm genug)(?= |$)/, 1], [/(?:^| )(?:kälter|kühler)(?= |$)/, -1]], HAENGEN = /(?:^| )(?:häng|hänge|hängen|setz|setze|versetz\S*|montier\S*|anbringen)(?= |$)/;
const zahlVor = (t, w) => { const m = t.match(new RegExp(`(\\d+(?:\\.\\d+)?) ?(?:${w})(?= |$)`)); return m ? Number(m[1]) : null; };
const anteil = (t) => { const z = zahlVor(t, "%|prozent"); if (z != null) return z; if (/(?:^| )doppelt(?= |$)|(?:^| )verdoppel\S*/.test(t)) return 100; if (/(?:^| )(?:dreimal|dreifach|3 mal)(?= |$)/.test(t)) return 200; if (/(?:^| )halb(?= |$)|um die hälfte|(?:^| )halbier\S*/.test(t)) return /größer|länger|breiter/.test(t) ? 50 : -50; if (/um ein drittel/.test(t)) return 33.3; if (/um ein viertel/.test(t)) return 25; if (/anderthalb|1.5 mal/.test(t)) return 50; return null; };
const inMeter = (z, e) => (e === "mm" ? z / 1000 : e === "cm" ? z / 100 : e === "m" ? z : z >= 300 ? z / 1000 : z >= 10 ? z / 100 : z); // ohne Einheit: 1200 = mm, 90 = cm, 1.2 = m
const MASSWORT = [["breite", "breit|lang|weit"], ["hoehe", "hoch"], ["tiefe", "tief"]], MASSNAME = [["breite", "breite|länge|baulänge|baubreite"], ["hoehe", "höhe|bauhöhe"], ["tiefe", "tiefe|bautiefe"], ["bruestung", "brüstung|brüstungshöhe"]];

/** Feste Maße aus dem Satz: „1.2 m lang“, „Höhe 60 cm“, „90 x 120“ → [[Feld, Meter], …] */
function masseAus(t, heizkoerper) {
  const aus = []; let m; const paar = t.match(/(\d+(?:\.\d+)?) ?(mm|cm|m)? ?(?:x|×|mal|auf) (\d+(?:\.\d+)?) ?(mm|cm|m)?(?= |$)/);
  if (paar) { const a = inMeter(Number(paar[1]), paar[2] || paar[4]), b = inMeter(Number(paar[3]), paar[4] || paar[2]); return heizkoerper ? [["hoehe", a], ["breite", b]] : [["breite", a], ["tiefe", b]]; }
  for (const [f, w] of MASSWORT) if ((m = t.match(new RegExp(`(\\d+(?:\\.\\d+)?) ?(mm|cm|m)? (?:${w})(?= |$)`)))) aus.push([f, inMeter(Number(m[1]), m[2])]);
  for (const [f, w] of MASSNAME) if (!aus.some((x) => x[0] === f) && (m = t.match(new RegExp(`(?:^| )(?:${w}) (?:[^ ]+ ){0,6}?(\\d+(?:\\.\\d+)?) ?(mm|cm|m)?(?= |$)`)))) aus.push([f, inMeter(Number(m[1]), m[2])]);
  return aus;
}

export function eigenschaftAus(t, p, ctx, h) {
  const { w, ziel, B, UNFERTIG } = h, frage = /^(?:und |sag mir |weißt du )?(?:wie|was|wo|warum|welche[rsnm]?|gibt es|reich\S*|ist|sind)\b/.test(t); if (frage || /(?:^| )(?:zeig|zeige|markier\S*|blend\S*|öffne|öffnen)(?= |$)/.test(t)) return null;
  const auswahl = (ctx.auswahl || []).length > 0, gewaehlt = auswahl ? p.elemente.filter((e) => ctx.auswahl.includes(e.id)) : [], rohr = /leitung|rohr|strang|stränge|vorlauf|rücklauf/.test(t) || (!w.art && w.medien && !/heizung(?:en|s)?\b/.test(t));
  const heizt = !rohr && (/heizkoerper$/.test(w.art || "") || (!w.art && /(?:^| )heizung(?:en)?(?= |$)/.test(t))), z0 = { ...ziel() }, z = heizt && !w.art ? (({ medien, auswahl: _, ...x }) => ({ ...x, art: "heizkoerper", was: "gegenstand" }))(z0) : z0; if (z.art && !rohr) z.was = "gegenstand";
  if (/(?:^| )(?:alle[nr]?|sämtliche\S*|jede[nrs]?)(?= |$)/.test(t) && !z.raum && !z.geschoss && !z.auswahl && (z.art || z.medien)) z.geschoss = "alle"; // „alle Heizkörper“ meint das ganze Haus
  const hkGewaehlt = !w.art && gewaehlt.some((e) => /heizkoerper$/.test(e.art || "")), alles = z.art || rohr || z.auswahl, gib = (l) => (l.length === 1 ? B(l[0]) : B(l[0]).befehle ? { befehle: l } : B(l[0]));
  const setz = (felder) => (alles ? gib(felder.map((f) => ({ tun: "eigenschaft", wahl: z, ...f }))) : UNFERTIG("Was soll ich ändern? Klick es an oder nenne es, zum Beispiel „alle Heizkörper“.", felder.map((f) => ({ tun: "eigenschaft", wahl: z, ...f })), "wahl", ["Heizkörper", "Dusche", "Waschbecken"]));
  let m;

  // Raum: Temperatur, Heizlast, Name
  const raumWahl = { ...(w.raum ? { raum: w.raum } : {}), ...(w.welcher ? { welcher: w.welcher } : {}), ...(w.geschoss ? { geschoss: w.geschoss } : {}) }, raumGewaehlt = gewaehlt.some((e) => e.typ === "raum"), raumDa = w.raum || raumGewaehlt || /(?:^| )(?:alle[nr]? )(?:räume|räumen|zimmer|zimmern)(?= |$)/.test(t), raumB = (f) => B({ tun: "eigenschaft", von: "raum", wahl: w.raum || w.geschoss || !raumGewaehlt ? raumWahl : { auswahl: true }, ...f });
  if (!w.art && !rohr && raumDa && !/vorlauf|dreh|uhrzeiger/.test(t)) {
    const g = zahlVor(t, "grad"), warm = WARM.find(([x]) => x.test(t)); if (warm) return raumB({ feld: "temperatur", um: warm[1] * (g ?? 1) }); if (g != null && g >= 5 && g <= 35) return raumB({ feld: "temperatur", wert: g });
    const W = zahlVor(t, "watt|w"); if (W != null && /heizlast|wärmebedarf|(?:^| )(?:braucht|hat)(?= |$)/.test(t)) return raumB({ feld: "heizlast", wert: W });
  }
  if ((m = String(ctx.roh || "").trim().match(/^(?:bitte\s+)?(?:be|um)?nenn\S*\s+(.+?)\s+(?:um\s+)?in\s+(.+?)(?:\s+um)?[.!]?$/i)) && raumAus(m[1].toLowerCase(), p)) { const g = geschossAus(m[1].toLowerCase(), p); return B({ tun: "eigenschaft", von: "raum", wahl: { raum: raumAus(m[1].toLowerCase(), p), ...(g.id ? { geschoss: g.id } : {}) }, feld: "name", wert: m[2].replace(/[„“"]/g, "").trim().slice(0, 60) }); }

  // Fenster und Türen
  const oeff = !w.art && !rohr && (m = t.match(/(?:^| )(?:(fenster)|(tür|türe|türen))(?= |$)/)) && !/(?:unter|neben|vor|ans?|beim|zum) (?:\S+ )?(?:fenster|tür)/.test(t) ? (m[1] ? "fenster" : "tuer") : "";
  if (oeff) { const l = masseAus(t, false), v = VERGLEICH.find(([x]) => x.test(t)), um = laengeAus(t), of = gewaehlt.some((e) => e.typ === "oeffnung"), wahl = w.raum || w.geschoss || !of ? raumWahl : { auswahl: true }, b = (f) => ({ tun: "eigenschaft", von: oeff, wahl, ...f }); if (!w.raum && !w.geschoss && !of && (l.length || v)) return UNFERTIG("In welchem Raum?", [b(l.length ? { feld: l[0][0], wert: l[0][1] } : { feld: v[1] === "groesse" ? "breite" : v[1], um: v[2] * (um || 0.1) })], "raum"); if (l.length) return gib(l.map(([feld, wert]) => b({ feld, wert }))); if (v) return B(b({ feld: v[1] === "groesse" ? "breite" : v[1], um: v[2] * (um ?? 0.1) })); return null; }

  // Heizkörper: Typ, Anschluss, Leistung
  if (heizt || hkGewaehlt) {
    if ((m = t.match(/(?:^| )typ (\d\d)(?= |$)/))) { const l = masseAus(t.replace(m[0], " "), true); return setz([{ feld: "typ", wert: m[1] }, ...l.map(([feld, wert]) => ({ feld, wert }))]); }
    if ((m = t.match(/(ein|zwei|drei|1|2|3)[- ]?(?:plattig|lagig|reihig)/))) return setz([{ feld: "typ", wert: { ein: "11", 1: "11", zwei: "22", 2: "22", drei: "33", 3: "33" }[m[1]] }]);
    if (/anschluss|anschlüsse|angeschlossen/.test(t) && !/anschließ/.test(t)) { const art = /mitt(?:e|el|ig)/.test(t) ? "mitte" : Object.keys(ANSCHLUSSARTEN).find((k) => t.includes(k)); if (art) return setz([{ feld: "anschluss", wert: art }]); const r = richtungAus(t); if (r === "links" || r === "rechts") return setz([{ feld: "seite", wert: r === "rechts" }]); }
    const W = zahlVor(t, "watt|w|kw|kilowatt"); if (W != null) return setz([{ feld: "leistung", wert: /\d ?(?:kw|kilowatt)/.test(t) ? W * 1000 : W }]);
    if (/(?:^| )(?:passend|groß genug|stark genug|groß wie nötig|größe anpassen|ausleg\S*|auslegen|leg .* aus|nach (?:der )?heizlast|zur heizlast|an die heizlast)(?= |$)/.test(t)) return setz([{ feld: "leistung", wert: "bedarf" }]);
  }
  const liter = zahlVor(t, "liter|l"); if (liter != null && alles && !rohr) return setz([{ feld: "inhalt", wert: liter }]);
  if (/gefälle/.test(t) && rohr || /abwasser|gefälle/.test(t)) { const g = zahlVor(t, "%|prozent"); if (/gefälle/.test(t) && g != null) return B({ tun: "eigenschaft", wahl: { ...z, was: "leitung", ...(z.medien || z.auswahl ? {} : { medien: ["sw", "mw", "rw"] }) }, feld: "gefaelle", wert: g }); }

  // größer, kleiner, länger, höher … mit Prozent, Länge, fester Zahl oder einfach eine Größe
  const v = VERGLEICH.find(([x]) => x.test(t)), pro = anteil(t), l = laengeAus(t), auf = /(?:^| )auf(?= |$)/.test(t), fest = v && !auf ? [] : masseAus(t, heizt || hkGewaehlt);
  if (rohr) { // Rohre: nur die Nennweite. Höher und tiefer legen macht „hoehe“
    if (v && v[1] === "groesse" || /(?:^| )(?:dicker|dünner)(?= |$)/.test(t)) { const d = v ? v[2] : /dicker/.test(t) ? 1 : -1; return setz([{ feld: "dn", ...(pro != null ? { prozent: d * Math.abs(pro) } : { stufe: d * stufen(t) }) }]); } return null;
  }
  if (fest.length && (alles || /(?:^| )(?:mach|setz|stell|soll|änder)\S*(?= |$)/.test(t)) && !richtungAus(t.replace(/(?:^| )hoch(?= |$)/g, " ")) && !/abstand|schieb|versetz|verschieb/.test(t) && (z.art ? p.elemente.some((e) => e.typ === "gegenstand") : true)) { if (h.neues) return null; return setz(fest.map(([feld, wert]) => ({ feld, wert }))); }
  if (!v && pro == null) { if (auf && l != null && (heizt || hkGewaehlt) && !richtungAus(t)) return setz([{ feld: "groesse", wert: l }]); return null; }
  if (!v && !/(?:doppelt|dreimal|dreifach|halb|mal) (?:so )?(?:groß|lang|breit|hoch)|verdoppel|halbier/.test(t)) return null;
  let feld = v ? v[1] : /(?:^| )hoch(?= |$)/.test(t) ? "hoehe" : /(?:^| )(?:lang|breit)(?= |$)/.test(t) ? "breite" : "groesse"; const d = v ? v[2] : 1;
  if ((feld === "hoehe" || feld === "tiefe") && (HAENGEN.test(t) || (feld === "hoehe" && /^(?:waschtisch|handwaschbecken|doppelwaschtisch|spuele|ausguss|wc|urinal|bidet)$/.test(w.art || "")) || (feld === "tiefe" && !heizt))) { if (l == null && !HAENGEN.test(t)) return null; feld = "lage"; return setz([{ feld, ...(auf && l != null ? { wert: l } : { um: (v[1] === "tiefe" ? -1 : d) * (l ?? 0.1) }) }]); }
  if (!alles && !z.raum && !z.geschoss) return UNFERTIG(`Was soll ${d > 0 ? "größer" : "kleiner"} werden? Klick es an oder nenne es.`, [{ tun: "eigenschaft", wahl: z, feld, ...(pro != null ? { prozent: d * Math.abs(pro) } : l != null ? { um: d * l } : { stufe: d }) }], "wahl", ["alle Heizkörper", "Dusche", "Waschbecken"]);
  return setz([{ feld, ...(pro != null ? { prozent: v ? d * Math.abs(pro) : pro } : l != null ? (auf ? { wert: l } : { um: d * l }) : { stufe: d * stufen(t) }) }]);
}
const stufen = (t) => { const m = t.match(/(\d) (?:nummern?|stufen?|größen?)(?= |$)/); return m ? Number(m[1]) : 1; };

export function tauschenAus(t, p, ctx, h) {
  const { w, B, UNFERTIG } = h; let m, a = "", b = "";
  if ((m = t.match(/(?:^| )(?:tausch\S*|ersetz\S*|wechsel\S*|austausch\S*) (.*?) (?:durch|gegen|mit) (.*)$/))) [, a, b] = m; else if ((m = t.match(/(?:^| )mach\S* aus (.*?) ((?:eine[nms]?|ein) .*)$/))) [, a, b] = m; else if ((m = t.match(/^(.*?) (?:statt|anstatt|anstelle|anstelle von) (.*)$/))) [, b, a] = m;
  if (a && b) {
    if (!artAus(a) && w.auswahl == null && !(ctx.auswahl || []).length) return null; const neu = artAus(b); if (!neu) return null;
    const alt = artAus(a), tausch = /^(?:de[nm]|die|das) /.test(b) && !/(?:statt|anstatt|anstelle)/.test(t) && /tausch/.test(t) && alt && p.elemente.some((e) => e.art === neu); const wahl = { ...(alt ? { art: alt, was: "gegenstand" } : { auswahl: true }), ...(w.raum ? { raum: w.raum } : {}), ...(w.welcher ? { welcher: w.welcher } : {}), ...(w.geschoss ? { geschoss: w.geschoss } : {}) };
    return B(tausch ? { tun: "tauschen", wahl, mit: neu } : { tun: "tauschen", wahl, art: neu });
  }
  if ((m = t.match(/(?:^| )(?:tausch\S*|vertausch\S*|wechsel\S*) (.*?) und (.*)$/)) && artAus(m[1]) && artAus(m[2])) return B({ tun: "tauschen", wahl: { art: artAus(m[1]), was: "gegenstand", ...(w.raum ? { raum: w.raum } : {}), ...(w.geschoss ? { geschoss: w.geschoss } : {}) }, mit: artAus(m[2]) });
  if (/(?:^| )(?:tausch\S*|ersetz\S*|austausch\S*)(?= |$)/.test(t) && w.art) return UNFERTIG("Wogegen soll ich es tauschen?", [{ tun: "tauschen", wahl: { ...w, was: "gegenstand" } }], "art", ["Dusche", "Badewanne", "Waschbecken", "Badheizkörper"]);
  return null;
}

export function kopierenAus(t, p, ctx, h) {
  if (!/(?:^| )(?:kopier\S*|duplizier\S*|dupliziere|kopie|übertrag\S*|übernimm|übernehmen)(?= |$)/.test(t)) return null;
  const { w, l, wohin, zielort, wahlAus, B, UNFERTIG } = h, mal = t.match(/(\d+) ?(?:mal|x)(?= |$)/), anzahl = mal ? { anzahl: Number(mal[1]) } : {}, Z = (x) => { const y = { ...x }; if (!y.art && !y.raum && !y.medien && !y.geschoss) y.auswahl = true; if (y.art) y.was = "gegenstand"; return y; };
  if (wohin && l != null) return B({ tun: "kopieren", wahl: Z(w), richtung: wohin, weg: l, ...anzahl });
  const o = zielort(t, p); if (o && o.zu.raum) return B({ tun: "kopieren", wahl: Z(wahlAus(o.rest, p).w), zu: o.zu, ...anzahl });
  const m = t.match(/^(.*?) (?:ins|in die|in das|in den|nach|auf das|aufs|auf die|in alle|für alle) (.*)$/); if (m) { const g = geschossAus(m[2], p); if (g.fehlt) return { antwort: `Ein ${g.fehlt} gibt es in diesem Projekt nicht.` }; const alle = g.alle || /(?:^| )(?:alle|anderen?|übrigen) (?:geschosse?n?|etagen?|stockwerke?n?)/.test(" " + m[2]) || /(?:in|für) alle/.test(m[0]); if (g.id || alle) { const x = wahlAus(m[1], p).w; return { befehle: [{ tun: "kopieren", wahl: x.art || x.raum || x.medien ? Z(x) : /markiert|auswahl|dies/.test(m[1]) || ((ctx.auswahl || []).length && !x.geschoss && !/alles|planung|geschoss|ganz/.test(m[1])) ? { auswahl: true } : { ...(x.geschoss ? { geschoss: x.geschoss } : {}) }, zu: { geschoss: g.id || "alle" } }] }; } }
  if (!w.art && !(ctx.auswahl || []).length) return UNFERTIG("Was soll ich kopieren? Klick es an oder nenne es, dazu den Raum oder das Geschoss.", [{ tun: "kopieren", wahl: w }], "wahl");
  return UNFERTIG("In welchen Raum soll die Kopie?", [{ tun: "kopieren", wahl: Z(w) }], "zielraum");
}
