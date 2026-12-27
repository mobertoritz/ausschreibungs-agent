// =====================================================================
//  TGA-CAD – Geschosse, Maßstab und Layerfarben per Chat (reines JS, ohne Oberfläche)
//    „Leg ein Obergeschoss an“ · „Mach einen Keller drunter“ · „Lösch das Dachgeschoss“ · „Nenn das Obergeschoss Dachgeschoss“
//    „Das Erdgeschoss ist 2,80 m hoch“ · „Maßstab 1:100“ · „Mach die Heizung lila“
//  …Aus() versteht den Satz, die übrigen ändern p direkt und liefern { zeilen, aktionen?, sofort? }.
// =====================================================================
import { geschossLoeschen, kopieren } from "./bearbeiten.js";
import { massstabWechseln } from "./massstab.js";
import { geschoss, geschosseSortiert, layerVon, neueId, rund } from "./modell.js";
import { MASSSTAEBE } from "./stile.js";

const FARBEN = { rot: "#d62828", dunkelrot: "#8f1d1d", blau: "#1f5fd0", hellblau: "#4aa3df", dunkelblau: "#1b3a7a", grün: "#1d8a3a", hellgrün: "#6bbf59", dunkelgrün: "#14532d", gelb: "#d9a800", orange: "#e8710a", lila: "#7b3fa0", violett: "#7b3fa0", rosa: "#e07aa8", pink: "#d6247f", magenta: "#c2187a", türkis: "#0f9a9a", cyan: "#0aa5c9", braun: "#8a4b12", grau: "#6b7280", hellgrau: "#a3a9b3", dunkelgrau: "#3f4650", schwarz: "#111111" };
const FARBWORT = new RegExp(`(?:^| )(${Object.keys(FARBEN).join("|")})(?: (?:machen|färben|darstellen|anzeigen|zeichnen|haben|sein|werden))?$`); // am Satzende, „die rote Leitung“ meint keine neue Farbe;
const GESCHOSSWORT = /\S*(?:geschosse?|stockwerke?)(?= |$)|(?:^| )(?:etagen?|stock|keller|dachboden|speicherboden|kg|ug|eg|og|dg)(?= |$)/;
const kz = (x) => rund(x, 2).toFixed(2).replace(".", ","), Z = (text, art = "") => ({ text, art });
const gross = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** Kürzel wie im Reiter „Geschosse“: Obergeschoss → OG, 2. Obergeschoss → 2OG */
export const kuerzel = (name) => { const m = /geschoss/i.test(name) && name.replace(/geschoss.*$/i, "").match(/^(?:(\d+)\.? *)?(\S)?/); return m ? `${m[1] || ""}${(m[2] || "").toUpperCase()}G` : name.slice(0, 3).toUpperCase(); };

/** Satz (geglättet) → Befehl „geschoss“ oder null. wo = Geschoss-Id aus dem Satz, l = Länge in m, roh = Satz, wie er eingetippt wurde */
export function geschossSatzAus(t, roh, { wo = "", l = null, fremd = false } = {}) {
  if (fremd || !GESCHOSSWORT.test(t)) return null; // fremd: es geht um Leitungen, Gegenstände oder einen Raum
  const name = String(roh || t).match(/(?:heißt|heißen|nenn\S*|umbenenn\S*)\s+(?:.*\bin\s+|.*\bzu\s+|(?:das|die|den|der)\s+(?:\d\.\s*)?\S+\s+)?(?:jetzt\s+|ab jetzt\s+|künftig\s+|bitte\s+|nun\s+|um\s+in\s+)*["„“']?([^"„“”']+?)["“”']?\s*(?:um)?[.!]?$/i);
  if (/(?:^| )(?:heißt|heißen|nenn\S*|umbenenn\S*|benenn\S*)(?= |$)/.test(t) && name && !/\bwie\b/.test(t)) return { tun: "geschoss", tat: "name", ...(wo ? { geschoss: wo } : { unklar: true }), name: gross(name[1].trim()).slice(0, 60) };
  const lage = /(?:^| )(?:ober(?:e[nrs]?|ste[nrs]?)|höchste[nrs]?)(?= |$)/.test(t) ? "oben" : /(?:^| )(?:unter(?:e[nrs]?|ste[nrs]?))(?= |$)/.test(t) ? "unten" : "", offen = /(?:^| )(?:diese[srnm]?|hier|aktuelle[srnm]?|offene[srnm]?)(?= |$)/.test(t);
  const welches = wo ? { geschoss: wo } : lage ? { lage } : offen ? {} : { unklar: true }; // ohne Angabe wird gefragt, sonst träfe es das falsche
  if (/^(?:und |sag mir |zeig mir )*(?:wie hoch|welche|wie viele|was für)(?= |$)/.test(t)) return /wie hoch|\b(?:gibt|hat|haben|sind|da)\b/.test(t) ? { tun: "geschoss", tat: "liste" } : null;
  if (/(?:^| )(?:lösch\S*|entfern\S*|weg|abreißen)(?= |$)/.test(t)) return / (?:in|im|aus|vom|alles) /.test(` ${t} `) ? null : { tun: "geschoss", tat: "loeschen", ...welches };
  const klar = /(?:^| )(?:bau|baue|leg|lege|anlegen|erstell\S*|füg|füge|hinzufügen|neue[snr]?|noch ein(?:e|en)?|drauf|drunter|darüber|darunter)(?= |$)/.test(t);
  if (l > 0 && !klar && /(?:^| )(?:hoch|höhe|geschosshöhe|höher|niedriger|raumhöhe)(?= |$)/.test(t)) return { tun: "geschoss", tat: "hoehe", ...welches, ...(/höher|niedriger/.test(t) && !/(?:^| )auf(?= |$)/.test(t) ? { um: /niedriger/.test(t) ? -l : l } : { hoehe: l }) };
  if (/übertrag|kopier|(?:^| )(?:im|in|ins|auf|alles)(?= |$)|(?:^| )neu$/.test(t) || (!klar && (wo || !/(?:^| )(?:brauche?|mach|mache|setz|setze|dazu)(?= |$)/.test(t)))) return null;
  const unten = /drunter|darunter|unten|keller|untergeschoss|(?:^| )(?:kg|ug)(?= |$)/.test(t), name2 = /dach|(?:^| )dg(?= |$)/.test(t) ? "Dachgeschoss" : /untergeschoss/.test(t) ? "Untergeschoss" : unten ? "Kellergeschoss" : "";
  return { tun: "geschoss", tat: "neu", unten, ...(name2 ? { name: name2 } : {}), ...(l > 1.5 && l < 12 ? { hoehe: l } : {}), ...(/(?:^| )(?:leer\S*|ohne)(?= |$)/.test(t) ? { leer: true } : {}) };
}

/** Befehl „geschoss“ ausführen. gid = offenes Geschoss */
export function geschossTun(p, b, gid) {
  const G = geschosseSortiert(p), g = b.geschoss ? geschoss(p, b.geschoss) : b.lage ? G[b.lage === "oben" ? G.length - 1 : 0] : geschoss(p, gid), F = (text) => ({ zeilen: [Z(text, "fehler")] });
  if (b.tat === "neu") {
    const an = b.unten ? G[0] : G[G.length - 1], h = b.hoehe || (b.unten ? 2.5 : an.hoehe), oben = G.filter((x) => /ober|og$/i.test(x.name + " " + x.kurz)).length;
    let name = b.name || (b.unten ? "Kellergeschoss" : "Obergeschoss");
    if (name === "Obergeschoss" && oben) name = `${oben + 1}. Obergeschoss`;
    if (G.some((x) => x.name.toLowerCase() === name.toLowerCase())) return F(`„${name}“ gibt es schon. Sag mir einen anderen Namen oder „neues Geschoss ${b.unten ? "darunter" : "darüber"}“.`);
    const n = { id: neueId("g"), name, kurz: kuerzel(name), z: rund(b.unten ? an.z - h : an.z + an.hoehe, 3), hoehe: h }; p.geschosse.push(n); p.geschosse.sort((x, y) => x.z - y.z);
    const bau = b.leer ? [] : p.elemente.filter((e) => e.geschoss === an.id && ["wand", "oeffnung", "raum"].includes(e.typ)); if (bau.length) kopieren(p, bau, 0, 0, n.id);
    return { zeilen: [Z(`„${name}“ ${b.unten ? "unter" : "über"} „${an.name}“ angelegt, ${kz(h)} m hoch.${bau.length ? ` Wände, Fenster, Türen und Räume sind aus „${an.name}“ übernommen.` : " Es ist noch leer."}`, "gut"), ...(bau.length ? [Z("Passt der Grundriss nicht, lade für dieses Geschoss einen eigenen Plan.", "hinweis")] : [])], aktionen: [{ art: "geschoss", id: n.id }] };
  }
  if (b.tat === "liste") return { zeilen: [...G].reverse().map((x) => Z(`${x.name}: ${kz(x.hoehe)} m hoch, Fußboden auf ${x.z > 0 ? "+" : ""}${kz(x.z)} m`)) };
  if (!g) return F("Dieses Geschoss gibt es nicht.");
  if (b.tat === "loeschen") {
    if (G.length < 2) return F("Das letzte Geschoss kann ich nicht löschen, sonst wäre das Projekt leer.");
    const n = p.elemente.filter((e) => e.geschoss === g.id).length; geschossLoeschen(p, g.id);
    return { zeilen: [Z(`„${g.name}“ gelöscht${n ? `, mit ${n} Teilen darin` : ""}.`, "gut")] };
  }
  if (b.tat === "name") {
    const name = String(b.name || "").trim(); if (!name) return F("Wie soll das Geschoss heißen?"); if (G.some((x) => x !== g && x.name.toLowerCase() === name.toLowerCase())) return F(`„${name}“ gibt es schon.`);
    const alt = g.name; g.name = name; g.kurz = kuerzel(name); return { zeilen: [Z(`„${alt}“ heißt jetzt „${name}“.`, "gut")] };
  }
  const hoehe = b.um ? rund(g.hoehe + b.um, 3) : b.hoehe;
  if (!(hoehe >= 1.8 && hoehe <= 30)) return F("Die Geschosshöhe muss zwischen 1,80 m und 30 m liegen.");
  const d = rund(hoehe - g.hoehe, 3), drueber = G.filter((x) => x.z > g.z); if (!d) return { zeilen: [Z(`„${g.name}“ ist schon ${kz(g.hoehe)} m hoch.`)] };
  g.hoehe = rund(hoehe, 3); for (const x of drueber) x.z = rund(x.z + d, 3);
  return { zeilen: [Z(`„${g.name}“ ist jetzt ${kz(g.hoehe)} m hoch, von Fußboden zu Fußboden.${drueber.length ? " Die Geschosse darüber sind mitgegangen." : ""}`, "gut")] };
}

/** „Maßstab 1:100“ → Befehl oder null */
export function massstabAus(t) {
  const m = /maßstab/.test(t) && t.match(/(?:(?:^| )1 ?(?::|zu)? ?|auf |maßstab )(\d{2,3})(?= |$)/); return m ? { tun: "massstab", wert: Number(m[1]) } : null;
}
export function massstabTun(p, b) {
  if (!MASSSTAEBE.includes(b.wert)) return { zeilen: [Z(`Den Maßstab 1:${b.wert} gibt es hier nicht. Es gehen: ${MASSSTAEBE.map((m) => "1:" + m).join(", ")}.`, "fehler")] };
  if (p.massstab === b.wert) return { zeilen: [Z(`Der Maßstab ist schon 1:${b.wert}.`)] };
  massstabWechseln(p, b.wert); return { zeilen: [Z(`Der Maßstab ist jetzt 1:${b.wert}. Beschriftung und Maßketten sind angepasst.`, "gut")], sofort: true };
}

/** Farbe aus dem Satz → „lila“ oder "" */
export const farbeAus = (t) => (t.match(FARBWORT) || [])[1] || "";
export function farbeTun(p, layer, farbe) {
  if (!Object.hasOwn(FARBEN, farbe)) return { zeilen: [Z(`Diese Farbe kenne ich nicht. Es gehen: ${Object.keys(FARBEN).join(", ")}.`, "fehler")] };
  const l = layer.map((i) => layerVon(p, i)).filter(Boolean); if (!l.length) return { zeilen: [Z("Diesen Layer gibt es nicht.", "fehler")] };
  for (const x of l) x.farbe = FARBEN[farbe]; return { namen: l.map((x) => x.name), sofort: true };
}
