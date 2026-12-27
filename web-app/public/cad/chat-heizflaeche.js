// =====================================================================
//  TGA-CAD – Sätze zu Fußbodenheizung und Heizkörpern verstehen, ohne KI
//    „Ich möchte Fußbodenheizung statt Heizkörpern in der Etage und dafür einen separaten Heizkreis“
//    „Tausch im Bad die Heizkörper gegen Fußbodenheizung mit 38 Grad“ · „Im OG wieder Heizkörper“ · „Zeichne die Rohrschlangen neu“
//  → { tun: "heizflaeche", ziel: "fbh" | "heizkoerper" | "neu" | "kreis", geschoss?, raeume?: [Namen], ausser?: [Namen], vorlauf?, abstand? (m), ohneZusatz? }
//  Aufgerufen am Anfang von verstehen() in chat-verstehen.js, ausgeführt in chat-befehle.js, gerechnet in fussboden-umbau.js.
// =====================================================================
import { geschossAus, laengeAus, raumAus } from "./chat-verstehen.js";

const FBH = "(?:(?:fu(?:ß|ss)?)?boden|flächen)[- ]?heiz(?!last)[a-zäöüß]*|fbh|heiz(?:ung|en) (?:im|in den|in dem|unterm|unter dem) (?:fu(?:ß|ss))?boden", HK = "(?:bad|röhren|platten|handtuch)?heizkörpern?s?|radiator(?:en)?|heizungen", LUECKE = "(?:[^ ,]+ ){0,3}?";
const wort = (w) => new RegExp(`(?:^| )(?:${w})(?= |$)`), IST_FBH = wort(FBH), IST_HK = wort(HK), SCHLANGE = /(?:rohr|heiz)?schlangen?\b|heizschleifen?\b|\bheizkreise\b/, KREIS = /(?:separat|eigen|extra|getrennt|zusätzlich|gesondert)\S* (?:heiz|misch)?kreis\S*/;
const STATT = new RegExp(`(?:^| )(?:statt|anstatt|anstelle|anstelle von|an ?stelle der|und keine|aber keine|keine|nicht) ${LUECKE}(?:(${FBH})|(${HK}))(?= |$)`), GEGEN = new RegExp(`(?:^| )(?:durch|gegen|auf|zu|zur|mit) ${LUECKE}(?:(${FBH})|(${HK}))(?= |$)`);
const FORT = "raus|weg|entfern\\S*|lösch\\S*|abreiß\\S*|ausbauen|zurückbauen|abbauen|rückbau\\S*", FRAGE = /^(?:warum|wieso|weshalb|was|wo|welche[rsnm]?|gibt es|reicht|ist|sind|hat|haben wir|wie)\b/, ANDERES = /\b(?:zeig|zeige|zeigen|blend\S*|ausblenden|einblenden|markier\S*|zähl\S*|öffne|öffnen|beschrift\S*|berechn\S*|bemaß\S*|immer|künftig|merk|merke|nennweite|dn)\b/;

/** t = geglätteter Satz (glaetten). weiter(rest) versteht einen zweiten Satzteil. → Ergebnis wie verstehen() oder null, wenn es um etwas anderes geht */
export function heizflaecheAus(t, p, ctx, weiter) {
  t = t.replace(/fussboden/g, "fußboden").replace(/ , /g, " , ");
  const zwei = t.match(/^(.*?) (?:, )?(?:und dann|danach|anschließend|und (?=(?:zeig|beschrift|blend|berechn|öffne|bemaß)\S*(?: |$))) ?(.*)$/);
  if (zwei && zwei[2] && (IST_FBH.test(zwei[1]) || SCHLANGE.test(zwei[1]))) { const a = heizflaecheAus(zwei[1], p, ctx, weiter), b = a && a.befehle && weiter(zwei[2]); if (!a || !b || !b.befehle) return a && a.befehle ? null : a; return { befehle: [...a.befehle, ...b.befehle] }; }
  const fbh = IST_FBH.test(t), hk = IST_HK.test(t), schlange = SCHLANGE.test(t), kreis = KREIS.test(t);
  if (!fbh && !hk && !schlange && !kreis) return null; if (FRAGE.test(t) || ANDERES.test(t)) return null;
  // Räume und Geschoss. Was hinter „außer“ steht, bleibt wie es ist
  const ohne = t.match(/(?:^| )(?:außer|ausser|bis auf|ausgenommen|nur nicht) (.*?)(?= , |$)/), ausser = ohne ? raeumeAus(ohne[1], p) : [], satz = ohne && ausser.length ? t.replace(ohne[0], " ") : t, raeume = raeumeAus(satz, p), g = geschossAus(satz, p);
  if (g.fehlt) return { antwort: `Ein ${g.fehlt} gibt es in diesem Projekt nicht.` };
  const gid = g.alle ? "alle" : g.id || "", hier = (e) => gid === "alle" || e.geschoss === (gid || ctx.geschoss), hatFbh = p.elemente.some((e) => e.typ === "raum" && hier(e) && (e.heizflaeche || {}).art === "fbh");
  let ziel = "", m; const fort = (w) => new RegExp(`(?:^| )(?:${w}) (?:[^,]*? )?(?:${FORT})(?= |$)|(?:^| )(?:${FORT}) ${LUECKE}(?:${w})(?= |$)`).test(t);
  if ((m = t.match(STATT))) ziel = m[1] ? "heizkoerper" : fbh || !hatFbh ? "fbh" : ""; // „keine Heizkörper“ allein sagt nicht, was sonst
  if (ziel === "fbh" && !fbh) ziel = "";
  if (!ziel && fbh && hk && (m = t.match(GEGEN))) ziel = m[1] ? "fbh" : "heizkoerper";
  if (!ziel && fbh && hk) ziel = fort(HK) && !new RegExp(`(?:${FBH}) (?:${FORT})(?= |$)`).test(t) ? "fbh" : fort(FBH) ? "heizkoerper" : "";
  if (!ziel && fbh && !hk) ziel = fort(FBH) || /\b(?:zurück|rückgängig)\b/.test(t) ? "heizkoerper" : "fbh";
  if (!ziel && fbh && hk) ziel = new RegExp(`(?:^| )ohne ${LUECKE}(?:${HK})(?= |$)`).test(t) ? "fbh" : "";
  if (!ziel && hk && !fbh && hatFbh && /\b(?:wieder|zurück|doch)\b/.test(t)) ziel = "heizkoerper";
  if (!ziel && schlange && !fort("(?:rohr|heiz)?schlangen?|heizkreise") && /\b(?:neu|zeichn\S*|verleg\S*|leg|lege|anpass\S*)\b/.test(t)) ziel = hatFbh ? "neu" : "fbh";
  if (!ziel && kreis && !hk) ziel = "kreis";
  if (!ziel || (ziel === "fbh" && /\bverteiler\b/.test(t) && !hk)) return null;
  const grad = /raumtemp/.test(t) ? null : t.match(/(?:^| )(\d\d(?:\.\d)?) grad/), vorlauf = grad && +grad[1] >= 25 && +grad[1] <= 60 ? +grad[1] : null, eng = /abstand|verlegeabstand|\bva\b/.test(t) ? laengeAus(t) : null;
  if (ziel === "fbh" && hatFbh && !hk && !raeume.length && (vorlauf || eng) && !/\b(?:etage|geschoss|haus|überall|stockwerk|alle)\b/.test(t)) ziel = "neu"; // „Fußbodenheizung auf 35 Grad“ meint die vorhandene
  const b = { tun: "heizflaeche", ziel, ...(gid ? { geschoss: gid } : {}), ...(raeume.length ? { raeume } : {}), ...(ausser.length ? { ausser } : {}), ...(ziel !== "heizkoerper" && ziel !== "kreis" ? { ...(vorlauf ? { vorlauf } : {}), ...(eng >= 0.05 && eng <= 0.4 ? { abstand: eng } : {}), ...(ziel === "fbh" && new RegExp(`(?:^| )(?:ohne|gar keine|überhaupt keine) ${LUECKE}(?:${HK})(?= |$)`).test(t) ? { ohneZusatz: true } : {}) } : {}) };
  if (g.welche) return { frage: "Welches Geschoss meinst du?", offen: { befehle: [b], fehlt: "geschoss" }, optionen: g.welche };
  return { befehle: [b] };
}
// Alle Räume, die im Satz stehen: „in Schlafen, Kind und Bad“
function raeumeAus(t, p) {
  const aus = []; let rest = (" " + t + " ").replace(new RegExp(` (?:${FBH}|${HK})(?= )`, "g"), " ").replace(/ , /g, " ");
  for (let i = 0; i < 12; i++) { const r = raumAus(rest.trim(), p); if (!r) break; aus.push(r); const k = r.toLowerCase(), neu = rest.includes(" " + k + " ") ? rest.replace(" " + k + " ", " | ") : rest.replace(new RegExp(` \\S*${k.replace(/[^a-zäöüß0-9]/g, ".")}\\S* `), " | "); if (neu === rest) break; rest = neu; }
  return [...new Set(aus)];
}
